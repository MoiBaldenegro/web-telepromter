import { READER_STATES } from './reader.js';

export const RECORDING_PHASES = Object.freeze({
  IDLE: 'idle',
  REQUESTING: 'requesting',
  RECORDING: 'recording',
  FINISHING: 'finishing',
  READY: 'ready',
  ERROR: 'error',
});

export const SESSION_MESSAGES = Object.freeze({
  idle: 'Listo para grabar.',
  requesting: 'Solicitando cámara y micrófono…',
  recording: 'Grabando. El guion puede pausarse o terminar sin detener la toma.',
  finishing: 'Finalizando la toma…',
  ready: 'Toma lista para descargar y reproducir.',
  error: 'No se pudo completar la toma. Vuelve a intentarlo.',
  noScript: 'Escribe o importa un guion antes de grabar.',
  busy: 'Ya hay una grabación en curso.',
  notRecording: 'No hay una grabación activa que detener.',
  cancelled: 'La grabación se canceló.',
});

export const DEFAULT_TICK_MS = 250;

const PHASES = Object.freeze(Object.values(RECORDING_PHASES));
const STARTABLE = new Set([
  RECORDING_PHASES.IDLE,
  RECORDING_PHASES.READY,
  RECORDING_PHASES.ERROR,
]);

function normalizePhase(value) {
  return PHASES.includes(value) ? value : RECORDING_PHASES.IDLE;
}

export function formatDuration(milliseconds) {
  const value = Number.isFinite(milliseconds) ? milliseconds : 0;
  const totalSeconds = Math.max(0, Math.floor(value / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
}

export function createRecordingSession({
  capture,
  reader,
  now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  schedule = (callback, delay) => setTimeout(callback, delay),
  cancel = (id) => clearTimeout(id),
  tickMs = DEFAULT_TICK_MS,
  hasScript = () => true,
  onChange = () => {},
} = {}) {
  if (
    !capture ||
    typeof capture.start !== 'function' ||
    typeof capture.stop !== 'function'
  ) {
    throw new Error('Se requiere un controlador de captura con start y stop.');
  }
  if (
    !reader ||
    typeof reader.getState !== 'function' ||
    typeof reader.play !== 'function' ||
    typeof reader.pause !== 'function'
  ) {
    throw new Error('Se requiere un lector con getState, play y pause.');
  }

  let phase = normalizePhase(typeof capture.getState === 'function' ? capture.getState() : undefined);
  let lastError = null;
  let generation = 0;
  let startedAt = null;
  let stoppedAt = null;
  let tickId = null;
  let destroyed = false;
  let suspended = false;

  function elapsedMs() {
    if (startedAt === null) return 0;
    const end = stoppedAt === null ? now() : stoppedAt;
    return Math.max(0, end - startedAt);
  }

  function getTake() {
    return typeof capture.getTake === 'function' ? capture.getTake() : null;
  }

  function messageFor() {
    if (phase === RECORDING_PHASES.ERROR) return lastError ?? SESSION_MESSAGES.error;
    return SESSION_MESSAGES[phase] ?? SESSION_MESSAGES.idle;
  }

  function snapshot() {
    const available = Boolean(hasScript());
    return {
      phase,
      error: phase === RECORDING_PHASES.ERROR ? lastError : null,
      message: messageFor(),
      elapsedMs: elapsedMs(),
      duration: formatDuration(elapsedMs()),
      take: getTake(),
      canStart: available && STARTABLE.has(phase),
      canStop: phase === RECORDING_PHASES.RECORDING,
      recording: phase === RECORDING_PHASES.RECORDING,
    };
  }

  function emit() {
    if (!destroyed) onChange(snapshot());
  }

  function cancelTick() {
    if (tickId !== null) {
      cancel(tickId);
      tickId = null;
    }
  }

  function scheduleTick() {
    cancelTick();
    if (destroyed || phase !== RECORDING_PHASES.RECORDING) return;
    tickId = schedule(() => {
      tickId = null;
      if (destroyed || phase !== RECORDING_PHASES.RECORDING) return;
      emit();
      scheduleTick();
    }, tickMs);
  }

  function enterRecording() {
    startedAt = now();
    stoppedAt = null;
    scheduleTick();
    const readerState = reader.getState();
    if (readerState === READER_STATES.READY || readerState === READER_STATES.PAUSED) {
      reader.play();
    }
  }

  function freezeClock() {
    if (startedAt !== null && stoppedAt === null) stoppedAt = now();
    cancelTick();
  }

  function applyCaptureSnapshot(value) {
    if (!value || suspended) return;
    const next = normalizePhase(value.state ?? value.phase);
    const previous = phase;
    phase = next;

    if (next === RECORDING_PHASES.ERROR) {
      lastError = value.error ?? lastError ?? SESSION_MESSAGES.error;
    } else if (next === RECORDING_PHASES.READY) {
      lastError = null;
    }

    if (next === RECORDING_PHASES.RECORDING && previous !== RECORDING_PHASES.RECORDING) {
      enterRecording();
    } else if (previous === RECORDING_PHASES.RECORDING && next !== RECORDING_PHASES.RECORDING) {
      freezeClock();
    }

    emit();
  }

  function handleCaptureChange(value) {
    if (destroyed) return;
    applyCaptureSnapshot(value);
  }

  async function start() {
    if (destroyed) {
      return { ok: false, code: 'CANCELLED', error: SESSION_MESSAGES.cancelled };
    }

    if (!hasScript()) {
      return { ok: false, code: 'NO_SCRIPT', error: SESSION_MESSAGES.noScript };
    }

    if (
      phase === RECORDING_PHASES.REQUESTING ||
      phase === RECORDING_PHASES.RECORDING ||
      phase === RECORDING_PHASES.FINISHING
    ) {
      return { ok: false, code: 'BUSY', error: SESSION_MESSAGES.busy };
    }

    const token = ++generation;
    lastError = null;

    let result;
    try {
      result = await capture.start();
    } catch {
      result = { ok: false, code: 'UNKNOWN', error: SESSION_MESSAGES.error };
    }

    if (destroyed || token !== generation) {
      return { ok: false, code: 'CANCELLED', error: SESSION_MESSAGES.cancelled };
    }

    if (result && result.ok) {
      if (phase !== RECORDING_PHASES.RECORDING) {
        phase = RECORDING_PHASES.RECORDING;
        enterRecording();
        emit();
      }
      return result;
    }

    lastError = result && result.error ? result.error : SESSION_MESSAGES.error;
    if (phase !== RECORDING_PHASES.ERROR) {
      phase = RECORDING_PHASES.ERROR;
      freezeClock();
      emit();
    } else {
      emit();
    }

    return result ?? { ok: false, code: 'UNKNOWN', error: lastError };
  }

  async function stop() {
    if (destroyed) {
      return { ok: false, code: 'CANCELLED', error: SESSION_MESSAGES.cancelled };
    }

    if (phase !== RECORDING_PHASES.RECORDING) {
      return { ok: false, code: 'NOT_RECORDING', error: SESSION_MESSAGES.notRecording };
    }

    const token = generation;

    if (reader.getState() === READER_STATES.RUNNING) reader.pause();
    freezeClock();
    phase = RECORDING_PHASES.FINISHING;
    emit();

    let result;
    try {
      result = await capture.stop();
    } catch {
      result = { ok: false, code: 'UNKNOWN', error: SESSION_MESSAGES.error };
    }

    if (destroyed || token !== generation) {
      return { ok: false, code: 'CANCELLED', error: SESSION_MESSAGES.cancelled };
    }

    if (result && result.ok) {
      phase = RECORDING_PHASES.READY;
      lastError = null;
      emit();
      return result;
    }

    lastError = result && result.error ? result.error : SESSION_MESSAGES.error;
    phase = RECORDING_PHASES.ERROR;
    emit();
    return result ?? { ok: false, code: 'UNKNOWN', error: lastError };
  }

  function refresh() {
    if (!destroyed) emit();
  }

  function handlePageHide() {
    if (destroyed) return false;

    generation += 1;
    suspended = true;

    if (reader.getState() === READER_STATES.RUNNING) reader.pause();
    freezeClock();

    let hadAttempt = false;
    if (typeof capture.handlePageHide === 'function') {
      try {
        hadAttempt = Boolean(capture.handlePageHide());
      } catch {
        hadAttempt = false;
      }
    }

    phase = RECORDING_PHASES.IDLE;
    lastError = null;
    emit();
    return hadAttempt;
  }

  function handlePageShow() {
    if (destroyed) return false;

    suspended = false;

    let hasTake = Boolean(getTake());
    if (typeof capture.handlePageShow === 'function') {
      try {
        hasTake = Boolean(capture.handlePageShow());
      } catch {
        hasTake = Boolean(getTake());
      }
    }

    if (!suspended) {
      const next = typeof capture.getState === 'function'
        ? normalizePhase(capture.getState())
        : hasTake
          ? RECORDING_PHASES.READY
          : RECORDING_PHASES.IDLE;
      phase = next;
      if (phase !== RECORDING_PHASES.ERROR) lastError = null;
    }

    emit();
    return hasTake;
  }

  function destroy() {
    if (destroyed) return;
    handlePageHide();
    destroyed = true;
    cancelTick();
  }

  return {
    start,
    stop,
    refresh,
    handleCaptureChange,
    handlePageHide,
    handlePageShow,
    destroy,
    getSnapshot: snapshot,
    getPhase: () => phase,
    getElapsedMs: elapsedMs,
  };
}
