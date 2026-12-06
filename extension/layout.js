export const GRID = 24;
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function makeLayout(width, height, size) {
  const tileWidth = Math.min(width, size + 38);
  const tileHeight = Math.min(height, size + 38);
  const left = Math.min(12, (width - tileWidth) / 2);
  const top = Math.min(12, (height - tileHeight) / 2);
  return {
    left, top, tileWidth, tileHeight,
    spanX: width - 2 * left - tileWidth,
    spanY: height - 2 * top - tileHeight
  };
}

export function toPixels({ x, y }, layout) {
  return { left: layout.left + x * layout.spanX, top: layout.top + y * layout.spanY };
}

function normalizedAxis(value, start, span, fallback, snap, grid) {
  if (!span) return fallback;
  const offset = clamp(value - start, 0, span);
  if (!snap || offset === span) return offset / span;
  return clamp(Math.round(offset / grid) * grid, 0, span) / span;
}

export function toPosition(left, top, layout, previous, snap, grid = GRID) {
  return {
    x: normalizedAxis(left, layout.left, layout.spanX, previous.x, snap, grid),
    y: normalizedAxis(top, layout.top, layout.spanY, previous.y, snap, grid)
  };
}

export function nextPosition(bookmarks, layout, snap, grid = GRID) {
  const { tileWidth, tileHeight, spanX, spanY, left, top } = layout;
  const stepX = snap ? Math.ceil((tileWidth + 8) / grid) * grid : tileWidth + 8;
  const stepY = snap ? Math.ceil((tileHeight + 8) / grid) * grid : tileHeight + 8;
  const startX = Math.min(spanX, 2 * (snap ? grid : GRID));
  const startY = Math.min(spanY, 2 * (snap ? grid : GRID));
  const occupied = bookmarks.map(bookmark => toPixels(bookmark, layout));
  for (let y = startY; y <= spanY; y += stepY) {
    for (let x = startX; x <= spanX; x += stepX) {
      if (occupied.every(tile => Math.abs(tile.left - left - x) >= tileWidth ||
        Math.abs(tile.top - top - y) >= tileHeight)) {
        return toPosition(left + x, top + y, layout, { x: 0, y: 0 }, snap, grid);
      }
    }
  }
  return toPosition(left + startX, top + startY, layout, { x: 0, y: 0 }, snap, grid);
}

export function wallpaperFrame(width, height, naturalWidth, naturalHeight, wallpaper, outerHeight = height) {
  if (wallpaper.fit === 'window') {
    // Safari can show the full-window image through its toolbar. The page starts below it.
    const windowHeight = Math.max(height, outerHeight);
    const scaledWidth = width * wallpaper.scale;
    const scaledHeight = windowHeight * wallpaper.scale;
    return {
      width: scaledWidth, height: scaledHeight,
      left: (width - scaledWidth) * wallpaper.x,
      top: height - windowHeight + (windowHeight - scaledHeight) * wallpaper.y
    };
  }
  const ratios = [width / naturalWidth, height / naturalHeight];
  const base = wallpaper.fit === 'contain' ? Math.min(...ratios) : Math.max(...ratios);
  const scaledWidth = naturalWidth * base * wallpaper.scale;
  const scaledHeight = naturalHeight * base * wallpaper.scale;
  return {
    width: scaledWidth, height: scaledHeight,
    left: (width - scaledWidth) * wallpaper.x,
    top: (height - scaledHeight) * wallpaper.y
  };
}
