import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { createClient } from '@supabase/supabase-js';
import { createScriptLibrary, SCRIPT_PAGE_SIZE } from '../src/script-library.js';

const id = '99999999-9999-4999-8999-999999999999';

function setup(responses) {
  const calls = [];
  const client = createClient('https://library.invalid', 'test-publishable', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      async fetch(url, options) {
        calls.push({ url: new URL(url), method: options.method, headers: new Headers(options.headers), body: options.body && JSON.parse(options.body) });
        const [body, status = 200] = responses.shift();
        return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
      },
    },
  });
  return { calls, library: createScriptLibrary(client) };
}

test('filtra y pagina los guiones guardados con un orden estable', async () => {
  const rows = Array.from({ length: SCRIPT_PAGE_SIZE + 1 }, (_, index) => ({ id: index, status: 'pending', video_type: 'long' }));
  const { calls, library } = setup([[rows], [[]], [[]]]);
  assert.deepEqual(await library.list('pending', 1, 'long'), { rows: rows.slice(0, -1), hasNext: true });
  assert.deepEqual(await library.list('', 0), { rows: [], hasNext: false });
  assert.deepEqual(await library.list('', 0, 'unclassified'), { rows: [], hasNext: false });
  assert.equal(calls[0].url.pathname, '/rest/v1/scripts');
  assert.deepEqual(Object.fromEntries(calls[0].url.searchParams), {
    select: 'id,title,status,video_type', order: 'created_at.desc,id.desc', status: 'eq.pending', video_type: 'eq.long', offset: '20', limit: '21',
  });
  assert.equal(calls[1].url.searchParams.has('status'), false);
  assert.equal(calls[1].url.searchParams.has('video_type'), false);
  assert.equal(calls[2].url.searchParams.get('video_type'), 'is.null');
});

test('guarda texto y formato con el mismo identificador y cambia solo el estado al marcar', async () => {
  const script = { id, title: 'Guion de prueba', body: '# Inicio\n\nLínea México', format: 'markdown', video_type: 'short' };
  const { calls, library } = setup([[null, 201], [null, 201], [script], [{ id }]]);
  await library.save({ ...script, status: 'recorded' });
  await library.save(script);
  assert.deepEqual(await library.open(id), script);
  await library.setStatus(id, 'recorded');

  for (const call of calls.slice(0, 2)) {
    assert.equal(call.method, 'POST');
    assert.match(call.headers.get('Prefer'), /resolution=merge-duplicates/);
    assert.deepEqual(call.body, script);
  }
  assert.equal(calls[2].url.searchParams.get('id'), `eq.${id}`);
  assert.equal(calls[2].url.searchParams.get('select'), 'id,title,body,format,video_type');
  assert.equal(calls[3].method, 'PATCH');
  assert.equal(calls[3].url.searchParams.get('id'), `eq.${id}`);
  assert.deepEqual(calls[3].body, { status: 'recorded' });
});

test('propaga fallos de guardado y de cambio de estado sin fingir éxito', async () => {
  const { library } = setup([[{ message: 'denegado' }, 403], [{ message: 'sin filas' }, 406]]);
  await assert.rejects(library.save({ id, title: 'Prueba', body: 'Guion', format: 'text' }), { message: 'denegado' });
  await assert.rejects(library.setStatus(id, 'recorded'), { message: 'sin filas' });
});

test('las migraciones conservan datos previos, validan el tipo de video y aíslan los guiones por cuenta', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261201000000_create_scripts.sql', import.meta.url), 'utf8');
  const videoTypeSql = await readFile(new URL('../supabase/migrations/20261201000001_add_script_video_type.sql', import.meta.url), 'utf8');
  const db = new PGlite();
  const alice = '11111111-1111-4111-8111-111111111111';
  const bob = '22222222-2222-4222-8222-222222222222';
  const insert = `insert into public.scripts (id, title, body, format, video_type) values ($1, 'Título', $2, 'text', 'short')
    on conflict (id) do update set id = excluded.id, title = excluded.title, body = excluded.body,
      format = excluded.format, video_type = excluded.video_type`;

  async function authenticate(user) {
    await db.exec('set role authenticated');
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
  }

  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated;
      grant execute on function auth.uid() to authenticated;
    `);
    await db.query('insert into auth.users values ($1), ($2)', [alice, bob]);
    await db.exec(sql);

    await db.exec('set role anon');
    await assert.rejects(db.query('select * from public.scripts'), { code: '42501' });

    await authenticate(alice);
    const created = await db.query(
      'insert into public.scripts (id, title, body, format) values ($1, $2, $3, $4) returning id, status',
      [id, 'Título', 'Primera versión', 'text'],
    );
    assert.deepEqual(created.rows, [{ id, status: 'pending' }]);
    assert.deepEqual((await db.query('select user_id from public.scripts')).rows, [{ user_id: alice }]);
    await db.query("update public.scripts set status = 'recorded' where id = $1", [id]);

    await db.exec('reset role');
    await db.exec(videoTypeSql);
    await authenticate(alice);
    assert.deepEqual((await db.query('select body, status, video_type from public.scripts')).rows, [
      { body: 'Primera versión', status: 'recorded', video_type: null },
    ]);
    await db.query(insert, [id, 'Segunda versión']);
    assert.deepEqual((await db.query('select body, status, video_type from public.scripts')).rows, [
      { body: 'Segunda versión', status: 'recorded', video_type: 'short' },
    ]);
    await assert.rejects(db.query("update public.scripts set video_type = 'other'"), { code: '23514' });
    await assert.rejects(db.query("update public.scripts set status = 'other'"), { code: '23514' });
    await assert.rejects(db.query('update public.scripts set user_id = $1', [bob]), { code: '42501' });

    await authenticate(bob);
    assert.deepEqual((await db.query('select * from public.scripts')).rows, []);
    assert.deepEqual((await db.query("update public.scripts set status = 'pending', video_type = 'long' where id = $1 returning id", [id])).rows, []);
    await assert.rejects(db.query(insert, [id, 'Guion de otra cuenta']), { code: '42501' });
  } finally {
    await db.close();
  }
});
