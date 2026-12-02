import { shells, templates } from '../cartridges/spec.js';
import previewMarkup from './preview.html?raw';

export function editionFor({ title, cartridgeId, version, shell, template }, image) {
  if (!Object.hasOwn(shells, shell)) return null;
  const finish = shells[shell];
  return {
    ...finish, title, version, serial: cartridgeId.slice(4, 10).toUpperCase(), genre: templates[template]?.name ?? 'Program cartridge',
    cover: { image, accent: '#' + finish.accent.toString(16).padStart(6, '0') },
  };
}

export async function showCatalogModel(figure, packet, official) {
  figure.innerHTML = previewMarkup;
  const at = (selector) => figure.querySelector(selector);
  const stage = at('.catalog-model');
  const canvas = at('canvas');
  const image = at('img');
  const controls = at('.catalog-view-controls');
  const angle = at('[data-camera-angle]');
  const zoomIn = at('[data-camera-in]');
  const zoomOut = at('[data-camera-out]');
  const unavailable = () => {
    delete figure.dataset.rendered;
    canvas.hidden = controls.hidden = true;
    angle.textContent = 'Cover artwork';
  };
  let edition;
  try {
    if (packet) {
      const { manifest, game } = packet.record;
      const { gameName: title, cartridgeId, gameVersion: version } = manifest;
      edition = editionFor({ title, cartridgeId, version, shell: game.shell, template: game.template }, packet.coverImage);
      at('[data-view-code]').textContent = cartridgeId;
      image.alt = title + ' cartridge cover';
      image.src = manifest.coverImage;
    } else {
      at('[data-view-code]').textContent = 'CARTRIDGE / ' + (official?.serial ?? '0000');
      edition = official?.cover ? official : undefined;
      const { createEditionPrint, createFrontPrint } = await import('../genesis/artwork.js');
      const print = edition ? createEditionPrint(edition) : createFrontPrint();
      image.alt = (official ? official.title + ' ' + official.serial : 'GENESIS 0000') + ' cover artwork';
      image.src = print.image.toDataURL('image/png');
      print.dispose();
    }

    const { mountViewer, views } = await import('../genesis/viewer.js');
    const viewer = mountViewer({
      canvas, stage, pins: {}, showcase: true,
      onReady() {
        figure.dataset.rendered = 'true';
        canvas.hidden = controls.hidden = false;
        angle.textContent = views.quarter.name;
      },
      onViewChange(view) { angle.textContent = views[view]?.name ?? 'Free view'; },
      onZoomChange(level, min, max) {
        at('[data-camera-zoom]').value = Math.round(level * 100) + '%';
        zoomOut.disabled = min;
        zoomIn.disabled = max;
      },
      onUnavailable: unavailable,
    });
    if (edition) viewer.setEdition(edition);
    at('[data-camera-reset]').addEventListener('click', viewer.resetView);
    zoomOut.addEventListener('click', () => viewer.zoomBy(1 / 1.14));
    zoomIn.addEventListener('click', () => viewer.zoomBy(1.14));
  } catch {
    unavailable();
  }
}
