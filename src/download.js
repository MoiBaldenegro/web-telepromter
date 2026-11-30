export const DOWNLOAD_EXTENSIONS = Object.freeze({
  'video/webm': '.webm',
  'video/mp4': '.mp4',
});

export const DOWNLOAD_ERRORS = Object.freeze({
  EMPTY: 'La toma quedó vacía y no se puede descargar.',
});

export function baseMimeType(mimeType) {
  if (typeof mimeType !== 'string') return '';
  return mimeType.split(';')[0].trim().toLowerCase();
}

export function extensionForMimeType(mimeType) {
  return DOWNLOAD_EXTENSIONS[baseMimeType(mimeType)] ?? '';
}

function pad(value) {
  return String(value).padStart(2, '0');
}

export function formatDownloadName(mimeType, date = new Date()) {
  const value = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const day = [value.getFullYear(), pad(value.getMonth() + 1), pad(value.getDate())].join('-');
  const time = [pad(value.getHours()), pad(value.getMinutes()), pad(value.getSeconds())].join('-');
  return 'toma-' + day + '_' + time + extensionForMimeType(mimeType);
}

export function createDownloadController({
  createObjectURL,
  revokeObjectURL,
  now = () => new Date(),
} = {}) {
  const createUrl =
    createObjectURL ?? ((blob) => globalThis.URL.createObjectURL(blob));
  const revokeUrl =
    revokeObjectURL ?? ((url) => globalThis.URL.revokeObjectURL(url));

  let take = null;

  function snapshot() {
    if (!take) return null;
    return {
      blob: take.blob,
      mimeType: take.mimeType,
      url: take.url,
      filename: take.filename,
      size: take.size,
    };
  }

  function revokeCurrentUrl() {
    if (!take || !take.url) return false;
    const url = take.url;
    take.url = null;
    try {
      revokeUrl(url);
    } catch {
      // Una URL que ya no puede revocarse no impide descartar la toma.
    }
    return true;
  }

  function clear() {
    if (!take) return false;
    revokeCurrentUrl();
    take = null;
    return true;
  }

  function setTake({ blob, mimeType } = {}) {
    if (!blob) {
      return { ok: false, error: DOWNLOAD_ERRORS.EMPTY, take: snapshot() };
    }

    const size = typeof blob.size === 'number' ? blob.size : 0;
    if (size === 0) {
      return { ok: false, error: DOWNLOAD_ERRORS.EMPTY, take: snapshot() };
    }

    clear();
    const type =
      typeof blob.type === 'string' && blob.type
        ? blob.type
        : typeof mimeType === 'string'
          ? mimeType
          : '';
    take = {
      blob,
      mimeType: type,
      url: createUrl(blob),
      filename: formatDownloadName(type, now()),
      size,
    };
    return { ok: true, error: null, take: snapshot() };
  }

  function suspend() {
    return revokeCurrentUrl();
  }

  function restore() {
    if (!take) return null;
    if (!take.url) take.url = createUrl(take.blob);
    return take.url;
  }

  return {
    setTake,
    clear,
    suspend,
    restore,
    getTake: snapshot,
    getUrl: () => (take ? take.url : null),
    getLink: () => (take ? { href: take.url, download: take.filename } : null),
  };
}
