import assert from 'node:assert/strict';
import test from 'node:test';
import { arrange, bookmarkFrame, defaultPresetOptions, introducesOverlap, moveGroup, presetPositions } from '../extension/spatial.js';

const bounds = { width: 1200, height: 750 };
const appearance = { size: 72 };
const frame = (id, x, y, style = {}) => bookmarkFrame({ id, x, y, ...style }, bounds, appearance);
const placed = (tile, points, area = bounds) => bookmarkFrame({
  ...tile.bookmark, ...points.get(tile.id)
}, area, appearance);

test('snap uses a neighboring center or edge and Option bypasses both snapping and overlap prevention', () => {
  const tile = frame('moving', 0.1, 0.1);
  const target = frame('target', 0.4, 0.4);
  const raw = { x: target.left - tile.left - tile.width + 3, y: target.top - tile.top + 4 };
  const last = { x: 0, y: 0 };
  const options = { smart: true, snap: true, grid: 32, preventOverlap: true };
  const snapped = moveGroup([tile], [target], raw, last, options);
  assert.equal(snapped.guides.x, target.left);
  assert.equal(snapped.guides.y, target.top);
  assert.equal(placed(tile, snapped.positions).left + tile.width, target.left);
  const bypass = moveGroup([tile], [target], raw, last, { ...options, bypass: true });
  assert.deepEqual(bypass.delta, raw);
  assert.ok(introducesOverlap([tile, target], bypass.positions));
});

test('group moves maintain spacing and stop at viewport limits', () => {
  const tiles = [frame('a', 0.15, 0.12), frame('b', 0.44, 0.31)];
  const result = moveGroup(tiles, [], { x: 2000, y: 800 }, { x: 0, y: 0 },
    { smart: false, snap: false, preventOverlap: true });
  const [a, b] = tiles.map(tile => placed(tile, result.positions));
  assert.ok(b.left + b.width <= bounds.width);
  assert.ok(b.top + b.height <= bounds.height);
  assert.ok(Math.abs((b.left - a.left) - (tiles[1].left - tiles[0].left)) < 1e-8);
  assert.ok(Math.abs((b.top - a.top) - (tiles[1].top - tiles[0].top)) < 1e-8);
});

test('overlap avoidance keeps the last clear position when both axes would collide', () => {
  const tile = frame('a', 0.15, 0.15);
  const other = frame('b', 0.28, 0.15);
  const result = moveGroup([tile], [other], { x: other.left - tile.left, y: 0 }, { x: 24, y: 0 },
    { smart: false, snap: false, preventOverlap: true });
  assert.deepEqual(result.delta, { x: 24, y: 0 });
});

test('split leaves the adjusted central gap clear, including after a reasonable resize', () => {
  const tiles = Array.from({ length: 6 }, (_, index) => frame(String(index), 0.05 + index * 0.1, 0.25));
  const options = { ...defaultPresetOptions(), gap: 38 };
  const result = presetPositions(tiles, bounds, 'split', options);
  assert.equal(result.size, 6);
  const leftEdge = bounds.width * (1 - 0.38) / 2;
  for (const [index, tile] of tiles.map(tile => placed(tile, result)).entries()) {
    if (index < 3) assert.ok(tile.left + tile.width <= leftEdge + 1e-8);
    else assert.ok(tile.left >= bounds.width - leftEdge - 1e-8);
  }
  const smaller = { width: 950, height: 650 };
  assert.ok(tiles.map(tile => placed(tile, result, smaller)).every(tile =>
    tile.left + tile.width < smaller.width * 0.45 || tile.left > smaller.width * 0.55));
  assert.equal(presetPositions(tiles, { width: 120, height: 60 }, 'split', options), null);
});

test('distribution produces equal gaps even with custom icon sizes', () => {
  const tiles = [frame('a', 0.15, 0.15, { size: 40 }), frame('b', 0.32, 0.25),
    frame('c', 0.77, 0.5, { size: 100 })];
  const [a, b, c] = tiles.map(tile => placed(tile, arrange(tiles, 'horizontal')));
  assert.ok(Math.abs((b.left - a.left - a.width) - (c.left - b.left - b.width)) < 1e-8);
  const aligned = tiles.map(tile => placed(tile, arrange(tiles, 'center')));
  assert.ok(aligned.every(tile => Math.abs(tile.left + tile.width / 2 -
    (aligned[0].left + aligned[0].width / 2)) < 1e-8));
});
