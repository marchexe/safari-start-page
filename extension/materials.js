import { clamp } from './layout.js';

const SAMPLE = 64;

function pixelsFor(image, frame) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SAMPLE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  try {
    context.drawImage(image, ...frame);
    return context.getImageData(0, 0, SAMPLE, SAMPLE).data;
  } catch {
    return null;
  }
}

function brightness(pixels, offset) {
  return (0.2126 * pixels[offset] + 0.7152 * pixels[offset + 1] + 0.0722 * pixels[offset + 2]) / 255;
}

export function artworkMetrics(image) {
  // Only local artwork can be sampled. Remote favicons keep the standard optical padding.
  if (!image.src.startsWith('data:') && new URL(image.src).origin !== location.origin) return null;
  const ratio = image.naturalWidth / image.naturalHeight;
  const width = SAMPLE * Math.min(1, ratio);
  const height = SAMPLE * Math.min(1, 1 / ratio);
  const pixels = pixelsFor(image, [(SAMPLE - width) / 2, (SAMPLE - height) / 2, width, height]);
  if (!pixels) return null;
  const rows = new Uint16Array(SAMPLE);
  const columns = new Uint16Array(SAMPLE);
  let count = 0;
  let light = 0;
  for (let y = 0; y < SAMPLE; y++) {
    for (let x = 0; x < SAMPLE; x++) {
      const offset = (y * SAMPLE + x) * 4;
      if (pixels[offset + 3] < 80) continue;
      rows[y]++;
      columns[x]++;
      count++;
      light += brightness(pixels, offset);
    }
  }
  if (count < SAMPLE) return null;
  const visible = line => line >= 3;
  const left = columns.findIndex(visible);
  const right = columns.findLastIndex(visible);
  const top = rows.findIndex(visible);
  const bottom = rows.findLastIndex(visible);
  if (left < 0 || top < 0) return null;
  const extent = Math.max(right - left + 1, bottom - top + 1) / SAMPLE;
  const coverage = count / SAMPLE ** 2;
  const scale = clamp(Math.min(1 / extent, 0.91 / Math.sqrt(coverage)), 0.94, 1.24);
  return {
    scale,
    x: (SAMPLE - left - right - 1) * 50 / SAMPLE * scale,
    y: (SAMPLE - top - bottom - 1) * 50 / SAMPLE * scale,
    fullBleed: coverage >= 0.9,
    darkInk: coverage < 0.74 && light / count < 0.32
  };
}

export function sampleWallpaper(image) {
  const pixels = pixelsFor(image, [0, 0, SAMPLE, SAMPLE]);
  if (!pixels) return null;
  return (frame, left, top, width, height) => {
    let total = 0;
    let count = 0;
    for (const x of [0.2, 0.5, 0.8]) {
      for (const y of [0.25, 0.75]) {
        const u = Math.floor((left + width * x - frame.left) / frame.width * SAMPLE);
        const v = Math.floor((top + height * y - frame.top) / frame.height * SAMPLE);
        if (u < 0 || v < 0 || u >= SAMPLE || v >= SAMPLE) continue;
        const offset = (v * SAMPLE + u) * 4;
        if (pixels[offset + 3] < 200) continue;
        total += brightness(pixels, offset);
        count++;
      }
    }
    return count < 3 ? null : total / count;
  };
}
