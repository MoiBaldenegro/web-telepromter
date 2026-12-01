import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { win32 } from 'node:path';
import { createServer } from 'node:http';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const entry = fileURLToPath(new URL('../scripts/mcp-server.mjs', import.meta.url));
const toolsInput = { title: '  México 🎥  ', body: '# Inicio\n\nLínea final\n' };

test('MCP descubre la herramienta, valida entradas e inserta para la cuenta autenticada', { timeout: 20000 }, async (t) => {
  const guide = await readFile(new URL('../docs/mcp.md', import.meta.url), 'utf8');
  const [config, exampleInput] = Array.from(guide.matchAll(/^```json\r?\n([\s\S]*?)^```/gm), ([, json]) => JSON.parse(json));
  const { command, args } = config.mcpServers['web-teleprompter'];
  assert.equal(command, 'node');
  assert.equal(args.length, 1);
  assert.ok(win32.isAbsolute(args[0]));
  const examplePath = win32.relative('C:/proyectos/web-telepromter', args[0]).replaceAll('\\', '/');
  const exampleEntry = fileURLToPath(new URL(examplePath, new URL('../', import.meta.url)));
  assert.equal(exampleEntry, entry);

  const calls = [];
  let acceptLogin = false;
  let acceptInsert = true;
  const api = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    calls.push({ url: request.url, method: request.method, headers: request.headers, body });

    if (request.url === '/auth/v1/token?grant_type=password') {
      response.writeHead(acceptLogin ? 200 : 400, { 'Content-Type': 'application/json' });
      const result = acceptLogin ? {
        access_token: 'test-user-token',
        refresh_token: 'test-refresh-token',
        expires_in: 3600,
        token_type: 'bearer',
        user: { id: '11111111-1111-4111-8111-111111111111' },
      } : { error_code: 'invalid_credentials', msg: 'Detalle interno de Auth' };
      response.end(JSON.stringify(result));
      return;
    }

    response.writeHead(acceptInsert ? 201 : 403, { 'Content-Type': 'application/json' });
    const result = acceptInsert
      ? { id: body.id, status: 'pending' }
      : { code: '42501', message: 'Detalle interno de PostgREST' };
    response.end(JSON.stringify(result));
  });
  api.listen(0, '127.0.0.1');
  const client = new Client({ name: 'teleprompter-test', version: '1.0.0' });
  t.after(async () => {
    try {
      await client.close();
    } finally {
      await new Promise((resolve) => {
        api.close(resolve);
        api.closeAllConnections();
      });
    }
  });
  await once(api, 'listening');
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [exampleEntry],
    env: {
      VITE_SUPABASE_URL: `http://127.0.0.1:${api.address().port}`,
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_placeholder',
      MCP_SUPABASE_EMAIL: 'test@example.invalid',
      MCP_SUPABASE_PASSWORD: 'test-placeholder',
    },
  }), { timeout: 5000 });

  const { tools } = await client.listTools({}, { timeout: 5000 });
  assert.deepEqual(tools.map(({ name }) => name), ['insert_script']);
  assert.deepEqual(tools[0].inputSchema.required, ['title', 'body']);
  assert.deepEqual(tools[0].inputSchema.properties.format.enum, ['markdown', 'text']);
  assert.deepEqual(tools[0].inputSchema.properties.video_type.enum, ['short', 'long']);
  const insert = (args) => client.callTool({ name: 'insert_script', arguments: args }, undefined, { timeout: 5000 });

  for (const invalid of [
    { title: ' ' },
    { title: 'a'.repeat(121) },
    { body: ' \n\t' },
    { format: 'html' },
    { video_type: 'other' },
    { status: 'recorded' },
  ]) {
    const result = await insert({ ...toolsInput, ...invalid });
    assert.equal(result.isError, true);
  }
  assert.equal(calls.length, 0);

  const authFailure = await insert(toolsInput);
  assert.equal(authFailure.isError, true);
  assert.match(authFailure.content[0].text, /MCP_SUPABASE_EMAIL/);
  assert.doesNotMatch(authFailure.content[0].text, /Detalle interno/);
  assert.equal(calls.length, 1);

  acceptLogin = true;
  const first = await insert(toolsInput);
  const second = await insert({ ...toolsInput, format: 'text', video_type: 'long' });
  const fromGuide = await insert(exampleInput);
  assert.match(first.structuredContent.id, /^[0-9a-f-]{36}$/);
  assert.notEqual(first.structuredContent.id, second.structuredContent.id);
  assert.equal(calls.length, 5);
  assert.equal(calls[1].url, '/auth/v1/token?grant_type=password');

  for (const [index, result] of [first, second].entries()) {
    const call = calls[index + 2];
    assert.deepEqual(result.structuredContent, { id: call.body.id, status: 'pending' });
    assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
    assert.equal(call.url, '/rest/v1/scripts?select=id%2Cstatus');
    assert.equal(call.method, 'POST');
    assert.equal(call.headers.authorization, 'Bearer test-user-token');
    assert.equal(call.headers.apikey, 'sb_publishable_placeholder');
    assert.equal(call.headers.prefer, 'return=representation');
    assert.deepEqual(call.body, {
      id: result.structuredContent.id,
      title: 'México 🎥',
      body: toolsInput.body,
      format: index === 0 ? 'markdown' : 'text',
      ...(index === 1 ? { video_type: 'long' } : {}),
    });
  }

  assert.deepEqual(fromGuide.structuredContent, { id: calls[4].body.id, status: 'pending' });
  assert.deepEqual(calls[4].body, { ...exampleInput, id: fromGuide.structuredContent.id, format: 'markdown' });

  acceptInsert = false;
  const saveFailure = await insert(toolsInput);
  assert.equal(saveFailure.isError, true);
  assert.match(saveFailure.content[0].text, /No se pudo insertar/);
  assert.doesNotMatch(saveFailure.content[0].text, /Detalle interno/);
  assert.equal(saveFailure.structuredContent, undefined);
});

test('el arranque incompleto informa los nombres faltantes en stderr y mantiene stdout libre', () => {
  const result = spawnSync(process.execPath, [entry], {
    encoding: 'utf8',
    timeout: 5000,
    env: {
      ...process.env,
      VITE_SUPABASE_URL: '',
      VITE_SUPABASE_PUBLISHABLE_KEY: '',
      MCP_SUPABASE_EMAIL: '',
      MCP_SUPABASE_PASSWORD: '',
    },
  });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, MCP_SUPABASE_EMAIL, MCP_SUPABASE_PASSWORD/);
});
