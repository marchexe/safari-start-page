import assert from 'node:assert/strict';
import test from 'node:test';
import { bookmarkURL, changeBookmark, defaultState, encodeSettings, importSettings } from '../extension/state.js';
import { makeLayout } from '../extension/layout.js';
import { appendSafariBookmarks } from '../extension/safari-bookmarks.js';

const image = 'data:image/png;base64,AAAA';
const bookmark = { id: 'one', title: 'Example', url: 'https://example.com/', x: 0.43, y: 0.87, icon: image };

test('backup round-trip preserves bookmark position, wallpaper, icons and appearance', () => {
  const state = defaultState();
  state.bookmarks.push(bookmark);
  state.appearance = {
    ...state.appearance, size: 78, opacity: 0.71, snap: true,
    wallpaper: { image, fit: 'contain', scale: 1.76, x: 0.12, y: 0.9 }
  };
  assert.deepEqual(importSettings(encodeSettings(state)), state);
});

test('position edits leave the rest of the bookmark and page state intact', () => {
  const original = { ...defaultState(), bookmarks: [bookmark, { ...bookmark, id: 'two' }] };
  const changed = changeBookmark(original, 'one', { x: 0.21, y: 0.11 });
  assert.deepEqual(changed.bookmarks[0], { ...bookmark, x: 0.21, y: 0.11 });
  assert.equal(changed.bookmarks[1], original.bookmarks[1]);
  assert.equal(changed.appearance, original.appearance);
  assert.equal(original.bookmarks[0].x, 0.43);
});

test('settings import rejects unsafe URLs, unsupported images, invalid coordinates and duplicate IDs', () => {
  const restore = (...bookmarks) => importSettings(encodeSettings({ ...defaultState(), bookmarks }));
  assert.throws(() => restore({ ...bookmark, url: 'javascript:alert(1)' }), /address/);
  assert.throws(() => restore({ ...bookmark, icon: 'data:image/svg+xml;base64,AAAA' }), /icon/);
  assert.throws(() => restore({ ...bookmark, y: 1.1 }), /position/);
  assert.throws(() => restore(bookmark, bookmark), /ID/);
  assert.throws(() => importSettings('{'), /JSON/);
  assert.throws(() => importSettings('{"version":2}'), /unsupported version/);
});

test('plain domains and local ports are accepted and credentials are rejected', () => {
  assert.equal(bookmarkURL(' example.com/news '), 'https://example.com/news');
  assert.equal(bookmarkURL('localhost:8080'), 'https://localhost:8080/');
  assert.throws(() => bookmarkURL('https://user:pass@example.com/'), /website address/);
  assert.throws(() => bookmarkURL('file:///etc/hosts'), /website address/);
  assert.throws(() => bookmarkURL('javascript:123'), /website address/);
});

test('re-import restores a missing icon without moving or duplicating a favorite', () => {
  const existing = { ...bookmark, icon: null };
  const restored = appendSafariBookmarks([existing], [bookmark], makeLayout(800, 600, 72), false);
  assert.deepEqual(restored, [bookmark]);
  assert.equal(existing.icon, null);
});

test('new layout presets and bookmark overrides round-trip alongside existing settings', () => {
  const state = defaultState();
  state.bookmarks.push({ ...bookmark, size: 96, showLabel: false, opacity: 0.6, background: '#314967' });
  Object.assign(state.appearance, { smart: false, grid: 36, preventOverlap: true, showLabels: false });
  state.presets = [{ name: 'Clear center', positions: [{ id: bookmark.id, x: 0.29, y: 0.84 }] }];
  assert.deepEqual(importSettings(encodeSettings(state)), state);
});
