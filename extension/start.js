import { GRID, makeLayout, nextPosition, toPixels, wallpaperFrame } from './layout.js';
import {
  bookmarkURL, changeBookmark, defaultState, defaultWallpaper, encodeSettings, importSettings, MAX_TITLE_LENGTH
} from './state.js';
import { openStore } from './store.js';
import { setBookmarkImage, uploadImage } from './images.js';
import { appendSafariBookmarks, readSafariBookmarks } from './safari-bookmarks.js';
import { bookmarkFrame, moveGroup } from './spatial.js';
import { createLayoutEditor } from './layout-editor.js';
import { sampleWallpaper } from './materials.js';

const $ = id => document.getElementById(id);
const canvas = $('canvas');
const edit = $('edit');
const wallpaperImage = $('wallpaper-image');
const bookmarkDialog = $('bookmark-dialog');
const settingsDialog = $('settings-dialog');
const importDialog = $('import-dialog');
const tiles = new Map();
const selection = new Set();
const menu = $('bookmark-menu');
let menuBookmark;
let layoutPreview;
$('bookmark-title').maxLength = MAX_TITLE_LENGTH;
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('start-page-settings') : null;

let store;
let state = defaultState();
let editing = false;
let drag;
let suppressClick = false;
let selectedId;
let selectedIcon;
let importCandidate;
let generation = 0;
let statusTimer;
let iconRead = 0;
let wallpaperRead = 0;
let wallpaperSampler = null;
let wallpaperProjection = null;
let sampledWallpaper = null;

function showMessage(element, message = '') {
  element.textContent = message;
  element.hidden = !message;
}

function status(message) {
  clearTimeout(statusTimer);
  showMessage($('status'), message);
  if (message) statusTimer = setTimeout(() => showMessage($('status')), 4500);
}

function canvasBounds() {
  return { width: canvas.clientWidth, height: canvas.clientHeight };
}

function tileLayout(bookmark) {
  return makeLayout(canvas.clientWidth, canvas.clientHeight, bookmark.size ?? state.appearance.size);
}

function place(tile, point, layout) {
  const { left, top } = toPixels(point, layout);
  const density = window.devicePixelRatio || 1;
  Object.assign(tile.style, {
    left: `${Math.round(left * density) / density}px`, top: `${Math.round(top * density) / density}px`,
    width: `${layout.tileWidth}px`, height: `${layout.tileHeight}px`
  });
  if (!drag) paintTileMaterial(tile, left, top, layout.tileWidth);
}

function paintTileMaterial(tile, left, top, width) {
  const iconSize = Math.min(width, Number(tile.dataset.iconSize));
  const iconLeft = left + (width - iconSize) / 2;
  const sample = wallpaperProjection && wallpaperSampler;
  const tileTone = sample?.(wallpaperProjection, iconLeft, top, iconSize, iconSize);
  const labelTone = sample?.(wallpaperProjection, iconLeft, top + iconSize + 6, iconSize, 25);
  for (const [key, tone] of [['tone', tileTone], ['labelTone', labelTone]]) {
    if (tone == null) delete tile.dataset[key];
    else tile.dataset[key] = tone < 0.53 ? 'dark' : 'light';
  }
}

function paintWallpaper(wallpaper = state.appearance.wallpaper, refreshTiles = true) {
  wallpaperProjection = null;
  if (!wallpaper.image) {
    wallpaperImage.hidden = true;
    wallpaperImage.removeAttribute('src');
    return;
  }
  if (wallpaperImage.getAttribute('src') !== wallpaper.image) {
    wallpaperImage.hidden = true;
    wallpaperImage.src = wallpaper.image;
  }
  if (!wallpaperImage.complete || !wallpaperImage.naturalWidth) return;
  const frame = wallpaperFrame(canvas.clientWidth, canvas.clientHeight,
    wallpaperImage.naturalWidth, wallpaperImage.naturalHeight, wallpaper, window.outerHeight);
  for (const [property, value] of Object.entries(frame)) wallpaperImage.style[property] = `${value}px`;
  wallpaperImage.hidden = false;
  wallpaperProjection = frame;
  if (sampledWallpaper !== wallpaper.image) {
    sampledWallpaper = wallpaper.image;
    wallpaperSampler = sampleWallpaper(wallpaperImage);
  }
  if (refreshTiles) {
    for (const tile of tiles.values()) {
      if (tile.style.left) paintTileMaterial(tile, parseFloat(tile.style.left), parseFloat(tile.style.top), parseFloat(tile.style.width));
    }
  }
}

function buildTile(bookmark) {
  const tile = document.createElement('a');
  tile.className = 'tile';
  tile.dataset.id = bookmark.id;
  tile.draggable = false;
  const symbol = document.createElement('span');
  symbol.className = 'tile-symbol';
  symbol.setAttribute('aria-hidden', 'true');
  const initial = document.createElement('span');
  initial.className = 'tile-initial';
  const image = document.createElement('img');
  image.alt = '';
  image.referrerPolicy = 'no-referrer';
  image.hidden = true;
  image.draggable = false;
  const label = document.createElement('span');
  label.className = 'tile-label';
  symbol.append(initial, image);
  tile.append(symbol, label);
  canvas.append(tile);
  return tile;
}

function paint() {
  const appearance = state.appearance;
  canvas.style.setProperty('--icon-size', `${appearance.size}px`);
  canvas.style.setProperty('--icon-opacity', appearance.opacity);
  canvas.style.setProperty('--grid-spacing', `${appearance.grid ?? GRID}px`);
  canvas.classList.toggle('with-grid', appearance.snap);
  paintWallpaper(appearance.wallpaper, false);
  const ids = new Set(state.bookmarks.map(bookmark => bookmark.id));
  for (const [id, tile] of tiles) {
    if (!ids.has(id)) {
      tile.remove();
      tiles.delete(id);
      selection.delete(id);
    }
  }
  for (const bookmark of state.bookmarks) {
    const tile = tiles.get(bookmark.id) ?? buildTile(bookmark);
    tiles.set(bookmark.id, tile);
    if (editing) {
      tile.removeAttribute('href');
      tile.tabIndex = 0;
      tile.setAttribute('role', 'button');
    } else {
      tile.href = bookmark.url;
      tile.removeAttribute('tabindex');
      tile.removeAttribute('role');
    }
    const label = tile.querySelector('.tile-label');
    label.textContent = bookmark.title;
    label.hidden = appearance.showLabels === false || bookmark.showLabel === false;
    tile.setAttribute('aria-label', bookmark.title);
    tile.classList.toggle('selected', editing && selection.has(bookmark.id));
    if (editing) tile.setAttribute('aria-pressed', String(selection.has(bookmark.id)));
    else tile.removeAttribute('aria-pressed');
    if (bookmark.size === undefined) tile.style.removeProperty('--icon-size');
    else tile.style.setProperty('--icon-size', `${bookmark.size}px`);
    tile.dataset.iconSize = bookmark.size ?? appearance.size;
    if (bookmark.opacity === undefined) tile.style.removeProperty('--icon-opacity');
    else tile.style.setProperty('--icon-opacity', bookmark.opacity);
    if (bookmark.background === undefined) tile.style.removeProperty('--icon-background');
    else tile.style.setProperty('--icon-background', bookmark.background === 'none' ? 'transparent' : bookmark.background);
    tile.classList.toggle('background-override', bookmark.background !== undefined);
    tile.title = bookmark.title;
    setBookmarkImage(tile, bookmark);
    const point = drag?.solution?.positions.get(bookmark.id) ?? layoutPreview?.get(bookmark.id) ?? bookmark;
    place(tile, point, tileLayout(bookmark));
  }
}

function setEditing(value) {
  if (!value) {
    clearDrag();
    selection.clear();
    if (menu.matches(':popover-open')) menu.hidePopover();
  }
  editing = value;
  canvas.classList.toggle('editing', value);
  edit.setAttribute('aria-pressed', String(value));
  edit.setAttribute('aria-label', value ? 'Done' : 'Edit');
  edit.textContent = value ? 'Done' : 'Edit';
  $('add-bookmark').hidden = !value;
  $('open-layout').hidden = !value;
  $('open-settings').hidden = !value;
  paint();
}

async function commit(change) {
  const updated = await store.update(change);
  generation++;
  state = updated;
  paint();
  channel?.postMessage('changed');
}

const layouts = createLayoutEditor({
  getState: () => state, commit, bounds: canvasBounds, selected: () => selection, report: status,
  preview: points => {
    layoutPreview = points;
    paint();
  }
});

async function refresh() {
  if (!store || drag) return;
  const currentGeneration = ++generation;
  try {
    const latest = await store.read();
    if (currentGeneration === generation && !drag) {
      state = latest;
      paint();
    }
  } catch {
    status('Could not reload saved settings.');
  }
}

function reportSaveFailure() {
  paint();
  status('Could not save your changes.');
}

function findBookmark(id) {
  return state.bookmarks.find(bookmark => bookmark.id === id);
}

function openBookmark(bookmark) {
  if (bookmarkDialog.open) return;
  selectedId = bookmark?.id;
  selectedIcon = bookmark?.icon ?? null;
  iconRead++;
  $('bookmark-heading').textContent = selectedId ? 'Edit Bookmark' : 'Add Bookmark';
  $('bookmark-title').value = bookmark?.title ?? '';
  $('bookmark-url').value = bookmark?.url ?? '';
  $('icon-file').value = '';
  $('bookmark-form').querySelector('[type=submit]').disabled = false;
  $('reset-icon').hidden = !selectedIcon;
  $('bookmark-label-visible').checked = bookmark?.showLabel !== false;
  $('bookmark-size-custom').checked = bookmark?.size !== undefined;
  $('bookmark-size').value = bookmark?.size ?? state.appearance.size;
  $('bookmark-opacity-custom').checked = bookmark?.opacity !== undefined;
  $('bookmark-opacity').value = 100 * (bookmark?.opacity ?? state.appearance.opacity);
  $('bookmark-background').value = bookmark?.background === 'none' ? 'none' : bookmark?.background ? 'color' : 'default';
  $('bookmark-color').value = bookmark?.background?.startsWith('#') ? bookmark.background : '#707379';
  bookmarkStyleControls();
  $('delete-bookmark').hidden = !selectedId;
  showMessage($('bookmark-error'));
  bookmarkDialog.showModal();
  $(selectedId ? 'bookmark-title' : 'bookmark-url').focus();
}

function bookmarkStyleControls() {
  $('bookmark-size').disabled = !$('bookmark-size-custom').checked;
  $('bookmark-opacity').disabled = !$('bookmark-opacity-custom').checked;
  $('bookmark-color').hidden = $('bookmark-background').value !== 'color';
}

for (const id of ['bookmark-size-custom', 'bookmark-opacity-custom', 'bookmark-background']) {
  $(id).addEventListener('change', bookmarkStyleControls);
}

function tileFrom(event) {
  return event.target.closest?.('.tile');
}

function selectOne(id) {
  selection.clear();
  selection.add(id);
}

function showGuides(guides = {}) {
  const horizontal = $('guide-x');
  const vertical = $('guide-y');
  horizontal.hidden = guides.x === undefined;
  vertical.hidden = guides.y === undefined;
  if (!horizontal.hidden) horizontal.style.left = `${guides.x}px`;
  if (!vertical.hidden) vertical.style.top = `${guides.y}px`;
  $('guides').hidden = horizontal.hidden && vertical.hidden;
}

canvas.addEventListener('pointerdown', event => {
  suppressClick = false;
  const tile = tileFrom(event);
  if (!editing || !tile || event.button !== 0 || !event.isPrimary || drag ||
      event.shiftKey || event.metaKey || event.ctrlKey) return;
  const id = tile.dataset.id;
  const area = canvasBounds();
  const frames = state.bookmarks.map(bookmark => bookmarkFrame(bookmark, area, state.appearance));
  const group = selection.has(id) ? selection : new Set([id]);
  const moving = frames.filter(frame => group.has(frame.id));
  const picked = moving.findIndex(frame => frame.id === id);
  if (picked > 0) moving.unshift(moving.splice(picked, 1)[0]);
  drag = {
    tile, moving, stationary: frames.filter(frame => !group.has(frame.id)),
    pointer: event.pointerId, startX: event.clientX, startY: event.clientY,
    last: { x: 0, y: 0 }
  };
  tile.setPointerCapture(event.pointerId);
});

function movePointer(event) {
  if (!drag || drag.pointer !== event.pointerId) return;
  const requested = { x: event.clientX - drag.startX, y: event.clientY - drag.startY };
  if (!drag.solution && Math.hypot(requested.x, requested.y) < 4) return;
  if (!drag.solution) {
    if (!selection.has(drag.tile.dataset.id)) selectOne(drag.tile.dataset.id);
    for (const { id } of drag.moving) tiles.get(id)?.classList.add('dragging');
    for (const [id, tile] of tiles) tile.classList.toggle('selected', selection.has(id));
  }
  drag.pointerEvent = event;
  const { smart, snap, grid, preventOverlap } = state.appearance;
  drag.solution = moveGroup(drag.moving, drag.stationary, requested, drag.last, {
    smart: smart !== false, snap, grid: grid ?? GRID, preventOverlap: preventOverlap !== false, bypass: event.altKey
  });
  drag.last = drag.solution.delta;
  showGuides(drag.solution.guides);
  const snapped = Object.values(drag.solution.guides).some(value => value !== undefined);
  for (const frame of drag.moving) {
    const tile = tiles.get(frame.id);
    tile.classList.toggle('snapping', snapped);
    place(tile, drag.solution.positions.get(frame.id), frame.layout);
  }
}

function clearDrag() {
  if (!drag) return;
  for (const frame of drag.moving) tiles.get(frame.id)?.classList.remove('dragging', 'snapping');
  drag = undefined;
  showGuides();
}

canvas.addEventListener('pointermove', movePointer);
canvas.addEventListener('pointerup', event => {
  if (!drag || drag.pointer !== event.pointerId) return;
  movePointer(event);
  const { moving, solution } = drag;
  clearDrag();
  suppressClick = Boolean(solution);
  if (solution) {
    const original = new Map(moving.map(frame => [frame.id, frame.bookmark]));
    layouts.apply(solution.positions, original).then(saved => { if (!saved) paint(); });
  } else {
    refresh();
  }
});

function cancelDrag(event) {
  if (!drag || drag.pointer !== event.pointerId) return;
  clearDrag();
  paint();
  refresh();
}

canvas.addEventListener('pointercancel', cancelDrag);
canvas.addEventListener('lostpointercapture', cancelDrag);
canvas.addEventListener('click', event => {
  if (!editing) return;
  const tile = tileFrom(event);
  if (suppressClick && event.detail) return;
  if (!tile) {
    selection.clear();
    paint();
    return;
  }
  event.preventDefault();
  const id = tile.dataset.id;
  if (event.metaKey || event.shiftKey) {
    if (selection.has(id)) selection.delete(id);
    else selection.add(id);
  } else {
    selectOne(id);
  }
  paint();
});

canvas.addEventListener('dblclick', event => {
  const bookmark = findBookmark(tileFrom(event)?.dataset.id);
  if (editing && bookmark) openBookmark(bookmark);
});

function showBookmarkMenu(tile, x, y) {
  menuBookmark = tile.dataset.id;
  if (!selection.has(menuBookmark)) selectOne(menuBookmark);
  paint();
  const bookmark = findBookmark(menuBookmark);
  $('toggle-bookmark-label').textContent = bookmark.showLabel === false ? 'Show Label' : 'Hide Label';
  $('use-bookmark-favicon').hidden = !bookmark.icon;
  if (!menu.matches(':popover-open')) menu.showPopover();
  menu.style.left = `${Math.max(4, Math.min(x, innerWidth - menu.offsetWidth - 4))}px`;
  menu.style.top = `${Math.max(4, Math.min(y, innerHeight - menu.offsetHeight - 4))}px`;
  $('customize-bookmark').focus();
}

canvas.addEventListener('contextmenu', event => {
  const tile = tileFrom(event);
  if (!editing || !tile) return;
  event.preventDefault();
  showBookmarkMenu(tile, event.clientX, event.clientY);
});

menu.addEventListener('keydown', event => {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
  event.preventDefault();
  const buttons = Array.from(menu.querySelectorAll('button:not([hidden])'));
  const step = event.key === 'ArrowUp' ? -1 : 1;
  buttons[(buttons.indexOf(document.activeElement) + buttons.length + step) % buttons.length].focus();
});

$('customize-bookmark').addEventListener('click', () => {
  menu.hidePopover();
  const bookmark = findBookmark(menuBookmark);
  if (bookmark) openBookmark(bookmark);
});

$('toggle-bookmark-label').addEventListener('click', () => {
  const bookmark = findBookmark(menuBookmark);
  menu.hidePopover();
  if (bookmark) commit(latest => changeBookmark(latest, bookmark.id,
    { showLabel: bookmark.showLabel === false })).catch(reportSaveFailure);
});

$('use-bookmark-favicon').addEventListener('click', () => {
  const id = menuBookmark;
  menu.hidePopover();
  commit(latest => changeBookmark(latest, id, { icon: null })).catch(reportSaveFailure);
});

const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
canvas.addEventListener('keydown', event => {
  const tile = tileFrom(event);
  if (!editing || !tile || drag) return;
  const id = tile.dataset.id;
  if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
    event.preventDefault();
    const box = tile.getBoundingClientRect();
    showBookmarkMenu(tile, box.left, box.bottom);
    return;
  }
  if (event.key === ' ' && (event.metaKey || event.shiftKey)) {
    event.preventDefault();
    if (selection.has(id)) selection.delete(id);
    else selection.add(id);
    paint();
    return;
  }
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    const bookmark = findBookmark(id);
    if (bookmark) openBookmark(bookmark);
    return;
  }
  const direction = directions[event.key];
  if (!direction) return;
  event.preventDefault();
  const area = canvasBounds();
  const frames = state.bookmarks.map(bookmark => bookmarkFrame(bookmark, area, state.appearance));
  const moving = frames.filter(frame => selection.has(id) ? selection.has(frame.id) : frame.id === id);
  const movingIds = new Set(moving.map(frame => frame.id));
  const stationary = frames.filter(frame => !movingIds.has(frame.id));
  const { snap, grid, preventOverlap } = state.appearance;
  const step = snap || event.shiftKey ? grid ?? GRID : 4;
  const solution = moveGroup(moving, stationary, { x: direction[0] * step, y: direction[1] * step },
    { x: 0, y: 0 }, { smart: false, snap: false, grid, preventOverlap: preventOverlap !== false, bypass: event.altKey });
  layouts.apply(solution.positions, new Map(moving.map(frame => [frame.id, frame.bookmark])));

});

window.addEventListener('keydown', event => {
  if (event.key === 'Alt' && drag?.pointerEvent) {
    const { pointerId, clientX, clientY } = drag.pointerEvent;
    movePointer({ pointerId, clientX, clientY, altKey: event.altKey });
  }
  if (!editing || event.target.closest?.('input, textarea, select, [contenteditable]')) return;
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && !bookmarkDialog.open && !settingsDialog.open) {
    event.preventDefault();
    layouts.step(!event.shiftKey);
  }
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a' &&
      !document.querySelector('dialog[open], :popover-open')) {
    event.preventDefault();
    for (const bookmark of state.bookmarks) selection.add(bookmark.id);
    paint();
  }
  if (event.key === 'Escape' && !document.querySelector('dialog[open], :popover-open')) {
    event.preventDefault();
    setEditing(false);
    edit.focus();
  }
});

window.addEventListener('keyup', event => {
  if (event.key !== 'Alt' || !drag?.pointerEvent) return;
  const { pointerId, clientX, clientY } = drag.pointerEvent;
  movePointer({ pointerId, clientX, clientY, altKey: false });
});

$('bookmark-form').addEventListener('submit', async event => {
  event.preventDefault();
  const submit = event.currentTarget.querySelector('[type=submit]');
  if (submit.disabled) return;
  const id = selectedId;
  const icon = selectedIcon;
  submit.disabled = true;
  try {
    const url = bookmarkURL($('bookmark-url').value);
    const title = ($('bookmark-title').value.trim() || new URL(url).hostname).slice(0, MAX_TITLE_LENGTH);
    const background = $('bookmark-background').value;
    const fields = {
      title, url, icon,
      showLabel: $('bookmark-label-visible').checked ? undefined : false,
      size: $('bookmark-size-custom').checked ? $('bookmark-size').valueAsNumber : undefined,
      opacity: $('bookmark-opacity-custom').checked ? $('bookmark-opacity').valueAsNumber / 100 : undefined,
      background: background === 'default' ? undefined : background === 'none' ? 'none' : $('bookmark-color').value
    };
    const newId = id ?? crypto.randomUUID();
    await commit(latest => {
      if (id) return changeBookmark(latest, id, fields);
      const layout = makeLayout(canvas.clientWidth, canvas.clientHeight, fields.size ?? latest.appearance.size);
      const position = nextPosition(latest.bookmarks, layout, latest.appearance.snap, latest.appearance.grid);
      return { ...latest, bookmarks: [...latest.bookmarks, { id: newId, ...fields, ...position }] };
    });
    if (bookmarkDialog.open && selectedId === id) bookmarkDialog.close();
    tiles.get(newId)?.focus();
  } catch (error) {
    showMessage($('bookmark-error'), error.message || 'Could not save the bookmark.');
  } finally {
    submit.disabled = false;
  }
});

$('delete-bookmark').addEventListener('click', async event => {
  const button = event.currentTarget;
  const id = selectedId;
  button.disabled = true;
  try {
    await commit(latest => ({ ...latest, bookmarks: latest.bookmarks.filter(bookmark => bookmark.id !== id) }));
    if (bookmarkDialog.open && selectedId === id) bookmarkDialog.close();
    $('add-bookmark').focus();
  } catch {
    showMessage($('bookmark-error'), 'Could not delete the bookmark.');
  } finally {
    button.disabled = false;
  }
});

$('icon-file').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  const read = ++iconRead;
  const submit = $('bookmark-form').querySelector('[type=submit]');
  submit.disabled = true;
  try {
    const icon = await uploadImage(file, 256, true);
    if (read !== iconRead || !bookmarkDialog.open) return;
    selectedIcon = icon;
    $('reset-icon').hidden = false;
    showMessage($('bookmark-error'));
  } catch (error) {
    if (read === iconRead) showMessage($('bookmark-error'), error.message);
  } finally {
    if (read === iconRead) submit.disabled = false;
  }
});

$('reset-icon').addEventListener('click', () => {
  iconRead++;
  selectedIcon = null;
  $('icon-file').value = '';
  $('reset-icon').hidden = true;
  $('bookmark-form').querySelector('[type=submit]').disabled = false;
  showMessage($('bookmark-error'));
});
bookmarkDialog.addEventListener('close', () => {
  if (bookmarkDialog.open) return;
  iconRead++;
  $('bookmark-form').querySelector('[type=submit]').disabled = false;
});
$('cancel-bookmark').addEventListener('click', () => bookmarkDialog.close());

const appearanceInputs = [
  ['snap', null, input => input.checked],
  ['smart-snap', null, input => input.checked],
  ['grid-spacing', null, input => input.valueAsNumber],
  ['prevent-overlap', null, input => input.checked],
  ['show-labels', null, input => input.checked],
  ['size', null, input => input.valueAsNumber],
  ['opacity', null, input => input.valueAsNumber / 100],
  ['fit', 'fit', input => input.value],
  ['scale', 'scale', input => input.valueAsNumber / 100],
  ['wall-x', 'x', input => input.valueAsNumber / 100],
  ['wall-y', 'y', input => input.valueAsNumber / 100]
];

function fillSettings() {
  const { size, opacity, snap, wallpaper, smart, preventOverlap, showLabels, grid } = state.appearance;
  $('size').value = size;
  $('opacity').value = opacity * 100;
  $('snap').checked = snap;
  $('smart-snap').checked = smart !== false;
  $('prevent-overlap').checked = preventOverlap !== false;
  $('show-labels').checked = showLabels !== false;
  $('grid-spacing').value = grid ?? GRID;
  $('grid-spacing').disabled = !snap;
  $('fit').value = wallpaper.fit;
  $('scale').value = wallpaper.scale * 100;
  $('wall-x').value = wallpaper.x * 100;
  $('wall-y').value = wallpaper.y * 100;
  $('reset-wallpaper').hidden = !wallpaper.image;
  $('wallpaper-controls').hidden = !wallpaper.image;
}

function patchAppearance(appearance, id, wallpaperField, value) {
  return wallpaperField
    ? { ...appearance, wallpaper: { ...appearance.wallpaper, [wallpaperField]: value } }
    : { ...appearance, [{ 'smart-snap': 'smart', 'grid-spacing': 'grid', 'prevent-overlap': 'preventOverlap',
      'show-labels': 'showLabels' }[id] ?? id]: value };

}

function settingsFailure(error) {
  paint();
  fillSettings();
  const message = error.message || 'Could not save your settings.';
  if (settingsDialog.open) showMessage($('settings-error'), message);
  else status(message);
}

for (const [id, wallpaperField, read] of appearanceInputs) {
  const input = $(id);
  input.addEventListener('input', () => {
    if (input.type !== 'range') return;
    const appearance = patchAppearance(state.appearance, id, wallpaperField, read(input));
    if (wallpaperField) {
      paintWallpaper(appearance.wallpaper);
    } else {
      canvas.style.setProperty('--icon-size', `${appearance.size}px`);
      canvas.style.setProperty('--icon-opacity', appearance.opacity);
      for (const bookmark of state.bookmarks) place(tiles.get(bookmark.id), bookmark,
        makeLayout(canvas.clientWidth, canvas.clientHeight, bookmark.size ?? appearance.size));
    }
  });
  input.addEventListener('change', () => {
    const value = read(input);
    if (id === 'snap') $('grid-spacing').disabled = !value;
    showMessage($('settings-error'));
    commit(latest => ({
      ...latest, appearance: patchAppearance(latest.appearance, id, wallpaperField, value)
    })).catch(settingsFailure);
  });
}

$('wallpaper-file').addEventListener('change', async event => {
  const input = event.currentTarget;
  const file = input.files[0];
  if (!file) return;
  const read = ++wallpaperRead;
  input.value = '';
  showMessage($('settings-error'));
  try {
    const image = await uploadImage(file, 3200, false, true);
    if (read !== wallpaperRead) return;
    await commit(latest => ({
      ...latest, appearance: { ...latest.appearance, wallpaper: { ...defaultWallpaper(), image } }
    }));
    fillSettings();
  } catch (error) {
    if (read === wallpaperRead) settingsFailure(error);
  }
});

$('reset-wallpaper').addEventListener('click', async () => {
  wallpaperRead++;
  showMessage($('settings-error'));
  try {
    await commit(latest => ({
      ...latest, appearance: { ...latest.appearance, wallpaper: defaultWallpaper() }
    }));
    fillSettings();
  } catch (error) {
    settingsFailure(error);
  }
});

$('import-button').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', async event => {
  const input = event.currentTarget;
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  showMessage($('settings-error'));
  try {
    const text = await file.text();
    const safari = /\.html?$/i.test(file.name);
    const candidate = safari ? readSafariBookmarks(text) : importSettings(text);
    if (!settingsDialog.open) return;
    importCandidate = { safari, candidate };
    $('import-heading').textContent = safari ? 'Import Safari Bookmarks' : 'Replace saved settings?';
    $('import-description').textContent = safari
      ? 'Add bookmarks from this folder to your page.'
      : 'The imported file will replace your bookmarks and page settings.';
    $('import-folder-label').hidden = !safari;
    $('import-folder').replaceChildren();
    if (safari) {
      candidate.folders.forEach(({ title }, index) => $('import-folder').add(new Option(title, index)));
      $('import-folder').selectedIndex = candidate.selected;
    }
    $('apply-import').textContent = safari ? 'Import' : 'Replace';
    importDialog.returnValue = 'cancel';
    importDialog.showModal();
  } catch (error) {
    showMessage($('settings-error'), error.message);
  }
});

importDialog.addEventListener('close', async () => {
  const pending = importCandidate;
  importCandidate = undefined;
  if (importDialog.returnValue !== 'replace' || !pending) return;
  try {
    if (pending.safari) {
      const folder = pending.candidate.folders[$('import-folder').selectedIndex];
      let added = 0;
      let updated = 0;
      await commit(latest => {
        const layout = makeLayout(canvas.clientWidth, canvas.clientHeight, latest.appearance.size);
        const bookmarks = appendSafariBookmarks(latest.bookmarks, folder.bookmarks, layout,
          latest.appearance.snap, latest.appearance.grid);
        added = bookmarks.length - latest.bookmarks.length;
        updated = latest.bookmarks.filter((bookmark, index) => bookmark !== bookmarks[index]).length;
        return { ...latest, bookmarks };
      });
      showMessage($('settings-error'), added || updated ? '' : 'These bookmarks are already on your page.');
      if (added || updated) {
        settingsDialog.close();
        status(added ? `Imported ${added} ${added === 1 ? 'bookmark' : 'bookmarks'}.` : 'Bookmark icons restored.');
      }
      return;
    }
    wallpaperRead++;
    await commit(() => pending.candidate);
    layouts.clearHistory();
    fillSettings();
    showMessage($('settings-error'));
    status('Settings imported.');
  } catch (error) {
    settingsFailure(error);
  }
});

$('export-button').addEventListener('click', async () => {
  try {
    const snapshot = await store.read();
    const blob = new Blob([encodeSettings(snapshot)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'start-page-settings.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch (error) {
    settingsFailure(error);
  }
});

settingsDialog.addEventListener('close', paint);
edit.addEventListener('click', () => setEditing(!editing));
$('add-bookmark').addEventListener('click', () => openBookmark());
$('open-settings').addEventListener('click', () => {
  fillSettings();
  showMessage($('settings-error'));
  settingsDialog.showModal();
});

wallpaperImage.addEventListener('load', () => paintWallpaper());
wallpaperImage.addEventListener('error', () => { wallpaperImage.hidden = true; });
new ResizeObserver(() => {
  if (drag) clearDrag();
  layouts.refreshPreview();
  paint();
}).observe(canvas);
channel?.addEventListener('message', refresh);
window.addEventListener('focus', refresh);
window.addEventListener('pageshow', refresh);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

try {
  store = await openStore();
  state = await store.read();
  paint();
  edit.disabled = false;
} catch {
  showMessage($('status'), 'Could not open local settings. Reload this tab to try again.');
}
