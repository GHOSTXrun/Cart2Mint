// Interactive Game Boy — src/scene/game-boy-scene/cartridges/cartridge.ts (MIT).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createCartridge } from '../../genesis/cartridge-model.js';
import { programs } from './cartridges-config.js';

export default class Cartridge extends THREE.Group {
  constructor(type, program = programs[type]) {
    super();
    this.cartridgeType = type;
    this.isCartridgeInserted = false;
    this.startPosition = new THREE.Vector3();
    this.lastRotation = new THREE.Euler();
    this.init(program);
  }

  getMesh() { return this.mesh; }
  getType() { return this.cartridgeType; }
  disableActivity() { this.mesh.userData.isActive = false; }
  enableActivity() { this.mesh.userData.isActive = true; }
  setInserted() { this.isCartridgeInserted = true; }
  setNotInserted() { this.isCartridgeInserted = false; }
  isInserted() { return this.isCartridgeInserted; }

  setProgram(program) {
    this.name = program.name;
    this.setEdition(program);
    this.grip.material.color.setHex(program.accent ?? 0xcb5329);
  }

  init(program) {
    const { model, setEdition } = createCartridge();
    this.setEdition = setEdition;
    model.scale.set(0.303, 0.426, 0.262);
    this.add(model);
    this.model = model;

    const grip = this.grip = new THREE.Mesh(new RoundedBoxGeometry(0.93, 0.441, 0.17, 3, 0.034),
      new THREE.MeshStandardMaterial({ roughness: 0.53, metalness: 0.15 }));
    grip.position.set(0, 0.890, -0.015);
    grip.castShadow = true;
    grip.receiveShadow = true;
    this.add(grip);
    const fluteGeometry = new THREE.BoxGeometry(0.017, 0.276, 0.009);
    const fluteMaterial = new THREE.MeshStandardMaterial({ color: 0x2b2922, roughness: 0.8 });
    for (let i = -4; i <= 4; i++) {
      const flute = new THREE.Mesh(fluteGeometry, fluteMaterial);
      flute.position.set(i * 0.081, 0.915, 0.071);
      this.add(flute);
    }

    // A single pick mesh keeps the outline and click area attached to the assembled cartridge.
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(1.41, 1.84, 0.24),
      new THREE.MeshBasicMaterial({ visible: false }));
    this.mesh.position.y = 0.194;
    this.mesh.userData = { isActive: true, sceneObjectType: 'CARTRIDGES', partType: this.cartridgeType, showOutline: true };
    this.add(this.mesh);
    this.setProgram(program);
  }
}
