import assert from 'node:assert/strict';
import test from 'node:test';
import { makeLayout, nextPosition, toPixels, toPosition, wallpaperFrame } from '../extension/layout.js';

test('free placement preserves fractional positions and empty space across window sizes', () => {
  const full = makeLayout(1260, 800, 60);
  const position = toPosition(713.25, 416.5, full, { x: 0, y: 0 }, false);
  const original = toPixels(position, full);
  assert.ok(Math.abs(original.left - 713.25) < 1e-9 && Math.abs(original.top - 416.5) < 1e-9);
  const narrow = makeLayout(440, 300, 88);
  const { left, top } = toPixels(position, narrow);
  assert.ok(left >= 0 && top >= 0 && left + narrow.tileWidth <= 440 && top + narrow.tileHeight <= 300);
  const resized = toPosition(left, top, narrow, position, false);
  assert.ok(Math.abs(resized.x - position.x) < 1e-9 && Math.abs(resized.y - position.y) < 1e-9);
});

test('snapping uses 24px intervals and keeps the far edges available', () => {
  const layout = makeLayout(800, 600, 60);
  const position = toPosition(layout.left + 63, layout.top + 32, layout, { x: 0, y: 0 }, true);
  assert.deepEqual(toPixels(position, layout), { left: 84, top: 36 });
  assert.deepEqual(toPosition(9999, 9999, layout, position, true), { x: 1, y: 1 });
  assert.deepEqual(toPosition(-30, -30, layout, position, true), { x: 0, y: 0 });
});

test('a collapsed axis does not overwrite its saved placement', () => {
  const layout = makeLayout(50, 300, 104);
  assert.equal(layout.spanX, 0);
  assert.equal(toPosition(-500, 60, layout, { x: 0.8, y: 0.1 }, false).x, 0.8);
});

test('new bookmarks use a free slot without moving existing bookmarks', () => {
  const layout = makeLayout(820, 600, 60);
  const first = nextPosition([], layout, true);
  const second = nextPosition([first], layout, true);
  assert.ok(toPixels(second, layout).left - toPixels(first, layout).left >= layout.tileWidth);
  assert.equal(second.y, first.y);
});

test('wallpaper cover and contain respect zoom and alignment', () => {
  assert.deepEqual(wallpaperFrame(800, 600, 1200, 600, { fit: 'cover', scale: 1.5, x: 1, y: 0.5 }),
    { width: 1800, height: 900, left: -1000, top: -150 });
  assert.deepEqual(wallpaperFrame(800, 600, 1200, 600, { fit: 'contain', scale: 1, x: 0.5, y: 1 }),
    { width: 800, height: 400, left: 0, top: 200 });
});

test('Safari-window wallpaper uses window height and clips the toolbar area', () => {
  const wallpaper = { fit: 'window', scale: 1, x: 0.5, y: 0.5 };
  assert.deepEqual(wallpaperFrame(1470, 805, 4096, 2304, wallpaper, 858),
    { width: 1470, height: 858, left: 0, top: -53 });
  assert.deepEqual(wallpaperFrame(1470, 805, 4096, 2304, wallpaper, 0),
    { width: 1470, height: 805, left: 0, top: 0 });
});
