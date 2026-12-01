import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createScriptImporter, renderScript } from '../src/script.js';

const fixtures = new URL('./fixtures/', import.meta.url);

function scriptFile(name, text) {
  return new File([text], name);
}

test('importa TXT y Markdown UTF-8, identifica la extensión sin distinguir mayúsculas y conserva los saltos', async () => {
  const importScript = createScriptImporter();
  const text = 'Línea uno\r\nSegunda línea\r\n\r\nMéxico 🎥';
  assert.deepEqual(await importScript(scriptFile('Guion.TXT', text)), { text, format: 'text' });
  assert.deepEqual(await importScript(scriptFile('Guion.Md', '# Guion')), { text: '# Guion', format: 'markdown' });
});

test('informa errores distintos de extensión, lectura rechazada y UTF-8 inválido', async () => {
  const importScript = createScriptImporter();
  assert.match((await importScript(scriptFile('guion.csv', 'Texto'))).error, /extensión/);

  const unreadable = scriptFile('guion.txt', 'Texto');
  unreadable.arrayBuffer = async () => { throw new DOMException('Prueba', 'NotReadableError'); };
  assert.match((await importScript(unreadable)).error, /No se pudo leer/);

  const invalidBytes = await readFile(new URL('utf8-invalido.txt', fixtures));
  assert.match((await importScript(scriptFile('guion.txt', invalidBytes))).error, /UTF-8/);
});

test('descarta tanto el guion como el error de una selección obsoleta', async () => {
  const importScript = createScriptImporter();
  const obsolete = scriptFile('obsoleto.txt', 'Texto anterior');

  for (const outcome of ['success', 'error']) {
    const pending = Promise.withResolvers();
    obsolete.arrayBuffer = () => pending.promise;

    const first = importScript(obsolete);
    const second = await importScript(scriptFile('vigente.md', '# Guion vigente'));
    assert.deepEqual(second, { text: '# Guion vigente', format: 'markdown' });

    if (outcome === 'success') pending.resolve(new TextEncoder().encode('Texto anterior'));
    else pending.reject(new DOMException('Prueba', 'NotReadableError'));
    assert.equal(await first, undefined);
  }
});

test('invalida una lectura pendiente sin afectar la siguiente importación', async () => {
  const importScript = createScriptImporter();
  const obsolete = scriptFile('obsoleto.txt', 'Texto anterior');

  for (const outcome of ['success', 'error']) {
    const pending = Promise.withResolvers();
    obsolete.arrayBuffer = () => pending.promise;
    const first = importScript(obsolete);

    importScript.invalidate();
    if (outcome === 'success') pending.resolve(new TextEncoder().encode('Texto anterior'));
    else pending.reject(new DOMException('Prueba', 'NotReadableError'));
    assert.equal(await first, undefined);

    assert.deepEqual(await importScript(scriptFile('nuevo.md', '# Guion nuevo')), {
      text: '# Guion nuevo',
      format: 'markdown',
    });
  }
});

function node(tag) {
  return {
    tag,
    children: [],
    attributes: {},
    append(child) { this.children.push(child); },
    setAttribute(name, value) { this.attributes[name] = value; },
  };
}

const document = {
  createDocumentFragment: () => node('fragment'),
  createElement: node,
  createTextNode: (text) => text,
};

function descendants(root) {
  return root.children.flatMap((child) => typeof child === 'string' ? [] : [child, ...descendants(child)]);
}

function textContent(root) {
  return root.children.map((child) => typeof child === 'string' ? child : textContent(child)).join('');
}

test('TXT genera un solo nodo de texto, con Unicode, espacios y saltos intactos', () => {
  const text = '  Línea uno\n\nMéxico 🎥\n<script>alert(1)</script>';
  assert.deepEqual(renderScript(document, text, 'text').children, [text]);
});

test('Markdown conserva encabezados, listas, énfasis y saltos blandos y duros', () => {
  const fragment = renderScript(document, '# Título\n\n5. **Negrita**\n\n- *Énfasis*\n\nUno\nDos  \nTres', 'markdown');
  const elements = descendants(fragment);
  assert.deepEqual(elements.map(({ tag }) => tag), ['h1', 'ol', 'li', 'strong', 'ul', 'li', 'em', 'p', 'br', 'br']);
  assert.deepEqual(elements.find(({ tag }) => tag === 'ol').attributes, { start: '5' });
});

test('HTML, imágenes, referencias, enlaces y código se convierten en texto inerte', async () => {
  const sample = await readFile(new URL('guion.md', fixtures), 'utf8');
  const fragment = renderScript(document, `${sample}
![**texto** alternativo][imagen-ref]

[enlace por referencia][enlace-ref]

[imagen-ref]: https://example.invalid/ref.png
[enlace-ref]: https://example.invalid/ref

\`<svg onload="alert(1)">\`
`, 'markdown');
  const safeTags = ['p', 'h1', 'ol', 'ul', 'li', 'em', 'strong', 'br'];
  for (const element of descendants(fragment)) {
    assert.ok(safeTags.includes(element.tag), element.tag);
    assert.deepEqual(element.attributes, {});
  }

  const visible = textContent(fragment);
  assert.ok(visible.includes("<script>alert('prueba-MD')</script>"));
  assert.ok(visible.includes('<img src="https://example.invalid/html.png" onerror="alert(\'prueba-MD\')">'));
  assert.ok(visible.includes('imagenenlace[activo](javascript:alert%281%29)'));
  assert.ok(visible.includes('texto alternativoenlace por referencia'));
  assert.ok(visible.includes('<svg onload="alert(1)">'));
  assert.doesNotMatch(visible, /example\.invalid\/(?:md\.png|destino|ref)/);
});
