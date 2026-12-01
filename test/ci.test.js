import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('la CI de GitHub Actions cubre push, pull_request, Node 22 y los comandos', async () => {
  const workflow = await readFile(resolve(root, '.github/workflows/ci.yml'), 'utf8');

  assert.match(workflow, /^on:\s*$/m, 'debe declarar el disparador on:');
  assert.match(workflow, /^\s{2}push:\s*$/m, 'debe ejecutarse en push');
  assert.match(workflow, /^\s{2}pull_request:\s*$/m, 'debe ejecutarse en pull_request');

  assert.match(workflow, /runs-on:\s*windows-latest/, 'necesita Chrome y Edge del runner de Windows');
  assert.match(workflow, /uses:\s*actions\/setup-node@v\d+/, 'debe configurar Node con setup-node');
  assert.match(workflow, /node-version:\s*'?"?22/, 'debe usar Node 22.x (>=22.12.0)');
  assert.match(workflow, /cache:\s*npm/, 'debe cachear npm');

  assert.match(workflow, /run:\s*npm ci\b/, 'debe instalar con npm ci');
  assert.match(workflow, /run:\s*npm test\b/, 'debe correr npm test');
  assert.match(workflow, /run:\s*npm run build\b/, 'debe correr npm run build');
  assert.match(workflow, /run:\s*npm run verify:e2e\b/, 'debe correr npm run verify:e2e');

  const order = ['npm ci', 'npm test', 'npm run build', 'npm run verify:e2e'].map((command) =>
    workflow.indexOf(command),
  );
  assert.ok(
    order.every((index, position) => index >= 0 && (position === 0 || index > order[position - 1])),
    'los comandos deben ejecutarse en orden: npm ci, npm test, build y verify:e2e',
  );

  const readme = await readFile(resolve(root, 'README.md'), 'utf8');
  assert.match(readme, /badge\.svg/, 'el README debe mostrar el badge de la CI');
  assert.match(readme, /actions\/workflows\/ci\.yml/, 'el badge debe apuntar al workflow ci.yml');
});

test('el checkout fija LF para que los fixtures no cambien en Windows', async () => {
  const attributes = await readFile(resolve(root, '.gitattributes'), 'utf8');
  const rules = attributes
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));

  assert.ok(
    rules.some((line) => /^\*\s+text=auto\s+eol=lf$/.test(line)),
    'falta la regla «* text=auto eol=lf» en .gitattributes para evitar CRLF en el checkout de Windows',
  );
});
