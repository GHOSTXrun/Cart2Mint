// Interactive Game Boy — src/scene/game-boy-scene/game-boy-scene-controller.ts (MIT).
import * as THREE from 'three';

export default class GameBoySceneController {
  constructor({ canvas, raycasterController, gameBoy, cartridges, background, cameraController, unlock }) {
    this.canvas = canvas;
    this.raycasterController = raycasterController;
    this.gameBoy = gameBoy;
    this.cartridges = cartridges;
    this.cameraController = cameraController;
    this.unlock = unlock;
    this.activeObjects = { GAME_BOY: gameBoy, CARTRIDGES: cartridges, BACKGROUND: background };
    this.pointerPosition = new THREE.Vector2();
    this.dragPointerDownPosition = new THREE.Vector2();
    this.draggingObject = null;
    this.draggingId = null;
    this.pointers = new Map();
    this.hovered = false;
    this.labelHover = null;
    this.shelfWheelTime = -Infinity;
  }

  update(dt, reduced, playing) {
    this.gameBoy.update(dt);
    this.cartridges.update(dt, playing);
    this.cameraController.update(dt, reduced);
  }

  hit(x, y) {
    return this.raycasterController.checkIntersection(x, y)?.object;
  }

  checkToGlow() {
    const object = this.hovered && !this.draggingObject ? this.hit(this.pointerPosition.x, this.pointerPosition.y) : null;
    const part = object?.userData;
    const draggable = part?.isDraggable && (part.partType === 'volume' || this.gameBoy.rotationDragEnabled);
    const onShelf = this.cartridges.isShelfMesh(object);
    const labelMesh = this.cartridges.cartridges[this.labelHover]?.getMesh();
    const picked = this.cartridges.isShelfMesh(labelMesh) ? this.labelHover : onShelf && part.isActive ? part.partType : null;
    this.cartridges.hoveredType = picked;
    const sliding = this.cartridges.carousel && [...this.pointers.values()].some(({ rack }) => rack);
    this.canvas.style.cursor = this.draggingObject || sliding ? 'grabbing' :
      draggable || (onShelf && this.cartridges.carousel) ? 'grab' :
        part?.isActive && part.showOutline ? 'pointer' : part?.partType === 'screen' ? 'zoom-in' : '';
    if (onShelf && !this.cartridges.carousel) return null;
    if (!part?.isActive || !part.showOutline) return null;
    return part.sceneObjectType === 'CARTRIDGES'
      ? this.cartridges.cartridges[part.partType]
      : part.glowTarget;
  }

  onPointerMove(event) {
    const { clientX: x, clientY: y, pointerId, pointerType } = event;
    const pointer = this.pointers.get(pointerId);
    this.hovered = pointerType !== 'touch';
    this.labelHover = null;
    this.pointerPosition.set(x, y);
    if (this.hovered) {
      this.gameBoy.isTouch = false;
      this.gameBoy.onPointerMove(x, y);
    }
    if (!pointer) return;

    pointer.x = x;
    pointer.y = y;
    if (this.pinch && this.pinch.ids.includes(pointerId)) {
      const [first, second] = this.pinch.ids.map((id) => this.pointers.get(id));
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      this.onWheelScroll((this.pinch.distance - distance) / 44);
      this.pinch.distance = distance;
      return;
    }
    if (this.draggingId === pointerId) {
      const deltaX = this.dragPointerDownPosition.x - x;
      const deltaY = this.dragPointerDownPosition.y - y;
      this.draggingObject.onPointerDragMove(deltaX, deltaY);
    }
  }

  onPointerDown(event) {
    if (event.button !== 0) return;
    const { clientX: x, clientY: y, pointerId, pointerType } = event;
    this.unlock();
    this.hovered = pointerType !== 'touch';
    this.pointerPosition.set(x, y);
    const object = this.hit(x, y);
    const { partType, sceneObjectType, isActive, isDraggable } = object?.userData ?? {};
    const activeObject = this.activeObjects[sceneObjectType];
    const rack = isActive && this.cartridges.isShelfMesh(object) ? object : null;
    const pointer = { x, y, startX: x, startY: y, partType, rack, surface: !partType || partType === 'body' || partType === 'screen' };
    this.pointers.set(pointerId, pointer);
    this.canvas.setPointerCapture(pointerId);
    if (pointerType === 'touch' && pointer.surface) {
      const other = [...this.pointers].find(([id, touch]) => id !== pointerId && touch.surface);
      if (other) {
        if (this.draggingObject && this.draggingId === other[0]) this.finishDrag();
        pointer.pinched = other[1].pinched = true;
        this.pinch = { ids: [other[0], pointerId], distance: Math.hypot(x - other[1].x, y - other[1].y) };
        return;
      }
    }

    if (isActive && !rack) activeObject.onPointerDown(object, pointerId, pointerType === 'touch');
    if (isDraggable && this.draggingId === null) {
      this.gameBoy.isTouch = pointerType === 'touch';
      this.dragPointerDownPosition.set(x, y);
      if (activeObject.onPointerDragDown(object)) {
        this.draggingObject = activeObject;
        this.draggingId = pointerId;
      }
    }
  }

  finishDrag() {
    this.draggingObject.onDragPointerUp();
    this.draggingObject = null;
    this.draggingId = null;
  }

  onPointerUp(event) {
    const { pointerId } = event;
    const pointer = this.pointers.get(pointerId);
    if (!pointer) return;
    if (this.draggingId === pointerId) this.finishDrag();
    if (this.pinch?.ids.includes(pointerId)) this.pinch = null;
    this.pointers.delete(pointerId);
    this.gameBoy.onPointerUp(pointerId);
    if (event.type === 'pointerup' && pointer.rack) {
      const dx = event.clientX - pointer.startX;
      const dy = event.clientY - pointer.startY;
      const shift = this.cartridges.portrait ? -dx : dy;
      const cross = this.cartridges.portrait ? dy : dx;
      if (this.cartridges.carousel && Math.abs(shift) > 24 && Math.abs(shift) >= Math.abs(cross)) this.cartridges.cycle(Math.sign(shift));
      else if (Math.hypot(dx, dy) < 12 && this.cartridges.isShelfMesh(pointer.rack)) this.cartridges.onPointerDown(pointer.rack);
      return;
    }
    if (event.type === 'pointerup' && pointer.partType === 'screen' && !pointer.pinched
      && Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) < 6) {
      this.cameraController.toggleZoom();
    }
  }

  onWheelScroll(delta) {
    this.cameraController.onWheelScroll(delta);
  }

  onShelfWheel(delta) {
    if (!this.cartridges.carousel) {
      this.onWheelScroll(delta);
      return;
    }
    const now = performance.now();
    if (now - this.shelfWheelTime > 240 && this.cartridges.cycle(delta)) this.shelfWheelTime = now;
  }

  onSceneWheel(delta, x, y) {
    if (this.cartridges.carousel && this.cartridges.isShelfMesh(this.hit(x, y))) this.onShelfWheel(delta);
    else this.onWheelScroll(delta);
  }

  onCartridgeMoving(phase) {
    this.gameBoy.rotationLocked = true;
    this.gameBoy.resetRotationFast();
    if (phase === 'inserting') this.cameraController.zoomOut();
  }

  onCartridgeInserted(cartridge) {
    this.gameBoy.addCartridge(cartridge);
    this.onCartridgeEjected();
  }

  onCartridgeEjected() {
    this.gameBoy.rotationLocked = false;
    this.gameBoy.resetRotation();
  }
}
