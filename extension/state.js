const MAX_IMAGE_LENGTH = 16 * 1024 * 1024;
export const MAX_TITLE_LENGTH = 1024;
export const defaultWallpaper = () => ({ image: null, fit: 'cover', scale: 1, x: 0.5, y: 0.5 });
export const defaultState = () => ({
  version: 1, bookmarks: [],
  appearance: { size: 72, opacity: 1, snap: false, wallpaper: defaultWallpaper() }
});

function invalid(field) {
  throw new Error(`Invalid ${field} in settings.`);
}

function range(value, min, max, field) {
  if (!Number.isFinite(value) || value < min || value > max) invalid(field);
  return value;
}

function record(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(field);
  return value;
}

function optionalBoolean(value, field) {
  if (typeof value !== 'boolean') invalid(field);
  return value;
}

function bookmarkStyle(bookmark) {
  const style = {};
  if (bookmark.size !== undefined) style.size = range(bookmark.size, 36, 104, 'bookmark icon size');
  if (bookmark.opacity !== undefined) style.opacity = range(bookmark.opacity, 0.2, 1, 'bookmark opacity');
  if (bookmark.showLabel !== undefined) style.showLabel = optionalBoolean(bookmark.showLabel, 'bookmark label');
  if (bookmark.background !== undefined) {
    if (typeof bookmark.background !== 'string' || !/^(?:none|#[a-f\d]{6})$/i.test(bookmark.background)) {
      invalid('bookmark background');
    }
    style.background = bookmark.background;
  }
  return style;
}

function decodePresets(value) {
  if (!Array.isArray(value)) invalid('layout presets');
  const names = new Set();
  return value.map(entry => {
    const preset = record(entry, 'layout preset');
    const { name, positions } = preset;
    if (typeof name !== 'string' || !name.trim() || name.length > 64 || names.has(name.trim())) invalid('preset name');
    names.add(name.trim());
    if (!Array.isArray(positions)) invalid('preset positions');
    const ids = new Set();
    return { name: name.trim(), positions: positions.map(entry => {
      const { id, x, y } = record(entry, 'preset position');
      if (typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id) || ids.has(id)) invalid('preset bookmark ID');
      ids.add(id);
      return { id, x: range(x, 0, 1, 'preset position'), y: range(y, 0, 1, 'preset position') };
    }) };
  });
}

export function isImageDataURL(value) {
  return typeof value === 'string' && value.length <= MAX_IMAGE_LENGTH &&
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

function image(value, field) {
  if (value === null) return null;
  if (!isImageDataURL(value)) invalid(field);
  return value;
}

export function bookmarkURL(value) {
  const input = value.trim();
  const hostWithPort = /^(?:localhost|[^/?#:\s]+\.[^/?#:\s]+):\d+(?:[/?#]|$)/i.test(input);
  const candidate = /^[a-z][a-z\d+.-]*:/i.test(input) && !hostWithPort
    ? input : `https://${input}`;
  try {
    const url = new URL(candidate);
    if (!input || !['https:', 'http:'].includes(url.protocol) ||
        url.username || url.password || url.href.length > 4096) throw new Error();
    return url.href;
  } catch {
    throw new Error('Enter a valid HTTP or HTTPS website address.');
  }
}

export function decodeSettings(value) {
  const source = record(value, 'file');
  if (source.version !== 1) throw new Error('This settings file is from an unsupported version.');
  if (!Array.isArray(source.bookmarks)) invalid('bookmark list');
  const ids = new Set();
  const bookmarks = source.bookmarks.map(entry => {
    const bookmark = record(entry, 'bookmark');
    const { id, title, url, x, y, icon } = bookmark;
    if (typeof id !== 'string' || !/^[\w-]{1,80}$/.test(id) || ids.has(id)) invalid('bookmark ID');
    ids.add(id);
    if (typeof title !== 'string' || !title.trim() || title.length > MAX_TITLE_LENGTH) invalid('bookmark title');
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url) || url.length > 4096) invalid('bookmark address');
    return {
      id, title: title.trim(), url: bookmarkURL(url),
      x: range(x, 0, 1, 'bookmark position'), y: range(y, 0, 1, 'bookmark position'),
      icon: image(icon, 'custom icon'), ...bookmarkStyle(bookmark)
    };
  });

  const appearance = record(source.appearance, 'appearance');
  const wallpaper = record(appearance.wallpaper, 'wallpaper');
  if (typeof appearance.snap !== 'boolean') invalid('snap-to-grid option');
  if (!['cover', 'contain', 'window'].includes(wallpaper.fit)) invalid('wallpaper sizing');
  const settings = {
    version: 1, bookmarks,
    appearance: {
      size: range(appearance.size, 36, 104, 'icon size'),
      opacity: range(appearance.opacity, 0.2, 1, 'icon opacity'),
      snap: appearance.snap,
      wallpaper: {
        image: image(wallpaper.image, 'wallpaper image'), fit: wallpaper.fit,
        scale: range(wallpaper.scale, 1, 3, 'wallpaper scale'),
        x: range(wallpaper.x, 0, 1, 'wallpaper position'),
        y: range(wallpaper.y, 0, 1, 'wallpaper position')
      }
    }
  };
  for (const field of ['smart', 'preventOverlap', 'showLabels']) {
    if (appearance[field] !== undefined) settings.appearance[field] = optionalBoolean(appearance[field], field);
  }
  if (appearance.grid !== undefined) settings.appearance.grid = range(appearance.grid, 8, 96, 'grid spacing');
  if (source.presets !== undefined) settings.presets = decodePresets(source.presets);
  return settings;
}

export function encodeSettings(state) {
  return JSON.stringify(state, null, 2);
}

export function importSettings(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Choose a valid settings JSON file.');
  }
  return decodeSettings(data);
}

export function changeBookmark(state, id, fields) {
  return {
    ...state,
    bookmarks: state.bookmarks.map(bookmark => bookmark.id === id ? { ...bookmark, ...fields } : bookmark)
  };
}
