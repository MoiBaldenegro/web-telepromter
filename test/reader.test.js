import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_FRAME_DELTA_MS,
  READER_STATES,
  advancePosition,
  createReaderController,
  isInteractiveTarget,
  isSpaceKey,
} from '../src/reader.js';

function createClock() {
  let time = 0;
  let nextId = 1;
  const pending = new Map();

  function runPending() {
    const current = [...pending.entries()];
    pending.clear();
    for (const [, callback] of current) callback(time);
  }

  return {
    now: () => time,
    requestFrame(callback) {
      const id = nextId++;
      pending.set(id, callback);
      return id;
    },
    cancelFrame(id) {
      pending.delete(id);
    },
    pendingCount: () => pending.size,
    advance(ms, stepMs = 16) {
      const end = time + ms;
      while (time < end) {
        time = Math.min(time + stepMs, end);
        runPending();
      }
    },
    jump(ms) {
      time += ms;
    },
    runPending,
  };
}

function createViewport({ maxScroll = 1000, scrollTop = 0 } = {}) {
  const listeners = new Set();
  return {
    scrollTop,
    maxScroll,
    getScrollTop() {
      return this.scrollTop;
    },
    setScrollTop(value) {
      this.scrollTop = Math.min(Math.max(0, value), this.maxScroll);
    },
    getMaxScroll() {
      return this.maxScroll;
    },
    setMaxScroll(value) {
      this.maxScroll = value;
      this.setScrollTop(this.scrollTop);
    },
    addScrollListener(listener) {
      listeners.add(listener);
    },
    removeScrollListener(listener) {
      listeners.delete(listener);
    },
    listenerCount() {
      return listeners.size;
    },
    fireScroll() {
      for (const listener of listeners) listener();
    },
    userScroll(value) {
      this.scrollTop = Math.min(Math.max(0, value), this.maxScroll);
      this.fireScroll();
    },
  };
}

function createKeyboard() {
  const handlers = new Map();
  return {
    addEventListener(type, handler) {
      if (!handlers.has(type)) handlers.set(type, new Set());
      handlers.get(type).add(handler);
    },
    removeEventListener(type, handler) {
      handlers.get(type)?.delete(handler);
    },
    dispatch(event) {
      for (const handler of handlers.get('keydown') ?? []) handler(event);
    },
    count(type) {
      return handlers.get(type)?.size ?? 0;
    },
  };
}

function createHarness({ maxScroll = 1000, speed = 40, keyboard = false, scrollTop = 0 } = {}) {
  const clock = createClock();
  const viewport = createViewport({ maxScroll, scrollTop });
  const keyboardTarget = keyboard ? createKeyboard() : null;
  const states = [];
  let currentSpeed = speed;
  const controller = createReaderController({
    viewport,
    getSpeed: () => currentSpeed,
    requestFrame: (callback) => clock.requestFrame(callback),
    cancelFrame: (id) => clock.cancelFrame(id),
    now: () => clock.now(),
    keyboardTarget,
    onChange: (snapshot) => states.push(snapshot.state),
  });
  return {
    clock,
    viewport,
    keyboardTarget,
    states,
    controller,
    setSpeed: (value) => {
      currentSpeed = value;
    },
  };
}

function spaceEvent(target, extra = {}) {
  return {
    code: 'Space',
    key: ' ',
    target,
    repeat: false,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    ...extra,
  };
}

test('advancePosition conserva fracciones, se detiene en el fondo y limita saltos largos', () => {
  const step = advancePosition({ position: 0, speed: 5, deltaMs: 16, maxScroll: 100 });
  assert.equal(step.finished, false);
  assert.ok(Math.abs(step.position - 0.08) < 1e-9);

  const bottom = advancePosition({ position: 99, speed: 100, deltaMs: 100, maxScroll: 100 });
  assert.deepEqual(bottom, { position: 100, finished: true });

  const short = advancePosition({ position: 0, speed: 100, deltaMs: 16, maxScroll: 0 });
  assert.deepEqual(short, { position: 0, finished: true });

  const jump = advancePosition({ position: 0, speed: 100, deltaMs: 5000, maxScroll: 10_000 });
  assert.ok(Math.abs(jump.position - (100 * MAX_FRAME_DELTA_MS) / 1000) < 1e-9);
  assert.equal(jump.finished, false);
});

test('reconoce la barra espaciadora y los objetivos interactivos', () => {
  assert.equal(isSpaceKey({ code: 'Space' }), true);
  assert.equal(isSpaceKey({ key: ' ' }), true);
  assert.equal(isSpaceKey({ code: 'KeyA', key: 'a' }), false);
  assert.equal(isInteractiveTarget({ tagName: 'BUTTON' }), true);
  assert.equal(isInteractiveTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(isInteractiveTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isInteractiveTarget({ tagName: 'DIV', role: 'button' }), true);
  assert.equal(isInteractiveTarget({ tagName: 'BODY' }), false);
});

test('empieza vacío y pasa a preparado cuando hay guion', () => {
  const { controller, states } = createHarness();
  assert.equal(controller.getState(), READER_STATES.EMPTY);
  controller.setAvailable(true);
  assert.equal(controller.getState(), READER_STATES.READY);
  assert.equal(states.at(-1), READER_STATES.READY);
  controller.setAvailable(false);
  assert.equal(controller.getState(), READER_STATES.EMPTY);
});

test('avanza por tiempo a la velocidad actual y cambia de velocidad en plena corrida', () => {
  const harness = createHarness({ speed: 40 });
  const { controller, clock, viewport } = harness;
  controller.setAvailable(true);
  assert.equal(controller.play(), true);
  assert.equal(controller.getState(), READER_STATES.RUNNING);

  clock.advance(1000, 16);
  assert.ok(Math.abs(controller.getPosition() - 40) < 1e-6);
  assert.equal(viewport.scrollTop, 40);

  harness.setSpeed(80);
  const before = controller.getPosition();
  clock.advance(1000, 16);
  assert.ok(Math.abs(controller.getPosition() - (before + 80)) < 1e-6);
});

test('pausa conserva la posición y reanuda desde ahí', () => {
  const { controller, clock } = createHarness({ speed: 100 });
  controller.setAvailable(true);
  controller.play();
  clock.advance(200, 16);
  const paused = controller.getPosition();
  assert.ok(paused > 0);

  assert.equal(controller.pause(), true);
  assert.equal(controller.getState(), READER_STATES.PAUSED);
  assert.equal(clock.pendingCount(), 0);

  clock.advance(500, 16);
  assert.equal(controller.getPosition(), paused);

  assert.equal(controller.play(), true);
  assert.equal(controller.getState(), READER_STATES.RUNNING);
  clock.advance(200, 16);
  assert.ok(controller.getPosition() > paused);
});

test('la barra espaciadora alterna solo fuera de campos y controles y evita transiciones dobles', () => {
  const { controller, keyboardTarget } = createHarness({ keyboard: true });
  controller.setAvailable(true);

  const body = spaceEvent({ tagName: 'BODY' });
  keyboardTarget.dispatch(body);
  assert.equal(body.defaultPrevented, true);
  assert.equal(controller.getState(), READER_STATES.RUNNING);

  const again = spaceEvent({ tagName: 'BODY' });
  keyboardTarget.dispatch(again);
  assert.equal(again.defaultPrevented, true);
  assert.equal(controller.getState(), READER_STATES.PAUSED);

  for (const tagName of ['TEXTAREA', 'INPUT', 'BUTTON', 'SELECT']) {
    const before = controller.getState();
    const event = spaceEvent({ tagName });
    keyboardTarget.dispatch(event);
    assert.equal(event.defaultPrevented, false);
    assert.equal(controller.getState(), before);
  }

  const editable = spaceEvent({ tagName: 'DIV', isContentEditable: true });
  keyboardTarget.dispatch(editable);
  assert.equal(editable.defaultPrevented, false);

  const repeat = spaceEvent({ tagName: 'BODY' }, { repeat: true });
  keyboardTarget.dispatch(repeat);
  assert.equal(repeat.defaultPrevented, false);
});

test('la tecla no intercepta cuando la acción no procede', () => {
  const { controller, keyboardTarget } = createHarness({ keyboard: true, maxScroll: 0 });
  controller.setAvailable(true);
  controller.play();
  assert.equal(controller.getState(), READER_STATES.FINISHED);

  const event = spaceEvent({ tagName: 'BODY' });
  keyboardTarget.dispatch(event);
  assert.equal(event.defaultPrevented, false);
  assert.equal(controller.getState(), READER_STATES.FINISHED);
});

test('el desplazamiento manual actualiza la posición y reanuda desde ahí', () => {
  const { controller, clock, viewport } = createHarness({ speed: 100 });
  controller.setAvailable(true);
  controller.play();
  clock.advance(100, 16);
  controller.pause();

  viewport.userScroll(300);
  assert.equal(controller.getPosition(), 300);
  assert.equal(controller.getState(), READER_STATES.PAUSED);

  controller.play();
  clock.advance(100, 16);
  assert.ok(controller.getPosition() > 300);
});

test('desplazarse en preparado deja la lectura pausada y volver al inicio la reanuda como preparado', () => {
  const { controller, viewport } = createHarness();
  controller.setAvailable(true);
  assert.equal(controller.getState(), READER_STATES.READY);

  viewport.userScroll(50);
  assert.equal(controller.getState(), READER_STATES.PAUSED);

  viewport.userScroll(0);
  assert.equal(controller.getState(), READER_STATES.READY);
});

test('el desplazamiento manual durante el avance reposiciona sin detenerlo', () => {
  const { controller, clock, viewport } = createHarness({ speed: 100 });
  controller.setAvailable(true);
  controller.play();
  clock.advance(100, 16);

  viewport.userScroll(500);
  assert.equal(controller.getState(), READER_STATES.RUNNING);
  assert.equal(controller.getPosition(), 500);

  clock.advance(100, 16);
  assert.ok(controller.getPosition() > 500);
});

test('al llegar al fondo pasa a finalizado y deja de avanzar', () => {
  const { controller, clock, viewport } = createHarness({ speed: 100, maxScroll: 20 });
  controller.setAvailable(true);
  controller.play();
  clock.advance(500, 16);

  assert.equal(controller.getState(), READER_STATES.FINISHED);
  assert.equal(controller.getPosition(), 20);
  assert.equal(viewport.scrollTop, 20);
  assert.equal(clock.pendingCount(), 0);

  clock.advance(500, 16);
  assert.equal(controller.getPosition(), 20);
});

test('un guion que cabe completo pasa a finalizado al iniciar', () => {
  const { controller, clock } = createHarness({ maxScroll: 0 });
  controller.setAvailable(true);
  assert.equal(controller.play(), true);
  assert.equal(controller.getState(), READER_STATES.FINISHED);
  assert.equal(clock.pendingCount(), 0);
});

test('ampliar un guion finalizado permite reanudar desde la posición visible', () => {
  const { controller, clock, viewport } = createHarness({ speed: 100, maxScroll: 20 });
  controller.setAvailable(true);
  controller.play();
  clock.advance(200);
  assert.equal(controller.getState(), READER_STATES.FINISHED);

  const previousPosition = viewport.scrollTop;
  viewport.setMaxScroll(60);
  viewport.setScrollTop(24);
  controller.refreshLayout(previousPosition);
  assert.equal(controller.getState(), READER_STATES.PAUSED);
  assert.equal(viewport.scrollTop, 20);
  assert.equal(controller.getPosition(), 20);
  assert.equal(clock.pendingCount(), 0);

  controller.toggle();
  clock.advance(100);
  assert.equal(viewport.scrollTop, 30);
  clock.advance(300);
  assert.equal(controller.getState(), READER_STATES.FINISHED);
  assert.equal(viewport.scrollTop, 60);
});

test('un ajuste que mantiene el visor al fondo conserva el estado finalizado', () => {
  const { controller, clock, viewport } = createHarness({ speed: 100, maxScroll: 20 });
  controller.setAvailable(true);
  controller.play();
  clock.advance(200);
  assert.equal(controller.getState(), READER_STATES.FINISHED);

  viewport.setMaxScroll(10);
  controller.refreshLayout();
  assert.equal(controller.getState(), READER_STATES.FINISHED);
  assert.equal(controller.getPosition(), 10);
  assert.equal(viewport.scrollTop, 10);
  assert.equal(clock.pendingCount(), 0);
});

test('volver al inicio cancela el avance y deja la lectura preparada', () => {
  const { controller, clock, viewport } = createHarness({ speed: 100 });
  controller.setAvailable(true);
  controller.play();
  clock.advance(100, 16);

  controller.reset();
  assert.equal(controller.getState(), READER_STATES.READY);
  assert.equal(controller.getPosition(), 0);
  assert.equal(viewport.scrollTop, 0);
  assert.equal(clock.pendingCount(), 0);
});

test('desplazarse hacia arriba desde finalizado vuelve a pausado', () => {
  const { controller, clock, viewport } = createHarness({ speed: 100, maxScroll: 20 });
  controller.setAvailable(true);
  controller.play();
  clock.advance(500, 16);
  assert.equal(controller.getState(), READER_STATES.FINISHED);

  viewport.userScroll(10);
  assert.equal(controller.getState(), READER_STATES.PAUSED);
  assert.equal(controller.getPosition(), 10);
});

test('limita el salto cuando la pestaña estuvo oculta', () => {
  const { controller, clock } = createHarness({ speed: 100, maxScroll: 10_000 });
  controller.setAvailable(true);
  controller.play();

  clock.jump(5000);
  clock.runPending();
  assert.ok(Math.abs(controller.getPosition() - 10) < 1e-9);
});

test('sincroniza el estado inicial con el contenido y libera los listeners', () => {
  const { controller, viewport, keyboardTarget } = createHarness({ keyboard: true });
  assert.equal(viewport.listenerCount(), 1);
  assert.equal(keyboardTarget.count('keydown'), 1);

  controller.destroy();
  assert.equal(viewport.listenerCount(), 0);
  assert.equal(keyboardTarget.count('keydown'), 0);
});
