import { PMREMGenerator } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function createStudioReflections(renderer) {
  const studio = new RoomEnvironment();
  const generator = new PMREMGenerator(renderer);
  try {
    return generator.fromScene(studio, 0.032);
  } finally {
    studio.dispose();
    generator.dispose();
  }
}

export function disposeScene(scene) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  scene.traverse((object) => {
    if (!object.isMesh) return;
    geometries.add(object.geometry);
    materials.add(object.material);
    if (object.isInstancedMesh) object.dispose();
  });
  materials.forEach((material) => {
    if (material.map) textures.add(material.map);
    if (material.bumpMap) textures.add(material.bumpMap);
    material.dispose();
  });
  geometries.forEach((geometry) => geometry.dispose());
  textures.forEach((texture) => texture.dispose());
}
