import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';
import { libraryFixture, verifyScriptLibrary } from './verify-script-library.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fixtures = resolve(root, 'test/fixtures');
const scratch = resolve(root, '.factory/outbox');
const storageKey = 'web-teleprompter:preferences:v1';
const watchdogMs = 300_000;
const channels = ['chrome', 'msedge'];

const results = { base: null, browsers: {} };
let server;
let browserContext;
let tempDir;
let stopping = false;

async function cleanup() {
  if (stopping) return;
  stopping = true;
  if (browserContext) {
    try {
      await browserContext.close();
    } catch {
      /* el contexto ya puede estar cerrado */
    }
    browserContext = undefined;
  }
  if (server) {
    try {
      await server.close();
    } catch {
      /* el servidor ya puede estar cerrado */
    }
    server = undefined;
  }
  if (tempDir && dirname(resolve(tempDir)) === scratch) {
    try {
      await rm(tempDir, { recursive: true, force: true });
    } catch {
      /* en Windows el perfil puede tardar un instante en liberarse */
    }
    tempDir = undefined;
  }
}

const watchdog = setTimeout(() => {
  console.error(`La verificación superó el tiempo máximo de ${watchdogMs / 1000} s.`);
  cleanup().finally(() => process.exit(1));
}, watchdogMs);
watchdog.unref?.();

function seconds(text) {
  const [minutes, rest] = String(text).trim().split(':').map(Number);
  return minutes * 60 + rest;
}

async function setRange(page, selector, value) {
  await page.locator(selector).evaluate((element, next) => {
    element.value = String(next);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

async function readerState(page) {
  return page.locator('.reader').getAttribute('data-reading-state');
}

async function waitReader(page, expected, timeout = 10_000) {
  await page.waitForFunction(
    (value) => document.querySelector('.reader')?.dataset.readingState === value,
    expected,
    { timeout },
  );
}

async function waitPhase(page, expected, timeout = 20_000) {
  await page.waitForFunction(
    (value) => document.querySelector('#capture-toggle')?.dataset.capturePhase === value,
    expected,
    { timeout },
  );
}

function scrollTop(page) {
  return page.locator('.reader-display').evaluate((element) => element.scrollTop);
}

function maxScroll(page) {
  return page
    .locator('.reader-display')
    .evaluate((element) => Math.max(0, element.scrollHeight - element.clientHeight));
}

async function displayStyles(page) {
  return page.locator('.reader-display').evaluate((element) => {
    const style = getComputedStyle(element);
    const content = element.querySelector('.reader-content');
    const contentStyle = getComputedStyle(content);
    const contentBox =
      element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return {
      fontSize: style.fontSize,
      lineHeight: style.lineHeight,
      background: style.backgroundColor,
      transform: contentStyle.transform,
      contentWidth: content.getBoundingClientRect().width,
      expectedWidth: contentBox * 0.6,
    };
  });
}

async function waitFullscreen(page, active) {
  await page.waitForFunction(
    (expected) => Boolean(document.fullscreenElement) === expected,
    active,
  );
  await page.waitForFunction(
    (expected) =>
      document.querySelector('#fullscreen-button').getAttribute('aria-pressed') === String(expected),
    active,
  );
}

function attachErrors(page) {
  const failures = [];
  page.on('pageerror', (error) => failures.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') failures.push(message.text());
  });
  return failures;
}

async function verifyWorkspace(page, base) {
  await page.goto(base);
  const initialViewport = page.viewportSize();

  try {
    for (const width of [360, 899, 900, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const layout = await page.evaluate(async () => {
        await document.fonts.ready;
        const editor = document.querySelector('.editor');
        const reader = document.querySelector('.reader');
        const display = reader.querySelector('.reader-display');
        const editorBox = editor.getBoundingClientRect();
        const readerBox = reader.getBoundingClientRect();
        const displayBox = display.getBoundingClientRect();
        const controlsBox = reader.querySelector('.reader-controls').getBoundingClientRect();
        return {
          fits: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          sideBySide: editorBox.right <= readerBox.left && editorBox.top === readerBox.top,
          readerAboveEditor: readerBox.bottom <= editorBox.top,
          displayTop: displayBox.top,
          displayAboveControls: displayBox.bottom <= controlsBox.top,
          displayBelowControls: displayBox.top >= controlsBox.bottom,
          background: getComputedStyle(document.body).backgroundColor,
          radius: getComputedStyle(reader).borderRadius,
          fonts: [...document.fonts]
            .filter((font) => font.status === 'loaded')
            .map((font) => font.family.replaceAll('"', '').replaceAll("'", '')),
        };
      });

      assert.ok(layout.fits, `La interfaz cabe en ${width} px`);
      if (width < 900) {
        assert.ok(layout.readerAboveEditor, 'En móvil el lector queda antes que el editor');
        assert.ok(layout.displayTop >= 0 && layout.displayTop <= 16, 'El visor queda junto al borde superior');
        assert.ok(layout.displayAboveControls, 'Los controles quedan debajo del visor en móvil');
      } else {
        assert.ok(layout.sideBySide, 'En escritorio el editor sigue a la izquierda del lector');
        assert.ok(layout.displayBelowControls, 'En escritorio los controles siguen encima del visor');
      }
      assert.equal(layout.background, 'rgb(7, 7, 22)');
      assert.equal(layout.radius, '0px');
      for (const font of ['Geist', 'Geist Mono', 'Geist Pixel']) {
        assert.ok(layout.fonts.includes(font), `Se carga la fuente local ${font}`);
      }
    }

    await page.setViewportSize({ width: 360, height: 800 });
    await page.keyboard.press('Tab');
    assert.ok(
      await page.locator('.reader-display').evaluate((display) => display === document.activeElement),
      'El visor recibe el primer foco de teclado en móvil',
    );

    const source = 'Primera línea del guion';
    await page.locator('#script').fill(`# ${source}`);
    await waitReader(page, 'ready');
    await page.evaluate(() => window.scrollTo(0, 0));
    const firstLine = page.locator('.reader-content h1');
    assert.equal(await firstLine.textContent(), source);
    assert.ok((await firstLine.boundingBox()).y <= 24, 'El texto empieza cerca del borde superior');
    await page.locator('#script').clear();

    await page.setViewportSize({ width: 1280, height: 800 });
    const signIn = page.getByRole('button', { name: 'Iniciar sesión' });
    await signIn.waitFor();
    await signIn.focus();
    await page.keyboard.press('Tab');
    const focused = await page.locator('#fullscreen-button').evaluate((button) => ({
      active: button === document.activeElement,
      outline: getComputedStyle(button).outlineStyle,
    }));
    assert.deepEqual(focused, { active: true, outline: 'solid' });
  } finally {
    await page.setViewportSize(initialViewport);
  }

  return 'visor junto al borde superior en móvil, paneles laterales en escritorio, estilos y fuentes MXVI y foco visible con teclado';
}

async function runV1(page, base, context) {
  const failures = attachErrors(page);
  const external = [];
  const dialogs = [];
  page.on('request', (request) => {
    if (request.url().includes('example.invalid')) external.push(request.url());
  });
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });
  await page.goto(base, { timeout: 15_000 });
  await page.locator('#script-file').setInputFiles(resolve(fixtures, 'guion.txt'));
  const editor = page.locator('#script');
  const reader = page.locator('.reader-content');
  const format = page.locator('#script-format');
  const error = page.locator('#script-error');
  const waitForText = (text) =>
    page.waitForFunction(
      (expected) => document.querySelector('.reader-content').textContent === expected,
      text,
    );
  const source = (await readFile(resolve(fixtures, 'guion.txt'), 'utf8')).replaceAll('\r\n', '\n');
  await waitForText(source);
  assert.equal(await editor.inputValue(), source);
  assert.equal(await format.inputValue(), 'text');
  assert.equal(
    await page.locator('.reader-display').evaluate((element) => getComputedStyle(element).whiteSpace),
    'pre-wrap',
  );
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
  await page.evaluate(() => navigator.clipboard.writeText('Línea pegada'));
  await editor.focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Control+v');
  await waitForText(source + 'Línea pegada');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('A');
  await waitForText(source + 'Línea pegadA');

  await page.locator('#script-file').setInputFiles(resolve(fixtures, 'guion.md'));
  await reader.getByRole('heading', { name: 'Guion de prueba' }).waitFor();
  assert.equal(await format.inputValue(), 'markdown');
  assert.equal(await reader.locator('ol > li').count(), 2);
  assert.equal(await reader.locator('ul > li').count(), 2);
  assert.equal(await reader.locator('strong').textContent(), 'negrita');
  assert.equal(await reader.locator('em').textContent(), 'énfasis');
  const markup = await reader.innerHTML();
  assert.ok((await reader.textContent()).includes("<script>alert('prueba-MD')</script>"));

  const before = await editor.inputValue();
  for (const [name, message] of [
    ['extension-invalida.csv', 'extensión'],
    ['utf8-invalido.txt', 'UTF-8'],
  ]) {
    await page.locator('#script-file').setInputFiles(resolve(fixtures, name));
    await error.filter({ hasText: message }).waitFor();
    assert.equal(await editor.inputValue(), before);
    assert.equal(await reader.innerHTML(), markup);
  }
  assert.deepEqual(failures, []);
  assert.deepEqual(external, []);
  assert.deepEqual(dialogs, []);
  return 'TXT/MD, HTML inerte, sin recursos remotos ni diálogos, .csv y UTF-8 inválido rechazados';
}

async function runV2a(page, base) {
  const failures = attachErrors(page);
  await page.goto(base, { timeout: 15_000 });
  await page.bringToFront();
  await page.locator('#script-file').setInputFiles(resolve(fixtures, 'guion-60-lineas.txt'));

  await setRange(page, '#pref-speed', 120);
  await setRange(page, '#pref-size', 2);
  await setRange(page, '#pref-line-height', 2);
  await setRange(page, '#pref-width', 60);
  await page.locator('#pref-mirror').check();
  await page.locator('#pref-theme').selectOption('light');

  let styles = await displayStyles(page);
  assert.equal(styles.fontSize, '32px');
  assert.equal(styles.lineHeight, '64px');
  assert.equal(styles.background, 'rgb(245, 242, 234)');
  assert.match(styles.transform, /^matrix\(-1,/);

  await page.locator('#pref-theme').selectOption('dark');
  styles = await displayStyles(page);
  assert.equal(styles.background, 'rgb(7, 7, 22)');

  const saved = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), storageKey));
  assert.deepEqual(saved, {
    speed: 120,
    fontSize: 2,
    lineHeight: 2,
    width: 60,
    theme: 'dark',
    mirrored: true,
    fullscreen: false,
  });

  const button = page.locator('#fullscreen-button');
  await button.click();
  await waitFullscreen(page, true);
  await page.evaluate(() => document.exitFullscreen());
  await waitFullscreen(page, false);
  await button.click();
  await waitFullscreen(page, true);

  await page.reload({ timeout: 15_000 });
  await page.bringToFront();
  await waitFullscreen(page, false);
  assert.equal(await page.locator('#pref-speed').inputValue(), '120');
  assert.equal(await page.locator('#pref-theme').inputValue(), 'dark');
  assert.equal(await page.locator('#pref-mirror').isChecked(), true);

  await page.locator('#script-file').setInputFiles(resolve(fixtures, 'guion-60-lineas.txt'));
  styles = await displayStyles(page);
  assert.equal(styles.fontSize, '32px');
  assert.match(styles.transform, /^matrix\(-1,/);

  await button.click();
  await waitFullscreen(page, true);
  await page.evaluate(() => document.exitFullscreen());
  await waitFullscreen(page, false);
  assert.deepEqual(failures, []);
  return 'ajustes, fondo, espejo y pantalla completa; preferencias conservadas tras recargar';
}

async function runV2b(page, base) {
  const failures = attachErrors(page);
  await page.goto(base, { timeout: 15_000 });
  await page.bringToFront();
  await page.locator('#script-file').setInputFiles(resolve(fixtures, 'guion-60-lineas.txt'));
  await waitReader(page, 'ready');

  await setRange(page, '#pref-speed', 30);
  await page.locator('#reader-toggle').click();
  await waitReader(page, 'running');
  const start = await scrollTop(page);
  await page.waitForTimeout(1200);
  const slow = await scrollTop(page);
  assert.ok(slow > start, 'avanza con velocidad baja');
  await setRange(page, '#pref-speed', 240);
  const beforeFast = await scrollTop(page);
  await page.waitForTimeout(1200);
  const fast = await scrollTop(page);
  assert.ok(fast - beforeFast > (slow - start) * 2, 'acelera sin saltar al inicio');

  await page.locator('.reader-display').click();
  await page.keyboard.press('Space');
  await waitReader(page, 'paused');
  const paused = await scrollTop(page);
  await page.waitForTimeout(500);
  assert.ok(Math.abs((await scrollTop(page)) - paused) <= 1, 'posición fija en pausa');

  const editor = page.locator('#script');
  await editor.click();
  const beforeText = (await editor.inputValue()).length;
  await page.keyboard.press('Space');
  assert.equal((await editor.inputValue()).length, beforeText + 1);
  assert.notEqual(await readerState(page), 'running');

  await waitReader(page, 'ready');
  await page.locator('#reader-toggle').focus();
  await page.keyboard.press('Space');
  await waitReader(page, 'running');
  await page.locator('.reader-display').click();
  await page.keyboard.press('Space');
  await waitReader(page, 'paused');

  const manualTarget = Math.min(await maxScroll(page), 300);
  await page.locator('.reader-display').evaluate((element, value) => {
    element.scrollTop = value;
  }, manualTarget);
  await page.waitForTimeout(150);
  assert.equal(await readerState(page), 'paused');
  await page.locator('#reader-toggle').click();
  await waitReader(page, 'running');
  await page.waitForTimeout(800);
  assert.ok((await scrollTop(page)) > manualTarget);

  await page.locator('#reader-restart').click();
  await waitReader(page, 'ready');
  assert.equal(await scrollTop(page), 0);
  await setRange(page, '#pref-speed', 300);
  await page.locator('#reader-toggle').click();
  await waitReader(page, 'running');
  await page.locator('.reader-display').hover();
  await page.mouse.wheel(0, 4000);
  await waitReader(page, 'finished', 12_000);
  const finalTop = await scrollTop(page);
  const bottom = await maxScroll(page);
  assert.ok(Math.abs(finalTop - bottom) <= 1, 'termina al fondo');
  await page.waitForTimeout(400);
  assert.equal(await scrollTop(page), finalTop, 'deja de avanzar al final');
  assert.deepEqual(failures, []);
  return 'velocidad en corrida, Espacio, desplazamiento manual, reinicio y final al fondo';
}

async function runB11(page, base) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(base);
  await page.evaluate((key) => localStorage.removeItem(key), storageKey);
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await page.locator('#script-format').selectOption('text');
  await page.locator('#script').fill('Línea 1\nLínea 2\nLínea 3\nLínea 4\nLínea 5\nLínea 6');

  const toggle = page.locator('#reader-toggle');
  await toggle.click();
  await waitReader(page, 'finished');
  await setRange(page, '#pref-speed', 100);
  assert.equal(await readerState(page), 'finished');
  assert.equal(await toggle.isDisabled(), true);

  for (const { selector, value, useSpace } of [
    { selector: '#pref-size', value: 5, useSpace: false },
    { selector: '#pref-line-height', value: 2, useSpace: true },
  ]) {
    const previousBottom = await scrollTop(page);
    assert.equal(previousBottom, await maxScroll(page));
    await setRange(page, selector, value);
    assert.ok((await maxScroll(page)) > previousBottom, 'el ajuste deja texto por recorrer');
    assert.equal(await readerState(page), 'paused');
    assert.equal(await toggle.textContent(), 'Reanudar lectura');
    assert.equal(await toggle.isEnabled(), true);
    await page.waitForTimeout(200);
    assert.equal(await scrollTop(page), previousBottom, 'el ajuste conserva la posición sin avanzar');

    if (useSpace) {
      await page.locator('.reader-display').focus();
      await page.keyboard.press('Space');
    } else {
      await toggle.click();
    }
    await waitReader(page, 'running');
    assert.ok((await scrollTop(page)) >= previousBottom, 'reanuda desde la posición visible');
    await waitReader(page, 'finished');
    assert.equal(await scrollTop(page), await maxScroll(page));
    assert.equal(await toggle.isDisabled(), true);
  }

  return 'Reanudar con el botón y Espacio tras ampliar el guion; final en el nuevo fondo';
}

async function runB12(page, base) {
  const width = 1280;
  await page.setViewportSize({ width, height: 900 });
  await page.goto(base);
  await page.evaluate((key) => localStorage.removeItem(key), storageKey);
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await page.locator('#script-format').selectOption('text');
  await page.locator('#script').fill(Array(9).fill('Un guion corto para probar la lectura.').join('\n'));

  const toggle = page.locator('#reader-toggle');
  const status = page.locator('.reader-status');
  for (const resume of [
    () => toggle.click(),
    () => page.locator('.reader-display').press('Space'),
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await page.locator('#reader-restart').click();
    await toggle.click();
    await waitReader(page, 'finished');
    const previousBottom = await scrollTop(page);
    assert.ok(previousBottom > 0);
    assert.equal(previousBottom, await maxScroll(page));

    await page.setViewportSize({ width, height: 780 });
    assert.ok((await maxScroll(page)) > previousBottom, 'reducir la altura deja texto por recorrer');
    await waitReader(page, 'paused', 3_000);
    assert.equal(await status.textContent(), 'Lectura pausada');
    assert.equal(await toggle.textContent(), 'Reanudar lectura');
    assert.equal(await toggle.isEnabled(), true);
    await page.waitForTimeout(200);
    assert.equal(await scrollTop(page), previousBottom, 'el visor conserva la posición sin avanzar');

    await resume();
    await waitReader(page, 'running');
    assert.ok((await scrollTop(page)) >= previousBottom, 'reanuda desde la posición visible');
    await waitReader(page, 'finished');
    assert.equal(await status.textContent(), 'Fin del guion');
    assert.equal(await scrollTop(page), await maxScroll(page));
    assert.equal(await toggle.isDisabled(), true);
  }

  await page.setViewportSize({ width, height: 900 });
  await page.waitForTimeout(200);
  assert.equal(await scrollTop(page), await maxScroll(page));
  assert.equal(await readerState(page), 'finished');
  assert.equal(await status.textContent(), 'Fin del guion');
  assert.equal(await toggle.isDisabled(), true);
  return 'cambio de altura con posición conservada, reanudación con el botón y Espacio, y final al fondo';
}

async function readMedia(page, href) {
  return page.evaluate(async (url) => {
    const response = await fetch(url);
    const blob = await response.blob();
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = URL.createObjectURL(blob);

    const waitForEvent = (events, timeoutMs) =>
      new Promise((done) => {
        const finish = () => {
          clearTimeout(timer);
          for (const event of events) video.removeEventListener(event, finish);
          done();
        };
        for (const event of events) video.addEventListener(event, finish, { once: true });
        const timer = setTimeout(finish, timeoutMs);
      });

    const waitForDimensions = async (timeoutMs) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (video.videoWidth > 0 && video.videoHeight > 0) return true;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return video.videoWidth > 0 && video.videoHeight > 0;
    };

    await waitForEvent(['loadedmetadata', 'error'], 5000);
    if (!Number.isFinite(video.duration) || video.duration === 0) {
      await new Promise((done) => {
        const finish = () => done();
        video.addEventListener('durationchange', () => {
          if (Number.isFinite(video.duration)) finish();
        });
        video.addEventListener('seeked', finish, { once: true });
        setTimeout(finish, 3000);
        try {
          video.currentTime = 1e7;
        } catch {
          finish();
        }
      });
    }
    if (video.videoWidth === 0 || video.videoHeight === 0) {
      await waitForEvent(['loadeddata', 'canplay', 'resize'], 3000);
      try {
        video.currentTime = 0.01;
      } catch {
        /* el medio puede no admitir búsqueda */
      }
      await waitForEvent(['seeked', 'loadeddata', 'resize'], 3000);
    }
    await waitForDimensions(8000);

    const out = {
      mime: blob.type,
      size: blob.size,
      duration: Number.isFinite(video.duration) ? video.duration : null,
      width: video.videoWidth,
      height: video.videoHeight,
    };
    URL.revokeObjectURL(video.src);
    return out;
  }, href);
}

async function runV3V4(page, base) {
  const failures = attachErrors(page);
  await page.goto(base, { timeout: 15_000 });
  await page.bringToFront();
  await page.locator('#script-file').setInputFiles(resolve(fixtures, 'guion-60-lineas.txt'));
  await waitReader(page, 'ready');

  await page.locator('.reader-display').evaluate((element) => {
    element.scrollTop = Math.floor((element.scrollHeight - element.clientHeight) / 2);
    element.dispatchEvent(new Event('scroll', { bubbles: true }));
  });
  const startTop = await scrollTop(page);
  assert.ok(startTop > 0);
  await setRange(page, '#pref-speed', 120);

  const startedAt = Date.now();
  await page.locator('#capture-toggle').click();
  await waitPhase(page, 'recording');
  await waitReader(page, 'running');
  await page.waitForTimeout(1500);
  assert.ok((await scrollTop(page)) > startTop, 'el texto avanza desde la posición actual');

  await page.locator('#reader-toggle').click();
  await waitReader(page, 'paused');
  const pausedTop = await scrollTop(page);
  const tick1 = seconds(await page.locator('#capture-timer').textContent());
  await page.waitForTimeout(2000);
  const tick2 = seconds(await page.locator('#capture-timer').textContent());
  assert.ok(tick2 > tick1, `el reloj sigue con la lectura pausada: ${tick1} -> ${tick2}`);
  assert.equal(await scrollTop(page), pausedTop);

  await page.locator('#reader-toggle').click();
  await waitReader(page, 'running');
  await page.waitForTimeout(3000);

  await page.locator('#capture-toggle').click();
  await waitPhase(page, 'ready');
  const wallSeconds = Math.round((Date.now() - startedAt) / 1000);
  const timerSeconds = seconds(await page.locator('#capture-timer').textContent());
  assert.ok(['paused', 'finished', 'running'].includes(await readerState(page)));
  assert.equal(await page.locator('#capture-download').isVisible(), true);
  const href = await page.locator('#capture-download').getAttribute('href');
  const filename = await page.locator('#capture-download').getAttribute('download');
  assert.ok(href && href.startsWith('blob:'));
  assert.match(filename, /\.(webm|mp4)$/);
  let media = await readMedia(page, href);
  for (let attempt = 1; attempt <= 3 && !(media.width > 0 && media.height > 0); attempt += 1) {
    await page.waitForTimeout(250);
    media = await readMedia(page, href);
  }
  assert.ok(media.size > 0, 'la toma no está vacía');
  assert.ok(media.width > 0 && media.height > 0, 'la toma contiene imagen');
  assert.ok(/webm|mp4/.test(media.mime), 'MIME de video: ' + media.mime);
  await page.waitForFunction(
    () => {
      const video = document.querySelector('#capture-preview');
      return Boolean(video && video.videoWidth > 0 && video.videoHeight > 0);
    },
    undefined,
    { timeout: 10_000 },
  );
  const previewVideo = await page.locator('#capture-preview').evaluate((video) => ({
    width: video.videoWidth,
    height: video.videoHeight,
  }));
  assert.ok(previewVideo.width > 0 && previewVideo.height > 0);

  await page.locator('#reader-restart').click();
  await waitReader(page, 'ready');
  await page.locator('#capture-toggle').click();
  await waitPhase(page, 'recording');
  await page.waitForTimeout(2500);
  await page.locator('#capture-toggle').click();
  await waitPhase(page, 'ready');
  assert.ok((await page.locator('#script').inputValue()).length > 0);
  assert.equal(await page.locator('#pref-speed').inputValue(), '120');
  const secondHref = await page.locator('#capture-download').getAttribute('href');
  assert.ok(secondHref && secondHref.startsWith('blob:'));

  await page.evaluate(() => {
    const mediaDevices = navigator.mediaDevices;
    if (!window.__originalGetUserMedia) {
      window.__originalGetUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);
    }
    window.__mediaError = 'NotAllowedError';
    Object.defineProperty(mediaDevices, 'getUserMedia', {
      configurable: true,
      value: async (...args) => {
        if (window.__mediaError) {
          throw new DOMException('Permiso denegado', window.__mediaError);
        }
        return window.__originalGetUserMedia(...args);
      },
    });
  });
  await page.locator('#reader-toggle').click();
  await waitReader(page, 'running');
  await page.locator('#capture-toggle').click();
  await waitPhase(page, 'error');
  assert.match(await page.locator('#capture-status').textContent(), /permiso/i);
  assert.equal(await readerState(page), 'running');
  assert.ok((await page.locator('#script').inputValue()).length > 0);

  await page.evaluate(() => {
    window.__mediaError = 'NotFoundError';
  });
  await page.locator('#capture-toggle').click();
  await waitPhase(page, 'error');
  assert.match(await page.locator('#capture-status').textContent(), /conecta|habilita|cámara|dispositivo|ausente/i);
  assert.ok((await page.locator('#script').inputValue()).length > 0);

  await page.evaluate(() => {
    window.__mediaError = null;
  });
  await page.locator('#capture-toggle').click();
  await waitPhase(page, 'recording');
  await page.waitForTimeout(1500);
  await page.locator('#capture-toggle').click();
  await waitPhase(page, 'ready');

  assert.deepEqual(failures, []);
  return {
    note: 'toma simulada con medios de prueba de Chromium; repetición y recuperación de permisos',
    mime: media.mime,
    extension: filename.slice(filename.lastIndexOf('.')),
    filename,
    wallSeconds,
    timerSeconds,
    mediaDuration: media.duration,
    width: media.width,
    height: media.height,
    size: media.size,
  };
}

async function runB10(page, base) {
  const failures = attachErrors(page);
  await page.goto(base, { timeout: 15_000 });
  await page.bringToFront();
  await page.evaluate(() => {
    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      await new Promise((resolve) => { window.allowMedia = resolve; });
      return getUserMedia(constraints);
    };
    const arrayBuffer = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function () {
      if (this.name !== 'demorado.txt') return arrayBuffer.call(this);
      return new Promise((resolve, reject) => {
        window.finishImport = (outcome) => {
          if (outcome === 'success') {
            resolve(new TextEncoder().encode('Guion obsoleto').buffer);
          } else {
            reject(new DOMException('Lectura demorada', 'NotReadableError'));
          }
        };
      });
    };
  });

  const file = page.locator('#script-file');
  const editor = page.locator('#script');
  const capture = page.locator('#capture-toggle');
  const original = Array.from({ length: 60 }, (_, line) => `**Línea ${line + 1}**`).join('\n\n');
  await editor.fill(original);
  await page.locator('#script-format').selectOption('markdown');
  await setRange(page, '#pref-speed', 5);

  const snapshot = () => page.evaluate(() => ({
    script: document.querySelector('#script').value,
    format: document.querySelector('#script-format').value,
    markup: document.querySelector('.reader-content').innerHTML,
    position: document.querySelector('.reader-display').scrollTop,
    message: document.querySelector('#script-error').textContent,
    invalid: document.querySelector('#script-file').getAttribute('aria-invalid'),
  }));

  async function checkLateImport(phase, outcome, before) {
    await page.evaluate((result) => window.finishImport(result), outcome);
    assert.deepEqual(await snapshot(), before, `Importación tardía: ${phase}, ${outcome}`);
  }

  for (const phase of ['requesting', 'recording', 'ready']) {
    for (const outcome of ['success', 'error']) {
      await page.locator('.reader-display').evaluate((element) => {
        element.scrollTop = 250;
        element.dispatchEvent(new Event('scroll'));
      });
      await waitReader(page, 'paused');
      await file.setInputFiles({ name: 'demorado.txt', mimeType: 'text/plain', buffer: Buffer.from('') });
      const before = await snapshot();
      assert.equal(before.script, original);
      assert.equal(before.format, 'markdown');
      assert.ok(before.position > 0);
      await capture.click();
      await waitPhase(page, 'requesting');
      if (phase === 'requesting') await checkLateImport(phase, outcome, before);

      await page.evaluate(() => window.allowMedia());
      await waitPhase(page, 'recording');
      await waitReader(page, 'running');
      await page.locator('#reader-toggle').click();
      await waitReader(page, 'paused');
      const paused = await snapshot();
      assert.ok(paused.position >= before.position);
      assert.deepEqual(paused, { ...before, position: paused.position });
      if (phase === 'recording') await checkLateImport(phase, outcome, paused);

      await page.waitForFunction(() => document.querySelector('#capture-timer').textContent !== '00:00');
      await capture.click();
      await waitPhase(page, 'ready');
      assert.deepEqual(await snapshot(), paused);
      if (phase === 'ready') await checkLateImport(phase, outcome, paused);
    }
  }

  await file.setInputFiles(resolve(fixtures, 'guion.txt'));
  const source = (await readFile(resolve(fixtures, 'guion.txt'), 'utf8')).replaceAll('\r\n', '\n');
  await page.waitForFunction(
    (expected) => document.querySelector('.reader-content').textContent === expected,
    source,
  );
  const imported = await snapshot();
  assert.equal(imported.script, source);
  assert.equal(imported.format, 'text');
  assert.equal(imported.position, 0);
  assert.equal(imported.message, '');
  assert.equal(imported.invalid, null);
  assert.deepEqual(failures, []);
  return 'éxito y error tardíos descartados durante permisos, grabación y después de finalizar; nueva importación válida';
}

try {
  process.env.VITE_SUPABASE_URL = libraryFixture.url;
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = libraryFixture.key;
  await mkdir(scratch, { recursive: true });
  tempDir = await mkdtemp(resolve(scratch, 'verify-e2e-'));
  const outDir = resolve(tempDir, 'dist');
  await build({
    root,
    logLevel: 'silent',
    build: { outDir },
  });
  server = await preview({
    root,
    logLevel: 'silent',
    build: { outDir },
    preview: { host: 'localhost', port: 0, strictPort: true },
  });
  const base = 'http://localhost:' + server.httpServer.address().port;
  results.base = base;


  for (const channel of channels) {
    const entry = { version: null };
    results.browsers[channel] = entry;

    browserContext = await chromium.launchPersistentContext(resolve(tempDir, channel), {
      channel,
      headless: true,
      timeout: 20_000,
      permissions: ['camera', 'microphone'],
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    });
    try {
      entry.version = browserContext.browser().version();
      const page = browserContext.pages()[0];
      page.setDefaultTimeout(15_000);
      entry.design = await verifyWorkspace(page, base);
      entry.V1 = await runV1(page, base, browserContext);
      entry.B10 = await runB10(page, base);
      entry.V2a = await runV2a(page, base);
      entry.V2b = await runV2b(page, base);
      entry.B11 = await runB11(page, base);
      entry.B12 = await runB12(page, base);
      entry.V3V4 = await runV3V4(page, base);
      await verifyScriptLibrary(page, base);
      entry.library = 'guarda, reintenta, reabre, actualiza y filtra los guiones';
      console.log(`${channel} ${entry.version} · V1–V4, B10–B12 y biblioteca aprobados`);
    } finally {
      await browserContext.close();
      browserContext = undefined;
    }
  }

  console.log(JSON.stringify(results, null, 2));
} catch (error) {
  console.error('La verificación e2e falló:');
  console.error(error);
  process.exitCode = 1;
} finally {
  clearTimeout(watchdog);
  await cleanup();
}
