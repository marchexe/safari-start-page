import { openStore } from '../extension/store.js';
import { decodeSettings, defaultState } from '../extension/state.js';

const frame = document.querySelector('iframe');
const result = document.getElementById('result');
const $ = selector => frame.contentDocument?.querySelector(selector);
const passed = [];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function until(predicate, message) {
  for (let attempt = 0; attempt < 160; attempt++) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw new Error(message);
}

function change(selector, value) {
  const input = $(selector);
  if (typeof value === 'boolean') input.checked = value;
  else input.value = value;
  input.dispatchEvent(new Event('input'));
  input.dispatchEvent(new Event('change'));
}

function selectFile(selector, file) {
  const transfer = new DataTransfer();
  transfer.items.add(file);
  const input = $(selector);
  input.files = transfer.files;
  input.dispatchEvent(new Event('change'));
}

function dragTile(x, y) {
  const tile = $('.tile');
  const box = tile.getBoundingClientRect();
  const startX = Math.round(box.left + box.width / 2);
  const startY = Math.round(box.top + 16);
  // Safari grants pointer capture only for trusted input. Dispatch the same pointer
  // sequence directly to the tile to exercise its drag handler in this fixture.
  tile.setPointerCapture = () => {};
  for (const [type, clientX, clientY] of [
    ['pointerdown', startX, startY], ['pointermove', startX + x, startY + y],
    ['pointerup', startX + x, startY + y]
  ]) {
    tile.dispatchEvent(new PointerEvent(type, {
      bubbles: true, clientX, clientY, button: 0, pointerId: 1, isPrimary: true, pointerType: 'mouse'
    }));
  }
}

async function run() {
  const storage = await openStore();
  await storage.update(defaultState);
  await until(() => $('#edit') && !$('#edit').disabled, 'The start page did not initialize.');
  $('#edit').click();
  $('#add-bookmark').click();
  $('#bookmark-title').value = 'Fixture';
  $('#bookmark-url').value = location.origin + '/fixture';
  $('#bookmark-form').requestSubmit();
  await until(() => $('.tile')?.textContent.includes('Fixture'), 'Bookmark was not created.');
  await until(() => !$('.tile img').hidden && $('.tile img').naturalWidth > 0, 'Automatic favicon did not load.');
  passed.push('Bookmark creation and same-origin favicon');

  const left = parseFloat($('.tile').style.left);
  dragTile(133, 87);
  await until(() => Math.abs(parseFloat($('.tile').style.left) - left - 133) < 0.1, 'Free drag coordinates differ.');
  const free = await storage.read();
  assert(free.bookmarks[0].x > 0.2 && free.bookmarks[0].y > 0.2, 'Drag was not persisted.');

  $('#open-settings').click();
  change('#snap', true);
  $('#close-settings').click();
  assert((await storage.read()).appearance.snap, 'Snap setting was not persisted.');
  dragTile(56, 32);
  const snapped = await storage.read();
  const gridX = (parseFloat($('.tile').style.left) - 12) / 24;
  const gridY = (parseFloat($('.tile').style.top) - 12) / 24;
  assert(Math.abs(gridX - Math.round(gridX)) < 0.001 && Math.abs(gridY - Math.round(gridY)) < 0.001,
    'Dragged tile did not snap to grid.');
  assert(snapped.bookmarks[0].x > free.bookmarks[0].x, 'Snapped position was not persisted.');
  passed.push('Free drag and snapped placement persisted in IndexedDB');

  const before = parseFloat($('.tile').style.left);
  frame.width = '500';
  await until(() => parseFloat($('.tile').style.left) < before, 'Tile did not respond to resizing.');
  const reload = new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
  frame.contentWindow.location.reload();
  await reload;
  await until(() => $('.tile')?.getAttribute('href')?.endsWith('/fixture'), 'Bookmark did not survive reload.');
  assert((await storage.read()).bookmarks[0].x === snapped.bookmarks[0].x, 'Reload changed saved position.');
  passed.push('Responsive positioning and persistence across reload');

  $('#edit').click();
  $('.tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  const bitmap = document.createElement('canvas');
  bitmap.width = 24;
  bitmap.height = 16;
  const drawing = bitmap.getContext('2d');
  drawing.fillStyle = '#1870bb';
  drawing.fillRect(0, 0, 24, 16);
  const image = new File([await new Promise(resolve => bitmap.toBlob(resolve))], 'blue.png', { type: 'image/png' });
  selectFile('#icon-file', image);
  await until(() => !$('#reset-icon').hidden, 'Custom icon was not decoded.');
  $('#bookmark-title').value = 'Renamed';
  $('#bookmark-form').requestSubmit();
  await until(() => $('.tile').textContent.includes('Renamed') && !$('.tile img').hidden, 'Edit did not apply.');

  $('#open-settings').click();
  selectFile('#wallpaper-file', image);
  await until(() => !$('#wallpaper-image').hidden, 'Wallpaper was not decoded or displayed.');
  change('#size', 82);
  change('#opacity', 65);
  change('#scale', 150);
  change('#wall-x', 83);
  change('#wall-y', 12);
  await until(() => $('#canvas').style.getPropertyValue('--icon-size') === '82px', 'Icon size did not apply.');
  const updated = await storage.read();
  assert(updated.appearance.opacity === 0.65 && updated.appearance.wallpaper.scale === 1.5 &&
    updated.appearance.wallpaper.x === 0.83 && updated.appearance.wallpaper.y === 0.12,
  'Appearance settings did not persist.');
  assert(updated.bookmarks[0].icon.startsWith('data:image/png;'), 'Custom icon did not persist.');
  assert(updated.appearance.wallpaper.image === bitmap.toDataURL(), 'Wallpaper upload changed the original PNG.');
  change('#fit', 'window');
  change('#scale', 100);
  const windowWallpaper = await storage.read();
  const pageHeight = $('#canvas').clientHeight;
  assert(windowWallpaper.appearance.wallpaper.fit === 'window', 'Safari Window fit was not saved.');
  assert(parseFloat($('#wallpaper-image').style.height) === Math.max(pageHeight, frame.contentWindow.outerHeight),
    'Safari Window fit did not use the reported window height.');
  passed.push('Bookmark editing, custom icon, icon controls and wallpaper upload, zoom and pan');

  const createObjectURL = frame.contentWindow.URL.createObjectURL;
  let backup;
  frame.contentWindow.URL.createObjectURL = function (blob) {
    backup = blob;
    return createObjectURL.call(this, blob);
  };
  frame.contentDocument.addEventListener('click', event => {
    if (event.target.download) event.preventDefault();
  });
  $('#export-button').click();
  await until(() => backup, 'Export did not create a backup.');
  frame.contentWindow.URL.createObjectURL = createObjectURL;
  const exported = JSON.parse(await backup.text());
  assert(exported.bookmarks[0].title === 'Renamed', 'Export omitted saved changes.');
  $('#close-settings').click();
  $('.tile').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  $('#delete-bookmark').click();
  await until(() => !$('.tile'), 'Bookmark was not deleted.');
  $('#open-settings').click();
  selectFile('#import-file', new File([backup], 'backup.json', { type: 'application/json' }));
  await until(() => $('#import-dialog').open, 'Import did not confirm replacement.');
  $('#import-dialog button[value=replace]').click();
  await until(() => $('.tile')?.textContent.includes('Renamed'), 'Backup was not restored.');
  const restored = await storage.read();
  assert(JSON.stringify(restored) === JSON.stringify(decodeSettings(exported)),
    'Backup did not restore settings and images.');
  passed.push('Export, delete and full backup import');

  await Promise.all([
    storage.update(state => ({ ...state, appearance: { ...state.appearance, size: 96 } })),
    storage.update(state => ({ ...state, appearance: { ...state.appearance, opacity: 0.3 } }))
  ]);
  const concurrent = await storage.read();
  assert(concurrent.appearance.size === 96 && concurrent.appearance.opacity === 0.3,
    'A concurrent storage update was lost.');
  try {
    await storage.update(() => { throw new Error('Rejected update'); });
    throw new Error('A failed update did not abort.');
  } catch (failure) {
    assert(failure.message === 'Rejected update', failure.message);
  }
  assert((await storage.read()).appearance.size === 96, 'A failed update changed saved data.');
  passed.push('Concurrent and aborted updates preserve unrelated settings');

  const favorites = new File([`<!DOCTYPE NETSCAPE-Bookmark-file-1>
    <TITLE>Bookmarks</TITLE><H1>Bookmarks</H1>
    <DL><p>
        <DT><H3>Bookmarks Menu</H3>
        <DL><p><DT><A HREF="https://example.net/">Another folder</A></DL><p>
        <DT><H3 PERSONAL_TOOLBAR_FOLDER="true">Favoriten</H3>
        <DL><p>
            <DT><A HREF="https://example.org/?q=a&amp;b=c" ICON="${bitmap.toDataURL()}">First &amp; favorite</A>
            <DT><H3>Nested folder</H3>
            <DL><p><DT><A HREF="https://example.org/nested">Second</A></DL><p>
            <DT><A HREF="javascript:void(0)">Bookmarklet</A>
            <DT><A HREF="https://example.org/last">Third</A>
        </DL><p>
        <DT><H3 ID="com.apple.ReadingList">Reading List</H3>
        <DL><p><DT><A HREF="https://example.net/reading">Reading</A></DL><p>
    </DL><p>`], 'Bookmarks.html', { type: 'text/html' });
  selectFile('#import-file', favorites);
  await until(() => $('#import-dialog').open, 'Favorites picker did not open.');
  const folder = $('#import-folder');
  assert(folder.selectedOptions[0].textContent === 'Favoriten', 'The Favorites folder was not selected.');
  assert(!Array.from(folder.options).some(option => option.textContent === 'Reading List'),
    'Reading List appeared in bookmark folders.');
  $('#apply-import').click();
  await until(() => frame.contentDocument.querySelectorAll('.tile').length === 4, 'Favorites were not appended.');
  const imported = await storage.read();
  assert(JSON.stringify(imported.bookmarks.map(bookmark => bookmark.title)) ===
    JSON.stringify(['Renamed', 'First & favorite', 'Second', 'Third']), 'Bookmark order or names changed.');
  assert(imported.bookmarks[1].url === 'https://example.org/?q=a&b=c' &&
    imported.bookmarks[1].icon === bitmap.toDataURL(), 'An embedded icon or URL was lost.');
  assert(imported.bookmarks[0].x === restored.bookmarks[0].x &&
    imported.bookmarks[0].y === restored.bookmarks[0].y, 'Import moved an existing bookmark.');
  $('#open-settings').click();
  selectFile('#import-file', favorites);
  await until(() => $('#import-dialog').open, 'Favorites picker did not reopen.');
  $('#apply-import').click();
  await until(() => $('#settings-error').textContent.includes('already'), 'Re-import created duplicates.');
  passed.push('Safari Favorites folder selection, ordered import, embedded icons and re-import');

  $('#close-settings').click();
  const beforeLayout = await storage.read();
  const points = snapshot => JSON.stringify(snapshot.bookmarks.map(({ id, x, y }) => ({ id, x, y })));
  $('#open-layout').click();
  $('#preset-options button[value=split]').click();
  assert(points(await storage.read()) === points(beforeLayout), 'Preview modified saved positions.');
  $('#apply-layout').click();
  await until(() => !$('#layout-dialog').open, 'Split layout was not applied.');
  const afterLayout = await storage.read();
  assert(points(afterLayout) !== points(beforeLayout), 'Split did not move bookmarks.');
  $('#open-layout').click();
  $('#undo-layout').click();
  await until(() => !$('#redo-layout').disabled, 'Undo did not become available for redo.');
  assert(points(await storage.read()) === points(beforeLayout), 'Undo did not restore the layout.');
  assert(JSON.stringify((await storage.read()).appearance) === JSON.stringify(beforeLayout.appearance),
    'Applying or undoing a layout changed appearance settings.');
  passed.push('A layout preview leaves storage intact and applied positions can be undone');
  await storage.update(defaultState);
}

let error;
try {
  assert(/Safari\//.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent), 'Open the test runner in Safari.');
  await run();
} catch (failure) {
  error = [failure.message, failure.stack].filter(Boolean).join('\n');
}
const summary = { browser: navigator.userAgent, passed, error };
result.textContent = JSON.stringify(summary, null, 2);
await fetch('/result', { method: 'POST', body: JSON.stringify(summary) });
