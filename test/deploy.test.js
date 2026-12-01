import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import config from '../vite.config.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('el workflow de despliegue publica dist/ en GitHub Pages', async () => {
  const workflow = await readFile(resolve(root, '.github/workflows/deploy.yml'), 'utf8');

  assert.match(workflow, /^on:\s*$/m, 'debe declarar el disparador on:');
  assert.match(workflow, /^ {2}push:\s*$/m, 'debe ejecutarse en push');
  assert.match(workflow, /branches:\s*[\s\S]*?main/, 'debe limitarse a push a main');
  assert.match(workflow, /^ {2}workflow_dispatch:\s*$/m, 'debe permitir la ejecución manual');

  assert.match(workflow, /pages:\s*write/, 'necesita el permiso pages: write');
  assert.match(workflow, /id-token:\s*write/, 'necesita el permiso id-token: write');

  assert.match(workflow, /run:\s*npm ci\b/, 'debe instalar con npm ci');
  assert.match(workflow, /run:\s*npm test\b/, 'debe correr npm test');
  assert.match(workflow, /run:\s*npm run build\b/, 'debe compilar con npm run build');
  assert.match(workflow, /VITE_SUPABASE_URL: \$\{\{ vars\.VITE_SUPABASE_URL \}\}/);
  assert.match(workflow, /VITE_SUPABASE_PUBLISHABLE_KEY: \$\{\{ vars\.VITE_SUPABASE_PUBLISHABLE_KEY \}\}/);

  assert.match(workflow, /uses:\s*actions\/configure-pages@v\d+/, 'debe configurar GitHub Pages');
  assert.match(workflow, /uses:\s*actions\/upload-pages-artifact@v\d+/, 'debe subir el artefacto de Pages');
  assert.match(workflow, /path:\s*dist\b/, 'el artefacto debe ser dist/');
  assert.match(workflow, /uses:\s*actions\/deploy-pages@v\d+/, 'debe publicar con deploy-pages');

  const steps = ['npm ci', 'npm test', 'npm run build', 'actions/configure-pages', 'actions/upload-pages-artifact', 'actions/deploy-pages'].map((token) => workflow.indexOf(token));
  assert.ok(
    steps.every((index, position) => index >= 0 && (position === 0 || index > steps[position - 1])),
    'las acciones deben ejecutarse en orden: instalar, probar, compilar y publicar',
  );
});

test('Vite usa un base apto para una página de proyecto en GitHub Pages', () => {
  const resolved = typeof config === 'function' ? config({ command: 'build', mode: 'production' }) : config;
  assert.ok(
    resolved.base === './' || resolved.base === '/web-telepromter/',
    'el base debe ser relativo o /web-telepromter/ (recibido: ' + resolved.base + ')',
  );
});

test('el README documenta la URL publicada y cómo repetir el despliegue', async () => {
  const readme = await readFile(resolve(root, 'README.md'), 'utf8');
  assert.match(readme, /https:\/\/moibaldenegro\.github\.io\/web-telepromter\//, 'debe documentar la URL publicada');
  assert.match(readme, /deploy\.yml/, 'debe mencionar el workflow de despliegue');
  assert.match(readme, /workflow_dispatch/, 'debe explicar cómo repetir el despliegue');
  assert.match(readme, /Settings\s*→\s*Pages/, 'debe indicar el paso de activar Pages en Settings');
});
