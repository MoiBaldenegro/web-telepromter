export const PREFERENCES_STORAGE_KEY = 'web-teleprompter:preferences:v1';

const PREFERENCE_RULES = Object.freeze({
  speed: Object.freeze({ default: 40, min: 5, max: 300 }),
  fontSize: Object.freeze({ default: 1.375, min: 1, max: 5 }),
  lineHeight: Object.freeze({ default: 1.5, min: 1, max: 3 }),
  width: Object.freeze({ default: 100, min: 40, max: 100 }),
  theme: Object.freeze({ default: 'dark', values: Object.freeze(['dark', 'light']) }),
  mirrored: Object.freeze({ default: false, boolean: true }),
  fullscreen: Object.freeze({ default: false, boolean: true }),
});

export { PREFERENCE_RULES };

export const DEFAULT_PREFERENCES = Object.freeze(
  Object.fromEntries(
    Object.entries(PREFERENCE_RULES).map(([key, rule]) => [key, rule.default]),
  ),
);

export const STORAGE_READ_ERROR =
  'No se pudieron leer las preferencias guardadas; se usan los valores predeterminados.';
export const STORAGE_WRITE_ERROR =
  'No se pudieron guardar las preferencias; los cambios se aplican solo a esta sesión.';
export const FULLSCREEN_UNSUPPORTED_ERROR =
  'La pantalla completa no está disponible en este navegador.';
export const FULLSCREEN_ERROR = 'No se pudo cambiar la pantalla completa.';

function isValidPreference(rule, value) {
  if (rule.boolean) return typeof value === 'boolean';
  if (rule.values) return rule.values.includes(value);
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= rule.min &&
    value <= rule.max
  );
}

export function normalizePreferences(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const preferences = { ...DEFAULT_PREFERENCES };

  for (const [key, rule] of Object.entries(PREFERENCE_RULES)) {
    if (isValidPreference(rule, source[key])) preferences[key] = source[key];
  }

  return preferences;
}

export function readPreferences(storage) {
  if (!storage) {
    return { preferences: { ...DEFAULT_PREFERENCES }, error: STORAGE_READ_ERROR };
  }

  let raw;
  try {
    raw = storage.getItem(PREFERENCES_STORAGE_KEY);
  } catch {
    return { preferences: { ...DEFAULT_PREFERENCES }, error: STORAGE_READ_ERROR };
  }

  if (raw == null) {
    return { preferences: { ...DEFAULT_PREFERENCES }, error: null };
  }

  try {
    return { preferences: normalizePreferences(JSON.parse(raw)), error: null };
  } catch {
    return { preferences: { ...DEFAULT_PREFERENCES }, error: null };
  }
}

export function writePreferences(storage, preferences) {
  try {
    if (!storage || typeof storage.setItem !== 'function') {
      throw new Error('Sin almacenamiento');
    }
    storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(normalizePreferences(preferences)));
    return { ok: true, error: null };
  } catch {
    return { ok: false, error: STORAGE_WRITE_ERROR };
  }
}

export function applyPreferences(target, preferences) {
  const normalized = normalizePreferences(preferences);
  target.style.setProperty('--reader-font-size', normalized.fontSize + 'rem');
  target.style.setProperty('--reader-line-height', String(normalized.lineHeight));
  target.style.setProperty('--reader-width', normalized.width + '%');
  target.dataset.theme = normalized.theme;
  target.dataset.mirrored = String(normalized.mirrored);
  return normalized;
}

export function createFullscreenController({ document, element, onChange = () => {} }) {
  const target = element ?? document?.documentElement ?? null;
  const supported = Boolean(
    document &&
      target &&
      typeof target.requestFullscreen === 'function' &&
      typeof document.exitFullscreen === 'function',
  );
  let lastActive = isActive();

  function isActive() {
    return Boolean(document && target && document.fullscreenElement === target);
  }

  function notify() {
    const active = isActive();
    if (active === lastActive) return;
    lastActive = active;
    onChange(active);
  }

  async function toggle() {
    if (!supported) return { ok: false, error: FULLSCREEN_UNSUPPORTED_ERROR };

    try {
      if (isActive()) await document.exitFullscreen();
      else await target.requestFullscreen();
    } catch {
      notify();
      return { ok: false, error: FULLSCREEN_ERROR };
    }

    notify();
    return { ok: true, error: null };
  }

  if (document && typeof document.addEventListener === 'function') {
    document.addEventListener('fullscreenchange', notify);
  }

  return {
    supported,
    isActive,
    toggle,
    destroy() {
      if (document && typeof document.removeEventListener === 'function') {
        document.removeEventListener('fullscreenchange', notify);
      }
    },
  };
}
