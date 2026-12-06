import { nextPosition } from './layout.js';
import { bookmarkURL, isImageDataURL, MAX_TITLE_LENGTH } from './state.js';

export function readSafariBookmarks(html) {
  // Template content stays inert, including image and frame URLs in the file.
  const template = document.createElement('template');
  template.innerHTML = html;
  const all = { title: 'All bookmarks', bookmarks: [], parent: null };
  const groups = [all];
  const lists = new Map();
  const headings = new Map();
  let preferred;

  for (const element of template.content.querySelectorAll('dl, h3, a[href]')) {
    const parentList = element.parentElement?.closest('dl');
    const parent = lists.get(parentList) ?? all;
    if (element.localName === 'h3') {
      headings.set(parentList, element);
      continue;
    }
    if (element.localName === 'dl') {
      const heading = headings.get(parentList);
      headings.delete(parentList);
      if (!heading && parent === all) {
        lists.set(element, all);
        continue;
      }

      const title = heading?.textContent.trim() || 'Untitled folder';
      const identifier = heading?.id || element.id;
      const ignored = parent.ignored || identifier === 'com.apple.ReadingList';
      const folder = {
        title: parent === all ? title : `${parent.title} / ${title}`,
        parent, ignored, bookmarks: []
      };
      lists.set(element, folder);
      if (ignored) continue;
      if (!preferred && (/^(favorites|bookmarksbar|com\.apple\.bookmarksbar)$/i.test(identifier) ||
          heading?.getAttribute('personal_toolbar_folder')?.toLowerCase() === 'true' ||
          parent === all && /^favorites$/i.test(title))) preferred = folder;
      groups.push(folder);
      continue;
    }
    if (!parentList || parent.ignored) continue;

    const href = element.getAttribute('href');
    if (!/^https?:\/\//i.test(href)) continue;
    try {
      const url = bookmarkURL(href);
      const title = (element.textContent.trim() || new URL(url).hostname).slice(0, MAX_TITLE_LENGTH);
      const icon = element.getAttribute('icon');
      const bookmark = { title, url, icon: isImageDataURL(icon) ? icon : null };
      for (let folder = parent; folder; folder = folder.parent) folder.bookmarks.push(bookmark);
    } catch {
      // Skip addresses the start page cannot open.
    }
  }

  if (!all.bookmarks.length) throw new Error('No HTTP or HTTPS bookmarks were found in this file.');
  const available = groups.filter(folder => folder.bookmarks.length);
  return { folders: available, selected: Math.max(0, available.indexOf(preferred)) };
}

export function appendSafariBookmarks(existing, incoming, layout, snap, grid) {
  const matches = new Map();
  const keyOf = ({ title, url }) => JSON.stringify([title, url]);
  const bookmarks = [...existing];

  for (const [index, bookmark] of existing.entries()) {
    const key = keyOf(bookmark);
    if (!matches.has(key)) matches.set(key, []);
    matches.get(key).push(index);
  }
  for (const bookmark of incoming) {
    const key = keyOf(bookmark);
    const previous = matches.get(key)?.shift();
    if (previous !== undefined) {
      if (bookmark.icon && !bookmarks[previous].icon) {
        bookmarks[previous] = { ...bookmarks[previous], icon: bookmark.icon };
      }
      continue;
    }
    const position = nextPosition(bookmarks, layout, snap, grid);
    bookmarks.push({ ...bookmark, ...position, id: crypto.randomUUID() });
  }
  return bookmarks;
}
