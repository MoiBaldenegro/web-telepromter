import assert from 'node:assert/strict';

export const libraryFixture = { url: 'https://library.invalid', key: 'sb_publishable_fixture' };

export async function verifyScriptLibrary(page, base) {
  const rows = new Map();
  let failedSaveId;
  const user = { id: '11111111-1111-4111-8111-111111111111', email: 'lector@example.invalid' };
  const requestPattern = `${libraryFixture.url}/**`;

  async function handleLibrary(route) {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
      'Access-Control-Allow-Headers': 'apikey, authorization, content-type, prefer, x-client-info, x-supabase-api-version',
    };
    const send = (json, status = 200) => route.fulfill({ json, status, headers });
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
    assert.equal(await request.headerValue('apikey'), libraryFixture.key);
    if (url.pathname === '/auth/v1/token') {
      return send({ access_token: 'fixture-session', refresh_token: 'fixture-refresh', token_type: 'bearer', expires_in: 3600, user });
    }
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers });
    assert.equal(url.pathname, '/rest/v1/scripts');
    assert.equal(request.headers().authorization, 'Bearer fixture-session');

    if (method === 'POST') {
      const script = request.postDataJSON();
      if (!failedSaveId) {
        failedSaveId = script.id;
        return send({ message: 'Prueba de guardado fallido' }, 400);
      }
      if (!rows.size) assert.equal(script.id, failedSaveId, 'reutiliza el ID al reintentar');
      rows.set(script.id, { status: 'pending', ...rows.get(script.id), ...script });
      return route.fulfill({ status: 201, headers });
    }
    const id = url.searchParams.get('id')?.slice(3);
    if (method === 'PATCH') {
      rows.get(id).status = request.postDataJSON().status;
      return send({ id });
    }
    if (id) return send(rows.get(id));
    const status = url.searchParams.get('status')?.slice(3);
    return send([...rows.values()].filter((row) => !status || row.status === status));
  }

  await page.route(requestPattern, handleLibrary);
  try {
    await page.goto(base);
    await page.locator('#library-email').fill(user.email);
    await page.locator('#library-password').fill('contraseña de prueba');
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    const empty = page.getByText('No hay guiones con este filtro.');
    await empty.waitFor();

    const title = 'Guion de prueba';
    const initial = 'Primera línea\nSegunda línea';
    const editor = page.locator('#script');
    const list = page.locator('#library-list');
    const filter = page.locator('#library-filter');
    await editor.fill(initial);
    await page.locator('#script-format').selectOption('text');
    await page.locator('#library-title').fill(title);
    await page.locator('#library-save').click();
    await page.getByText('No se pudo guardar el guion. Tu texto sigue en el editor.').waitFor();
    assert.equal(await editor.inputValue(), initial);
    await page.locator('#library-save').click();
    await list.getByText('Pendiente', { exact: true }).waitFor();
    await page.reload();
    await list.getByText(title).waitFor();
    await filter.selectOption('pending');
    await list.getByRole('button', { name: `Abrir ${title}` }).click();
    await page.getByText('Guion abierto en el editor.').waitFor();
    assert.equal(await editor.inputValue(), initial);
    assert.equal(await page.locator('#script-format').inputValue(), 'text');
    await list.getByRole('button', { name: /Marcar como grabado/ }).click();
    await empty.waitFor();
    await filter.selectOption('recorded');
    await list.getByText('Grabado', { exact: true }).waitFor();
    await editor.fill('Guion corregido');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await page.getByText('Guion guardado.').waitFor();
    await list.getByText('Grabado', { exact: true }).waitFor();
    assert.equal(rows.size, 1);
    assert.equal(rows.get(failedSaveId).body, 'Guion corregido');
    await list.getByRole('button', { name: /Marcar como pendiente/ }).click();
    await empty.waitFor();
    await filter.selectOption('pending');
    await list.getByText(title).waitFor();
    await page.getByRole('button', { name: 'Nuevo guion' }).click();
    assert.equal(await editor.inputValue(), '');
    await editor.fill('# Otro guion');
    await page.locator('#library-title').fill('Segundo guion');
    await page.locator('#library-save').click();
    await list.getByText('Segundo guion').waitFor();
    assert.equal(rows.size, 2);
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await page.getByRole('button', { name: 'Iniciar sesión' }).waitFor();
  } finally {
    await page.unroute(requestPattern, handleLibrary);
  }
}
