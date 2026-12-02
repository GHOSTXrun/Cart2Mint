import { shells, templates } from '../cartridges/spec.js';
import previewMarkup from './preview.html?raw';

export function createCartridgePreview(root, { assemble = false } = {}) {
  root.innerHTML = previewMarkup;
  const find = (selector) => root.querySelector(selector);
  const stage = find('#cartridge-stage');
  const canvas = find('#cartridge-model');
  const proof = find('#proof');
  const controls = find('.model-controls');
  const caption = find('[data-view-caption]');
  const zoomIn = find('[data-view-in]');
  const zoomOut = find('[data-view-out]');
  let viewer;
  let started = false;
  let edition;
  let displayedId;

  function unavailable() {
    stage.dataset.render = 'unavailable';
    canvas.hidden = controls.hidden = true;
    caption.hidden = false;
    find('#model-angle').textContent = 'Cover view';
    find('#model-instructions').textContent = 'Enable WebGL to rotate the cartridge.';
  }

  async function start() {
    if (started) return;
    started = true;
    const animate = assemble && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    try {
      const { mountViewer, views } = await import('../genesis/viewer.js');
      viewer = mountViewer({
        canvas, stage, pins: {}, showcase: true, initiallyExploded: animate,
        onReady() {
          stage.dataset.render = 'ready';
          canvas.hidden = controls.hidden = caption.hidden = false;
          if (animate) queueMicrotask(async () => {
            stage.dataset.assembly = 'assembling';
            await viewer.setMode('assembled');
            stage.dataset.assembly = 'complete';
          });
        },
        onViewChange(view) { find('#model-angle').textContent = views[view]?.name ?? 'Free view'; },
        onZoomChange(level, min, max) {
          find('#model-zoom').value = Math.round(level * 100) + '%';
          zoomOut.disabled = min;
          zoomIn.disabled = max;
        },
        onUnavailable: unavailable,
      });
      viewer.setEdition(edition);
    } catch {
      unavailable();
    }
  }

  find('[data-view-reset]').addEventListener('click', () => viewer?.resetView());
  zoomOut.addEventListener('click', () => viewer?.zoomBy(1 / 1.14));
  zoomIn.addEventListener('click', () => viewer?.zoomBy(1.14));

  return {
    show({ record, coverImage }) {
      const { manifest, game } = record;
      root.hidden = false;
      if (displayedId === manifest.cartridgeId) return;
      displayedId = manifest.cartridgeId;
      const finish = shells[game.shell];
      const serial = manifest.cartridgeId.slice(4, 10).toUpperCase();
      edition = {
        ...finish, title: manifest.gameName, serial, version: manifest.gameVersion, genre: templates[game.template].name,
        cover: { image: coverImage, accent: '#' + finish.accent.toString(16).padStart(6, '0') },
      };
      proof.src = manifest.coverImage;
      proof.alt = manifest.gameName + ' cartridge cover';
      find('[data-preview-title]').textContent = manifest.gameName;
      find('#proof-serial').textContent = 'No. ' + serial;
      find('[data-preview-version]').textContent = 'V' + manifest.gameVersion;
      find('[data-preview-finish]').textContent = finish.name;
      viewer?.setEdition(edition);
      start();
    },
    hide() { root.hidden = true; },
  };
}
