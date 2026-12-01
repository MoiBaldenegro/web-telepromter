import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = resolve(root, '.factory/outbox/mxvi-source');
const repository = 'https://github.com/MoiBaldenegro/mxvi-design-system.git';
const revision = 'ae714f2e8ceea0bc792cf79c7d9b1bdf2d72aa28';

function git(...args) {
  const result = spawnSync('git', args, { cwd: source, timeout: 60_000 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.toString());
  return result.stdout;
}

mkdirSync(source, { recursive: true });
git('init', '--quiet');
git('fetch', '--quiet', '--depth=1', repository, revision);

const assets = [
  'base.css',
  'tokens.css',
  'fonts.css',
  'fonts/Geist-Variable.woff2',
  'fonts/Geist-Italic-Variable.woff2',
  'fonts/GeistMono-Variable.woff2',
  'fonts/GeistPixel-Circle.woff2',
  'components/atoms/buttons.css',
  'components/atoms/inputs.css',
  'components/atoms/tags.css',
  'components/molecules/cards.css',
  'components/molecules/feedback.css',
  'components/molecules/forms.css',
];

for (const [from, to] of [
  ...assets.map((asset) => [`mxvi/${asset}`, `src/vendor/mxvi/${asset}`]),
  ['LICENSE', 'public/mxvi-licenses/LICENSE'],
  ['mxvi/fonts/LICENSE.txt', 'public/mxvi-licenses/Geist-OFL.txt'],
]) {
  const destination = resolve(root, to);
  const content = git('show', `${revision}:${from}`);
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, content);
}
