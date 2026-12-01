import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('verify:e2e está versionado, con Playwright fijado y documentado', async () => {
  const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['verify:e2e'], 'node scripts/verify-e2e.mjs');

  const version = pkg.devDependencies['playwright-core'];
  assert.match(version, /^\d+\.\d+\.\d+$/, 'playwright-core debe estar fijado sin ^ ni ~');

  const lock = JSON.parse(await readFile(resolve(root, 'package-lock.json'), 'utf8'));
  assert.equal(lock.packages[''].devDependencies['playwright-core'], version);
  assert.equal(lock.packages['node_modules/playwright-core'].version, version);

  const scriptPath = resolve(root, 'scripts/verify-e2e.mjs');
  await stat(scriptPath);
  const script = await readFile(scriptPath, 'utf8');
  assert.match(script, /--use-fake-device-for-media-stream/);
  assert.match(script, /--use-fake-ui-for-media-stream/);
  assert.match(script, /'chrome'/);
  assert.match(script, /'msedge'/);
  assert.match(script, /preview\(/);
  assert.match(script, /server\.close\(\)/);
  assert.match(script, /finally \{/);
  assert.match(script, /setTimeout\(/, 'el script debe tener un tiempo máximo');

  const readme = await readFile(resolve(root, 'README.md'), 'utf8');
  assert.match(readme, /npm run verify:e2e/);
});

test('verify:e2e espera y reintenta la imagen de la toma antes de fallar', async () => {
  const script = await readFile(resolve(root, 'scripts/verify-e2e.mjs'), 'utf8');
  assert.match(script, /waitForDimensions/, 'debe esperar a que el video decodifique dimensiones');
  assert.match(script, /loadeddata/, 'debe esperar el primer cuadro decodificado');
  assert.match(
    script,
    /for \(let attempt = 1; attempt <= 3/,
    'debe reintentar la lectura del blob antes de fallar',
  );
  assert.match(
    script,
    /media\.width > 0 && media\.height > 0/,
    'la comprobación de imagen no debe saltarse',
  );
});
