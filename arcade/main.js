import Scene3D from './console-view.js';
import { CARTRIDGE_TYPES, programs } from './scene/cartridges-config.js';
import { createGenesis } from './genesis-game.js';
import { drawLCD } from './lcd.js';
import { createSound } from './sound.js';
import { getCartridge, listCartridges, openCartridge } from '../cartridges/library.js';
import { fetchPublished } from '../cartridges/releases.js';
import { createRuntime, drawRuntime, physicsTime } from '../cartridges/runtime.js';
import { fetchSample, sampleLabel } from '../cartridges/samples.js';
import { shells, templates } from '../cartridges/spec.js';

const find = (id) => document.getElementById(id);
const field = find('playfield');
const canvas = find('console-canvas');
const lcd = find('lcd');
const ctx = lcd.getContext('2d');
const labels = find('cart-labels');
const fallback = find('lcd-frame');
const tray = find('fallback-tray');
const mute = find('mute');
const reset = find('reset-view');
const eject = find('eject');
const viewMode = find('view-mode');
const volumeInput = find('volume');
const volumeReadout = find('volume-readout');
const playLabel = find('play-label');
const programState = find('program-state');
const rackControls = find('rack-controls');
const rackPosition = find('rack-position');
const shelf = find('arcade-shelf');
const keyButtons = Object.fromEntries([...document.querySelectorAll('[data-control]')].map((node) => [node.dataset.control, node]));
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const sound = createSound();
const sources = new Map();
const held = new Set();
const pressed = new Set();
const timers = new Set();
const events = new AbortController();
const listen = { signal: events.signal };
const linked = new URLSearchParams(location.search);
const embedded = linked.get('view') === 'player';
document.body.toggleAttribute('data-player', embedded);

const bootDuration = 0.85;
const statuses = {
  'no-cart': 'Select a cartridge',
  boot: 'Booting…',
  title: 'Press Start',
  running: 'Playing',
  paused: 'Paused · Start to resume',
  ended: 'Run ended · Start to retry',
};
const keyMap = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  KeyX: 'a', Space: 'a', KeyZ: 'b', Enter: 'start', KeyC: 'select', KeyO: 'power', KeyE: 'slot',
  Digit1: 'genesis', Digit2: 'frontier', Digit3: 'orbit',
  Digit4: 'overdrive', Digit5: 'below-zero', Digit6: 'breakpoint', KeyR: 'reset',
};

let in3D = false;
let power = false;
let muted = false;
let volume = Number(volumeInput.value) / 100;
let movingProgram = null;
let mode = 'off';
let bootTime = 0;
let accumulator = 0;
let game = createGenesis();
let signalDirty = true;
let frame = 0;
let lastTime = null;
let stopped = false;
let studioProgram = null;
let pendingStudio = null;
let studioTransfer = 0;
let studioNotice = '';
const programFor = (type) => type === 'studio' ? studioProgram : programs[type];

function requestFrame() {
  if (!frame && !stopped && !document.hidden) frame = requestAnimationFrame(render);
}

function write(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function setMode(next) {
  mode = next;
  pressed.clear();
  accumulator = 0;
  signalDirty = true;
  sync();
  requestFrame();
}

function sync() {
  const { slot } = scene;
  const ready = slot.loaded;
  const program = programFor(ready ?? movingProgram);
  document.body.dataset.game = mode;
  document.body.dataset.slot = slot.phase;
  document.body.dataset.program = ready ?? '';
  document.body.dataset.power = power ? 'on' : 'off';
  document.body.dataset.rack = slot.carousel ? 'carousel' : 'gallery';
  document.body.dataset.studioShelf = String(Boolean(studioProgram));
  document.body.dataset.cartridgeId = ready === 'studio' ? studioProgram.id : '';
  const transfer = slot.phase === 'inserting' || slot.phase === 'ejecting';
  write(programState, program?.name ?? (power ? 'Power on' : 'Standby'));
  const caption = transfer ? (slot.phase === 'inserting' ? 'Inserting…' : 'Ejecting…') :
    mode === 'off' ? (ready ? 'Power off' : 'Select a cartridge') :
    mode === 'ended' && game.state.won ? 'Game complete · Start to replay' : statuses[mode];
  write(playLabel, studioNotice || caption);
  const actions = program?.config ? templates[program.config.template].controls : null;
  write(find('guide-actions'), actions ? actions.a + ' / ' + actions.b.toLowerCase() : 'Jump / boost');
  write(find('guide-movement'), actions?.move ?? 'Move / duck');
  write(find('guide-browse'), slot.carousel ? 'Swipe the rack · ↑ / ↓ before play' : 'Select a cartridge on either side');
  keyButtons.a.setAttribute('aria-label', 'A, ' + (actions?.a.toLowerCase() ?? 'jump'));
  keyButtons.b.setAttribute('aria-label', 'B, ' + (actions?.b.toLowerCase() ?? 'boost'));
  eject.hidden = !ready;
  eject.disabled = slot.moving;
  keyButtons.power.setAttribute('aria-pressed', String(power));
  [...tray.children].forEach((button) => {
    button.disabled = slot.moving;
    button.hidden = ready === button.dataset.cartridge || !slot.shelfTypes.includes(button.dataset.cartridge);
    button.setAttribute('aria-pressed', String(ready === button.dataset.cartridge));
  });
  Object.values(cartLabels).forEach((button) => {
    button.disabled = slot.moving;
  });
  rackControls.hidden = embedded || !slot.carousel;
  if (slot.carousel) {
    const position = slot.order.indexOf(slot.shelfTypes[0]) + 1;
    const serial = (number) => String(number).padStart(2, '0');
    write(rackPosition, serial(position) + ' / ' + serial(slot.order.length));
    rackPosition.setAttribute('aria-label', slot.shelfTypes.map((type) => programFor(type)?.name).join(', '));
    for (const button of rackControls.querySelectorAll('button')) button.disabled = slot.moving;
  }
}

function beginBoot() {
  game = newGame();
  bootTime = 0;
  setMode('boot');
  sound.play('boot');
}

function startRun() {
  game = newGame();
  setMode('running');
  sound.play('start');
}

function exitRun() {
  game = newGame();
  setMode('title');
}

function newGame() {
  const program = programFor(scene.slot.loaded);
  return program?.config ? createRuntime(program.config, program.background) : createGenesis();
}

function setPower(next) {
  if (power === next) return;
  power = next;
  sound.play('power');
  if (!power) {
    game = createGenesis();
    setMode('off');
  } else if (scene.slot.loaded) beginBoot();
  else setMode('no-cart');
}

function cartridgeMoving(phase, type) {
  studioNotice = '';
  movingProgram = type;
  setPower(false);
  sync();
  requestFrame();
}

function cartridgeInserted() {
  movingProgram = null;
  setPower(true);
}

function cartridgeEjected() {
  movingProgram = null;
  sync();
}

function slotChanged() {
  sync();
  requestFrame();
  if (pendingStudio) queueMicrotask(insertPendingStudio);
}

function insertPendingStudio() {
  if (!pendingStudio || scene.slot.moving || stopped) return;
  const { record, background, coverImage, source } = pendingStudio;
  const { manifest, game: config } = record;
  const sample = source === 'sample';
  const isDifferent = studioProgram?.id !== manifest.cartridgeId || studioProgram?.sample !== sample;
  if (scene.slot.loaded === 'studio' && isDifferent) {
    scene.slot.select('studio');
    return;
  }
  pendingStudio = null;
  studioNotice = '';
  if (isDifferent) {
    studioProgram = {
      ...shells[config.shell],
      name: manifest.gameName, title: manifest.gameName, id: manifest.cartridgeId,
      serial: manifest.cartridgeId.slice(4, 10).toUpperCase(), genre: templates[config.template].name,
      cover: { image: coverImage }, config, background, sample,
    };
    scene.gameBoyScene.setStudioCartridge(studioProgram);
    if (!cartLabels.studio) {
      cartLabels.studio = createCartridgeButton('studio', true);
      labels.append(cartLabels.studio);
      tray.append(createCartridgeButton('studio', false));
    } else {
      for (const button of [cartLabels.studio, tray.querySelector('[data-cartridge="studio"]')]) {
        write(button.querySelector('strong'), studioProgram.name);
        write(button.querySelector('small'), sample ? sampleLabel : 'Playable');
      }
    }
  }
  studioProgram.record = record;
  studioProgram.source = source;
  if (scene.slot.loaded !== 'studio') scene.slot.select('studio');
  else sync();
  requestFrame();
}

async function queueStudioCartridge(loadRecord, source = 'local') {
  const transfer = ++studioTransfer;
  pendingStudio = null;
  studioNotice = 'Reading ' + source + ' cartridge…';
  sync();
  try {
    const record = await loadRecord();
    if (!record) throw new Error('Cartridge unavailable here. Open Studio to import it.');
    const checked = await openCartridge(record);
    if (stopped || transfer !== studioTransfer) return;
    pendingStudio = { ...checked, source };
    insertPendingStudio();
  } catch (error) {
    if (stopped || transfer !== studioTransfer) return;
    studioNotice = error.message;
    sync();
  }
}

function shelfEntry(record, source = 'local') {
  const { manifest, game: spec } = record;
  const row = document.createElement('div');
  row.className = 'shelf-entry';
  const image = document.createElement('img');
  image.src = manifest.coverImage;
  image.alt = '';
  const copy = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = manifest.gameName;
  const info = document.createElement('small');
  info.textContent = templates[spec.template].name + ' · v' + manifest.gameVersion;
  if (source === 'sample') info.textContent += ' · ' + sampleLabel;
  if (source === 'published') info.textContent += ' · Published';
  copy.append(title, info);
  const insert = document.createElement('button');
  insert.type = 'button';
  insert.className = 'text-button';
  insert.textContent = 'Insert';
  insert.setAttribute('aria-label', 'Insert ' + manifest.gameName);
  insert.addEventListener('click', () => {
    sound.unlock();
    shelf.close();
    field.focus({ preventScroll: true });
    queueStudioCartridge(() => record, source);
  }, listen);
  row.append(image, copy, insert);
  return row;
}

async function openShelf() {
  if (mode === 'running') setMode('paused');
  find('open-shelf').closest('details').open = false;
  const list = find('shelf-list');
  const message = find('shelf-message');
  const recent = studioProgram?.record;
  const source = studioProgram?.source;
  const recentEntry = recent ? shelfEntry(recent, source) : null;
  list.replaceChildren(...(recentEntry ? [recentEntry] : []));
  write(message, 'Reading local cartridges…');
  shelf.showModal();
  try {
    const records = await listCartridges();
    if (!shelf.open) return;
    const saved = records.filter(({ manifest }) => manifest.cartridgeId !== recent?.manifest.cartridgeId);
    list.replaceChildren(...(recentEntry ? [recentEntry] : []), ...saved.map((record) => shelfEntry(record)));
    const hint = recentEntry ? 'Recently opened and saved cartridges.' :
      records.length ? 'Saved in this browser.' : 'Press a cartridge in Studio to add it here.';
    write(message, hint);
  } catch (error) {
    write(message, error.message);
  }
}

function setVolume(value) {
  volume = Math.min(1, Math.max(0, value));
  volumeInput.value = String(Math.round(volume * 100));
  volumeReadout.value = volumeInput.value + '%';
  sound.level(muted ? 0 : volume);
  if (!muted && volume > 0) sound.unlock();
  requestFrame();
}

function command(action) {
  const { slot } = scene;
  if (Object.hasOwn(programs, action)) {
    slot.select(action);
    field.focus({ preventScroll: true });
  }
  if (action === 'slot') slot.select(slot.loaded ?? 'genesis');
  if (action === 'power' && !slot.moving) setPower(!power);
  if (action === 'reset') scene.cameraController.reset();
  if (action === 'start') {
    if (mode === 'title' || mode === 'ended') startRun();
    else if (mode === 'paused') setMode('running');
    else if (mode === 'running') setMode('paused');
  }
  if (action === 'select') {
    if (mode === 'running') setMode('paused');
    else if (mode === 'paused' || mode === 'ended') exitRun();
  }
}

function press(action, source) {
  if (sources.has(source)) return;
  sources.set(source, action);
  if (held.has(action)) return;
  held.add(action);
  if (keyButtons[action]) keyButtons[action].dataset.pressed = 'true';
  if (['up', 'down', 'left', 'right', 'a', 'b'].includes(action)) {
    if (mode === 'running') pressed.add(action);
  } else command(action);
  requestFrame();
}

function release(source) {
  const action = sources.get(source);
  if (!action) return;
  sources.delete(source);
  if (![...sources.values()].includes(action)) {
    held.delete(action);
    if (keyButtons[action]) delete keyButtons[action].dataset.pressed;
  }
  requestFrame();
}

function releaseControls() {
  for (const source of sources.keys()) release(source);
  pressed.clear();
}

function tap(action) {
  const source = Symbol(action);
  press(action, source);
  const timer = setTimeout(() => {
    timers.delete(timer);
    release(source);
  }, 115);
  timers.add(timer);
}

function render(time) {
  frame = 0;
  if (stopped || document.hidden) return;
  const elapsed = lastTime === null ? 1 / 60 : (time - lastTime) / 1000;
  const delta = Math.min(0.045, elapsed);
  lastTime = time;
  if (mode === 'boot') {
    bootTime = Math.min(bootDuration, bootTime + delta);
    signalDirty = true;
    if (bootTime >= bootDuration) setMode('title');
  } else if (mode === 'running') {
    accumulator += delta;
    while (accumulator >= physicsTime && mode === 'running') {
      accumulator -= physicsTime;
      const cues = game.step(physicsTime, held, pressed);
      pressed.clear();
      cues.forEach((cue) => sound.play(cue));
      if (game.state.ended) setMode('ended');
    }
    signalDirty = true;
  }
  const drawSignal = signalDirty;
  signalDirty = false;
  if (drawSignal) {
    if (power && programFor(scene.slot.loaded)?.config) drawRuntime(ctx, game, mode, bootTime / bootDuration);
    else drawLCD(ctx, mode, game, bootTime / bootDuration);
  }
  scene.draw(Math.min(0.1, elapsed), { power, volume, held, signalDirty: drawSignal, playing: mode === 'running' }, in3D);
  if (in3D || scene.slot.moving || mode === 'boot' || mode === 'running' || signalDirty) requestFrame();
  else lastTime = null;
}

function createCartridgeButton(type, projected) {
  const program = programFor(type);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = projected ? 'cart-tag' : '';
  button.dataset.cartridge = type;
  const content = document.createElement('span');
  const name = document.createElement('strong');
  const status = document.createElement('small');
  name.textContent = program.name;
  status.textContent = program.sample ? sampleLabel : 'Playable';
  if (projected && type !== 'studio') status.dataset.serial = program.serial;
  content.append(name, status);
  button.append(content);
  if (projected) {
    button.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') scene.controls.labelHover = type;
    }, listen);
    button.addEventListener('pointerleave', () => {
      if (scene.controls.labelHover === type) scene.controls.labelHover = null;
    }, listen);
  }
  button.addEventListener('click', () => {
    sound.unlock();
    scene.slot.select(type);
    field.focus({ preventScroll: true });
  }, listen);
  return button;
}

const cartLabels = Object.fromEntries(CARTRIDGE_TYPES.map((type) => {
  const label = createCartridgeButton(type, true);
  labels.append(label);
  tray.append(createCartridgeButton(type, false));
  return [type, label];
}));
const scene = new Scene3D({
  canvas, lcd, labels: cartLabels, reduced: motionPreference.matches,
  events: {
    press, release, volume: setVolume, unlock: sound.unlock,
    cartridgeMoving, cartridgeInserted, cartridgeEjected, slotChanged,
    latch: () => sound.play('latch'),
  },
});
let has3D = !embedded && scene.initRenderer();

function setView(next) {
  in3D = next && has3D;
  document.body.dataset.view = in3D ? '3d' : '2d';
  canvas.hidden = labels.hidden = !in3D;
  fallback.hidden = in3D;
  viewMode.hidden = !has3D;
  write(viewMode, in3D ? 'LCD view' : '3D view');
  signalDirty = true;
  requestFrame();
}

Object.entries(keyButtons).forEach(([action, button]) => {
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    sound.unlock();
    button.setPointerCapture(event.pointerId);
    press(action, event.pointerId);
  }, listen);
  button.addEventListener('click', (event) => {
    if (event.detail !== 0) return;
    sound.unlock();
    tap(action);
  }, listen);
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    button.addEventListener(name, (event) => release(event.pointerId), listen);
  }
});

canvas.addEventListener('pointerdown', (event) => {
  field.focus({ preventScroll: true });
  scene.controls.onPointerDown(event);
}, listen);
canvas.addEventListener('pointermove', (event) => scene.controls.onPointerMove(event), listen);
canvas.addEventListener('pointerleave', () => { scene.controls.hovered = false; }, listen);
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(name, (event) => scene.controls.onPointerUp(event), listen);
}
canvas.addEventListener('wheel', (event) => {
  if (event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  scene.controls.onSceneWheel(Math.sign(event.deltaY), event.clientX, event.clientY);
}, { ...listen, passive: false });
labels.addEventListener('wheel', (event) => {
  if (event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  scene.controls.onShelfWheel(Math.sign(event.deltaY));
}, { ...listen, passive: false });
find('rack-previous').addEventListener('click', () => scene.slot.cycle(-1), listen);
find('rack-next').addEventListener('click', () => scene.slot.cycle(1), listen);

eject.addEventListener('click', () => {
  sound.unlock();
  if (scene.slot.loaded) scene.slot.select(scene.slot.loaded);
  field.focus({ preventScroll: true });
}, listen);
mute.addEventListener('click', () => {
  muted = !muted;
  mute.setAttribute('aria-pressed', String(muted));
  const label = muted ? 'Unmute audio' : 'Mute audio';
  mute.setAttribute('aria-label', label);
  mute.title = label;
  setVolume(volume);
}, listen);
reset.addEventListener('click', () => scene.cameraController.reset(), listen);
viewMode.addEventListener('click', () => setView(!in3D), listen);
find('open-shelf').addEventListener('click', openShelf, listen);
volumeInput.addEventListener('input', () => setVolume(Number(volumeInput.value) / 100), listen);

window.addEventListener('keydown', (event) => {
  const action = keyMap[event.code];
  if (embedded && (Object.hasOwn(programs, action) || action === 'slot' || action === 'reset')) return;
  const control = event.target instanceof Element ? event.target : null;
  if (!action || shelf.open || event.ctrlKey || event.altKey || event.metaKey || control?.closest('input, textarea, select, [contenteditable="true"]')) return;
  if ((event.code === 'Space' || event.code === 'Enter') && control?.closest('button, a, summary')) return;
  event.preventDefault();
  if (event.repeat) return;
  if (!embedded && scene.slot.carousel && (mode !== 'running' || control?.closest('#rack-controls')) &&
    (event.code === 'ArrowUp' || event.code === 'ArrowDown')) {
    scene.slot.cycle(event.code === 'ArrowUp' ? -1 : 1);
    return;
  }
  sound.unlock();
  press(action, event.code);
}, listen);
window.addEventListener('keyup', (event) => release(event.code), listen);
window.addEventListener('blur', releaseControls, listen);
document.addEventListener('visibilitychange', () => {
  lastTime = null;
  if (document.hidden) {
    releaseControls();
    if (mode === 'running') setMode('paused');
  } else requestFrame();
}, listen);
canvas.addEventListener('webglcontextlost', () => {
  has3D = false;
  scene.disableRenderer();
  setView(false);
}, listen);

const resize = (immediate = false) => {
  scene.resize(field.clientWidth, field.clientHeight, immediate);
  sync();
  requestFrame();
};
const observer = new ResizeObserver(() => resize());
observer.observe(field);
motionPreference.addEventListener('change', () => {
  scene.clock.reduced = motionPreference.matches;
  requestFrame();
}, listen);
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return;
  stopped = true;
  events.abort();
  observer.disconnect();
  cancelAnimationFrame(frame);
  timers.forEach((timer) => clearTimeout(timer));
  scene.dispose();
  sound.dispose();
}, listen);
resize(true);
setView(has3D);
if (linked.has('release')) queueStudioCartridge(async () => (await fetchPublished(linked.get('release'))).package, 'published');
else if (linked.has('sample')) queueStudioCartridge(() => fetchSample(linked.get('sample')), 'sample');
else if (linked.has('cartridge')) queueStudioCartridge(() => getCartridge(linked.get('cartridge')));
else if (Object.hasOwn(programs, linked.get('program'))) scene.slot.select(linked.get('program'));
