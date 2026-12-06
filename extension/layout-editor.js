import { arrange, bookmarkFrame, defaultPresetOptions, introducesOverlap, PRESETS, presetPositions } from './spatial.js';

const $ = id => document.getElementById(id);
const samePoint = (a, b) => a.x === b.x && a.y === b.y;

export function createLayoutEditor({ getState, commit, bounds, selected, preview, report }) {
  const dialog = $('layout-dialog');
  const saved = $('saved-presets');
  const actions = $('preset-options');
  const options = defaultPresetOptions();
  const inputs = [
    ['spacing', 'preset-spacing'], ['margin', 'preset-margin'], ['vertical', 'preset-vertical'],
    ['gap', 'preset-gap'], ['columns', 'preset-columns']
  ];
  const undo = [];
  const redo = [];
  let kind = 'free';
  let draft;
  let baseline;
  let busy = false;
  let transitionTimer;

  const frames = () => {
    const { bookmarks, appearance } = getState();
    const area = bounds();
    return bookmarks.map(item => bookmarkFrame(item, area, appearance));
  };

  function message(text = '') {
    $('layout-error').textContent = text;
    $('layout-error').hidden = !text;
  }

  function historyControls() {
    $('undo-layout').disabled = busy || !undo.length;
    $('redo-layout').disabled = busy || !redo.length;
  }

  function selectionControls() {
    const count = selected().size;
    const required = ['horizontal', 'vertical'].includes($('arrange-action').value) ? 3 : 2;
    $('arrange-selection').disabled = count < required;
    $('arrange-selection').title = count < required ? `Select at least ${required} bookmarks` : '';
  }

  function animate() {
    $('canvas').classList.add('layout-transition');
    clearTimeout(transitionTimer);
    transitionTimer = setTimeout(() => $('canvas').classList.remove('layout-transition'), 230);
  }

  function refreshPreview(withTransition = false) {
    if (!dialog.open) return;
    if (kind === 'saved') {
      const preset = getState().presets?.find(item => item.name === saved.value);
      draft = new Map((preset?.positions ?? []).map(point => [point.id, { x: point.x, y: point.y }]));
    } else {
      draft = presetPositions(frames(), bounds(), kind, options);
    }
    message(draft ? '' : 'This layout needs more room. Reduce the margins, spacing, or central gap.');
    $('apply-layout').disabled = !draft?.size || busy;
    if (withTransition) animate();
    preview(draft);
  }

  function willOverlap(points, allowOverlap) {
    if (allowOverlap || getState().appearance.preventOverlap === false || !introducesOverlap(frames(), points)) return false;
    message('This layout would increase an overlap. Adjust the layout, or hold Option to allow it.');
    return true;
  }

  function choose(value) {
    kind = value;
    if (kind !== 'saved') saved.value = '';
    for (const button of actions.children) button.setAttribute('aria-pressed', String(button.value === kind));
    $('preset-gap-label').hidden = kind !== 'split';
    $('preset-columns-label').hidden = kind !== 'grid';
    $('preset-adjustments').hidden = kind === 'free' || kind === 'saved';
    $('preset-vertical').disabled = kind === 'top' || kind === 'bottom';
    refreshPreview(true);
  }

  function populateSaved() {
    saved.replaceChildren(new Option('Choose…', ''));
    for (const preset of getState().presets ?? []) saved.add(new Option(preset.name, preset.name));
    $('saved-presets-label').hidden = saved.length <= 1;
  }

  async function write(to, expected) {
    let patch;
    await commit(latest => {
      const from = new Map();
      const changed = new Map();
      const bookmarks = latest.bookmarks.map(tile => {
        const point = to.get(tile.id);
        if (!point || samePoint(tile, point)) return tile;
        const baseline = expected?.get(tile.id);
        if (baseline && !samePoint(tile, baseline)) {
          throw new Error('A bookmark moved in another tab. Try the layout again.');
        }
        from.set(tile.id, { x: tile.x, y: tile.y });
        changed.set(tile.id, point);
        return { ...tile, ...point };
      });
      patch = { from, to: changed };
      return { ...latest, bookmarks };
    });
    return patch;
  }

  async function apply(points, expected, withTransition = false) {
    if (busy || !points?.size) return false;
    busy = true;
    historyControls();
    try {
      if (withTransition) animate();
      const patch = await write(points, expected);
      if (patch.to.size) {
        undo.push(patch);
        if (undo.length > 50) undo.shift();
        redo.length = 0;
      }
      return true;
    } catch (error) {
      if (dialog.open) message(error.message);
      else report(error.message || 'Could not save the layout.');
      return false;
    } finally {
      busy = false;
      historyControls();
    }
  }

  async function step(back) {
    const source = back ? undo : redo;
    const destination = back ? redo : undo;
    if (busy || !source.length) return;
    const patch = source.at(-1);
    busy = true;
    historyControls();
    try {
      animate();
      await write(back ? patch.from : patch.to, back ? patch.to : patch.from);
      source.pop();
      destination.push(patch);
      if (dialog.open) {
        baseline = new Map(getState().bookmarks.map(tile => [tile.id, tile]));
        choose('free');
      }
    } catch (error) {
      if (dialog.open) message(error.message);
      else report(error.message);
    } finally {
      busy = false;
      historyControls();
    }
  }

  // Use the same layout planner for the thumbnails and the full-page preview.
  const miniature = { width: 580, height: 330 };
  const markers = Array.from({ length: 6 }, (_, index) => bookmarkFrame({
    id: String(index), x: 0.06 + (index % 3) * 0.43, y: 0.13 + Math.floor(index / 3) * 0.63
  }, miniature, { size: 36, showLabels: false }));
  for (const [value, label] of PRESETS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = value;
    button.className = 'preset-choice';
    const sample = document.createElement('span');
    sample.className = 'preset-sample';
    sample.setAttribute('aria-hidden', 'true');
    const points = presetPositions(markers, miniature, value, options);
    for (const marker of markers) {
      const point = points?.get(marker.id) ?? marker.bookmark;
      const dot = document.createElement('i');
      const placed = bookmarkFrame({ ...marker.bookmark, ...point }, miniature, { size: 36, showLabels: false });
      dot.style.left = `${100 * (placed.left + placed.width / 2) / miniature.width}%`;
      dot.style.top = `${100 * (placed.top + placed.height / 2) / miniature.height}%`;
      sample.append(dot);
    }
    button.append(sample, label);
    button.addEventListener('click', () => choose(value));
    actions.append(button);
  }

  for (const [key, id] of inputs) {
    $(id).value = options[key];
    $(id).addEventListener('input', () => {
      options[key] = $(id).valueAsNumber;
      if (key === 'gap') updateGapLabel();
      refreshPreview();
    });
  }
  function updateGapLabel() {
    $('preset-gap-value').value = `${options.gap}%`;
    $('preset-gap').setAttribute('aria-valuetext', `${options.gap} percent`);
  }
  updateGapLabel();

  $('open-layout').addEventListener('click', () => {
    baseline = new Map(getState().bookmarks.map(tile => [tile.id, tile]));
    populateSaved();
    selectionControls();
    historyControls();
    dialog.showModal();
    choose('free');
  });
  dialog.addEventListener('close', () => {
    draft = undefined;
    animate();
    preview(null);
  });
  saved.addEventListener('change', () => choose(saved.value ? 'saved' : 'free'));
  $('apply-layout').addEventListener('click', async event => {
    if (!draft?.size) return;
    const points = draft;
    if (willOverlap(points, event.altKey)) return;
    if (await apply(points, baseline, true)) {
      dialog.close();
      report('Layout applied. Press ⌘Z to undo.');
    }
  });
  $('arrange-action').addEventListener('change', selectionControls);
  $('arrange-selection').addEventListener('click', async event => {
    const chosen = frames().filter(tile => selected().has(tile.id));
    if (chosen.length < 2) return;
    const points = arrange(chosen, $('arrange-action').value);
    if (willOverlap(points, event.altKey)) return;
    preview(null);
    if (await apply(points, baseline, true)) {
      dialog.close();
      report('Selection arranged. Press ⌘Z to undo.');
    }
  });
  $('save-preset').addEventListener('click', async () => {
    const name = $('preset-name').value.trim();
    if (!name) {
      $('preset-name').focus();
      message('Enter a name for the current layout.');
      return;
    }
    try {
      await commit(latest => {
        const presets = latest.presets ?? [];
        if (presets.some(item => item.name === name)) throw new Error('A saved layout already has that name.');
        if (!latest.bookmarks.length) throw new Error('Add bookmarks before saving a layout.');
        return { ...latest, presets: [...presets, { name,
          positions: latest.bookmarks.map(({ id, x, y }) => ({ id, x, y })) }] };
      });
      $('preset-name').value = '';
      populateSaved();
      choose('free');
      message('Current layout saved.');
    } catch (error) {
      message(error.message);
    }
  });
  $('undo-layout').addEventListener('click', () => step(true));
  $('redo-layout').addEventListener('click', () => step(false));
  return { apply, step, refreshPreview, clearHistory() {
    undo.length = 0;
    redo.length = 0;
    historyControls();
  } };
}
