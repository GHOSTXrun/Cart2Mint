import { loadRaster } from '../cartridges/images.js';
import { shells } from '../cartridges/spec.js';

const renders = new WeakMap();

export function cartridgeImage(stage, source, title) {
  const image = stage.querySelector('img');
  image.src = source.manifest.coverImage;
  image.alt = title + ' cartridge cover';
  stage.dataset.shell = source.game.shell;
  stage.style.setProperty('--case', '#' + shells[source.game.shell].shell.toString(16).padStart(6, '0'));
  stage.hidden = false;
}

export async function attachModel(stage, source, options) {
  const canvas = stage.querySelector('canvas');
  if (!canvas) return;
  renders.get(stage)?.close?.();
  const render = {};
  renders.set(stage, render);
  delete stage.dataset.rendered;
  let cleanup;
  try {
    const [{ mountReleaseModel }, image] = await Promise.all([import('./model-view.js'), loadRaster(source.manifest.coverImage)]);
    if (renders.get(stage) !== render) return;
    const { manifest, game } = source;
    cleanup = render.close = mountReleaseModel(stage, canvas, { ...shells[game.shell], title: manifest.gameName, serial: manifest.cartridgeId.slice(4, 10).toUpperCase(),
      genre: 'Program cartridge', cover: { image } }, options);
  } catch {
    cleanup?.();
  }
}

export async function showGenesis(stage, options) {
  try {
    const [{ mountReleaseModel }, { createFrontPrint }] = await Promise.all([
      import('./model-view.js'), import('../genesis/artwork.js'),
    ]);
    const print = createFrontPrint();
    stage.querySelector('img').src = print.image.toDataURL('image/png');
    print.dispose();
    mountReleaseModel(stage, stage.querySelector('canvas'), undefined, options);
  } catch {
    // The printed GENESIS cover remains available when WebGL cannot initialize.
  }
}
