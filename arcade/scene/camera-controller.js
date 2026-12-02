// Interactive Game Boy — src/scene/game-boy-scene/camera-controller/camera-controller.ts (MIT).
import * as THREE from 'three';

export const CAMERA_CONTROLLER_CONFIG = {
  minDistance: 3.2,
  maxDistance: 6,
  zoomSpeed: 0.4,
  mobileMinDistance: 4.6,
};

export default class CameraController {
  constructor(camera, gameBoy, onZoom) {
    this.camera = camera;
    this.gameBoy = gameBoy;
    this.onZoom = onZoom;
    this.zoomObject = new THREE.Object3D();
    this.zoomObject.position.copy(camera.position);
    this.zoomDistance = camera.position.z;
    this.minDistance = CAMERA_CONTROLLER_CONFIG.minDistance;
    this.center = new THREE.Vector2();
    this.rotationDragPreviousState = true;
    this.zoomPercent = 0;
  }

  update(dt, reduced) {
    const amount = reduced ? 1 : Math.min(1, dt * 60 * 0.04);
    this.camera.position.lerp(this.zoomObject.position, amount);
    this.camera.quaternion.slerp(this.zoomObject.quaternion, amount);
  }

  onWheelScroll(delta) {
    const zoomDelta = delta * CAMERA_CONTROLLER_CONFIG.zoomSpeed;
    const minDistance = this.minDistance;
    const maxDistance = CAMERA_CONTROLLER_CONFIG.maxDistance;
    this.zoomDistance = THREE.MathUtils.clamp(this.zoomDistance + zoomDelta, minDistance, maxDistance);

    const cursorRotationCoeff = minDistance - (this.zoomDistance - minDistance);
    this.gameBoy.cursorRotationSpeed = 0.2 - (cursorRotationCoeff / minDistance) * 0.2;
    this.zoomObject.position.z = this.zoomDistance;
    this.zoomObject.position.x = this.center.x;
    this.zoomObject.position.y = this.center.y + (-this.zoomObject.position.z + maxDistance - 0.4) * 0.13;

    this.zoomPercent = 1 - (this.zoomDistance - minDistance) / (maxDistance - minDistance);
    this.onZoom(this.zoomPercent);

    const dragEnabled = this.portrait
      ? this.zoomPercent < 0.7
      : cursorRotationCoeff <= 2.3;
    this.gameBoy.rotationDragEnabled = dragEnabled;
    if (this.rotationDragPreviousState && !dragEnabled) this.gameBoy.resetRotation();
    this.rotationDragPreviousState = dragEnabled;
  }

  zoomIn() {
    for (let i = 0; i < 10; i++) this.onWheelScroll(-1);
  }

  zoomOut() {
    for (let i = 0; i < 10; i++) this.onWheelScroll(1);
  }

  toggleZoom() {
    if (this.zoomPercent > 0.5) this.zoomOut();
    else this.zoomIn();
  }

  reset() {
    this.zoomOut();
    this.gameBoy.resetRotation();
  }

  resize(width, height, portrait, immediate = false) {
    const aspect = width / height;
    this.portrait = portrait;
    this.minDistance = portrait ? CAMERA_CONTROLLER_CONFIG.mobileMinDistance : CAMERA_CONTROLLER_CONFIG.minDistance;
    this.camera.aspect = aspect;
    // The 50° desktop lens stays in place. Tall screens arrange the tray above the console.
    this.camera.fov = portrait ? THREE.MathUtils.clamp(60 * 0.48 / aspect, 53, 72) : (aspect < 1.5 ? 54 : 50);
    this.camera.updateProjectionMatrix();
    this.center.set(0, portrait ? 0.31 : 0.052);
    this.onWheelScroll(0);
    if (immediate) this.camera.position.copy(this.zoomObject.position);
  }
}
