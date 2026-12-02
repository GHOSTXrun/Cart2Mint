// Interactive Game Boy — src/scene/game-boy-scene/game-boy-scene.ts (MIT).
import * as THREE from 'three';
import Background from './background.js';
import CameraController from './camera-controller.js';
import CartridgesController from './cartridges-controller.js';
import GameBoy from './game-boy.js';
import GameBoySceneController from './game-boy-scene-controller.js';
import RaycasterController from './raycaster-controller.ts';

const projection = new THREE.Vector3();

export default class GameBoyScene extends THREE.Group {
  constructor({ canvas, camera, lcd, clock, events }) {
    super();
    this.camera = camera;
    this.canvas = canvas;
    this.clock = clock;

    this.gameBoy = new GameBoy(lcd, canvas, clock, events);
    this.cartridges = new CartridgesController(clock, {
      moving: (phase, type) => {
        this.gameBoyController.onCartridgeMoving(phase);
        events.cartridgeMoving(phase, type);
      },
      inserted: (cartridge) => {
        this.gameBoyController.onCartridgeInserted(cartridge);
        events.cartridgeInserted();
      },
      ejected: () => {
        this.gameBoyController.onCartridgeEjected();
        events.cartridgeEjected();
      },
      latch: events.latch,
      changed: events.slotChanged,
    });
    this.background = new Background(() => this.gameBoy.onReturnRotation());
    this.cameraController = new CameraController(camera, this.gameBoy, (percent) => this.cartridges.onZoomChanged(percent));
    this.add(this.gameBoy, this.cartridges, this.background);

    const raycasterController = new RaycasterController(camera, canvas);
    this.raycasterController = raycasterController;
    raycasterController.addMeshes([
      ...this.gameBoy.getAllMeshes(),
      ...this.cartridges.getAllMeshes(),
      this.background.getMesh(),
    ]);
    this.gameBoyController = new GameBoySceneController({
      canvas, raycasterController, gameBoy: this.gameBoy, cartridges: this.cartridges,
      background: this.background, cameraController: this.cameraController, unlock: events.unlock,
    });
  }

  update(dt, { power, volume, held, signalDirty, playing }) {
    this.gameBoy.updateButtons(held);
    this.gameBoy.updatePower(power);
    this.gameBoy.updateVolumeControlRotation(volume);
    if (signalDirty) this.gameBoy.parts.lcdTexture.needsUpdate = true;
    this.gameBoyController.update(dt, this.clock.reduced, playing);
  }

  setStudioCartridge(program) {
    const mesh = this.cartridges.setStudioCartridge(program);
    if (mesh) this.raycasterController.addMeshes([mesh]);
  }

  resize(width, height, immediate) {
    this.portrait = width / height < 1.06;
    const handset = matchMedia('(pointer: coarse)').matches && Math.min(width, height) <= 600;
    this.cameraController.resize(width, height, this.portrait, immediate);
    this.cartridges.resize({
      portrait: this.portrait, carousel: this.portrait || handset,
      aspect: width / height, height, cameraY: this.cameraController.center.y - 0.052,
      tanHalfFov: Math.tan(this.camera.fov * THREE.MathUtils.DEG2RAD / 2),
    }, immediate);
  }

  placeLabels(labels) {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    for (const [type, label] of Object.entries(labels)) {
      const cartridge = this.cartridges.cartridges[type];
      projection.set(0, this.portrait ? -0.78 : -0.83, 0.09);
      cartridge.localToWorld(projection);
      projection.project(this.camera);
      const x = (1 + projection.x) * width / 2;
      const y = (1 - projection.y) * height / 2;
      const clearOfNav = !this.portrait || (y > 62 && this.cameraController.zoomPercent < 0.7);
      const inset = this.portrait ? 14 : 42;
      const visible = !cartridge.floatDisabled && cartridge.rackIndex >= 0 && clearOfNav &&
        x > inset && x < width - inset && y > 24 && y < height - (this.portrait ? 20 : 28);
      label.style.visibility = visible ? 'visible' : 'hidden';
      if (visible) label.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    }
  }
}
