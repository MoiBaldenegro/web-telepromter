import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_STORAGE_KEY,
  applyPreferences,
  createFullscreenController,
  normalizePreferences,
  readPreferences,
  writePreferences,
} from '../src/preferences.js';

function storageWith(value) {
  return {
    getItem: (key) => (key === PREFERENCES_STORAGE_KEY ? value : null),
    setItem() {},
  };
}

function fakeTarget() {
  return {
    style: {
      values: {},
      setProperty(name, value) {
        this.values[name] = value;
      },
    },
    dataset: {},
  };
}

function fakeDocument() {
  const listeners = new Map();
  const document = {
    fullscreenElement: null,
    addEventListener(type, listener) {
      listeners.set(type, listener);
    },
    removeEventListener(type, listener) {
      if (listeners.get(type) === listener) listeners.delete(type);
    },
    async exitFullscreen() {
      document.fullscreenElement = null;
      document.dispatch('fullscreenchange');
    },
    dispatch(type) {
      listeners.get(type)?.();
    },
    listenerCount(type) {
      return listeners.has(type) ? 1 : 0;
    },
  };
  return document;
}

test('usa los valores predeterminados cuando no hay preferencias guardadas', () => {
  const result = readPreferences(storageWith(null));
  assert.deepEqual(result.preferences, DEFAULT_PREFERENCES);
  assert.equal(result.error, null);
});

test('recupera cada campo válido y reemplaza los faltantes o inválidos por su predeterminado', () => {
  const stored = JSON.stringify({
    speed: 'rápido',
    fontSize: 2.5,
    lineHeight: 99,
    width: 60,
    theme: 'neon',
    mirrored: true,
    fullscreen: 'sí',
  });
  const { preferences, error } = readPreferences(storageWith(stored));
  assert.equal(error, null);
  assert.equal(preferences.speed, DEFAULT_PREFERENCES.speed);
  assert.equal(preferences.fontSize, 2.5);
  assert.equal(preferences.lineHeight, DEFAULT_PREFERENCES.lineHeight);
  assert.equal(preferences.width, 60);
  assert.equal(preferences.theme, DEFAULT_PREFERENCES.theme);
  assert.equal(preferences.mirrored, true);
  assert.equal(preferences.fullscreen, DEFAULT_PREFERENCES.fullscreen);
});

test('trata un JSON corrupto como preferencias faltantes', () => {
  const { preferences, error } = readPreferences(storageWith('{no es json'));
  assert.deepEqual(preferences, DEFAULT_PREFERENCES);
  assert.equal(error, null);
});

test('sigue con valores predeterminados e informa cuando leer el almacenamiento falla', () => {
  const storage = {
    getItem() {
      throw new Error('bloqueado');
    },
  };
  const { preferences, error } = readPreferences(storage);
  assert.deepEqual(preferences, DEFAULT_PREFERENCES);
  assert.match(error, /No se pudieron leer/);

  const withoutStorage = readPreferences(null);
  assert.deepEqual(withoutStorage.preferences, DEFAULT_PREFERENCES);
  assert.match(withoutStorage.error, /No se pudieron leer/);
});

test('guarda solo valores válidos y normaliza antes de escribir', () => {
  let written = null;
  const storage = {
    getItem: () => null,
    setItem(key, value) {
      assert.equal(key, PREFERENCES_STORAGE_KEY);
      written = value;
    },
  };
  const result = writePreferences(storage, {
    ...DEFAULT_PREFERENCES,
    speed: 120,
    fontSize: 999,
  });
  assert.equal(result.ok, true);
  assert.equal(result.error, null);
  assert.equal(JSON.parse(written).speed, 120);
  assert.equal(JSON.parse(written).fontSize, DEFAULT_PREFERENCES.fontSize);
});

test('informa que los cambios son solo de la sesión cuando guardar falla', () => {
  const storage = {
    getItem: () => null,
    setItem() {
      throw new DOMException('Lleno', 'QuotaExceededError');
    },
  };
  const result = writePreferences(storage, DEFAULT_PREFERENCES);
  assert.equal(result.ok, false);
  assert.match(result.error, /solo a esta sesión/);
});

test('normaliza objetos ausentes o con tipo incorrecto', () => {
  assert.deepEqual(normalizePreferences(null), DEFAULT_PREFERENCES);
  assert.deepEqual(normalizePreferences('texto'), DEFAULT_PREFERENCES);
  assert.deepEqual(normalizePreferences([]), DEFAULT_PREFERENCES);
});

test('aplica tamaño, interlineado, ancho, fondo y espejo como variables y atributos', () => {
  const target = fakeTarget();
  const applied = applyPreferences(target, {
    ...DEFAULT_PREFERENCES,
    fontSize: 2,
    lineHeight: 1.8,
    width: 70,
    theme: 'light',
    mirrored: true,
  });
  assert.equal(target.style.values['--reader-font-size'], '2rem');
  assert.equal(target.style.values['--reader-line-height'], '1.8');
  assert.equal(target.style.values['--reader-width'], '70%');
  assert.equal(target.dataset.theme, 'light');
  assert.equal(target.dataset.mirrored, 'true');
  assert.equal(applied.fontSize, 2);
});

test('sincroniza el control con la entrada, la salida y el cambio de estado', async () => {
  const document = fakeDocument();
  const element = {
    async requestFullscreen() {
      document.fullscreenElement = element;
      document.dispatch('fullscreenchange');
    },
  };
  const changes = [];
  const controller = createFullscreenController({
    document,
    element,
    onChange: (active) => changes.push(active),
  });

  assert.equal(controller.isActive(), false);
  assert.deepEqual(changes, []);

  const entered = await controller.toggle();
  assert.equal(entered.ok, true);
  assert.equal(controller.isActive(), true);
  assert.deepEqual(changes, [true]);

  const exited = await controller.toggle();
  assert.equal(exited.ok, true);
  assert.equal(controller.isActive(), false);
  assert.deepEqual(changes, [true, false]);

  document.fullscreenElement = element;
  document.dispatch('fullscreenchange');
  assert.deepEqual(changes, [true, false, true]);

  document.fullscreenElement = null;
  document.dispatch('fullscreenchange');
  assert.deepEqual(changes, [true, false, true, false]);

  controller.destroy();
  assert.equal(document.listenerCount('fullscreenchange'), 0);
});

test('no entra en pantalla completa al cargar y avisa cuando no es compatible', async () => {
  const document = fakeDocument();
  const changes = [];
  const unsupported = createFullscreenController({
    document,
    element: {},
    onChange: (active) => changes.push(active),
  });
  assert.equal(unsupported.supported, false);
  assert.deepEqual(changes, []);
  const result = await unsupported.toggle();
  assert.equal(result.ok, false);
  assert.match(result.error, /no está disponible/);

  let requested = false;
  const element = {
    async requestFullscreen() {
      requested = true;
    },
  };
  const supported = createFullscreenController({
    document: fakeDocument(),
    element,
    onChange: () => {},
  });
  assert.equal(supported.supported, true);
  assert.equal(requested, false);
});

test('informa cuando el navegador rechaza la pantalla completa', async () => {
  const document = fakeDocument();
  const element = {
    async requestFullscreen() {
      throw new DOMException('Prueba', 'NotAllowedError');
    },
  };
  const controller = createFullscreenController({ document, element });
  const result = await controller.toggle();
  assert.equal(result.ok, false);
  assert.match(result.error, /No se pudo cambiar/);
});
