import { isImageDataURL } from './state.js';
import { artworkMetrics } from './materials.js';

function fileDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export async function uploadImage(file, maxDimension, preserveAlpha, keepOriginal = false) {
  if (file.size > 40 * 1024 * 1024) throw new Error('Choose an image smaller than 40 MB.');
  const url = URL.createObjectURL(file);
  try {
    const source = new Image();
    source.src = url;
    await source.decode();
    if (keepOriginal && /^image\/(?:png|jpeg|webp)$/.test(file.type)) {
      const original = await fileDataURL(file);
      if (isImageDataURL(original)) return original;
    }
    const scale = Math.min(1, maxDimension / Math.max(source.naturalWidth, source.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
    canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL(preserveAlpha ? 'image/png' : 'image/jpeg', 0.9);
  } catch {
    throw new Error('Safari could not read this image. Choose a PNG, JPEG, or WebP file.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function setBookmarkImage(tile, bookmark) {
  const img = tile.querySelector('img');
  const initial = tile.querySelector('.tile-initial');
  const origin = new URL(bookmark.url).origin;
  const candidates = bookmark.icon
    ? [bookmark.icon]
    : [`${origin}/favicon.ico`, `${origin}/apple-touch-icon.png`];
  const signature = bookmark.icon ?? origin;
  initial.textContent = Array.from(bookmark.title)[0].toLocaleUpperCase();
  if (tile.imageSignature === signature) return;
  tile.imageSignature = signature;
  img.hidden = true;
  initial.hidden = false;
  tile.classList.remove('full-bleed', 'dark-ink');
  for (const field of ['--art-scale', '--art-x', '--art-y']) img.style.removeProperty(field);
  img.onload = () => {
    const artwork = artworkMetrics(img);
    if (artwork) {
      tile.classList.toggle('full-bleed', artwork.fullBleed);
      tile.classList.toggle('dark-ink', artwork.darkInk);
      if (!artwork.fullBleed) {
        img.style.setProperty('--art-scale', artwork.scale);
        img.style.setProperty('--art-x', `${artwork.x}%`);
        img.style.setProperty('--art-y', `${artwork.y}%`);
      }
    }
    img.hidden = false;
    initial.hidden = true;
  };
  img.onerror = () => {
    if (candidates.length) img.src = candidates.shift();
  };
  img.src = candidates.shift();
}
