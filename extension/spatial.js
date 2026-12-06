import { clamp, makeLayout, toPixels, toPosition } from './layout.js';

export const PRESETS = [
  ['center', 'Centered row'], ['split', 'Split'], ['left', 'Left aligned'],
  ['right', 'Right aligned'], ['top', 'Top centered'], ['bottom', 'Bottom centered'],
  ['rows', 'Two rows'], ['grid', 'Custom grid'], ['free', 'Free layout']
];

export const defaultPresetOptions = () => ({ spacing: 18, margin: 28, vertical: 50, gap: 18, columns: 4 });

export function bookmarkFrame(bookmark, bounds, appearance) {
  const size = bookmark.size ?? appearance.size;
  const layout = makeLayout(bounds.width, bounds.height, size);
  const position = toPixels(bookmark, layout);
  const width = Math.min(layout.tileWidth, size + 4);
  const inset = (layout.tileWidth - width) / 2;
  const height = appearance.showLabels === false || bookmark.showLabel === false
    ? Math.min(layout.tileHeight, size) : layout.tileHeight;
  return { id: bookmark.id, bookmark, layout, inset, width, height,
    left: position.left + inset, top: position.top };
}

function positionAt(frame, left, top) {
  return toPosition(left - frame.inset, top, frame.layout, frame.bookmark, false);
}

function limits(frames, axis) {
  const x = axis === 'x';
  return frames.reduce(([low, high], frame) => {
    const start = x ? frame.layout.left + frame.inset : frame.layout.top;
    const span = x ? frame.layout.spanX : frame.layout.spanY;
    const origin = x ? frame.left : frame.top;
    return [Math.max(low, start - origin), Math.min(high, start + span - origin)];
  }, [-Infinity, Infinity]);
}

function anchors(frame, axis) {
  const start = axis === 'x' ? frame.left : frame.top;
  const extent = axis === 'x' ? frame.width : frame.height;
  return [start, start + extent / 2, start + extent];
}

function snapAxis(moving, stationary, axis, offset, [min, max], options) {
  let best;
  const consider = (delta, guide, priority) => {
    const distance = Math.abs(delta - offset);
    if (delta < min - 0.001 || delta > max + 0.001 || distance > 7) return;
    if (!best || distance + priority < best.weight) best = { delta, guide, weight: distance + priority };
  };
  if (options.smart) {
    for (const tile of moving) {
      const own = anchors(tile, axis);
      for (const other of stationary) {
        const neighbors = anchors(other, axis);
        for (const [index, value] of own.entries()) {
          for (const [neighbor, line] of neighbors.entries()) {
            if ((index === 1) !== (neighbor === 1)) continue;
            consider(line - value, line, index === neighbor ? 0 : 1);
          }
        }
      }
    }
  }
  if (best) return best;
  if (options.snap) {
    const tile = moving[0];
    const start = axis === 'x' ? tile.layout.left + tile.inset : tile.layout.top;
    const origin = axis === 'x' ? tile.left : tile.top;
    const offsetOnGrid = Math.round((origin + offset - start) / options.grid) * options.grid;
    return { delta: clamp(start + offsetOnGrid - origin, min, max) };
  }
  return { delta: offset };
}

function overlap(left, right) {
  return Math.max(0, Math.min(left.left + left.width, right.left + right.width) - Math.max(left.left, right.left)) *
    Math.max(0, Math.min(left.top + left.height, right.top + right.height) - Math.max(left.top, right.top));
}

export function introducesOverlap(frames, positions) {
  const updated = frames.map(frame => {
    const point = positions.get(frame.id);
    if (!point) return frame;
    const pixel = toPixels(point, frame.layout);
    return { ...frame, left: pixel.left + frame.inset, top: pixel.top };
  });
  return updated.some((tile, index) => updated.slice(index + 1).some((other, offset) =>
    overlap(tile, other) > overlap(frames[index], frames[index + offset + 1]) + 0.01));
}

export function moveGroup(moving, stationary, requested, previous, options) {
  const xRange = limits(moving, 'x');
  const yRange = limits(moving, 'y');
  const x = clamp(requested.x, ...xRange);
  const y = clamp(requested.y, ...yRange);
  const raw = { x, y };
  const magnetX = options.bypass ? { delta: x } : snapAxis(moving, stationary, 'x', x, xRange, options);
  const magnetY = options.bypass ? { delta: y } : snapAxis(moving, stationary, 'y', y, yRange, options);
  const snapped = { x: magnetX.delta, y: magnetY.delta };
  const clear = point => options.bypass || !options.preventOverlap || moving.every(tile => stationary.every(other =>
    overlap({ ...tile, left: tile.left + point.x, top: tile.top + point.y }, other) <= overlap(tile, other) + 0.01));
  const delta = [snapped, raw, { x, y: previous.y }, { x: previous.x, y }, previous, { x: 0, y: 0 }]
    .find(clear) ?? raw;
  return {
    delta,
    guides: { x: delta.x === snapped.x ? magnetX.guide : undefined, y: delta.y === snapped.y ? magnetY.guide : undefined },
    positions: new Map(moving.map(tile => [tile.id, positionAt(tile, tile.left + delta.x, tile.top + delta.y)]))
  };
}

export function arrange(frames, action) {
  const horizontal = ['left', 'center', 'right', 'horizontal'].includes(action);
  const start = horizontal ? 'left' : 'top';
  const size = horizontal ? 'width' : 'height';
  const ordered = [...frames].sort((a, b) => a[start] - b[start]);
  const first = ordered[0][start];
  const last = Math.max(...ordered.map(frame => frame[start] + frame[size]));
  const distribute = action === 'horizontal' || action === 'vertical';
  const gap = Math.max(0, (last - first - ordered.reduce((total, frame) => total + frame[size], 0)) /
    Math.max(1, ordered.length - 1));
  let cursor = first;
  const results = new Map(ordered.map(frame => {
    const positions = { left: first, top: first, center: (first + last - frame[size]) / 2,
      middle: (first + last - frame[size]) / 2, right: last - frame[size], bottom: last - frame[size] };
    const coordinate = distribute ? cursor : positions[action];
    cursor += frame[size] + gap;
    return [frame.id, positionAt(frame, horizontal ? coordinate : frame.left, horizontal ? frame.top : coordinate)];
  }));
  return results;
}

function pack(frames, width, spacing) {
  const rows = [];
  let row = [];
  let used = 0;
  for (const frame of frames) {
    if (frame.width > width + 0.01) return null;
    if (row.length && used + spacing + frame.width > width) {
      rows.push(row);
      row = [];
      used = 0;
    }
    used += row.length ? spacing + frame.width : frame.width;
    row.push(frame);
  }
  if (row.length) rows.push(row);
  return rows;
}

function rowWidth(row, gap) {
  return row.reduce((sum, tile) => sum + tile.width, 0) + Math.max(0, row.length - 1) * gap;
}

function centerWithin(start, available, size, mode) {
  return start + (available - size) * (mode === 'left' ? 0 : mode === 'right' ? 1 : 0.5);
}

export function presetPositions(frames, bounds, kind, options) {
  if (kind === 'free' || frames.length === 0) return new Map();
  const { spacing, vertical, gap, columns } = options;
  const margin = Math.max(options.margin, ...frames.map(tile => Math.max(
    tile.layout.left + tile.inset, tile.layout.top + tile.layout.tileHeight - tile.height)));
  const width = bounds.width - 2 * margin;
  const height = bounds.height - 2 * margin;
  const centerGap = bounds.width * gap / 100;
  const wingWidth = (width - centerGap) / 2;
  const rows = [];
  const positions = new Map();
  const plant = (row, left, top) => {
    for (const tile of row) {
      positions.set(tile.id, positionAt(tile, left, top));
      left += tile.width + spacing;
    }
  };

  if (kind === 'split') {
    const half = Math.ceil(frames.length / 2);
    const left = pack(frames.slice(0, half), wingWidth, spacing);
    const right = pack(frames.slice(half), wingWidth, spacing);
    if (!left || !right) return null;
    for (let index = 0; index < Math.max(left.length, right.length); index++) {
      const l = left[index] ?? [];
      const r = right[index] ?? [];
      rows.push({
        tiles: [...l, ...r],
        place(top) {
          plant(l, margin + wingWidth - rowWidth(l, spacing), top);
          plant(r, margin + wingWidth + centerGap, top);
        }
      });
    }
  } else if (kind === 'grid') {
    const cell = Math.max(...frames.map(tile => tile.width));
    const cols = Math.max(1, Math.min(columns, frames.length, Math.floor((width + spacing) / (cell + spacing))));
    if (cell > width) return null;
    const left = (bounds.width - cols * cell - (cols - 1) * spacing) / 2;
    for (let index = 0; index < frames.length; index += cols) {
      const tiles = frames.slice(index, index + cols);
      rows.push({ tiles, place(top) {
        tiles.forEach((tile, col) => positions.set(tile.id,
          positionAt(tile, left + col * (cell + spacing) + (cell - tile.width) / 2, top)));
      } });
    }
  } else {
    const half = Math.ceil(frames.length / 2);
    const groups = kind === 'rows'
      ? [frames.slice(0, half), frames.slice(half)].filter(row => row.length)
      : pack(frames, width, spacing);
    if (!groups || groups.some(row => rowWidth(row, spacing) > width)) return null;
    rows.push(...groups.map(tiles => ({ tiles, place(top) {
      plant(tiles, centerWithin(margin, width, rowWidth(tiles, spacing), kind), top);
    } })));
  }

  const heights = rows.map(row => Math.max(...row.tiles.map(tile => tile.height)));
  const total = heights.reduce((sum, value) => sum + value, 0) + Math.max(0, rows.length - 1) * spacing;
  if (total > height) return null;
  let top = margin + (height - total) * (kind === 'top' ? 0 : kind === 'bottom' ? 1 : vertical / 100);
  rows.forEach((row, index) => {
    row.place(top);
    top += heights[index] + spacing;
  });
  return positions;
}
