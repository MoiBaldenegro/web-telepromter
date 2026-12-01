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
    const typeFilter = url.searchParams.get('video_type');
    const videoType = typeFilter === 'is.null' ? null : typeFilter?.slice(3);
    return send([...rows.values()].filter((row) =>
      (!status || row.status === status) && (!typeFilter || row.video_type === videoType)));
  }

  await page.route(requestPattern, handleLibrary);
  const viewport = page.viewportSize();
  try {
    await page.goto(base);
    await page.getByRole('link', { name: 'Guiones guardados' }).click();
    assert.equal(await page.locator(':focus').getAttribute('id'), 'script-library-label');
    await page.locator('#library-email').fill(user.email);
    await page.locator('#library-password').fill('contraseña de prueba');
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    const empty = page.getByText('No hay guiones con estos filtros.');
    await empty.waitFor();

    const title = 'Guion de prueba';
    const initial = 'Primera línea\nSegunda línea';
    const editor = page.locator('#script');
    const list = page.locator('#library-list');
    const filter = page.locator('#library-filter');
    assert.equal(await filter.inputValue(), 'pending');
    const type = page.getByLabel('Tipo de video', { exact: true });
    const typeFilter = page.locator('#library-type-filter');
    await editor.fill(initial);
    await page.locator('#script-format').selectOption('text');
    await page.locator('#library-title').fill(title);
    await type.selectOption('short');
    await page.locator('#library-save').click();
    await page.getByText('No se pudo guardar el guion. Tu texto sigue en el editor.').waitFor();
    assert.equal(await editor.inputValue(), initial);
    await page.locator('#library-save').click();
    await list.getByText('Pendiente', { exact: true }).waitFor();
    await list.getByText('Corto', { exact: true }).waitFor();
    await page.reload();
    await list.getByText(title).waitFor();
    await list.getByRole('button', { name: `Abrir ${title}` }).click();
    await page.getByText('Guion abierto en el editor.').waitFor();
    assert.equal(await editor.inputValue(), initial);
    assert.equal(await type.inputValue(), 'short');
    assert.equal(await page.locator(':focus').getAttribute('id'), 'script');
    assert.equal(await page.locator('#script-format').inputValue(), 'text');
    await list.getByRole('button', { name: /Marcar como grabado/ }).click();
    await empty.waitFor();
    await filter.selectOption('recorded');
    await list.getByText('Grabado', { exact: true }).waitFor();
    await editor.fill('Guion corregido');
    await type.selectOption('long');
    await page.getByRole('button', { name: 'Guardar cambios' }).click();
    await page.getByText('Guion guardado.').waitFor();
    await list.getByText('Grabado', { exact: true }).waitFor();
    assert.equal(rows.size, 1);
    assert.equal(rows.get(failedSaveId).body, 'Guion corregido');
    assert.equal(rows.get(failedSaveId).video_type, 'long');
    await list.getByText('Largo', { exact: true }).waitFor();
    await typeFilter.selectOption('short');
    await empty.waitFor();
    await typeFilter.selectOption('long');
    await list.getByText(title).waitFor();
    await list.getByRole('button', { name: /Marcar como pendiente/ }).click();
    await empty.waitFor();
    await filter.selectOption('pending');
    await list.getByText(title).waitFor();
    await page.getByRole('button', { name: 'Nuevo guion' }).click();
    assert.equal(await editor.inputValue(), '');
    assert.equal(await type.inputValue(), '');
    await editor.fill('# Otro guion');
    await page.locator('#library-title').fill('Segundo guion');
    await type.selectOption('short');
    await page.locator('#library-save').click();
    await page.getByText('Guion guardado.').waitFor();
    await typeFilter.selectOption('short');
    await list.getByText('Segundo guion').waitFor();
    assert.equal(await list.getByText(title, { exact: true }).count(), 0);
    assert.equal(rows.size, 2);
    const legacyId = '22222222-2222-4222-8222-222222222222';
    rows.set(legacyId, { id: legacyId, title: 'Guion anterior', body: 'Guion anterior', format: 'text', status: 'pending', video_type: null });
    await typeFilter.selectOption('unclassified');
    await list.getByText('Sin clasificar', { exact: true }).waitFor();
    await typeFilter.selectOption('');
    await list.getByText('Segundo guion').waitFor();
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const [first, second] = await Promise.all([
        list.getByRole('listitem').nth(0).boundingBox(),
        list.getByRole('listitem').nth(1).boundingBox(),
      ]);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
      if (width === 360) assert.ok(second.y >= first.y + first.height);
      else assert.equal(second.y, first.y);
    }
    await list.getByRole('button', { name: 'Marcar como grabado: Segundo guion' }).click();
    await page.getByText('Estado actualizado.').waitFor();
    assert.equal(await list.getByText('Segundo guion', { exact: true }).count(), 0);
    await filter.selectOption('');
    await list.getByText('Segundo guion', { exact: true }).waitFor();
    await list.getByText(title, { exact: true }).waitFor();
    await page.reload();
    await list.getByText(title, { exact: true }).waitFor();
    assert.equal(await filter.inputValue(), 'pending');
    assert.equal(await list.getByText('Segundo guion', { exact: true }).count(), 0);
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await page.getByRole('button', { name: 'Iniciar sesión' }).waitFor();
    assert.equal(await type.isVisible(), false);
  } finally {
    if (viewport) await page.setViewportSize(viewport);
    await page.unroute(requestPattern, handleLibrary);
  }
}
