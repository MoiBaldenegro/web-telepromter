export const READER_STATES = Object.freeze({
  EMPTY: 'empty',
  READY: 'ready',
  RUNNING: 'running',
  PAUSED: 'paused',
  FINISHED: 'finished',
});

export const MAX_FRAME_DELTA_MS = 100;

const SCROLL_TOLERANCE_PX = 2;

const INTERACTIVE_TAGS = new Set([
  'button',
  'input',
  'select',
  'textarea',
  'option',
  'summary',
  'a',
]);

const INTERACTIVE_ROLES = new Set([
  'button',
  'checkbox',
  'combobox',
  'link',
  'menuitem',
  'radio',
  'searchbox',
  'slider',
  'spinbutton',
  'switch',
  'tab',
  'textbox',
]);

export function advancePosition({
  position,
  speed,
  deltaMs,
  maxScroll,
  maxDeltaMs = MAX_FRAME_DELTA_MS,
}) {
  const limit = Math.max(0, Number.isFinite(maxScroll) ? maxScroll : 0);
  const current = Math.min(Math.max(0, Number.isFinite(position) ? position : 0), limit);
  if (limit === 0) return { position: 0, finished: true };

  const delta = Math.min(
    Math.max(0, Number.isFinite(deltaMs) ? deltaMs : 0),
    Math.max(0, maxDeltaMs),
  );
  const rate = Number.isFinite(speed) ? Math.max(0, speed) : 0;
  const next = current + (rate * delta) / 1000;

  if (next >= limit) return { position: limit, finished: true };
  return { position: next, finished: false };
}

export function isSpaceKey(event) {
  if (!event) return false;
  return event.code === 'Space' || event.key === ' ' || event.key === 'Spacebar';
}

export function isInteractiveTarget(target) {
  if (!target) return false;
  if (target.isContentEditable) return true;

  const tag = typeof target.tagName === 'string' ? target.tagName.toLowerCase() : '';
  if (INTERACTIVE_TAGS.has(tag)) return true;

  let role = target.role;
  if (!role && typeof target.getAttribute === 'function') {
    role = target.getAttribute('role');
  }
  if (typeof role === 'string' && INTERACTIVE_ROLES.has(role.toLowerCase())) return true;

  return false;
}

export function createReaderController({
  viewport,
  getSpeed = () => 40,
  requestFrame,
  cancelFrame,
  now,
  keyboardTarget = null,
  onChange = () => {},
  maxDeltaMs = MAX_FRAME_DELTA_MS,
} = {}) {
  if (
    !viewport ||
    typeof viewport.getScrollTop !== 'function' ||
    typeof viewport.setScrollTop !== 'function' ||
    typeof viewport.getMaxScroll !== 'function'
  ) {
    throw new Error('Se requiere un visor con getScrollTop, setScrollTop y getMaxScroll.');
  }

  const scheduleFrame =
    requestFrame ?? ((callback) => globalThis.requestAnimationFrame(callback));
  const stopFrame = cancelFrame ?? ((id) => globalThis.cancelAnimationFrame(id));
  const currentTime =
    now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));

  let available = false;
  let state = READER_STATES.EMPTY;
  let position = 0;
  let expectedScrollTop = 0;
  let frameId = null;
  let lastTime = null;
  let destroyed = false;
  let attached = false;

  function maxScroll() {
    const value = viewport.getMaxScroll();
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  function snapshot() {
    return { state, position, maxScroll: maxScroll() };
  }

  function emit() {
    if (!destroyed) onChange(snapshot());
  }

  function cancelLoop() {
    if (frameId !== null) {
      stopFrame(frameId);
      frameId = null;
    }
    lastTime = null;
  }

  function applyPosition() {
    const value = Math.round(position);
    viewport.setScrollTop(value);
    expectedScrollTop = value;
  }

  function finish() {
    cancelLoop();
    position = maxScroll();
    applyPosition();
    state = READER_STATES.FINISHED;
    emit();
  }

  function step(timestamp) {
    frameId = null;
    if (state !== READER_STATES.RUNNING) return;

    const delta = lastTime === null ? 0 : timestamp - lastTime;
    lastTime = timestamp;

    const actual = viewport.getScrollTop();
    if (Math.abs(actual - expectedScrollTop) > SCROLL_TOLERANCE_PX) {
      position = Math.min(Math.max(0, actual), maxScroll());
    }

    const result = advancePosition({
      position,
      speed: getSpeed(),
      deltaMs: delta,
      maxScroll: maxScroll(),
      maxDeltaMs,
    });
    position = result.position;

    if (result.finished) {
      finish();
      return;
    }

    applyPosition();
    frameId = scheduleFrame(step);
  }

  function play() {
    if (
      destroyed ||
      !available ||
      state === READER_STATES.RUNNING ||
      state === READER_STATES.FINISHED
    ) {
      return false;
    }

    const limit = maxScroll();
    const actual = viewport.getScrollTop();
    if (Math.abs(actual - expectedScrollTop) > SCROLL_TOLERANCE_PX) {
      position = Math.min(Math.max(0, actual), limit);
      expectedScrollTop = actual;
    }

    if (limit === 0 || position >= limit) {
      position = limit;
      applyPosition();
      state = READER_STATES.FINISHED;
      emit();
      return true;
    }

    state = READER_STATES.RUNNING;
    lastTime = currentTime();
    emit();
    frameId = scheduleFrame(step);
    return true;
  }

  function pause() {
    if (state !== READER_STATES.RUNNING) return false;
    cancelLoop();
    state = READER_STATES.PAUSED;
    emit();
    return true;
  }

  function toggle() {
    if (state === READER_STATES.RUNNING) return pause();
    return play();
  }

  function reset() {
    cancelLoop();
    position = 0;
    applyPosition();
    state = available ? READER_STATES.READY : READER_STATES.EMPTY;
    emit();
    return true;
  }

  function setAvailable(value) {
    available = Boolean(value);
    cancelLoop();
    position = 0;
    applyPosition();
    state = available ? READER_STATES.READY : READER_STATES.EMPTY;
    emit();
  }

  function refreshLayout(previousPosition = position) {
    if (destroyed || state !== READER_STATES.FINISHED) return;

    const limit = maxScroll();
    position = Math.min(previousPosition, limit);
    applyPosition();
    if (position < limit) {
      state = READER_STATES.PAUSED;
      emit();
    }
  }

  function onScroll() {
    if (destroyed) return;

    const actual = viewport.getScrollTop();
    if (Math.abs(actual - expectedScrollTop) <= SCROLL_TOLERANCE_PX) return;

    const limit = maxScroll();
    position = Math.min(Math.max(0, actual), limit);
    expectedScrollTop = actual;

    if (state === READER_STATES.RUNNING) {
      emit();
      return;
    }

    if (state === READER_STATES.FINISHED) {
      if (actual < limit) {
        state = READER_STATES.PAUSED;
        emit();
      }
      return;
    }

    if (state === READER_STATES.READY || state === READER_STATES.PAUSED) {
      state = actual <= 0 ? READER_STATES.READY : READER_STATES.PAUSED;
      emit();
    }
  }

  function handleKeyDown(event) {
    if (destroyed || event?.repeat) return;
    if (!isSpaceKey(event)) return;
    if (isInteractiveTarget(event.target)) return;
    if (!available) return;

    if (toggle() && typeof event.preventDefault === 'function') event.preventDefault();
  }

  function attach() {
    if (attached) return;
    attached = true;
    if (typeof viewport.addScrollListener === 'function') {
      viewport.addScrollListener(onScroll);
    }
    if (keyboardTarget && typeof keyboardTarget.addEventListener === 'function') {
      keyboardTarget.addEventListener('keydown', handleKeyDown);
    }
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    cancelLoop();
    if (typeof viewport.removeScrollListener === 'function') {
      viewport.removeScrollListener(onScroll);
    }
    if (keyboardTarget && typeof keyboardTarget.removeEventListener === 'function') {
      keyboardTarget.removeEventListener('keydown', handleKeyDown);
    }
    attached = false;
  }

  attach();

  return {
    getState: () => state,
    getPosition: () => position,
    isAvailable: () => available,
    play,
    pause,
    toggle,
    reset,
    setAvailable,
    refreshLayout,
    destroy,
  };
}
