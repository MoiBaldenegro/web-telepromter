import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';

test('Vite sirve la pantalla base en español y su módulo de entrada', { timeout: 10_000 }, async () => {
  const server = await createServer({
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0, ws: false },
  });

  try {
    await server.listen();
    const { port } = server.httpServer.address();
    const baseUrl = `http://127.0.0.1:${port}`;
    const signal = AbortSignal.timeout(5_000);
    const page = await fetch(baseUrl, { signal });
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /<html lang="es">/);
    assert.match(html, /<h1>Teleprompter web<\/h1>/);
    assert.match(html, /<h2 id="reader-label">Visor de lectura<\/h2>/);

    const entryPath = html.match(/<script type="module" src="([^"]+\/main\.js)">/)?.[1];
    assert.ok(entryPath, 'La página carga el módulo principal');
    const entry = await fetch(new URL(entryPath, baseUrl), { signal });
    assert.equal(entry.status, 200);
    assert.match(await entry.text(), /styles\.css/);
  } finally {
    await server.close();
  }
});
