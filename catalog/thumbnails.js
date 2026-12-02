import {
  ACESFilmicToneMapping, PCFShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer,
} from 'three';
import { createCartridge } from '../genesis/cartridge-model.js';
import { createStudioReflections, disposeScene } from '../genesis/scene-resources.js';
import { showcaseFloor, showcaseLights, views } from '../genesis/viewer.js';
import { editionFor } from './preview.js';

export function createThumbnailRenderer() {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(600, 370, false);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = .99;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const room = createStudioReflections(renderer);
  scene.environment = room.texture;
  const cartridge = createCartridge();
  scene.add(cartridge.model, showcaseFloor());
  const { key, signal } = showcaseLights(scene, true);
  key.position.set(4, 6, 10);
  signal.position.x = -4;

  const camera = new PerspectiveCamera(32, 600 / 370, .08, 55);
  const { yaw, pitch } = views.quarter;
  const distance = 8.65;
  camera.position.set(Math.sin(yaw) * Math.cos(pitch) * distance, Math.sin(pitch) * distance, Math.cos(yaw) * Math.cos(pitch) * distance);
  camera.lookAt(0, -.16, 0);

  function captureEdition(edition, format = 'image/png') {
    if (!edition) return null;
    cartridge.setEdition(edition);
    signal.color.setHex(edition.accent);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL(format, 0.91);
  }

  return {
    capture(item, cover) { return captureEdition(editionFor(item, cover)); },
    captureEdition,
    dispose() {
      disposeScene(scene);
      key.shadow.dispose();
      room.dispose();
      renderer.dispose();
    },
  };
}
