import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DOWNLOAD_ERRORS,
  baseMimeType,
  createDownloadController,
  extensionForMimeType,
  formatDownloadName,
} from '../src/download.js';

function fakeUrls() {
  let counter = 0;
  const created = [];
  const revoked = [];
  return {
    createObjectURL(blob) {
      const url = 'blob:fake-' + ++counter;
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

function controller() {
  const urls = fakeUrls();
  const download = createDownloadController({
    createObjectURL: urls.createObjectURL,
    revokeObjectURL: urls.revokeObjectURL,
    now: () => new Date(2026, 10, 30, 17, 5, 9),
  });
  return { download, urls };
}

test('reconoce la extensión desde el contenedor del MIME', () => {
  assert.equal(baseMimeType('Video/WebM; codecs=vp8,opus'), 'video/webm');
  assert.equal(extensionForMimeType('video/webm;codecs=vp8,opus'), '.webm');
  assert.equal(extensionForMimeType('video/mp4'), '.mp4');
  assert.equal(extensionForMimeType('video/quicktime'), '');
  assert.equal(extensionForMimeType(''), '');
  assert.equal(extensionForMimeType(undefined), '');
});

test('genera un nombre fechado con la extensión del MIME', () => {
  assert.equal(
    formatDownloadName('video/webm', new Date(2026, 0, 2, 3, 4, 5)),
    'toma-2026-01-02_03-04-05.webm',
  );
  assert.equal(
    formatDownloadName('video/mp4', new Date(2026, 11, 31, 23, 59, 59)),
    'toma-2026-12-31_23-59-59.mp4',
  );
  assert.equal(
    formatDownloadName('application/octet-stream', new Date(2026, 5, 1, 0, 0, 0)),
    'toma-2026-06-01_00-00-00',
  );
});

test('expone un enlace con URL y nombre y conserva la URL entre consultas', () => {
  const { download, urls } = controller();
  const blob = new Blob(['hola'], { type: 'video/webm' });

  const stored = download.setTake({ blob, mimeType: 'video/webm' });
  assert.equal(stored.ok, true);
  assert.equal(stored.take.filename, 'toma-2026-11-30_17-05-09.webm');
  assert.equal(stored.take.mimeType, 'video/webm');
  assert.equal(urls.created.length, 1);

  const link = download.getLink();
  assert.deepEqual(link, {
    href: urls.created[0].url,
    download: 'toma-2026-11-30_17-05-09.webm',
  });
  assert.equal(download.getLink().href, link.href);
  assert.equal(download.getUrl(), link.href);
  assert.equal(urls.created.length, 1);
});

test('rechaza un archivo vacío sin crear URL', () => {
  const { download, urls } = controller();
  const result = download.setTake({ blob: new Blob([]), mimeType: 'video/webm' });
  assert.equal(result.ok, false);
  assert.equal(result.error, DOWNLOAD_ERRORS.EMPTY);
  assert.equal(download.getTake(), null);
  assert.equal(urls.created.length, 0);
});

test('al reemplazar la toma revoca la URL anterior', () => {
  const { download, urls } = controller();
  const first = download.setTake({ blob: new Blob(['uno'], { type: 'video/webm' }) });
  const firstUrl = first.take.url;

  const second = download.setTake({ blob: new Blob(['dos'], { type: 'video/mp4' }) });
  assert.equal(second.ok, true);
  assert.notEqual(second.take.url, firstUrl);
  assert.deepEqual(urls.revoked, [firstUrl]);
  assert.equal(download.getUrl(), second.take.url);
});

test('suspende y recrea la URL de la misma toma', () => {
  const { download, urls } = controller();
  const first = download.setTake({ blob: new Blob(['uno'], { type: 'video/webm' }) });
  const firstUrl = first.take.url;

  assert.equal(download.suspend(), true);
  assert.equal(download.getUrl(), null);
  assert.ok(download.getTake());
  assert.deepEqual(urls.revoked, [firstUrl]);

  const restored = download.restore();
  assert.notEqual(restored, firstUrl);
  assert.equal(download.getUrl(), restored);
  assert.equal(urls.created.length, 2);
  assert.equal(download.restore(), restored);
});

test('clear revoca la URL y descarta la toma', () => {
  const { download, urls } = controller();
  const stored = download.setTake({ blob: new Blob(['uno'], { type: 'video/webm' }) });
  assert.equal(download.clear(), true);
  assert.deepEqual(urls.revoked, [stored.take.url]);
  assert.equal(download.getTake(), null);
  assert.equal(download.getUrl(), null);
  assert.equal(download.clear(), false);
});
