import { partSpecs } from './cartridge-model.js';
import { mountViewer, views } from './viewer.js';

const stage = document.querySelector('#stage');
const canvas = document.querySelector('#cartridge-canvas');
const message = document.querySelector('#viewer-message');
const viewLabel = document.querySelector('#view-label');
const zoomLevel = document.querySelector('#zoom-level');
const zoomOut = document.querySelector('[data-action="zoom-out"]');
const zoomIn = document.querySelector('[data-action="zoom-in"]');
const componentList = document.querySelector('#component-list');
const pinLayer = document.querySelector('#part-markers');
const rows = {};
const pins = {};
let activePart = null;
let mode = 'assembled';

partSpecs.forEach(({ id, name }, index) => {
  const number = String(index + 1).padStart(2, '0');
  const item = document.createElement('li');
  const row = document.createElement('button');
  row.type = 'button';
  row.disabled = true;
  row.dataset.part = id;
  row.setAttribute('aria-pressed', 'false');

  const indexLabel = document.createElement('span');
  indexLabel.className = 'component-index';
  indexLabel.textContent = number;
  indexLabel.setAttribute('aria-hidden', 'true');
  const partName = document.createElement('span');
  partName.textContent = name;
  row.append(indexLabel, partName);
  item.append(row);
  componentList.append(item);
  rows[id] = row;

  const pin = document.createElement('button');
  pin.type = 'button';
  pin.className = 'pin';
  pin.dataset.part = id;
  pin.textContent = number;
  pin.setAttribute('aria-label', `${number} ${name}`);
  pin.setAttribute('aria-pressed', 'false');
  pin.hidden = true;
  pin.disabled = true;
  pinLayer.append(pin);
  pins[id] = pin;
});

const cameraButtons = [...document.querySelectorAll('button[data-camera]')];
const modeButtons = [...document.querySelectorAll('button[data-mode]')];
const buttons = document.querySelectorAll('main button');

function updateView(id) {
  viewLabel.textContent = id === 'free' ? 'Free orbit' : views[id].name;
  cameraButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.camera === id)));
}

function updateZoom(level, atMin, atMax) {
  zoomLevel.value = `${Math.round(level * 100)}%`;
  zoomOut.disabled = atMin;
  zoomIn.disabled = atMax;
}

function showReady() {
  stage.dataset.render = 'ready';
  message.hidden = true;
  buttons.forEach((button) => { button.disabled = false; });
}

function showUnavailable(reason) {
  stage.dataset.render = 'unavailable';
  message.textContent = reason;
  message.hidden = false;
  canvas.tabIndex = -1;
  buttons.forEach((button) => { button.disabled = true; });
  Object.values(pins).forEach((pin) => { pin.hidden = true; });
}

function setActivePart(id) {
  activePart = id;
  for (const [part, row] of Object.entries(rows)) {
    const pressed = String(part === activePart);
    row.setAttribute('aria-pressed', pressed);
    pins[part].setAttribute('aria-pressed', pressed);
  }
}

function setMode(nextMode, viewer) {
  mode = nextMode;
  stage.dataset.mode = mode;
  modeButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
  if (mode !== 'exploded') setActivePart(null);
  viewer.setMode(mode);
}

try {
  const viewer = mountViewer({ canvas, stage, pins, onReady: showReady, onViewChange: updateView, onZoomChange: updateZoom, onUnavailable: showUnavailable });
  const actions = {
    'zoom-out': () => viewer.zoomBy(1 / 1.14),
    'zoom-in': () => viewer.zoomBy(1.14),
    reset: viewer.resetView,
  };

  document.querySelector('main').addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const { camera, mode: targetMode, action, part } = button.dataset;
    if (camera) viewer.setView(camera);
    if (targetMode) setMode(targetMode, viewer);
    if (action) actions[action]();
    if (part) {
      if (mode !== 'exploded') setMode('exploded', viewer);
      setActivePart(part === activePart ? null : part);
    }
  });
} catch (error) {
  console.error('Unable to initialize the cartridge model.', error);
  showUnavailable('3D rendering is unavailable. Open this preview in a browser with WebGL enabled.');
}
