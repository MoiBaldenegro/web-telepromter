import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CAPTURE_ERROR_CODES,
  CAPTURE_STATES,
  RECORDER_MIME_CANDIDATES,
  createCaptureController,
  effectiveMimeType,
  negotiateMimeTypes,
} from '../src/capture.js';
import { createDownloadController } from '../src/download.js';
import { createDeviceAdapter } from '../src/devices.js';

function fakeTrack(kind) {
  const handlers = new Map();
  return {
    kind,
    readyState: 'live',
    stopped: false,
    stop() {
      this.stopped = true;
      this.readyState = 'ended';
    },
    addEventListener(type, handler) {
      if (!handlers.has(type)) handlers.set(type, new Set());
      handlers.get(type).add(handler);
    },
    removeEventListener(type, handler) {
      handlers.get(type)?.delete(handler);
    },
    fire(type) {
      for (const handler of [...(handlers.get(type) ?? [])]) handler();
    },
  };
}

function fakeStream() {
  const tracks = [fakeTrack('audio'), fakeTrack('video')];
  return {
    tracks,
    getAudioTracks: () => tracks.filter((track) => track.kind === 'audio'),
    getVideoTracks: () => tracks.filter((track) => track.kind === 'video'),
    getTracks: () => tracks.slice(),
    allStopped: () => tracks.every((track) => track.stopped),
  };
}

function createRecorderClass(overrides = {}) {
  const behavior = {
    isTypeSupported: () => true,
    autoFinish: true,
    finalContent: 'fragmento-final',
    ...overrides,
  };
  const instances = [];

  class FakeMediaRecorder {
    static instances = instances;

    static isTypeSupported(type) {
      return behavior.isTypeSupported(type);
    }

    constructor(stream, options = {}) {
      this.stream = stream;
      this.options = options;
      this.mimeType = options.mimeType ?? behavior.defaultMimeType ?? 'video/webm';
      this.state = 'inactive';
      this.handlers = new Map();
      instances.push(this);
      if (typeof behavior.onConstruct === 'function') behavior.onConstruct(this, options);
    }

    addEventListener(type, handler) {
      if (!this.handlers.has(type)) this.handlers.set(type, new Set());
      this.handlers.get(type).add(handler);
    }

    removeEventListener(type, handler) {
      this.handlers.get(type)?.delete(handler);
    }

    dispatch(type, event = {}) {
      for (const handler of [...(this.handlers.get(type) ?? [])]) handler(event);
    }

    start(timeslice) {
      this.timeslice = timeslice;
      if (typeof behavior.onStart === 'function') behavior.onStart(this, timeslice);
      this.state = 'recording';
    }

    stop() {
      this.state = 'inactive';
      if (typeof behavior.onStop === 'function') {
        behavior.onStop(this);
        return;
      }
      if (!behavior.autoFinish) return;
      this.emitData(behavior.finalContent, behavior.finalType ?? this.mimeType);
      this.dispatch('stop');
    }

    emitData(content, type) {
      const blob = type ? new Blob([content], { type }) : new Blob([content]);
      this.dispatch('dataavailable', { data: blob });
      return blob;
    }

    emitError() {
      this.dispatch('error', { error: new DOMException('fallo', 'UnknownError') });
    }
  }

  return FakeMediaRecorder;
}

function createFakeUrls() {
  let counter = 0;
  const created = [];
  const revoked = [];
  return {
    createObjectURL(blob) {
      const url = 'blob:toma-' + ++counter;
      created.push({ url, blob });
      return url;
    },
    revokeObjectURL(url) {
      revoked.push(url);
    },
    created,
    revoked,
  };
}

function createTimers() {
  let nextId = 0;
  const pending = new Map();
  return {
    setTimeout(callback, delay) {
      const id = ++nextId;
      pending.set(id, { callback, delay });
      return id;
    },
    clearTimeout(id) {
      pending.delete(id);
    },
    run(delay) {
      for (const [id, job] of [...pending.entries()]) {
        if (job.delay <= delay) {
          pending.delete(id);
          job.callback();
        }
      }
    },
    count: () => pending.size,
  };
}

function createHarness({ streams, Recorder, finishTimeoutMs = 1000, timers } = {}) {
  const queue = streams.slice();
  const adapter = createDeviceAdapter({
    navigator: {
      mediaDevices: {
        getUserMedia: async () => queue.shift(),
      },
    },
    MediaRecorder: Recorder,
    isSecureContext: true,
  });
  const urls = createFakeUrls();
  const download = createDownloadController({
    createObjectURL: urls.createObjectURL,
    revokeObjectURL: urls.revokeObjectURL,
    now: () => new Date(2026, 10, 30, 17, 5, 9),
  });
  const events = [];
  const waiters = [];
  const controller = createCaptureController({
    deviceAdapter: adapter,
    MediaRecorder: Recorder,
    download,
    finishTimeoutMs,
    setTimeout: timers ? timers.setTimeout : undefined,
    clearTimeout: timers ? timers.clearTimeout : undefined,
    onChange(snapshot) {
      events.push(snapshot);
      for (const waiter of [...waiters]) {
        if (waiter.predicate(snapshot)) {
          waiters.splice(waiters.indexOf(waiter), 1);
          waiter.resolve(snapshot);
        }
      }
    },
  });

  function waitFor(predicate) {
    const existing = events.find(predicate);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve) => waiters.push({ predicate, resolve }));
  }

  return { controller, adapter, download, urls, events, waitFor };
}

test('negocia los formatos en el orden documentado y siempre ofrece el predeterminado', () => {
  const all = createRecorderClass();
  assert.deepEqual(negotiateMimeTypes(all), [...RECORDER_MIME_CANDIDATES, null]);

  const onlyMp4 = createRecorderClass({ isTypeSupported: (type) => type === 'video/mp4' });
  assert.deepEqual(negotiateMimeTypes(onlyMp4), ['video/mp4', null]);

  const none = createRecorderClass({ isTypeSupported: () => false });
  assert.deepEqual(negotiateMimeTypes(none), [null]);
});

test('usa el primer formato admitido y produce un archivo descargable', async () => {
  const stream = fakeStream();
  const Recorder = createRecorderClass();
  const harness = createHarness({ streams: [stream], Recorder });

  const started = await harness.controller.start();
  assert.equal(started.ok, true);
  assert.equal(harness.controller.getState(), CAPTURE_STATES.RECORDING);
  assert.equal(Recorder.instances[0].options.mimeType, RECORDER_MIME_CANDIDATES[0]);

  const result = await harness.controller.stop();
  assert.equal(result.ok, true);
  assert.equal(result.mimeType, 'video/webm;codecs=vp8,opus');
  assert.equal(harness.controller.getState(), CAPTURE_STATES.READY);
  assert.equal(stream.allStopped(), true);
  assert.equal(harness.download.getTake().filename, 'toma-2026-11-30_17-05-09.webm');
  assert.equal(harness.urls.created.length, 1);
});

test('prueba el siguiente candidato cuando el constructor rechaza el primero', async () => {
  const stream = fakeStream();
  const attempted = [];
  const Recorder = createRecorderClass({
    onConstruct(recorder, options) {
      attempted.push(options.mimeType ?? null);
      if (options.mimeType === RECORDER_MIME_CANDIDATES[0]) throw new Error('sin soporte');
    },
  });
  const harness = createHarness({ streams: [stream], Recorder });

  const started = await harness.controller.start();
  assert.equal(started.ok, true);
  assert.deepEqual(attempted, [RECORDER_MIME_CANDIDATES[0], RECORDER_MIME_CANDIDATES[1]]);
  assert.equal(Recorder.instances.at(-1).options.mimeType, RECORDER_MIME_CANDIDATES[1]);
  await harness.controller.stop();
});

test('prueba el siguiente candidato cuando start rechaza el primero', async () => {
  const stream = fakeStream();
  const Recorder = createRecorderClass({
    onStart(recorder) {
      if (recorder.options.mimeType === RECORDER_MIME_CANDIDATES[0]) {
        throw new Error('start rechazado');
      }
    },
  });
  const harness = createHarness({ streams: [stream], Recorder });

  const started = await harness.controller.start();
  assert.equal(started.ok, true);
  assert.equal(Recorder.instances.length, 2);
  assert.equal(Recorder.instances[1].options.mimeType, RECORDER_MIME_CANDIDATES[1]);
  await harness.controller.stop();
});

test('usa la configuración predeterminada cuando ningún formato se declara', async () => {
  const Recorder = createRecorderClass({
    isTypeSupported: () => false,
    defaultMimeType: 'video/webm',
  });
  const harness = createHarness({ streams: [fakeStream()], Recorder });

  const started = await harness.controller.start();
  assert.equal(started.ok, true);
  assert.equal(Recorder.instances.length, 1);
  assert.equal(Recorder.instances[0].options.mimeType, undefined);

  const result = await harness.controller.stop();
  assert.equal(result.ok, true);
  assert.equal(result.mimeType, 'video/webm');
  assert.match(harness.download.getTake().filename, /\.webm$/);
});

test('usa el MIME efectivo del último fragmento y recurre a recorder.mimeType', async () => {
  const Recorder = createRecorderClass({
    onStop(recorder) {
      recorder.emitData('uno', 'video/webm');
      recorder.emitData('dos', 'video/mp4');
      recorder.dispatch('stop');
    },
  });
  const harness = createHarness({ streams: [fakeStream()], Recorder });

  await harness.controller.start();
  const result = await harness.controller.stop();
  assert.equal(result.mimeType, 'video/mp4');
  assert.match(harness.download.getTake().filename, /\.mp4$/);

  assert.equal(effectiveMimeType([], 'video/webm'), 'video/webm');
  assert.equal(effectiveMimeType([new Blob(['x'])], 'video/webm'), 'video/webm');
});

test('incluye el último fragmento en el archivo descargable', async () => {
  const Recorder = createRecorderClass({
    onStop(recorder) {
      recorder.emitData('primer-fragmento', 'video/webm');
      recorder.emitData('fragmento-final', 'video/webm');
      recorder.dispatch('stop');
    },
  });
  const harness = createHarness({ streams: [fakeStream()], Recorder });

  await harness.controller.start();
  const result = await harness.controller.stop();
  const text = await result.blob.text();
  assert.equal(text, 'primer-fragmentofragmento-final');
  assert.ok(result.blob.size > 0);
});

test('trata un archivo vacío como error y libera las pistas', async () => {
  const stream = fakeStream();
  const Recorder = createRecorderClass({
    onStop(recorder) {
      recorder.dispatch('dataavailable', { data: new Blob([]) });
      recorder.dispatch('stop');
    },
  });
  const harness = createHarness({ streams: [stream], Recorder });

  await harness.controller.start();
  const result = await harness.controller.stop();
  assert.equal(result.ok, false);
  assert.equal(result.code, CAPTURE_ERROR_CODES.EMPTY);
  assert.equal(harness.controller.getState(), CAPTURE_STATES.ERROR);
  assert.equal(stream.allStopped(), true);
  assert.equal(harness.download.getTake(), null);
  assert.equal(harness.urls.created.length, 0);
});

test('un error del grabador descarta la toma, libera pistas y conserva la anterior', async () => {
  const firstStream = fakeStream();
  const secondStream = fakeStream();
  let current = null;
  const Recorder = createRecorderClass({
    onConstruct(recorder) {
      current = recorder;
    },
  });
  const harness = createHarness({ streams: [firstStream, secondStream], Recorder });

  await harness.controller.start();
  const first = await harness.controller.stop();
  const firstUrl = first.take.url;
  assert.ok(firstUrl);

  await harness.controller.start();
  current.emitError();
  const snapshot = await harness.waitFor((value) => value.state === CAPTURE_STATES.ERROR);
  assert.equal(snapshot.code, CAPTURE_ERROR_CODES.RECORDER);
  assert.equal(secondStream.allStopped(), true);
  assert.equal(harness.download.getUrl(), firstUrl);
  assert.deepEqual(harness.urls.revoked, []);
});

test('una pista que termina durante la toma falla y libera las pistas', async () => {
  const stream = fakeStream();
  const Recorder = createRecorderClass();
  const harness = createHarness({ streams: [stream], Recorder });

  await harness.controller.start();
  stream.tracks[1].fire('ended');

  const snapshot = await harness.waitFor((value) => value.state === CAPTURE_STATES.ERROR);
  assert.equal(snapshot.code, CAPTURE_ERROR_CODES.DISCONNECTED);
  assert.equal(stream.allStopped(), true);
  assert.equal(harness.download.getTake(), null);
  assert.equal(harness.controller.getState(), CAPTURE_STATES.ERROR);
});

test('un timeout de finalización libera las pistas y falla', async () => {
  const stream = fakeStream();
  const timers = createTimers();
  const Recorder = createRecorderClass({ autoFinish: false });
  const harness = createHarness({
    streams: [stream],
    Recorder,
    timers,
    finishTimeoutMs: 2000,
  });

  await harness.controller.start();
  const pending = harness.controller.stop();
  assert.equal(timers.count(), 1);
  timers.run(2000);

  const result = await pending;
  assert.equal(result.ok, false);
  assert.equal(result.code, CAPTURE_ERROR_CODES.TIMEOUT);
  assert.equal(stream.allStopped(), true);
  assert.equal(harness.controller.getState(), CAPTURE_STATES.ERROR);
  assert.equal(timers.count(), 0);
});

test('reemplaza la toma y revoca la URL anterior', async () => {
  const Recorder = createRecorderClass();
  const harness = createHarness({ streams: [fakeStream(), fakeStream()], Recorder });

  await harness.controller.start();
  const first = await harness.controller.stop();
  await harness.controller.start();
  const second = await harness.controller.stop();

  assert.notEqual(first.take.url, second.take.url);
  assert.deepEqual(harness.urls.revoked, [first.take.url]);
  assert.equal(harness.download.getUrl(), second.take.url);
  assert.equal(harness.urls.created.length, 2);
});

test('libera pistas y URL al salir y recrea la URL al volver', async () => {
  const firstStream = fakeStream();
  const secondStream = fakeStream();
  const Recorder = createRecorderClass();
  const harness = createHarness({ streams: [firstStream, secondStream], Recorder });

  await harness.controller.start();
  const first = await harness.controller.stop();
  const firstUrl = first.take.url;

  await harness.controller.start();
  assert.equal(harness.controller.getState(), CAPTURE_STATES.RECORDING);
  harness.controller.handlePageHide();

  assert.equal(secondStream.allStopped(), true);
  assert.equal(harness.download.getUrl(), null);
  assert.ok(harness.download.getTake());
  assert.deepEqual(harness.urls.revoked, [firstUrl]);
  assert.equal(harness.controller.getState(), CAPTURE_STATES.IDLE);

  harness.controller.handlePageShow();
  assert.equal(harness.controller.getState(), CAPTURE_STATES.READY);
  assert.ok(harness.download.getUrl());
  assert.equal(harness.urls.created.length, 2);
});

test('no inicia dos tomas a la vez ni detiene una toma inexistente', async () => {
  const Recorder = createRecorderClass();
  const harness = createHarness({ streams: [fakeStream()], Recorder });

  const idleStop = await harness.controller.stop();
  assert.equal(idleStop.code, CAPTURE_ERROR_CODES.NOT_RECORDING);

  await harness.controller.start();
  const second = await harness.controller.start();
  assert.equal(second.code, CAPTURE_ERROR_CODES.BUSY);
  await harness.controller.stop();
});

test('propaga el error del adaptador de dispositivos sin crear toma', async () => {
  const Recorder = createRecorderClass();
  const harness = createHarness({ streams: [], Recorder });

  const result = await harness.controller.start();
  assert.equal(result.ok, false);
  assert.equal(result.code, 'MISSING');
  assert.equal(harness.controller.getState(), CAPTURE_STATES.ERROR);
});

test('falla con FORMAT cuando ningún candidato puede iniciar y libera las pistas', async () => {
  const stream = fakeStream();
  const Recorder = createRecorderClass({
    isTypeSupported: () => false,
    onConstruct() {
      throw new Error('sin soporte');
    },
  });
  const harness = createHarness({ streams: [stream], Recorder });

  const result = await harness.controller.start();
  assert.equal(result.ok, false);
  assert.equal(result.code, CAPTURE_ERROR_CODES.FORMAT);
  assert.equal(stream.allStopped(), true);
  assert.equal(harness.controller.getState(), CAPTURE_STATES.ERROR);
});
