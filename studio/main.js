import { drawBackdrop, drawProgramSprite, height, width } from '../cartridges/art.js';
import { coverFile, loadRaster, readImageFile } from '../cartridges/images.js';
import {
  arcadeUrl, downloadCartridge, importCartridge, listCartridges, listDrafts, openCartridge, pressCartridge, saveDraft,
} from '../cartridges/library.js';
import { createRuntime, drawRuntime, physicsTime } from '../cartridges/runtime.js';
import { backdrops, difficulties, enemies, heroes, newDraft, obstacles, shells, templates, validateDraft } from '../cartridges/spec.js';
import { createSound } from '../arcade/sound.js';
import { launchLink } from '../cartridges/releases.js';
import { project } from '../project.js';
import { createHardware } from './hardware.js';

const find = (id) => document.getElementById(id);
const form = find('properties');
const preview = find('preview');
const previewContext = preview.getContext('2d');
const playButton = find('playtest');
const pauseButton = find('pause');
const restartButton = find('restart');
const pressButton = find('press');
const saveButton = find('save');
const status = find('work-status');
const library = find('library-dialog');
const pressDialog = find('press-dialog');
const hardware = createHardware();
const compactLayout = matchMedia('(max-width: 850px)');
const steps = ['build', 'playtest', 'press'];
const operations = [...find('press-operations').children];
const sound = createSound();
const drafts = Object.fromEntries(Object.keys(templates).map((template) => [template, newDraft(template)]));
const sources = new Map();
const held = new Set();
const pressed = new Set();
const keyMap = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right', Space: 'a', KeyX: 'a', KeyZ: 'b',
};
const states = {
  preview: 'Preview ready', loading: 'Loading game…', running: 'Playtest running',
  paused: 'Playtest paused', ended: 'Run ended', error: 'Preview unavailable',
};
const touchButtons = Object.fromEntries([...document.querySelectorAll('[data-game-key]')].map((button) => [button.dataset.gameKey, button]));

let activeTemplate = 'runner';
let mode = 'preview';
let game;
let assetCache;
let revision = 0;
let testedRevision = -1;
let previewGeneration = 0;
let busy = false;
let pressing = false;
let pressedRevision = -1;
let savedPackage;
let frame = 0;
let lastTime = null;
let accumulator = 0;
let galleryGeneration = 0;

function notify(message, error = false) {
  status.textContent = message;
  status.dataset.error = String(error);
}

function syncActions() {
  const tested = testedRevision === revision;
  document.body.dataset.mode = mode;
  document.body.dataset.tested = String(tested);
  const gameState = mode === 'ended' && game?.state.won ? 'Run complete' : states[mode];
  find('game-state').textContent = gameState;
  pressButton.disabled = !tested || busy || mode === 'loading' || mode === 'error';
  pauseButton.disabled = mode !== 'running' && mode !== 'paused';
  pauseButton.dataset.paused = String(mode === 'paused');
  const pauseLabel = mode === 'paused' ? 'Resume playtest' : 'Pause playtest';
  pauseButton.setAttribute('aria-label', pauseLabel);
  pauseButton.title = pauseLabel;
  restartButton.disabled = playButton.disabled = busy || mode === 'loading';
  saveButton.disabled = busy;
  playButton.classList.toggle('replay--primary', !tested);
  pressButton.classList.toggle('replay--primary', tested);
  find('playtest-label').textContent = mode === 'paused' ? 'Resume' : mode === 'running' ? 'Restart playtest' : 'Playtest';
  const activeStep = pressing || pressedRevision === revision ? 'press' : tested || mode === 'loading' ? 'playtest' : 'build';
  for (const step of steps) {
    const element = find('step-' + step);
    if (activeStep === step) element.setAttribute('aria-current', 'step');
    else element.removeAttribute('aria-current');
  }
  find('step-press').dataset.ready = String(tested);
}

function setMode(next) {
  mode = next;
  lastTime = null;
  accumulator = 0;
  if (mode !== 'running') clearInput();
  syncActions();
  paint();
  if (mode === 'running' && !frame) frame = requestAnimationFrame(onFrame);
}

function paint() {
  if (game) drawRuntime(previewContext, game, mode, 0, { scanlines: false });
}

function onFrame(time) {
  frame = 0;
  if (mode !== 'running' || document.hidden) return;
  accumulator += lastTime === null ? 1 / 60 : Math.min(0.045, (time - lastTime) / 1000);
  lastTime = time;
  while (accumulator >= physicsTime && mode === 'running') {
    accumulator -= physicsTime;
    game.step(physicsTime, held, pressed).forEach((cue) => sound.play(cue));
    pressed.clear();
    if (game.state.ended) setMode('ended');
  }
  paint();
  if (game.state.time > 0 && testedRevision !== revision) {
    testedRevision = revision;
    notify('Playtest passed. This revision is ready to press.');
    syncActions();
  }
  if (mode === 'running') frame = requestAnimationFrame(onFrame);
}

function activeDraft() { return drafts[activeTemplate]; }

function assetsFor(config) {
  if (assetCache?.background === config.background && assetCache?.cover === config.cover) return assetCache.promise;
  const promise = Promise.all([loadRaster(config.background), loadRaster(config.cover)])
    .then(([background, cover]) => ({ background, cover }))
    .catch((error) => {
      if (assetCache?.promise === promise) assetCache = null;
      throw error;
    });
  assetCache = { background: config.background, cover: config.cover, promise };
  return promise;
}

function previewDraft() {
  const config = activeDraft();
  const version = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(config.version) ? config.version : '1.0.0';
  return { ...config, title: config.title.trim() || 'Untitled game', version };
}

async function loadPreview(play = false) {
  const generation = ++previewGeneration;
  const draft = activeDraft();
  if (play) setMode('loading');
  try {
    const config = play ? validateDraft(draft) : previewDraft();
    const assets = await assetsFor(config);
    if (generation !== previewGeneration) return;
    game = createRuntime(config, assets.background);
    if (!pressing) hardware.update(config, draft, assets);
    setMode(play ? 'running' : 'preview');
    if (play) focusPreview();
  } catch (error) {
    if (generation !== previewGeneration) return;
    setMode('error');
    notify(error.message, true);
  }
}

function focusPreview() {
  preview.focus({ preventScroll: true });
  const { top, bottom } = preview.getBoundingClientRect();
  if (top < 0 || bottom > innerHeight - 80) preview.scrollIntoView({ block: 'center' });
}

function startPlaytest() {
  sound.unlock();
  if (find('runtime-view').hidden) selectTab('game-tab');
  if (mode === 'paused' && game) {
    setMode('running');
    focusPreview();
  } else loadPreview(true);
}

function pause() {
  if (mode === 'running') setMode('paused');
  else if (mode === 'paused') startPlaytest();
}

function selectTemplate(template) {
  if (template === activeTemplate) return;
  activeTemplate = template;
  updated(true);
}

function updateField(name, value) {
  const current = activeDraft();
  if (current[name] === value) return;
  drafts[activeTemplate] = { ...current, [name]: value };
  updated();
}

function updated(resetForm = false) {
  revision++;
  testedRevision = -1;
  setMode('preview');
  notify('Playtest this revision to unlock the press.');
  syncFields(resetForm);
  loadPreview();
}

function pickButton(value, label, kind, onSelect, canvasWidth = width, canvasHeight = height) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = kind === 'template' ? 'template-button' : 'asset-button';
  button.dataset[kind] = value;
  button.setAttribute('aria-pressed', 'false');
  const canvas = document.createElement('canvas');
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  canvas.setAttribute('aria-hidden', 'true');
  const caption = document.createElement(kind === 'template' ? 'strong' : 'span');
  caption.textContent = label;
  button.append(canvas, caption);
  button.addEventListener('click', onSelect);
  return button;
}

function addOptions(name, values) {
  const select = form.elements.namedItem(name);
  for (const [value, label] of Object.entries(values)) select.add(new Option(label, value));
}

function buildLibrary() {
  Object.entries(templates).forEach(([value, kit]) => {
    const button = pickButton(value, kit.name, 'template', () => selectTemplate(value));
    createRuntime(newDraft(value)).draw(button.querySelector('canvas').getContext('2d'));
    find('templates').append(button);
  });
  Object.entries(heroes).forEach(([value, label]) => {
    find('sprites').append(pickButton(value, label, 'sprite', () => updateField('hero', value), 40, 30));
  });
  Object.entries(backdrops).forEach(([value, label]) => {
    find('backdrops').append(pickButton(value, label, 'backdrop', () => {
      if (activeDraft().background) {
        drafts[activeTemplate] = { ...activeDraft(), background: null, backdrop: value };
        updated();
      } else updateField('backdrop', value);
    }));
  });
  addOptions('difficulty', difficulties);
  addOptions('obstacles', obstacles);
  addOptions('enemies', enemies);
  addOptions('shell', Object.fromEntries(Object.entries(shells).map(([value, finish]) => [value, finish.name])));
}

function syncTemplateSettings(kit, config) {
  const fields = find('template-settings');
  fields.replaceChildren();
  fields.hidden = !kit.settings;
  for (const [key, setting] of Object.entries(kit.settings ?? {})) {
    const label = document.createElement('label');
    label.className = 'field';
    const caption = document.createElement('span');
    caption.textContent = setting.label;
    const select = document.createElement('select');
    select.name = key;
    select.dataset.gameSetting = key;
    for (const [value, title] of Object.entries(setting.options)) select.add(new Option(title, value));
    select.value = config.settings[key];
    label.append(caption, select);
    fields.append(label);
  }
}

function syncFields(resetForm) {
  const config = activeDraft();
  const kit = templates[config.template];
  const actions = kit.controls;
  if (resetForm) {
    syncTemplateSettings(kit, config);
    find('obstacles-label').textContent = kit.labels?.obstacles ?? 'Obstacles';
    find('enemies-label').textContent = kit.labels?.enemies ?? 'Enemies';
    find('character-title').textContent = kit.labels?.hero ?? 'Player sprite';
    [...form.elements].forEach((element) => {
      if (Object.hasOwn(config, element.name) && element.type !== 'file') element.value = config[element.name];
    });
  }
  find('pace-output').value = config.pace + ' / 5';
  find('pace').style.setProperty('--travel', (config.pace - 1) * 25 + '%');
  find('shell-swatch').style.backgroundColor = '#' + shells[config.shell].shell.toString(16).padStart(6, '0');
  find('proof-title').textContent = config.title.trim() || 'Untitled game';
  find('proof-detail').textContent = shells[config.shell].name + ' · v' + (config.version || '—');
  find('control-hint').textContent = `${actions.move} · Arrows / WASD    ${actions.a} · Space / X    ${actions.b} · Z`;
  touchButtons.a.setAttribute('aria-label', 'A, ' + actions.a);
  touchButtons.b.setAttribute('aria-label', 'B, ' + actions.b);
  find('clear-background').hidden = !config.background;
  find('clear-cover').hidden = !config.cover;
  find('cover-state').textContent = config.cover ? 'Using your uploaded artwork.' : 'Generated from the game and its palette.';
  for (const button of find('templates').children) {
    button.setAttribute('aria-pressed', String(button.dataset.template === activeTemplate));
  }
  for (const button of find('sprites').children) {
    const canvas = button.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawProgramSprite(ctx, { ...config, hero: button.dataset.sprite }, 20, 28, config.template === 'racing' ? 1.5 : 2);
    button.setAttribute('aria-pressed', String(button.dataset.sprite === config.hero));
  }
  for (const button of find('backdrops').children) {
    const backdrop = button.dataset.backdrop;
    drawBackdrop(button.querySelector('canvas').getContext('2d'), { ...config, backdrop }, null);
    button.setAttribute('aria-pressed', String(!config.background && backdrop === config.backdrop));
  }
}

function placeHardware() {
  const inspect = find('cartridge-tab').getAttribute('aria-selected') === 'true';
  const expanded = inspect && !compactLayout.matches;
  if (expanded && mode === 'running') setMode('paused');
  find('central-title').textContent = expanded ? 'Cartridge preview' : 'Game Runtime';
  find('runtime-view').hidden = find('playback-controls').hidden = expanded;
  find('inspection-bay').hidden = !expanded;
  find('hardware-details').hidden = !inspect;
  if (pressDialog.open) hardware.place(find('press-bay'), 'press');
  else if (expanded) hardware.place(find('inspection-bay'), 'inspection');
  else hardware.place(find(compactLayout.matches ? 'inspector-dock' : 'cartridge-dock'), inspect ? 'inspection' : 'dock');
}

function selectTab(id, focus = false) {
  for (const tab of document.querySelectorAll('[role="tab"]')) {
    const selected = tab.id === id;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    find(tab.getAttribute('aria-controls')).hidden = !selected;
    if (selected && focus) tab.focus();
  }
  placeHardware();
}

async function loadArtwork(input, kind) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  const template = activeTemplate;
  try {
    const asset = await readImageFile(file, kind);
    if (template === activeTemplate) updateField(kind, asset);
    else drafts[template] = { ...drafts[template], [kind]: asset };
  } catch (error) {
    notify(error.message, true);
  }
}

async function persistDraft() {
  busy = true;
  syncActions();
  try {
    await saveDraft(activeDraft());
    notify('Draft saved in this browser.');
  } catch (error) {
    notify(error.message, true);
  } finally {
    busy = false;
    syncActions();
  }
}

function presentPackage(record) {
  savedPackage = record;
  const { manifest, game } = record;
  find('pressed-description').textContent = game.description;
  find('arcade-link').href = arcadeUrl(manifest.cartridgeId);
  find('launch-link').href = launchLink(manifest.cartridgeId);
  const rows = {
    'Cartridge ID': manifest.cartridgeId,
    Version: manifest.gameVersion,
    Runtime: manifest.runtimeId,
    'SHA-256': manifest.contentHash,
    'Game asset': manifest.gameAssetUri,
    Created: new Date(manifest.createdAt).toLocaleString(),
  };
  const fields = Object.entries(rows).map(([label, value]) => {
    const row = document.createElement('div');
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = label;
    dd.textContent = value;
    row.append(dt, dd);
    return row;
  });
  find('manifest').replaceChildren(...fields);
  find('press-heading').textContent = 'Cartridge pressed';
  find('press-result').hidden = find('pressed-actions').hidden = false;
}

function pressProgress(active) {
  operations.forEach((operation, index) => {
    operation.dataset.complete = String(index < active);
    if (index === active) operation.setAttribute('aria-current', 'step');
    else operation.removeAttribute('aria-current');
  });
}

async function pressCurrent() {
  if (busy || testedRevision !== revision || mode === 'error') return;
  const snapshot = activeDraft();
  const tested = revision;
  busy = pressing = true;
  if (mode === 'running') setMode('paused');
  syncActions();
  notify('Pressing cartridge…');
  const pressStatus = find('press-status');
  const close = find('close-press');
  find('press-heading').textContent = 'Press cartridge';
  find('press-result').hidden = find('pressed-actions').hidden = true;
  close.disabled = true;
  pressStatus.dataset.error = 'false';
  pressStatus.textContent = 'Preparing the cartridge cover…';
  pressProgress(0);
  pressDialog.showModal();
  placeHardware();
  const opened = hardware.setMode('exploded');
  try {
    const config = validateDraft(snapshot);
    const assets = await assetsFor(config);
    if (tested !== revision) throw new Error('Playtest the latest revision before pressing.');
    const cover = coverFile(config, assets);
    pressProgress(1);
    pressStatus.textContent = 'Writing the game to this browser…';
    const record = await pressCartridge(config, cover);
    pressProgress(2);
    pressStatus.textContent = 'Verifying the saved cartridge…';
    const verified = await openCartridge(record);
    pressProgress(3);
    pressStatus.textContent = 'File saved and SHA-256 verified.';
    await opened;
    hardware.showPressed(verified);
    pressStatus.textContent = 'Assembling the verified cartridge…';
    await hardware.setMode('assembled');
    pressedRevision = tested;
    presentPackage(verified.record);
    pressStatus.textContent = 'Saved in this browser · SHA-256 verified';
    notify('Cartridge saved in this browser.');
    updateGallery();
  } catch (error) {
    find('press-heading').textContent = 'Press interrupted';
    pressStatus.textContent = error.message;
    pressStatus.dataset.error = 'true';
    hardware.setMode('assembled');
    notify(error.message, true);
  } finally {
    busy = pressing = false;
    close.disabled = false;
    syncActions();
  }
}

function libraryEntry(record) {
  const { manifest, game } = record;
  const row = document.createElement('article');
  row.className = 'local-entry';
  const image = document.createElement('img');
  image.alt = '';
  image.src = manifest.coverImage;
  const caption = document.createElement('div');
  const title = document.createElement('b');
  title.textContent = manifest.gameName;
  const detail = document.createElement('small');
  detail.textContent = templates[game.template].name + ' · v' + manifest.gameVersion;
  caption.append(title, detail);
  const actions = document.createElement('div');
  actions.className = 'entry-actions';
  const download = document.createElement('button');
  download.type = 'button';
  download.className = 'text-action';
  download.textContent = 'Download';
  download.addEventListener('click', () => downloadCartridge(record));
  const play = document.createElement('a');
  play.className = 'text-action';
  play.href = arcadeUrl(manifest.cartridgeId);
  play.textContent = 'Insert in Arcade';
  const launch = document.createElement('a');
  launch.className = 'text-action';
  launch.href = launchLink(manifest.cartridgeId);
  launch.textContent = 'Launch token';
  actions.append(download, play, launch);
  row.append(image, caption, actions);
  return row;
}

async function updateGallery() {
  const generation = ++galleryGeneration;
  try {
    const records = await listCartridges();
    if (generation !== galleryGeneration) return;
    const count = find('library-count');
    count.hidden = records.length === 0;
    count.textContent = records.length;
    if (records.length) find('library-list').replaceChildren(...records.map(libraryEntry));
    else {
      const empty = document.createElement('p');
      empty.textContent = 'Press a game in Studio or import a CARTRIDGE file.';
      find('library-list').replaceChildren(empty);
    }
  } catch (error) {
    if (generation === galleryGeneration) showLibraryStatus(error.message, true);
  }
}

function showLibraryStatus(message, error = false) {
  const output = find('library-status');
  output.textContent = message;
  output.dataset.error = String(error);
}

function pressInput(action, source) {
  if (mode !== 'running' || sources.has(source)) return;
  sources.set(source, action);
  if (held.has(action)) return;
  held.add(action);
  pressed.add(action);
  touchButtons[action].dataset.pressed = 'true';
}

function releaseInput(source) {
  const action = sources.get(source);
  if (!action) return;
  sources.delete(source);
  if ([...sources.values()].includes(action)) return;
  held.delete(action);
  delete touchButtons[action].dataset.pressed;
}

function clearInput() {
  for (const source of sources.keys()) releaseInput(source);
  pressed.clear();
}

form.addEventListener('submit', (event) => event.preventDefault());
form.addEventListener('input', ({ target }) => {
  const config = activeDraft();
  const key = target.dataset.gameSetting;
  if (key && Object.hasOwn(config.settings ?? {}, key)) {
    updateField('settings', { ...config.settings, [key]: target.value });
    return;
  }
  if (!Object.hasOwn(config, target.name)) return;
  updateField(target.name, target.type === 'range' ? Number(target.value) : target.value);
});
for (const tab of document.querySelectorAll('[role="tab"]')) {
  tab.addEventListener('click', () => selectTab(tab.id));
  tab.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.altKey || event.metaKey || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    selectTab(event.key === 'Home' || (event.key !== 'End' && tab.id === 'cartridge-tab') ? 'game-tab' : 'cartridge-tab', true);
  });
}
find('edit-cover').addEventListener('click', () => selectTab('cartridge-tab', true));
compactLayout.addEventListener('change', placeHardware);
for (const type of ['background', 'cover']) {
  const input = find(type + '-file');
  find('upload-' + type).addEventListener('click', () => input.click());
  find('clear-' + type).addEventListener('click', () => updateField(type, null));
  input.addEventListener('change', () => loadArtwork(input, type));
}
playButton.addEventListener('click', startPlaytest);
pauseButton.addEventListener('click', pause);
restartButton.addEventListener('click', () => { sound.unlock(); loadPreview(true); });
saveButton.addEventListener('click', persistDraft);
pressButton.addEventListener('click', pressCurrent);
pressDialog.addEventListener('cancel', (event) => {
  if (pressing) event.preventDefault();
});
pressDialog.addEventListener('close', () => {
  placeHardware();
  if (pressedRevision !== revision && mode === 'preview') loadPreview();
});
find('download').addEventListener('click', () => downloadCartridge(savedPackage));
find('open-library').addEventListener('click', () => {
  if (mode === 'running') setMode('paused');
  showLibraryStatus('');
  updateGallery();
  library.showModal();
});
find('import').addEventListener('click', () => find('import-file').click());
find('import-file').addEventListener('change', async ({ target }) => {
  const file = target.files[0];
  target.value = '';
  if (!file) return;
  const button = find('import');
  button.disabled = true;
  showLibraryStatus('Checking cartridge…');
  try {
    const record = await importCartridge(file);
    await updateGallery();
    showLibraryStatus(record.manifest.gameName + ' added.');
  } catch (error) {
    showLibraryStatus(error.message, true);
  } finally {
    button.disabled = false;
  }
});
for (const [action, button] of Object.entries(touchButtons)) {
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || mode !== 'running') return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    pressInput(action, event.pointerId);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(name, (event) => releaseInput(event.pointerId));
  }
  button.addEventListener('click', (event) => {
    if (event.detail === 0 && mode === 'running') {
      pressInput(action, action);
      setTimeout(() => releaseInput(action), 120);
    }
  });
}
window.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || library.open || pressDialog.open
    || event.target.closest?.('input, textarea, select, button, a')) return;
  const action = keyMap[event.code];
  if (action && mode === 'running') {
    event.preventDefault();
    if (!event.repeat) pressInput(action, event.code);
  } else if (event.code === 'Enter' && event.target === preview && !event.repeat) {
    event.preventDefault();
    if (mode === 'running') pause();
    else startPlaytest();
  } else if (event.code === 'Escape' && mode === 'running') pause();
});
window.addEventListener('keyup', (event) => releaseInput(event.code));
window.addEventListener('blur', clearInput);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'running') setMode('paused');
});
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return;
  cancelAnimationFrame(frame);
  sound.dispose();
});

buildLibrary();
if (project.xUrl) {
  find('studio-social').href = project.xUrl;
  find('studio-social').hidden = false;
}
if (project.mint) {
  const contract = find('studio-contract');
  contract.disabled = false;
  contract.querySelector('b').textContent = project.mint.slice(0, 5) + '…' + project.mint.slice(-4);
  contract.title = project.mint;
  contract.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(project.mint);
      notify('Contract address copied.');
    } catch {
      notify(project.mint);
    }
  });
}
syncFields(true);
syncActions();
placeHardware();
loadPreview();
updateGallery();
try {
  const stored = await listDrafts();
  if (revision === 0 && mode === 'preview' && stored.length) {
    for (const draft of stored) drafts[draft.template] = validateDraft(draft);
    activeTemplate = stored.sort((a, b) => b.savedAt.localeCompare(a.savedAt))[0].template;
    syncFields(true);
    loadPreview();
    notify('Draft restored. Playtest this revision to unlock the press.');
  }
} catch (error) {
  notify(error.message, true);
}
