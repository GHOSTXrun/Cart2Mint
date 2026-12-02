// Interactive Game Boy — src/scene/game-boy-scene/cartridges/cartridges-controller.ts (MIT).
import * as THREE from 'three';
import TWEEN from 'three/addons/libs/tween.module.js';
import Cartridge from './cartridge.js';
import { CARTRIDGES_CONFIG, CARTRIDGE_TYPES } from './cartridges-config.js';
import { CAMERA_CONTROLLER_CONFIG } from './camera-controller.js';

const { maxDistance, minDistance } = CAMERA_CONTROLLER_CONFIG;
const galleryScale = 0.70;

export default class CartridgesController extends THREE.Group {
  constructor(clock, events) {
    super();
    this.clock = clock;
    this.events = events;
    this.cartridges = {};
    this.cartridgesArray = [];
    this.insertedCartridge = null;
    this.isInsertingActive = false;
    this.isEjectingActive = false;
    this.phase = 'empty';
    this.portrait = false;
    this.carousel = false;
    this.zoomPercent = 0;
    this.shelfOffset = 0;
    this.shelfTypes = [];
    this.returningCartridge = null;
    this.floatTarget = new THREE.Vector3();
    this.hoveredType = null;
    this.initCartridges();
    this.layoutShelf(true);
  }

  initCartridges() {
    CARTRIDGE_TYPES.forEach((type) => this.addCartridge(type));
  }

  addCartridge(type, program) {
    const cartridge = new Cartridge(type, program);
    this.add(cartridge);
    this.cartridges[type] = cartridge;
    this.cartridgesArray.push(cartridge);
    cartridge.visible = false;
    cartridge.rackIndex = -1;
    cartridge.getMesh().userData.rackHidden = true;
    cartridge.floatTime = 0;
    cartridge.positionObject = new THREE.Object3D();
    cartridge.floatDisabled = false;
    return cartridge;
  }

  setStudioCartridge(program) {
    if (this.cartridges.studio) {
      this.cartridges.studio.setProgram(program);
      return null;
    }
    const cartridge = this.addCartridge('studio', program);
    this.layoutShelf();
    return cartridge.getMesh();
  }

  get poses() {
    if (this.portrait) return CARTRIDGES_CONFIG.floating;
    return this.carousel ? CARTRIDGES_CONFIG.landscape : CARTRIDGES_CONFIG.gallery;
  }
  get floatScale() {
    if (this.portrait) return 0.44;
    return this.carousel ? 0.56 : galleryScale;
  }
  get order() { return this.cartridges.studio ? [...CARTRIDGE_TYPES, 'studio'] : CARTRIDGE_TYPES; }

  update(dt, playing) {
    const ease = this.clock.reduced ? 1 : 1 - Math.exp(-dt * 10);
    const poses = this.poses;
    this.cartridgesArray.forEach((cartridge) => {
      if (cartridge.floatDisabled || !cartridge.visible) return;
      this.floatTarget.copy(cartridge.positionObject.position);
      const config = poses[cartridge.rackIndex];
      let scale = 0.04;
      if (config) {
        const raised = !this.carousel && !this.moving && cartridge.getType() === this.hoveredType;
        if (!this.clock.reduced) cartridge.floatTime += dt;
        this.floatTarget.y += Math.sin(cartridge.floatTime * config.speed) * config.amplitude;
        scale = this.floatScale;
        if (!this.carousel) {
          if (playing) {
            this.floatTarget.z -= 0.25;
            scale *= 0.94;
          }
          if (raised) {
            this.floatTarget.y += 0.075;
            this.floatTarget.z += 0.28;
          }
          scale *= 1 - this.zoomPercent * 0.08;
        }
        const rock = Math.sin(cartridge.floatTime * config.speed * 0.5);
        const roll = this.carousel ? rock * config.rotation.z : config.rotation.z + rock * 1.6;
        const yaw = config.rotation.y + (raised ? -Math.sign(cartridge.startPosition.x) * 4 : 0);
        cartridge.rotation.x = THREE.MathUtils.lerp(cartridge.rotation.x, config.rotation.x * THREE.MathUtils.DEG2RAD, ease);
        cartridge.rotation.y = THREE.MathUtils.lerp(cartridge.rotation.y, yaw * THREE.MathUtils.DEG2RAD, ease);
        cartridge.rotation.z = THREE.MathUtils.lerp(cartridge.rotation.z, roll * THREE.MathUtils.DEG2RAD, ease);
      }
      cartridge.position.lerp(this.floatTarget, ease);
      cartridge.scale.setScalar(THREE.MathUtils.lerp(cartridge.scale.x, scale, ease));
      if (!config && cartridge.scale.x < 0.075) cartridge.visible = false;
    });
  }

  isShelfMesh(mesh) {
    const cartridge = this.cartridges[mesh?.userData.partType];
    return Boolean(cartridge?.visible && cartridge.rackIndex >= 0 && !cartridge.floatDisabled);
  }

  shelfWindow() {
    if (!this.carousel) return CARTRIDGE_TYPES;
    const order = this.order;
    return [...order.slice(this.shelfOffset), ...order.slice(0, this.shelfOffset)]
      .filter((type) => !this.cartridges[type].floatDisabled || this.cartridges[type] === this.returningCartridge)
      .slice(0, CARTRIDGES_CONFIG.floating.length);
  }

  cycle(delta) {
    if (!this.carousel || this.moving || !delta) return false;
    const order = this.order;
    const direction = Math.sign(delta);
    do {
      this.shelfOffset = (this.shelfOffset + direction + order.length) % order.length;
    } while (this.cartridges[order[this.shelfOffset]].floatDisabled);
    this.layoutShelf(false, direction);
    this.events.changed();
    return true;
  }

  getAllMeshes() {
    return this.cartridgesArray.map((cartridge) => cartridge.getMesh());
  }

  get moving() { return this.isInsertingActive || this.isEjectingActive; }
  get loaded() { return this.phase === 'loaded' ? this.insertedCartridge?.getType() : null; }

  onPointerDown(mesh) {
    if (this.moving || !mesh.userData.isActive) return;
    const cartridge = this.cartridges[mesh.userData.partType];
    const insertedCartridge = this.insertedCartridge;
    this.disableCartridges();

    if (insertedCartridge && insertedCartridge !== cartridge) {
      this.onCartridgeEjecting(insertedCartridge, 7, 200);
      this.onCartridgeInserting(cartridge, 3.2);
    } else if (!cartridge.isInserted()) {
      this.onCartridgeInserting(cartridge, 5);
    } else {
      this.onCartridgeEjecting(cartridge, 5, 400);
    }
  }

  onZoomChanged(zoomPercent) {
    this.zoomPercent = zoomPercent;
    this.cartridgesArray.forEach((cartridge) => {
      if (cartridge.rackIndex >= 0) this.updateFloatTarget(cartridge);
    });
  }

  updateFloatTarget(cartridge) {
    const target = cartridge.positionObject.position.copy(cartridge.startPosition);
    if (this.portrait) target.y += this.zoomPercent * 0.9;
    else if (this.carousel) target.x -= 1.8 * this.zoomPercent;
    else {
      target.x += Math.sign(target.x) * 0.65 * this.zoomPercent;
      target.z -= (maxDistance - minDistance) * this.zoomPercent;
    }
    return target;
  }

  setGalleryPosition(position) {
    if (!this.frame) return;
    const inner = 2.05;
    const outer = 3.14;
    const { aspect, tanHalfFov } = this.frame;
    const room = (maxDistance - 0.55) * tanHalfFov * aspect;
    const fit = THREE.MathUtils.clamp((room - 0.7 - inner) / (outer - inner), 0, 1);
    position.x = Math.sign(position.x) * (inner + (Math.abs(position.x) - inner) * fit);
  }

  parkStudioCartridge(cartridge) {
    const edge = this.frame ? (maxDistance + 0.2) * this.frame.aspect * this.frame.tanHalfFov : 5.1;
    const target = cartridge.positionObject.position.copy(cartridge.startPosition.set(edge + 1.1, -0.48, -0.2));
    if (cartridge.floatDisabled) return;
    cartridge.getMesh().userData.rackHidden = true;
    cartridge.visible = false;
    cartridge.position.copy(target);
    cartridge.rotation.set(0, -0.18, 0);
    cartridge.scale.setScalar(galleryScale);
  }

  layoutShelf(immediate = false, direction = 1) {
    this.shelfTypes = this.shelfWindow();
    const poses = this.poses;
    const axis = this.portrait ? 'x' : 'y';
    this.cartridgesArray.forEach((cartridge) => {
      const previous = cartridge.rackIndex;
      const index = this.shelfTypes.indexOf(cartridge.getType());
      cartridge.rackIndex = index;
      if (index < 0) {
        if (!this.carousel) {
          this.parkStudioCartridge(cartridge);
          return;
        }
        if (cartridge.floatDisabled) return;
        cartridge.getMesh().userData.rackHidden = true;
        if (immediate) cartridge.visible = false;
        else if (previous >= 0) {
          cartridge.positionObject.position.copy(cartridge.position);
          cartridge.positionObject.position[axis] -= 0.88 * direction;
          cartridge.positionObject.position.z -= 0.34;
        }
        return;
      }
      const config = poses[index];
      const dock = this.portrait ? config.portraitPosition : config.position;
      const position = cartridge.startPosition.copy(dock);
      if (this.portrait) {
        const { height, cameraY, tanHalfFov } = this.frame;
        const navClearance = Math.min(78, Math.max(60, height * 0.076));
        const top = cameraY + (maxDistance - position.z - 0.085) * tanHalfFov * (1 - 2 * navClearance / height);
        position.y = Math.min(position.y, top - 1.12 * this.floatScale);
      } else {
        this.setGalleryPosition(position);
        if (this.carousel) position.y *= 0.93;
      }
      const target = this.updateFloatTarget(cartridge);
      if (cartridge.floatDisabled) return;
      cartridge.getMesh().userData.rackHidden = false;
      if (!cartridge.visible || immediate) {
        cartridge.position.copy(target);
        cartridge.scale.setScalar(immediate || !this.carousel ? this.floatScale : this.floatScale * 0.38);
        const rotation = config.rotation;
        const roll = this.carousel ? 0 : rotation.z;
        cartridge.rotation.set(rotation.x * THREE.MathUtils.DEG2RAD, rotation.y * THREE.MathUtils.DEG2RAD, roll * THREE.MathUtils.DEG2RAD);
        if (!immediate && this.carousel) {
          cartridge.position[axis] += direction * 0.83;
          cartridge.position.z -= 0.38;
        }
      }
      cartridge.visible = true;
    });
  }

  resize(frame, immediate = false) {
    this.frame = frame;
    this.portrait = frame.portrait;
    this.carousel = frame.carousel;
    this.layoutShelf(immediate);
  }

  select(type) {
    const cartridge = this.cartridges[type];
    if (!cartridge || this.moving) return;
    if (this.carousel && !cartridge.floatDisabled && cartridge.rackIndex < 0) {
      this.shelfOffset = this.order.indexOf(type);
      this.layoutShelf(true);
    }
    this.onPointerDown(cartridge.getMesh());
  }

  onCartridgeInserting(cartridge, speed) {
    this.phase = 'inserting';
    this.isInsertingActive = true;
    this.events.moving(this.phase, cartridge.getType());
    this.moveCartridgeToGameBoy(cartridge, speed);
  }

  onCartridgeEjecting(cartridge, speed, ejectTime) {
    this.phase = 'ejecting';
    this.isEjectingActive = true;
    this.returningCartridge = cartridge;
    if (this.carousel && !this.shelfWindow().includes(cartridge.getType())) this.shelfOffset = this.order.indexOf(cartridge.getType());
    this.layoutShelf();
    this.events.moving(this.phase, cartridge.getType());
    this.moveCartridgeFromGameBoy(cartridge, speed, ejectTime);
  }

  tween(object, values, duration, easing, delay = 0) {
    const scale = this.clock.reduced ? 0 : 1;
    return new TWEEN.Tween(object, this.clock.tweens)
      .to(values, duration * scale).delay(delay * scale).easing(easing);
  }

  transferX(cartridge, x) {
    const side = this.carousel ? (cartridge.getType() === 'studio' ? 1 : -1) : Math.sign(cartridge.startPosition.x);
    return Math.abs(x) * side;
  }

  moveCartridgeToGameBoy(cartridge, speed) {
    cartridge.setInserted();
    this.insertedCartridge = cartridge;
    cartridge.floatDisabled = true;
    cartridge.visible = true;
    cartridge.getMesh().userData.rackHidden = false;
    cartridge.lastRotation.copy(cartridge.rotation);

    const positions = CARTRIDGES_CONFIG.positions.insert;
    const middleX = this.transferX(cartridge, positions.middle.x);
    const distance = cartridge.position.distanceTo(positions.beforeInsert);
    // A swap must expose the pocket before the new cartridge begins its downward stroke.
    const time = Math.max(this.isEjectingActive ? 660 : 450, distance / (speed * 0.001));
    this.tween(cartridge.position, {
      x: [middleX, positions.beforeInsert.x],
      y: [positions.middle.y, positions.beforeInsert.y],
      z: [positions.middle.z, positions.beforeInsert.z],
    }, time, TWEEN.Easing.Sinusoidal.Out)
      .interpolation(TWEEN.Interpolation.Bezier)
      .onComplete(() => {
        this.tween(cartridge.position, { x: positions.slot.x, y: positions.slot.y, z: positions.slot.z },
          400, TWEEN.Easing.Back.In, 100)
          .onComplete(() => this.onCartridgeInserted(cartridge))
          .start(this.clock.time);
        this.events.latch();
      })
      .start(this.clock.time);

    this.tween(cartridge.rotation, { x: 0, y: Math.PI, z: 0 }, time, TWEEN.Easing.Quartic.Out).start(this.clock.time);
    this.tween(cartridge.scale, { x: 1, y: 1, z: 1 }, time, TWEEN.Easing.Sinusoidal.Out).start(this.clock.time);
  }

  moveCartridgeFromGameBoy(cartridge, speed, ejectTime) {
    cartridge.setNotInserted();
    this.insertedCartridge = null;
    this.events.latch();

    const positions = CARTRIDGES_CONFIG.positions.eject;
    const middleX = this.transferX(cartridge, positions.middle.x);
    this.tween(cartridge.position, { x: positions.beforeEject.x, y: positions.beforeEject.y, z: positions.beforeEject.z },
      ejectTime, TWEEN.Easing.Sinusoidal.Out, 400)
      .onStart(() => this.add(cartridge))
      .onComplete(() => {
        const end = cartridge.positionObject.position.clone();
        const distance = cartridge.position.distanceTo(end);
        const time = distance / (speed * 0.001);
        this.tween(cartridge.position, {
          x: [middleX, end.x], y: [positions.middle.y, end.y], z: [positions.middle.z, end.z],
        }, time, TWEEN.Easing.Sinusoidal.Out)
          .interpolation(TWEEN.Interpolation.Bezier)
          .onComplete(() => {
            cartridge.position.copy(end);
            this.onCartridgeEjected(cartridge);
          })
          .start(this.clock.time);

        const { x, y, z } = cartridge.lastRotation;
        this.tween(cartridge.rotation, { x, y, z }, time, TWEEN.Easing.Quartic.Out).start(this.clock.time);
        const scale = this.floatScale;
        this.tween(cartridge.scale, { x: scale, y: scale, z: scale }, time, TWEEN.Easing.Sinusoidal.Out).start(this.clock.time);
      })
      .start(this.clock.time);
  }

  onCartridgeInserted(cartridge) {
    this.isInsertingActive = false;
    this.phase = 'loaded';
    this.layoutShelf();
    this.events.inserted(cartridge);
    this.enableCartridges();
  }

  onCartridgeEjected(cartridge) {
    this.isEjectingActive = false;
    this.returningCartridge = null;
    cartridge.floatDisabled = false;
    this.layoutShelf();
    if (!this.isInsertingActive && !this.insertedCartridge) {
      this.phase = 'empty';
      this.events.ejected();
    }
    this.enableCartridges();
  }

  disableCartridges() {
    this.cartridgesArray.forEach((cartridge) => cartridge.disableActivity());
  }

  enableCartridges() {
    if (this.moving) return;
    this.cartridgesArray.forEach((cartridge) => cartridge.enableActivity());
    this.events.changed();
  }
}
