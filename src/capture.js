export const CAPTURE_STATES = Object.freeze({
  IDLE: 'idle',
  REQUESTING: 'requesting',
  RECORDING: 'recording',
  FINISHING: 'finishing',
  READY: 'ready',
  ERROR: 'error',
});

export const RECORDER_MIME_CANDIDATES = Object.freeze([
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4',
]);

export const DEFAULT_FINISH_TIMEOUT_MS = 5000;

export const CAPTURE_ERROR_CODES = Object.freeze({
  FORMAT: 'FORMAT',
  EMPTY: 'EMPTY',
  RECORDER: 'RECORDER',
  DISCONNECTED: 'DISCONNECTED',
  TIMEOUT: 'TIMEOUT',
  BUSY: 'BUSY',
  UNSUPPORTED: 'UNSUPPORTED',
  CANCELLED: 'CANCELLED',
  NOT_RECORDING: 'NOT_RECORDING',
});

export const CAPTURE_ERROR_MESSAGES = Object.freeze({
  FORMAT:
    'No se pudo iniciar la grabación con los formatos disponibles en este navegador.',
  EMPTY: 'La toma quedó vacía. Vuelve a intentarlo.',
  RECORDER:
    'La grabación se interrumpió por un error del grabador. Vuelve a intentarlo.',
  DISCONNECTED:
    'La cámara o el micrófono se desconectaron durante la toma. Vuelve a intentarlo.',
  TIMEOUT: 'La grabación no terminó a tiempo. Vuelve a intentarlo.',
  BUSY: 'Ya hay una grabación en curso.',
  UNSUPPORTED: 'Este navegador no puede grabar con cámara y micrófono.',
  CANCELLED: 'La grabación se canceló.',
  NOT_RECORDING: 'No hay una grabación activa que detener.',
});

export function negotiateMimeTypes(MediaRecorderCtor) {
  const isSupported =
    MediaRecorderCtor && typeof MediaRecorderCtor.isTypeSupported === 'function'
      ? (type) => {
          try {
            return Boolean(MediaRecorderCtor.isTypeSupported(type));
          } catch {
            return false;
          }
        }
      : () => true;

  const candidates = RECORDER_MIME_CANDIDATES.filter((type) => isSupported(type));
  candidates.push(null);
  return candidates;
}

export function effectiveMimeType(chunks, recorderMimeType) {
  if (Array.isArray(chunks)) {
    for (let index = chunks.length - 1; index >= 0; index -= 1) {
      const type = chunks[index] && chunks[index].type;
      if (typeof type === 'string' && type.trim()) return type;
    }
  }
  return typeof recorderMimeType === 'string' ? recorderMimeType : '';
}

function totalSize(chunks) {
  let total = 0;
  for (const chunk of chunks) {
    const size = chunk && typeof chunk.size === 'number' ? chunk.size : 0;
    if (size > 0) total += size;
  }
  return total;
}

export function createCaptureController(options = {}) {
  const deviceAdapter = options.deviceAdapter;
  const MediaRecorderCtor = options.MediaRecorder ?? globalThis.MediaRecorder;
  const download = options.download ?? null;
  const scheduleTimeout = options.setTimeout ?? globalThis.setTimeout;
  const cancelTimeout = options.clearTimeout ?? globalThis.clearTimeout;
  const finishTimeoutMs = options.finishTimeoutMs ?? DEFAULT_FINISH_TIMEOUT_MS;
  const timeslice = options.timeslice;
  const onChange = options.onChange ?? (() => {});

  let state = CAPTURE_STATES.IDLE;
  let attempt = null;
  let recorder = null;
  let chunks = [];
  let finishTimer = null;
  let finishDeferred = null;
  let trackCleanup = [];
  let last = { code: null, error: null };
  let destroyed = false;

  function snapshot() {
    return {
      state,
      code: last.code,
      error: last.error,
      take: download ? download.getTake() : null,
    };
  }

  function emit() {
    if (!destroyed) onChange(snapshot());
  }

  function settle(result) {
    if (!finishDeferred) return;
    const resolve = finishDeferred.resolve;
    finishDeferred = null;
    resolve(result);
  }

  function clearFinishTimer() {
    if (finishTimer !== null) {
      cancelTimeout(finishTimer);
      finishTimer = null;
    }
  }

  function detachTracks() {
    for (const entry of trackCleanup) {
      try {
        entry.track.removeEventListener('ended', entry.handler);
      } catch {
        // Una pista ya liberada no impide retirar el resto de listeners.
      }
    }
    trackCleanup = [];
  }

  function releaseDevices() {
    detachTracks();
    if (deviceAdapter && typeof deviceAdapter.release === 'function') {
      try {
        deviceAdapter.release();
      } catch {
        // La limpieza local continúa aunque el adaptador falle.
      }
    }
  }

  function fail(code, token) {
    if (token !== undefined && token !== attempt) return;
    const message = CAPTURE_ERROR_MESSAGES[code] ?? CAPTURE_ERROR_MESSAGES.RECORDER;
    last = { code, error: message };
    clearFinishTimer();
    detachTracks();
    chunks = [];
    recorder = null;
    attempt = null;
    releaseDevices();
    state = CAPTURE_STATES.ERROR;
    emit();
    settle({
      ok: false,
      code,
      error: message,
      take: download ? download.getTake() : null,
    });
  }

  function finalize(token) {
    if (token !== attempt) return;
    clearFinishTimer();

    const recorderMime = recorder ? recorder.mimeType : '';
    const mimeType = effectiveMimeType(chunks, recorderMime);
    const captured = chunks;
    const size = totalSize(captured);

    chunks = [];
    recorder = null;
    attempt = null;
    releaseDevices();

    if (captured.length === 0 || size === 0) {
      last = { code: CAPTURE_ERROR_CODES.EMPTY, error: CAPTURE_ERROR_MESSAGES.EMPTY };
      state = CAPTURE_STATES.ERROR;
      emit();
      settle({
        ok: false,
        code: CAPTURE_ERROR_CODES.EMPTY,
        error: CAPTURE_ERROR_MESSAGES.EMPTY,
        take: download ? download.getTake() : null,
      });
      return;
    }

    let blob;
    try {
      blob = mimeType ? new Blob(captured, { type: mimeType }) : new Blob(captured);
    } catch {
      last = { code: CAPTURE_ERROR_CODES.EMPTY, error: CAPTURE_ERROR_MESSAGES.EMPTY };
      state = CAPTURE_STATES.ERROR;
      emit();
      settle({
        ok: false,
        code: CAPTURE_ERROR_CODES.EMPTY,
        error: CAPTURE_ERROR_MESSAGES.EMPTY,
        take: download ? download.getTake() : null,
      });
      return;
    }

    if (download) {
      const stored = download.setTake({ blob, mimeType });
      if (!stored.ok) {
        last = { code: CAPTURE_ERROR_CODES.EMPTY, error: stored.error };
        state = CAPTURE_STATES.ERROR;
        emit();
        settle({
          ok: false,
          code: CAPTURE_ERROR_CODES.EMPTY,
          error: stored.error,
          take: download.getTake(),
        });
        return;
      }
    }

    last = { code: null, error: null };
    state = CAPTURE_STATES.READY;
    emit();
    settle({
      ok: true,
      code: null,
      error: null,
      blob,
      mimeType,
      take: download ? download.getTake() : null,
    });
  }

  function handleData(event, token) {
    if (token !== attempt) return;
    const data = event ? event.data : null;
    if (!data) return;
    const size = typeof data.size === 'number' ? data.size : 0;
    if (size > 0) chunks.push(data);
  }

  function handleRecorderError(token) {
    fail(CAPTURE_ERROR_CODES.RECORDER, token);
  }

  function handleRecorderStop(token) {
    finalize(token);
  }

  function watchTracks(stream, token) {
    let tracks = [];
    try {
      tracks = stream && typeof stream.getTracks === 'function' ? stream.getTracks() : [];
    } catch {
      tracks = [];
    }

    for (const track of tracks) {
      if (!track || typeof track.addEventListener !== 'function') continue;
      const handler = () => {
        if (token !== attempt) return;
        fail(CAPTURE_ERROR_CODES.DISCONNECTED, token);
      };
      track.addEventListener('ended', handler);
      trackCleanup.push({ track, handler });
    }
  }

  function startRecorder(stream, token) {
    const candidates = negotiateMimeTypes(MediaRecorderCtor);

    for (const mimeType of candidates) {
      let candidate;
      try {
        candidate = mimeType
          ? new MediaRecorderCtor(stream, { mimeType })
          : new MediaRecorderCtor(stream);
      } catch {
        continue;
      }

      const onData = (event) => handleData(event, token);
      const onError = () => handleRecorderError(token);
      const onStop = () => handleRecorderStop(token);

      try {
        candidate.addEventListener('dataavailable', onData);
        candidate.addEventListener('error', onError);
        candidate.addEventListener('stop', onStop);
        if (timeslice === undefined) candidate.start();
        else candidate.start(timeslice);
      } catch {
        try {
          candidate.removeEventListener('dataavailable', onData);
          candidate.removeEventListener('error', onError);
          candidate.removeEventListener('stop', onStop);
        } catch {
          // El candidato rechazado se descarta aunque no permita retirar listeners.
        }
        continue;
      }

      return candidate;
    }

    return null;
  }

  async function start() {
    if (destroyed) {
      return {
        ok: false,
        code: CAPTURE_ERROR_CODES.CANCELLED,
        error: CAPTURE_ERROR_MESSAGES.CANCELLED,
      };
    }

    if (
      state === CAPTURE_STATES.REQUESTING ||
      state === CAPTURE_STATES.RECORDING ||
      state === CAPTURE_STATES.FINISHING
    ) {
      return {
        ok: false,
        code: CAPTURE_ERROR_CODES.BUSY,
        error: CAPTURE_ERROR_MESSAGES.BUSY,
      };
    }

    if (!deviceAdapter || typeof deviceAdapter.acquire !== 'function') {
      return {
        ok: false,
        code: CAPTURE_ERROR_CODES.UNSUPPORTED,
        error: CAPTURE_ERROR_MESSAGES.UNSUPPORTED,
      };
    }

    const token = {};
    attempt = token;
    chunks = [];
    last = { code: null, error: null };
    state = CAPTURE_STATES.REQUESTING;
    emit();

    let acquired;
    try {
      acquired = await deviceAdapter.acquire();
    } catch {
      acquired = {
        ok: false,
        code: CAPTURE_ERROR_CODES.UNSUPPORTED,
        error: CAPTURE_ERROR_MESSAGES.UNSUPPORTED,
        stream: null,
      };
    }

    if (token !== attempt) {
      return {
        ok: false,
        code: CAPTURE_ERROR_CODES.CANCELLED,
        error: CAPTURE_ERROR_MESSAGES.CANCELLED,
      };
    }

    if (!acquired || !acquired.ok) {
      attempt = null;
      last = {
        code: acquired && acquired.code ? acquired.code : CAPTURE_ERROR_CODES.UNSUPPORTED,
        error:
          acquired && acquired.error
            ? acquired.error
            : CAPTURE_ERROR_MESSAGES.UNSUPPORTED,
      };
      state = CAPTURE_STATES.ERROR;
      emit();
      return { ok: false, code: last.code, error: last.error };
    }

    watchTracks(acquired.stream, token);

    const candidate = startRecorder(acquired.stream, token);
    if (!candidate) {
      fail(CAPTURE_ERROR_CODES.FORMAT, token);
      return {
        ok: false,
        code: CAPTURE_ERROR_CODES.FORMAT,
        error: CAPTURE_ERROR_MESSAGES.FORMAT,
      };
    }

    recorder = candidate;
    state = CAPTURE_STATES.RECORDING;
    emit();
    return { ok: true, code: null, error: null };
  }

  function stop() {
    if (state !== CAPTURE_STATES.RECORDING) {
      return Promise.resolve({
        ok: false,
        code: CAPTURE_ERROR_CODES.NOT_RECORDING,
        error: CAPTURE_ERROR_MESSAGES.NOT_RECORDING,
      });
    }

    const token = attempt;
    state = CAPTURE_STATES.FINISHING;
    emit();

    const promise = new Promise((resolve) => {
      finishDeferred = { resolve };
    });

    finishTimer = scheduleTimeout(() => {
      finishTimer = null;
      if (token === attempt) fail(CAPTURE_ERROR_CODES.TIMEOUT, token);
    }, finishTimeoutMs);

    try {
      recorder.stop();
    } catch {
      fail(CAPTURE_ERROR_CODES.RECORDER, token);
    }

    return promise;
  }

  function handlePageHide() {
    if (destroyed) return false;
    const hadAttempt = attempt !== null;
    attempt = null;
    clearFinishTimer();
    detachTracks();
    chunks = [];
    recorder = null;
    if (deviceAdapter && typeof deviceAdapter.release === 'function') {
      try {
        deviceAdapter.release();
      } catch {
        // La página se abandona aunque el adaptador falle.
      }
    }
    if (download) download.suspend();
    last = { code: null, error: null };
    state = CAPTURE_STATES.IDLE;
    emit();
    settle({
      ok: false,
      code: CAPTURE_ERROR_CODES.CANCELLED,
      error: CAPTURE_ERROR_MESSAGES.CANCELLED,
      take: download ? download.getTake() : null,
    });
    return hadAttempt;
  }

  function handlePageShow() {
    if (destroyed) return false;
    if (download) download.restore();
    const hasTake = Boolean(download && download.getTake());
    last = { code: null, error: null };
    state = hasTake ? CAPTURE_STATES.READY : CAPTURE_STATES.IDLE;
    emit();
    return hasTake;
  }

  function destroy() {
    if (destroyed) return;
    handlePageHide();
    destroyed = true;
  }

  return {
    start,
    stop,
    handlePageHide,
    handlePageShow,
    destroy,
    getState: () => state,
    getSnapshot: snapshot,
    getTake: () => (download ? download.getTake() : null),
  };
}
