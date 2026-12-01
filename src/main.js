import './styles.css';
import { createScriptImporter, renderScript } from './script.js';
import {
  applyPreferences,
  createFullscreenController,
  normalizePreferences,
  readPreferences,
  writePreferences,
} from './preferences.js';
import { READER_STATES, createReaderController } from './reader.js';
import { createDeviceAdapter } from './devices.js';
import { createCaptureController } from './capture.js';
import { createDownloadController } from './download.js';
import { createRecordingSession } from './session.js';

const editor = document.querySelector('#script');
const fileInput = document.querySelector('#script-file');
const format = document.querySelector('#script-format');
const error = document.querySelector('#script-error');
const reader = document.querySelector('.reader');
const display = document.querySelector('.reader-display');
const content = document.querySelector('.reader-content');
const readerStatus = document.querySelector('.reader-status');
const preferencesStatus = document.querySelector('#preferences-status');
const fullscreenButton = document.querySelector('#fullscreen-button');
const toggleButton = document.querySelector('#reader-toggle');
const restartButton = document.querySelector('#reader-restart');
const captureButton = document.querySelector('#capture-toggle');
const captureStatus = document.querySelector('#capture-status');
const captureTimer = document.querySelector('#capture-timer');
const captureDownload = document.querySelector('#capture-download');
const capturePreview = document.querySelector('#capture-preview');
const emptyMessage = content.firstElementChild;
const importScript = createScriptImporter();

const controls = {
  speed: document.querySelector('#pref-speed'),
  fontSize: document.querySelector('#pref-size'),
  lineHeight: document.querySelector('#pref-line-height'),
  width: document.querySelector('#pref-width'),
  theme: document.querySelector('#pref-theme'),
  mirrored: document.querySelector('#pref-mirror'),
};

const outputs = {
  speed: document.querySelector('#pref-speed-value'),
  fontSize: document.querySelector('#pref-size-value'),
  lineHeight: document.querySelector('#pref-line-height-value'),
  width: document.querySelector('#pref-width-value'),
};

const TOGGLE_LABELS = {
  [READER_STATES.EMPTY]: 'Iniciar lectura',
  [READER_STATES.READY]: 'Iniciar lectura',
  [READER_STATES.RUNNING]: 'Pausar lectura',
  [READER_STATES.PAUSED]: 'Reanudar lectura',
  [READER_STATES.FINISHED]: 'Iniciar lectura',
};

const READER_STATUS_LABELS = {
  [READER_STATES.EMPTY]: 'Sin guion',
  [READER_STATES.READY]: 'Guion listo',
  [READER_STATES.RUNNING]: 'En lectura',
  [READER_STATES.PAUSED]: 'Lectura pausada',
  [READER_STATES.FINISHED]: 'Fin del guion',
};

function getStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const storage = getStorage();
const stored = readPreferences(storage);
let preferences = stored.preferences;
let captureSession = null;
let library = null;

function updateReader(text = editor.value) {
  const hasScript = Boolean(text.trim());
  display.classList.toggle('reader-display-empty', !hasScript);
  display.classList.toggle('reader-display-text', hasScript && format.value === 'text');
  content.replaceChildren(hasScript ? renderScript(document, text, format.value) : emptyMessage);
  display.scrollTop = 0;
  reading.setAvailable(hasScript);
  captureSession?.refresh();
  library?.editorChanged();
}

function syncOutputs() {
  outputs.speed.textContent = preferences.speed + ' px/s';
  outputs.fontSize.textContent = preferences.fontSize + ' rem';
  outputs.lineHeight.textContent = String(preferences.lineHeight);
  outputs.width.textContent = preferences.width + ' %';
}

function syncControls() {
  controls.speed.value = String(preferences.speed);
  controls.fontSize.value = String(preferences.fontSize);
  controls.lineHeight.value = String(preferences.lineHeight);
  controls.width.value = String(preferences.width);
  controls.theme.value = preferences.theme;
  controls.mirrored.checked = preferences.mirrored;
  syncOutputs();
}

function readControls() {
  return {
    speed: Number(controls.speed.value),
    fontSize: Number(controls.fontSize.value),
    lineHeight: Number(controls.lineHeight.value),
    width: Number(controls.width.value),
    theme: controls.theme.value,
    mirrored: controls.mirrored.checked,
  };
}

function persistPreferences() {
  const result = writePreferences(storage, preferences);
  preferencesStatus.textContent = result.error ?? '';
}

function updateFullscreenButton(active) {
  fullscreenButton.textContent = active
    ? 'Salir de pantalla completa'
    : 'Entrar en pantalla completa';
  fullscreenButton.setAttribute('aria-pressed', String(active));
}

const fullscreen = createFullscreenController({
  document,
  element: reader,
  onChange(active) {
    updateFullscreenButton(active);
    preferences = normalizePreferences({ ...preferences, fullscreen: active });
    reading.refreshLayout();
    persistPreferences();
  },
});

applyPreferences(reader, preferences);
syncControls();
updateFullscreenButton(fullscreen.isActive());

const reading = createReaderController({
  viewport: {
    getScrollTop: () => display.scrollTop,
    setScrollTop: (value) => {
      display.scrollTop = value;
    },
    getMaxScroll: () => Math.max(0, display.scrollHeight - display.clientHeight),
    addScrollListener: (listener) => display.addEventListener('scroll', listener),
    removeScrollListener: (listener) => display.removeEventListener('scroll', listener),
  },
  getSpeed: () => preferences.speed,
  requestFrame: (callback) => window.requestAnimationFrame(callback),
  cancelFrame: (id) => window.cancelAnimationFrame(id),
  now: () => window.performance.now(),
  keyboardTarget: document,
  onChange: updateReaderControls,
});

const download = createDownloadController();
const capture = createCaptureController({
  deviceAdapter: createDeviceAdapter(),
  download,
  onChange(snapshot) {
    captureSession?.handleCaptureChange(snapshot);
  },
});

captureSession = createRecordingSession({
  capture,
  reader: reading,
  hasScript: () => Boolean(editor.value.trim()),
  onChange: updateCaptureUI,
});

function updateCaptureUI(snapshot) {
  const phase = snapshot.phase;
  const active =
    phase === 'requesting' || phase === 'recording' || phase === 'finishing';

  captureButton.textContent = snapshot.canStop ? 'Detener grabación' : 'Grabar';
  captureButton.disabled = !(snapshot.canStart || snapshot.canStop);
  captureButton.dataset.capturePhase = phase;
  captureStatus.textContent = snapshot.message;
  captureTimer.textContent = snapshot.duration;
  captureTimer.dataset.recording = String(snapshot.recording);

  const take = snapshot.take;
  if (take && take.url) {
    captureDownload.hidden = false;
    captureDownload.href = take.url;
    captureDownload.download = take.filename;
    if (capturePreview.getAttribute('src') !== take.url) {
      capturePreview.src = take.url;
    }
    capturePreview.hidden = false;
  } else {
    captureDownload.hidden = true;
    captureDownload.removeAttribute('href');
    captureDownload.removeAttribute('download');
    if (!capturePreview.paused) capturePreview.pause();
    capturePreview.hidden = true;
    capturePreview.removeAttribute('src');
  }

  editor.disabled = active;
  fileInput.disabled = active;
  format.disabled = active;
  library?.updateControls();
}

function updateReaderControls() {
  const state = reading.getState();
  readerStatus.textContent = READER_STATUS_LABELS[state];
  toggleButton.textContent = TOGGLE_LABELS[state] ?? 'Iniciar lectura';
  toggleButton.disabled = state === READER_STATES.EMPTY || state === READER_STATES.FINISHED;
  restartButton.disabled = state === READER_STATES.EMPTY;
  reader.dataset.readingState = state;
}

if (!fullscreen.supported) {
  fullscreenButton.disabled = true;
  fullscreenButton.title = 'La pantalla completa no está disponible en este navegador.';
}

if (stored.error) preferencesStatus.textContent = stored.error;

for (const control of Object.values(controls)) {
  control.addEventListener('input', () => {
    const previousPosition = display.scrollTop;
    preferences = normalizePreferences({ ...preferences, ...readControls() });
    applyPreferences(reader, preferences);
    reading.refreshLayout(previousPosition);
    syncOutputs();
    persistPreferences();
  });
}

fullscreenButton.addEventListener('click', async () => {
  const result = await fullscreen.toggle();
  if (result.error) preferencesStatus.textContent = result.error;
});

toggleButton.addEventListener('click', () => reading.toggle());
restartButton.addEventListener('click', () => reading.reset());
window.addEventListener('resize', () => reading.refreshLayout());

captureButton.addEventListener('click', async () => {
  const { canStart, canStop } = captureSession.getSnapshot();
  if (canStart) {
    importScript.invalidate();
    library?.editorChanged();
  }
  const result = canStop ? await captureSession.stop() : await captureSession.start();
  if (result && !result.ok && result.error) {
    captureStatus.textContent = result.error;
  }
});

window.addEventListener('pagehide', () => {
  captureSession.handlePageHide();
});

window.addEventListener('pageshow', () => {
  captureSession.handlePageShow();
});

editor.addEventListener('input', () => updateReader());
format.addEventListener('change', () => updateReader());

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file) return;

  fileInput.value = '';
  error.textContent = '';
  fileInput.removeAttribute('aria-invalid');
  const result = await importScript(file);
  if (!result) return;

  if (result.error) {
    error.textContent = result.error;
    fileInput.setAttribute('aria-invalid', 'true');
    return;
  }

  editor.value = result.text;
  format.value = result.format;
  updateReader(result.text);
});

updateReader();
updateReaderControls();
updateCaptureUI(captureSession.getSnapshot());

if (__SCRIPT_LIBRARY_CONFIG__) {
  const message = document.querySelector('#library-message');
  message.textContent = 'Cargando biblioteca…';
  import('./script-library-ui.js').then(({ mountScriptLibrary }) => {
    library = mountScriptLibrary({
      config: __SCRIPT_LIBRARY_CONFIG__,
      readEditor: () => ({ body: editor.value, format: format.value }),
      writeEditor({ body, format: scriptFormat }) {
        importScript.invalidate();
        editor.value = body;
        format.value = scriptFormat;
        updateReader();
      },
      isRecording: () => editor.disabled,
    });
  }).catch(() => {
    message.textContent = 'No se pudo cargar la biblioteca. Recarga la página para reintentar.';
  });
}
