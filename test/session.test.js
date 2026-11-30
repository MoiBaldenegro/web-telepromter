import assert from 'node:assert/strict';
import test from 'node:test';
import { READER_STATES } from '../src/reader.js';
import {
  RECORDING_PHASES,
  createRecordingSession,
  formatDuration,
} from '../src/session.js';

function createClock() {
  let time = 0;
  let nextId = 1;
  const pending = new Map();

  return {
    now: () => time,
    schedule(callback, delay) {
      const id = nextId++;
      pending.set(id, { callback, delay });
      return id;
    },
    cancel(id) {
      pending.delete(id);
    },
    advance(ms) {
      time += ms;
    },
    pendingCount: () => pending.size,
    runNext() {
      const entry = pending.entries().next();
      if (entry.done) return false;
      const [id, job] = entry.value;
      pending.delete(id);
      job.callback();
      return true;
    },
  };
}

function createFakeReader({ state = READER_STATES.READY, position = 0 } = {}) {
  return {
    state,
    position,
    calls: [],
    getState() {
      return this.state;
    },
    getPosition() {
      return this.position;
    },
    play() {
      this.calls.push('play');
      if (this.state === READER_STATES.READY || this.state === READER_STATES.PAUSED) {
        this.state = READER_STATES.RUNNING;
        return true;
      }
      return false;
    },
    pause() {
      this.calls.push('pause');
      if (this.state === READER_STATES.RUNNING) {
        this.state = READER_STATES.PAUSED;
        return true;
      }
      return false;
    },
    finish() {
      this.state = READER_STATES.FINISHED;
    },
  };
}

function createFakeCapture(overrides = {}) {
  const base = {
    state: RECORDING_PHASES.IDLE,
    error: null,
    take: null,
    startCalls: 0,
    stopCalls: 0,
    pageHideCalls: 0,
    pageShowCalls: 0,
    onChange: null,
    notify() {
      if (typeof this.onChange === 'function') {
        this.onChange({ state: this.state, error: this.error, take: this.take });
      }
    },
    getState() {
      return this.state;
    },
    getSnapshot() {
      return { state: this.state, error: this.error, take: this.take };
    },
    getTake() {
      return this.take;
    },
    async start() {
      this.startCalls += 1;
      this.state = RECORDING_PHASES.RECORDING;
      this.notify();
      return { ok: true, code: null, error: null };
    },
    async stop() {
      this.stopCalls += 1;
      this.state = RECORDING_PHASES.READY;
      this.notify();
      return { ok: true, code: null, error: null, take: this.take };
    },
    handlePageHide() {
      this.pageHideCalls += 1;
      this.state = RECORDING_PHASES.IDLE;
      return true;
    },
    handlePageShow() {
      this.pageShowCalls += 1;
      this.state = this.take ? RECORDING_PHASES.READY : RECORDING_PHASES.IDLE;
      this.notify();
      return Boolean(this.take);
    },
  };

  return Object.assign(base, overrides);
}

function createHarness({ reader: readerOptions, capture: captureOverrides, hasScript } = {}) {
  const clock = createClock();
  const reader = createFakeReader(readerOptions);
  const capture = createFakeCapture(captureOverrides);
  const events = [];
  const session = createRecordingSession({
    capture,
    reader,
    now: () => clock.now(),
    schedule: (callback, delay) => clock.schedule(callback, delay),
    cancel: (id) => clock.cancel(id),
    tickMs: 1000,
    hasScript,
    onChange: (snapshot) => events.push(snapshot),
  });
  capture.onChange = (snapshot) => session.handleCaptureChange(snapshot);
  return { clock, reader, capture, session, events };
}

test('formatea la duración de la toma', () => {
  assert.equal(formatDuration(0), '00:00');
  assert.equal(formatDuration(65_000), '01:05');
  assert.equal(formatDuration(300_000), '05:00');
  assert.equal(formatDuration(-1), '00:00');
  assert.equal(formatDuration(Number.NaN), '00:00');
});

test('inicia el avance desde la posición actual y detiene el lector al detener la toma', async () => {
  const { session, reader, clock } = createHarness({
    reader: { state: READER_STATES.PAUSED, position: 250 },
  });

  const started = await session.start();
  assert.equal(started.ok, true);
  assert.equal(session.getPhase(), RECORDING_PHASES.RECORDING);
  assert.equal(reader.state, READER_STATES.RUNNING);
  assert.ok(reader.calls.includes('play'));

  clock.advance(2000);
  assert.equal(session.getSnapshot().elapsedMs, 2000);
  assert.equal(session.getSnapshot().duration, '00:02');

  const stopped = await session.stop();
  assert.equal(stopped.ok, true);
  assert.equal(reader.state, READER_STATES.PAUSED);
  assert.ok(reader.calls.includes('pause'));
  assert.equal(session.getPhase(), RECORDING_PHASES.READY);
  assert.equal(session.getSnapshot().elapsedMs, 2000);
});

test('la toma sigue aunque el guion termine o se pause durante la grabación', async () => {
  const { session, reader, clock } = createHarness();

  await session.start();
  reader.finish();
  clock.advance(120_000);
  assert.equal(session.getSnapshot().elapsedMs, 120_000);
  assert.equal(session.getSnapshot().recording, true);

  reader.state = READER_STATES.PAUSED;
  clock.advance(180_000);
  assert.equal(session.getSnapshot().elapsedMs, 300_000);
  assert.equal(session.getPhase(), RECORDING_PHASES.RECORDING);

  const stopped = await session.stop();
  assert.equal(stopped.ok, true);
  assert.equal(session.getSnapshot().elapsedMs, 300_000);
});

test('permite descargar y repetir con el mismo guion y ajustes', async () => {
  let takeNumber = 0;
  const captureOverrides = {
    stop() {
      takeNumber += 1;
      this.state = RECORDING_PHASES.READY;
      this.take = { url: 'blob:' + takeNumber, filename: 'toma-' + takeNumber + '.webm' };
      this.notify();
      return Promise.resolve({ ok: true, take: this.take });
    },
  };
  const { session, reader } = createHarness({ capture: captureOverrides });

  await session.start();
  const first = await session.stop();
  assert.equal(first.ok, true);
  assert.equal(session.getPhase(), RECORDING_PHASES.READY);
  assert.equal(session.getSnapshot().take.url, 'blob:1');
  assert.equal(reader.state, READER_STATES.PAUSED);

  await session.start();
  assert.equal(reader.state, READER_STATES.RUNNING);
  const second = await session.stop();
  assert.equal(second.ok, true);
  assert.equal(session.getSnapshot().take.url, 'blob:2');
  assert.equal(session.getSnapshot().take.filename, 'toma-2.webm');
});

test('un error al iniciar conserva el estado del lector y permite reintentar', async () => {
  let shouldFail = true;
  const captureOverrides = {
    start() {
      this.startCalls += 1;
      if (shouldFail) {
        this.state = RECORDING_PHASES.ERROR;
        this.error = 'Revisa los permisos de cámara y micrófono del sitio.';
        this.notify();
        return Promise.resolve({ ok: false, code: 'PERMISSION', error: this.error });
      }
      this.state = RECORDING_PHASES.RECORDING;
      this.notify();
      return Promise.resolve({ ok: true, code: null, error: null });
    },
  };
  const { session, reader, capture } = createHarness({
    reader: { state: READER_STATES.RUNNING },
    capture: captureOverrides,
  });

  const failed = await session.start();
  assert.equal(failed.ok, false);
  assert.equal(session.getPhase(), RECORDING_PHASES.ERROR);
  assert.equal(reader.state, READER_STATES.RUNNING);
  assert.equal(reader.calls.includes('pause'), false);
  assert.equal(session.getSnapshot().canStart, true);
  assert.match(session.getSnapshot().message, /permisos/i);

  shouldFail = false;
  const retried = await session.start();
  assert.equal(retried.ok, true);
  assert.equal(capture.startCalls, 2);
  assert.equal(session.getPhase(), RECORDING_PHASES.RECORDING);
});

test('un error al iniciar con la lectura pausada la deja pausada', async () => {
  const captureOverrides = {
    start() {
      this.state = RECORDING_PHASES.ERROR;
      this.error = 'Conecta o habilita la cámara y el micrófono.';
      this.notify();
      return Promise.resolve({ ok: false, code: 'MISSING', error: this.error });
    },
  };
  const { session, reader } = createHarness({
    reader: { state: READER_STATES.PAUSED, position: 120 },
    capture: captureOverrides,
  });

  await session.start();
  assert.equal(session.getPhase(), RECORDING_PHASES.ERROR);
  assert.equal(reader.state, READER_STATES.PAUSED);
  assert.equal(reader.calls.includes('play'), false);
  assert.equal(reader.calls.includes('pause'), false);
});

test('una solicitud pendiente mantiene la lectura operativa', async () => {
  let resolveStart;
  const captureOverrides = {
    start() {
      this.startCalls += 1;
      this.state = RECORDING_PHASES.REQUESTING;
      this.notify();
      return new Promise((resolve) => {
        resolveStart = resolve;
      });
    },
  };
  const { session, reader, capture } = createHarness({
    reader: { state: READER_STATES.READY },
    capture: captureOverrides,
  });

  const pending = session.start();
  assert.equal(session.getPhase(), RECORDING_PHASES.REQUESTING);
  assert.equal(session.getSnapshot().canStop, false);
  assert.equal(reader.play(), true);
  assert.equal(reader.state, READER_STATES.RUNNING);

  capture.state = RECORDING_PHASES.RECORDING;
  capture.notify();
  resolveStart({ ok: true, code: null, error: null });

  const result = await pending;
  assert.equal(result.ok, true);
  assert.equal(session.getPhase(), RECORDING_PHASES.RECORDING);
});

test('ignora resultados y eventos tardíos después de abandonar la página', async () => {
  let resolveStart;
  const captureOverrides = {
    start() {
      this.startCalls += 1;
      this.state = RECORDING_PHASES.REQUESTING;
      this.notify();
      return new Promise((resolve) => {
        resolveStart = resolve;
      });
    },
  };
  const { session, reader, capture } = createHarness({
    reader: { state: READER_STATES.RUNNING },
    capture: captureOverrides,
  });

  const pending = session.start();
  assert.equal(session.getPhase(), RECORDING_PHASES.REQUESTING);

  session.handlePageHide();
  assert.equal(session.getPhase(), RECORDING_PHASES.IDLE);
  assert.equal(reader.state, READER_STATES.PAUSED);
  assert.equal(capture.pageHideCalls, 1);

  capture.state = RECORDING_PHASES.RECORDING;
  capture.notify();
  resolveStart({ ok: true, code: null, error: null });

  const result = await pending;
  assert.equal(result.ok, false);
  assert.equal(result.code, 'CANCELLED');
  assert.equal(session.getPhase(), RECORDING_PHASES.IDLE);
  assert.equal(session.getSnapshot().recording, false);
  assert.equal(reader.state, READER_STATES.PAUSED);
});

test('un fallo al detener conserva la toma anterior y permite reintentar', async () => {
  const previous = { url: 'blob:previa', filename: 'toma-previa.webm' };
  let shouldFail = true;
  const captureOverrides = {
    start() {
      this.startCalls += 1;
      this.state = RECORDING_PHASES.RECORDING;
      this.notify();
      return Promise.resolve({ ok: true, code: null, error: null });
    },
    stop() {
      this.stopCalls += 1;
      if (shouldFail) {
        this.state = RECORDING_PHASES.ERROR;
        this.error = 'La toma quedó vacía.';
        this.notify();
        return Promise.resolve({ ok: false, code: 'EMPTY', error: this.error });
      }
      this.state = RECORDING_PHASES.READY;
      this.take = { url: 'blob:nueva', filename: 'toma-nueva.webm' };
      this.notify();
      return Promise.resolve({ ok: true, take: this.take });
    },
  };
  const { session, reader, capture } = createHarness({ capture: captureOverrides });
  capture.take = previous;

  await session.start();
  const failed = await session.stop();
  assert.equal(failed.ok, false);
  assert.equal(session.getPhase(), RECORDING_PHASES.ERROR);
  assert.equal(session.getSnapshot().take, previous);
  assert.equal(reader.state, READER_STATES.PAUSED);
  assert.equal(session.getSnapshot().canStart, true);

  shouldFail = false;
  await session.start();
  const retried = await session.stop();
  assert.equal(retried.ok, true);
  assert.equal(session.getPhase(), RECORDING_PHASES.READY);
  assert.equal(session.getSnapshot().take.url, 'blob:nueva');
});

test('no inicia sin guion y mantiene el lector intacto', async () => {
  const { session, reader, capture } = createHarness({ hasScript: () => false });

  assert.equal(session.getSnapshot().canStart, false);
  const result = await session.start();
  assert.equal(result.ok, false);
  assert.equal(result.code, 'NO_SCRIPT');
  assert.equal(capture.startCalls, 0);
  assert.equal(reader.calls.length, 0);
});

test('emite el reloj durante la grabación y deja de emitir al detener', async () => {
  const { session, clock, events } = createHarness();

  await session.start();
  const before = events.length;
  clock.advance(1000);
  assert.equal(clock.runNext(), true);
  assert.ok(events.length > before);
  assert.equal(events.at(-1).duration, '00:01');

  await session.stop();
  const after = events.length;
  assert.equal(clock.runNext(), false);
  assert.equal(events.length, after);
});

test('al volver de la caché restaura la toma descargable', () => {
  const take = { url: 'blob:1', filename: 'toma.webm' };
  const { session, capture } = createHarness();
  capture.take = take;

  session.handlePageHide();
  assert.equal(session.getPhase(), RECORDING_PHASES.IDLE);

  session.handlePageShow();
  assert.equal(session.getPhase(), RECORDING_PHASES.READY);
  assert.equal(session.getSnapshot().take, take);
  assert.equal(capture.pageShowCalls, 1);
});
