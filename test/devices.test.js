import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEVICE_ERROR_CODES,
  DEVICE_ERROR_MESSAGES,
  createDeviceAdapter,
} from '../src/devices.js';

function fakeTrack(kind, readyState = 'live') {
  return {
    kind,
    readyState,
    stopped: false,
    stop() {
      this.stopped = true;
      this.readyState = 'ended';
    },
  };
}

function fakeStream({ audio = 1, video = 1, audioState = 'live', videoState = 'live' } = {}) {
  const tracks = [];
  for (let index = 0; index < audio; index += 1) tracks.push(fakeTrack('audio', audioState));
  for (let index = 0; index < video; index += 1) tracks.push(fakeTrack('video', videoState));
  return {
    tracks,
    getAudioTracks: () => tracks.filter((track) => track.kind === 'audio'),
    getVideoTracks: () => tracks.filter((track) => track.kind === 'video'),
    getTracks: () => tracks.slice(),
    allStopped: () => tracks.every((track) => track.stopped),
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function adapterWith(getUserMedia, overrides = {}) {
  return createDeviceAdapter({
    navigator: { mediaDevices: { getUserMedia } },
    MediaRecorder: class FakeMediaRecorder {},
    isSecureContext: true,
    ...overrides,
  });
}

test('adquiere cámara y micrófono, valida las pistas y las libera una sola vez', async () => {
  const stream = fakeStream();
  let constraints = null;
  const adapter = adapterWith(async (requested) => {
    constraints = requested;
    return stream;
  });

  const result = await adapter.acquire();
  assert.equal(result.ok, true);
  assert.equal(result.stream, stream);
  assert.deepEqual(constraints, { video: true, audio: true });
  assert.equal(adapter.isActive(), true);
  assert.equal(adapter.getStream(), stream);

  assert.equal(adapter.release(), true);
  assert.equal(stream.allStopped(), true);
  assert.equal(adapter.isActive(), false);
  assert.equal(adapter.getStream(), null);

  assert.equal(adapter.release(), false);
  assert.equal(adapter.release(), false);
});

test('admite un único intento mientras el permiso sigue pendiente', async () => {
  const pending = deferred();
  const stream = fakeStream();
  const adapter = adapterWith(() => pending.promise);

  const first = adapter.acquire();
  const second = await adapter.acquire();
  assert.equal(second.ok, false);
  assert.equal(second.code, DEVICE_ERROR_CODES.PENDING);
  assert.equal(second.error, DEVICE_ERROR_MESSAGES.PENDING);

  pending.resolve(stream);
  const firstResult = await first;
  assert.equal(firstResult.ok, true);
  assert.equal(adapter.isActive(), true);
  adapter.release();
});

test('no inicia otra adquisición mientras hay una toma activa', async () => {
  const adapter = adapterWith(async () => fakeStream());
  const first = await adapter.acquire();
  assert.equal(first.ok, true);

  const second = await adapter.acquire();
  assert.equal(second.ok, false);
  assert.equal(second.code, DEVICE_ERROR_CODES.PENDING);

  adapter.release();
});

test('clasifica el permiso denegado como un error recuperable', async () => {
  const adapter = adapterWith(async () => {
    throw new DOMException('Permiso denegado', 'NotAllowedError');
  });

  const result = await adapter.acquire();
  assert.equal(result.ok, false);
  assert.equal(result.code, DEVICE_ERROR_CODES.PERMISSION);
  assert.match(result.error, /permisos/i);
  assert.equal(adapter.isActive(), false);
});

test('clasifica un dispositivo ausente y permite reintentar', async () => {
  let calls = 0;
  const adapter = adapterWith(async () => {
    calls += 1;
    if (calls === 1) throw new DOMException('Sin cámara', 'NotFoundError');
    return fakeStream();
  });

  const first = await adapter.acquire();
  assert.equal(first.ok, false);
  assert.equal(first.code, DEVICE_ERROR_CODES.MISSING);
  assert.match(first.error, /conecta|habilita/i);

  const second = await adapter.acquire();
  assert.equal(second.ok, true);
  adapter.release();
});

test('rechaza un flujo al que le falta audio o video y detiene sus pistas', async () => {
  const withoutVideo = fakeStream({ video: 0 });
  const videoOnly = adapterWith(async () => withoutVideo);
  const result = await videoOnly.acquire();
  assert.equal(result.ok, false);
  assert.equal(result.code, DEVICE_ERROR_CODES.MISSING);
  assert.equal(withoutVideo.allStopped(), true);
  assert.equal(videoOnly.isActive(), false);

  const withoutAudio = fakeStream({ audio: 0 });
  const audioOnly = adapterWith(async () => withoutAudio);
  const secondResult = await audioOnly.acquire();
  assert.equal(secondResult.code, DEVICE_ERROR_CODES.MISSING);
  assert.equal(withoutAudio.allStopped(), true);
});

test('rechaza pistas que no están activas', async () => {
  const ended = fakeStream({ audioState: 'ended' });
  const adapter = adapterWith(async () => ended);

  const result = await adapter.acquire();
  assert.equal(result.ok, false);
  assert.equal(result.code, DEVICE_ERROR_CODES.MISSING);
  assert.equal(ended.allStopped(), true);
});

test('clasifica el dispositivo ocupado por otra aplicación', async () => {
  const adapter = adapterWith(async () => {
    throw new DOMException('En uso', 'NotReadableError');
  });

  const result = await adapter.acquire();
  assert.equal(result.ok, false);
  assert.equal(result.code, DEVICE_ERROR_CODES.BUSY);
  assert.match(result.error, /otra aplicación/i);
});

test('clasifica la interrupción como dispositivo ocupado', async () => {
  const adapter = adapterWith(async () => {
    throw new DOMException('Interrumpido', 'AbortError');
  });

  const result = await adapter.acquire();
  assert.equal(result.code, DEVICE_ERROR_CODES.BUSY);
});

test('detiene las pistas que llegan después de invalidar el intento', async () => {
  const pending = deferred();
  const stream = fakeStream();
  const adapter = adapterWith(() => pending.promise);

  const attempt = adapter.acquire();
  assert.equal(adapter.release(), false);
  pending.resolve(stream);

  const result = await attempt;
  assert.equal(result.ok, false);
  assert.equal(result.code, DEVICE_ERROR_CODES.CANCELLED);
  assert.equal(stream.allStopped(), true);
  assert.equal(adapter.isActive(), false);
});

test('ignora el rechazo tardío de un intento invalidado', async () => {
  const pending = deferred();
  const adapter = adapterWith(() => pending.promise);

  const attempt = adapter.acquire();
  adapter.release();
  pending.reject(new DOMException('Denegado', 'NotAllowedError'));

  const result = await attempt;
  assert.equal(result.code, DEVICE_ERROR_CODES.CANCELLED);
});

test('rechaza orígenes no seguros sin pedir dispositivos', async () => {
  let called = false;
  const adapter = adapterWith(
    async () => {
      called = true;
      return fakeStream();
    },
    { isSecureContext: false },
  );

  const result = await adapter.acquire();
  assert.equal(result.code, DEVICE_ERROR_CODES.INSECURE);
  assert.equal(called, false);
});

test('rechaza navegadores sin las APIs necesarias', async () => {
  const withoutMediaDevices = createDeviceAdapter({
    navigator: {},
    MediaRecorder: class FakeMediaRecorder {},
    isSecureContext: true,
  });
  const noMedia = await withoutMediaDevices.acquire();
  assert.equal(noMedia.code, DEVICE_ERROR_CODES.UNSUPPORTED);

  const withoutRecorder = createDeviceAdapter({
    navigator: { mediaDevices: { getUserMedia: async () => fakeStream() } },
    MediaRecorder: undefined,
    isSecureContext: true,
  });
  const noRecorder = await withoutRecorder.acquire();
  assert.equal(noRecorder.code, DEVICE_ERROR_CODES.UNSUPPORTED);
});

test('clasifica un fallo síncrono al pedir los dispositivos', async () => {
  const adapter = adapterWith(() => {
    throw new DOMException('Bloqueado', 'SecurityError');
  });

  const result = await adapter.acquire();
  assert.equal(result.code, DEVICE_ERROR_CODES.PERMISSION);
  assert.equal(adapter.isActive(), false);
});

test('clasifica otros fallos como un error recuperable', async () => {
  const adapter = adapterWith(async () => {
    throw new Error('inesperado');
  });

  const result = await adapter.acquire();
  assert.equal(result.code, DEVICE_ERROR_CODES.UNKNOWN);
  assert.match(result.error, /Vuelve a intentarlo/i);
});

test('permite una nueva adquisición después de liberar la anterior', async () => {
  const first = fakeStream();
  const second = fakeStream();
  const streams = [first, second];
  const adapter = adapterWith(async () => streams.shift());

  const acquired = await adapter.acquire();
  assert.equal(acquired.stream, first);
  adapter.release();

  const reacquired = await adapter.acquire();
  assert.equal(reacquired.ok, true);
  assert.equal(reacquired.stream, second);
  assert.equal(first.allStopped(), true);

  adapter.release();
  assert.equal(second.allStopped(), true);
});
