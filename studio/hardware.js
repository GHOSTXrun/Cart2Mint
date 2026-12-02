import { coverFile, drawCover } from '../cartridges/images.js';
import { buildPackage } from '../cartridges/package.js';
import { shells, templates, validateDraft } from '../cartridges/spec.js';

const find = (id) => document.getElementById(id);

export function createHardware() {
  const hardware = find('hardware');
  const stage = find('cartridge-stage');
  const canvas = find('cartridge-model');
  const proof = find('proof');
  const controls = find('model-controls');
  const zoomOut = find('model-zoom-out');
  const zoomIn = find('model-zoom-in');
  let viewer;
  let started = false;
  let edition;
  let mode = 'assembled';
  let lastDraft;
  let identity = 0;
  let identityTimer;

  function showFallback() {
    viewer = null;
    stage.dataset.render = 'unavailable';
    canvas.hidden = controls.hidden = true;
    canvas.tabIndex = -1;
    find('model-angle').textContent = 'Cover view';
    find('model-instructions').textContent = 'Live cover preview. Enable WebGL to rotate the cartridge.';
  }

  async function start() {
    if (started) return;
    started = true;
    try {
      const { mountViewer, views } = await import('../genesis/viewer.js');
      viewer = mountViewer({
        stage, canvas, pins: {},
        onReady() {
          stage.dataset.render = 'ready';
          canvas.hidden = controls.hidden = false;
          canvas.tabIndex = hardware.dataset.layout === 'press' ? -1 : 0;
        },
        onUnavailable: showFallback,
        onViewChange(view) {
          find('model-angle').textContent = views[view]?.name ?? 'Free view';
        },
        onZoomChange(level, min, max) {
          find('model-zoom').value = Math.round(level * 100) + '%';
          zoomOut.disabled = min;
          zoomIn.disabled = max;
        },
      });
      viewer.setEdition(edition);
      if (mode !== 'assembled') viewer.setMode(mode);
    } catch {
      showFallback();
    }
  }

  function print(config, manifest, missing = 'Preparing…') {
    const serial = manifest?.cartridgeId.slice(4, 10).toUpperCase();
    find('proof-serial').textContent = serial ? 'No. ' + serial : 'Draft';
    find('proof-id').textContent = manifest?.cartridgeId ?? missing;
    find('proof-hash').textContent = manifest?.contentHash ?? missing;
    const finish = shells[config.shell];
    edition = {
      ...finish, title: config.title, serial: serial ?? 'DRAFT', genre: templates[config.template].name,
      cover: { image: proof, accent: '#' + finish.accent.toString(16).padStart(6, '0') },
    };
    viewer?.setEdition(edition);
  }

  function update(display, draft, assets) {
    if (draft === lastDraft) return;
    lastDraft = draft;
    clearTimeout(identityTimer);
    const generation = ++identity;
    drawCover(proof, display, assets);
    print(display);
    start();
    // Use the same cover bytes and content hash as the actual press.
    identityTimer = setTimeout(async () => {
      try {
        const config = validateDraft(draft);
        const { manifest } = await buildPackage(config, coverFile(config, assets), new Date().toISOString());
        if (generation === identity) print(config, manifest);
      } catch {
        if (generation === identity) {
          const message = 'A valid draft is needed for the cartridge ID.';
          find('proof-id').textContent = message;
          find('proof-hash').textContent = 'Pending';
        }
      }
    }, 140);
  }

  function showPressed({ record, coverImage }) {
    clearTimeout(identityTimer);
    identity++;
    const context = proof.getContext('2d');
    context.clearRect(0, 0, proof.width, proof.height);
    context.drawImage(coverImage, 0, 0, proof.width, proof.height);
    print(record.game, record.manifest);
  }

  function place(slot, layout) {
    if (hardware.parentElement !== slot) slot.append(hardware);
    hardware.dataset.layout = layout;
    canvas.tabIndex = stage.dataset.render === 'ready' && layout !== 'press' ? 0 : -1;
  }

  function setMode(next) {
    mode = next;
    return viewer?.setMode(next) ?? Promise.resolve();
  }

  zoomOut.addEventListener('click', () => viewer?.zoomBy(1 / 1.14));
  zoomIn.addEventListener('click', () => viewer?.zoomBy(1.14));
  find('model-reset').addEventListener('click', () => viewer?.resetView());
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) clearTimeout(identityTimer);
  });

  return { update, showPressed, place, setMode };
}
