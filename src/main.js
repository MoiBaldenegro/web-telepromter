import './styles.css';
import { createScriptImporter, renderScript } from './script.js';

const editor = document.querySelector('#script');
const fileInput = document.querySelector('#script-file');
const format = document.querySelector('#script-format');
const error = document.querySelector('#script-error');
const display = document.querySelector('.reader-display');
const readerStatus = document.querySelector('.reader-status');
const emptyMessage = display.firstElementChild;
const importScript = createScriptImporter();

function updateReader(text = editor.value) {
  const hasScript = Boolean(text.trim());
  readerStatus.textContent = hasScript ? 'Guion listo' : 'Sin guion';
  display.classList.toggle('reader-display-empty', !hasScript);
  display.classList.toggle('reader-display-text', hasScript && format.value === 'text');
  display.replaceChildren(hasScript ? renderScript(document, text, format.value) : emptyMessage);
  display.scrollTop = 0;
}

editor.addEventListener('input', () => updateReader());
format.addEventListener('change', () => updateReader());

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file) return;

  fileInput.value = '';
  error.textContent = '';
  const result = await importScript(file);
  if (!result) return;

  if (result.error) {
    error.textContent = result.error;
    return;
  }

  editor.value = result.text;
  format.value = result.format;
  updateReader(result.text);
});

updateReader();
