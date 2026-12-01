import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('el README documenta el despliegue estático por HTTPS', async () => {
  const readme = await readFile(resolve(root, 'README.md'), 'utf8');

  assert.match(readme, /##\s+Despliegue estático por HTTPS/, 'debe tener una sección de despliegue por HTTPS');
  assert.match(readme, /npm run build/, 'debe explicar que npm run build genera la distribución');
  assert.match(readme, /dist\//, 'debe mencionar la carpeta dist/');
  assert.match(readme, /HTTPS/, 'debe explicar que la producción se sirve por HTTPS');
  assert.match(readme, /localhost/, 'debe aclarar que localhost es seguro en desarrollo');
  assert.match(readme, /origen seguro/i, 'debe explicar el concepto de origen seguro');
  assert.match(readme, /getUserMedia/, 'debe relacionar HTTPS con getUserMedia');
  assert.match(readme, /MediaRecorder/, 'debe relacionar HTTPS con MediaRecorder');
});
