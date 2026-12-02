// Interactive Game Boy — src/scene/game-boy-scene/game-boy/game-boy.ts (MIT).
import * as THREE from 'three';
import TWEEN from 'three/addons/libs/tween.module.js';
import { createConsoleModel } from '../console-model.js';

const rotation = {
  returnTime: 5000,
  dragRotationSpeed: 4,
  mobileDragRotationSpeed: 8,
  standardLerpSpeed: 0.05,
  slowLerpSpeed: 0.01,
  fastLerpSpeed: 0.07,
};
const buttons = {
  a: { moveDistance: 0.055, moveSpeed: 0.5 },
  b: { moveDistance: 0.055, moveSpeed: 0.5 },
  select: { moveDistance: 0.039, moveSpeed: 0.5 },
  start: { moveDistance: 0.039, moveSpeed: 0.5 },
};
const axes = {
  x: { negative: 'up', positive: 'down' },
  y: { negative: 'left', positive: 'right' },
};
const up = new THREE.Vector3(0, 1, 0);
const right = new THREE.Vector3(1, 0, 0);
const maxVolumeAngle = 120 * THREE.MathUtils.DEG2RAD;

export default class GameBoy extends THREE.Group {
  constructor(lcd, canvas, clock, events) {
    super();
    this.canvas = canvas;
    this.clock = clock;
    this.events = events;
    this.parts = createConsoleModel(lcd);
    this.add(this.parts.root);
    this.buttonTween = {};
    this.startPositions = Object.fromEntries(Object.entries(this.parts.buttons).map(([type, button]) => [type, button.position.z]));
    this.powerStartX = this.parts.power.position.x;
    this.powerLevel = { value: 0 };

    this.restRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.045, 0.235, 0.009, 'YXZ'));
    this.rotationObject = new THREE.Object3D();
    this.rotationQuaternion = this.restRotation.clone();
    this.rotationObject.quaternion.copy(this.restRotation);
    this.quaternion.copy(this.restRotation);
    if (!clock.reduced) this.rotateX(-20 * THREE.MathUtils.DEG2RAD);
    this.pointerPosition = new THREE.Vector2();
    this.isDefaultRotation = true;
    this.rotationLerpSpeed = rotation.standardLerpSpeed;
    this.cursorRotationSpeed = 0.2;
    this.rotationDragEnabled = true;
    this.rotationLocked = false;
    this.draggingObjectType = null;
    this.returnRotationTime = Infinity;
    this.volumeStart = 0;
  }

  getAllMeshes() { return this.parts.picks; }

  update(dt) {
    if (this.clock.time >= this.returnRotationTime) this.onReturnRotation();
    this.updateRotation(dt);
    this.parts.led.emissiveIntensity = this.powerLevel.value * 1.8;
    this.parts.led.color.setHex(this.powerLevel.value > 0.5 ? 0xe47743 : 0x63432d);
  }

  updateRotation(dt) {
    this.rotationLerpSpeed = THREE.MathUtils.lerp(this.rotationLerpSpeed, rotation.standardLerpSpeed, dt * 60 * 0.02);
    this.quaternion.slerp(this.rotationObject.quaternion, this.clock.reduced ? 1 : Math.min(1, dt * 60 * this.rotationLerpSpeed));
  }

  onPointerMove(x, y) {
    this.pointerPosition.set(x, y);
    if (this.draggingObjectType || !this.isDefaultRotation || this.rotationLocked || this.isTouch || this.clock.reduced) return;
    const bounds = this.canvas.getBoundingClientRect();
    const percentX = (x - bounds.left) / bounds.width * 2 - 1;
    const percentY = (y - bounds.top) / bounds.height * 2 - 1;
    this.rotationObject.quaternion.copy(this.rotationQuaternion);
    this.rotationObject.rotateOnAxis(up, percentX * this.cursorRotationSpeed);
    this.rotationObject.rotateOnAxis(right, percentY * this.cursorRotationSpeed);
  }

  onPointerDown(object, pointerId, isTouch) {
    this.isTouch = isTouch;
    const type = object.userData.partType;
    if (buttons[type] || Object.values(axes).some(({ negative, positive }) => type === negative || type === positive) || type === 'power') {
      this.events.press(type, pointerId);
      this.resetReturnRotationTimer();
    }
  }

  onPointerUp(pointerId) {
    this.events.release(pointerId);
  }

  onPointerDragDown(object) {
    const objectPartType = object.userData.partType;
    if (objectPartType === 'volume') {
      this.draggingObjectType = objectPartType;
      this.volumeStart = this.parts.volume.rotation.z;
    } else {
      if (!this.rotationDragEnabled || this.rotationLocked) return false;
      this.rotationQuaternion.copy(this.quaternion);
      this.draggingObjectType = objectPartType;
      this.isDefaultRotation = false;
    }
    this.returnRotationTime = Infinity;
    return true;
  }

  onPointerDragMove(dragX, dragY) {
    if (this.draggingObjectType === 'volume') {
      const volumeControl = this.parts.volume;
      volumeControl.rotation.z = THREE.MathUtils.clamp(this.volumeStart + dragY * 0.01, -maxVolumeAngle, maxVolumeAngle);
      this.events.volume((volumeControl.rotation.z + maxVolumeAngle) / (maxVolumeAngle * 2));
      return;
    }
    if (this.draggingObjectType && this.rotationDragEnabled && !this.rotationLocked) {
      const dragRotationSpeed = this.isTouch ? rotation.mobileDragRotationSpeed : rotation.dragRotationSpeed;
      this.rotationObject.quaternion.copy(this.rotationQuaternion);
      this.rotationObject.rotateOnWorldAxis(up, -dragX * dragRotationSpeed * 0.001);
      this.rotationObject.rotateOnWorldAxis(right, -dragY * dragRotationSpeed * 0.001);
    }
  }

  onDragPointerUp() {
    this.draggingObjectType = null;
    this.resetReturnRotationTimer();
  }

  resetReturnRotationTimer() {
    this.returnRotationTime = this.clock.time + rotation.returnTime;
  }

  onReturnRotation() {
    this.returnRotationTime = Infinity;
    if (this.rotationLocked) return;
    this.resetRotation();
    this.onPointerMove(this.pointerPosition.x, this.pointerPosition.y);
  }

  resetRotation() {
    if (this.rotationLocked) return;
    this.rotationObject.quaternion.copy(this.restRotation);
    this.rotationQuaternion.copy(this.restRotation);
    this.isDefaultRotation = true;
    this.rotationLerpSpeed = rotation.slowLerpSpeed;
  }

  resetRotationFast() {
    this.rotationObject.quaternion.identity();
    this.rotationQuaternion.identity();
    this.isDefaultRotation = true;
    this.rotationLerpSpeed = rotation.fastLerpSpeed;
  }

  addCartridge(cartridge) {
    this.add(cartridge);
  }

  tween(key, object, channel, end, unitsPerMs) {
    this.buttonTween[key]?.stop();
    const duration = this.clock.reduced ? 0 : Math.abs(object[channel] - end) / unitsPerMs;
    this.buttonTween[key] = new TWEEN.Tween(object, this.clock.tweens)
      .to({ [channel]: end }, duration)
      .easing(TWEEN.Easing.Sinusoidal.Out)
      .start(this.clock.time);
  }

  pressDownButton(buttonType, down) {
    const config = buttons[buttonType];
    const button = this.parts.buttons[buttonType];
    this.tween(buttonType, button.position, 'z', this.startPositions[buttonType] - (down ? config.moveDistance : 0),
      config.moveSpeed * 0.001);
  }

  updateButtons(held) {
    this.lastHeld ??= new Set();
    Object.keys(buttons).forEach((type) => {
      if (held.has(type) !== this.lastHeld.has(type)) this.pressDownButton(type, held.has(type));
    });
    Object.entries(axes).forEach(([axis, { negative, positive }]) => {
      const step = (input) => Number(input.has(positive)) - Number(input.has(negative));
      const target = step(held);
      if (target !== step(this.lastHeld)) {
        this.tween(axis, this.parts.cross.rotation, axis, target * 8 * THREE.MathUtils.DEG2RAD, 0.001);
      }
    });
    this.lastHeld = new Set(held);
  }

  updatePower(power) {
    if (power === this.power) return;
    this.power = power;
    this.tween('power', this.parts.power.position, 'x', this.powerStartX + (power ? 0.114 : 0), 0.0013);
    this.tween('led', this.powerLevel, 'value', Number(power), 0.006);
  }

  updateVolumeControlRotation(volume) {
    if (this.draggingObjectType === 'volume') return;
    this.parts.volume.rotation.z = volume * (maxVolumeAngle * 2) - maxVolumeAngle;
  }
}
