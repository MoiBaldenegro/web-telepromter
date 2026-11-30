export const DEVICE_ERROR_CODES = Object.freeze({
  INSECURE: 'INSECURE',
  UNSUPPORTED: 'UNSUPPORTED',
  PENDING: 'PENDING',
  PERMISSION: 'PERMISSION',
  MISSING: 'MISSING',
  BUSY: 'BUSY',
  CANCELLED: 'CANCELLED',
  UNKNOWN: 'UNKNOWN',
});

export const DEVICE_ERROR_MESSAGES = Object.freeze({
  INSECURE: 'La cámara y el micrófono requieren una conexión segura (HTTPS) o localhost.',
  UNSUPPORTED: 'Este navegador no puede acceder a la cámara y al micrófono.',
  PENDING: 'Ya hay una solicitud de cámara y micrófono en curso.',
  PERMISSION:
    'Revisa los permisos de cámara y micrófono del sitio y de Windows, y vuelve a intentarlo.',
  MISSING: 'Conecta o habilita la cámara y el micrófono, y vuelve a intentarlo.',
  BUSY: 'Otra aplicación podría estar usando la cámara o el micrófono. Ciérrala y vuelve a intentarlo.',
  CANCELLED: 'La solicitud de cámara y micrófono se canceló.',
  UNKNOWN: 'No se pudo acceder a la cámara y al micrófono. Vuelve a intentarlo.',
});

function failure(code) {
  return { ok: false, code, error: DEVICE_ERROR_MESSAGES[code], stream: null };
}

function isLiveTrack(track) {
  return Boolean(track) && track.readyState === 'live';
}

function tracksAreComplete(stream) {
  if (
    !stream ||
    typeof stream.getAudioTracks !== 'function' ||
    typeof stream.getVideoTracks !== 'function'
  ) {
    return false;
  }

  const audio = stream.getAudioTracks();
  const video = stream.getVideoTracks();
  if (!Array.isArray(audio) || !Array.isArray(video)) return false;
  if (audio.length === 0 || video.length === 0) return false;

  return audio.every(isLiveTrack) && video.every(isLiveTrack);
}

function stopStream(stream) {
  if (!stream || typeof stream.getTracks !== 'function') return;

  let tracks;
  try {
    tracks = stream.getTracks() ?? [];
  } catch {
    return;
  }

  for (const track of tracks) {
    try {
      track.stop();
    } catch {
      // Una pista que ya no puede detenerse no impide liberar las demás.
    }
  }
}

function classifyError(error) {
  const name = error && typeof error === 'object' ? error.name : undefined;

  if (name === 'NotAllowedError' || name === 'SecurityError') return failure('PERMISSION');
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return failure('MISSING');
  if (name === 'NotReadableError' || name === 'AbortError') return failure('BUSY');
  return failure('UNKNOWN');
}

export function createDeviceAdapter(options = {}) {
  const getNavigator = () => options.navigator ?? globalThis.navigator;
  const getMediaRecorder = () => options.MediaRecorder ?? globalThis.MediaRecorder;
  const getSecureContext = () =>
    options.isSecureContext !== undefined ? options.isSecureContext : globalThis.isSecureContext;

  let attempt = null;
  let activeStream = null;

  function environmentFailure() {
    if (getSecureContext() === false) return failure('INSECURE');

    const mediaDevices = getNavigator()?.mediaDevices;
    if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') {
      return failure('UNSUPPORTED');
    }

    if (typeof getMediaRecorder() !== 'function') return failure('UNSUPPORTED');
    return null;
  }

  function isActive() {
    return activeStream !== null;
  }

  function getStream() {
    return activeStream;
  }

  async function acquire() {
    if (attempt !== null) return failure('PENDING');

    const environment = environmentFailure();
    if (environment) return environment;

    const token = { stream: null };
    attempt = token;

    let pending;
    try {
      pending = getNavigator().mediaDevices.getUserMedia({ video: true, audio: true });
    } catch (error) {
      attempt = null;
      return classifyError(error);
    }

    let stream;
    try {
      stream = await pending;
    } catch (error) {
      if (attempt !== token) return failure('CANCELLED');
      attempt = null;
      return classifyError(error);
    }

    if (attempt !== token) {
      stopStream(stream);
      return failure('CANCELLED');
    }

    if (!tracksAreComplete(stream)) {
      stopStream(stream);
      attempt = null;
      return failure('MISSING');
    }

    token.stream = stream;
    activeStream = stream;
    return { ok: true, code: null, error: null, stream };
  }

  function release() {
    const token = attempt;
    if (token === null) return false;

    attempt = null;
    activeStream = null;

    if (token.stream) {
      stopStream(token.stream);
      token.stream = null;
      return true;
    }

    return false;
  }

  return {
    acquire,
    release,
    isActive,
    getStream,
  };
}
