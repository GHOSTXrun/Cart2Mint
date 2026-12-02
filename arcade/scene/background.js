// Interactive Game Boy — src/scene/game-boy-scene/background/background.ts (MIT).
import * as THREE from 'three';

export default class Background extends THREE.Group {
  constructor(onClick) {
    super();
    this.onClick = onClick;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 768;
    const ctx = canvas.getContext('2d');
    const base = ctx.createLinearGradient(85, 260, 695, 460);
    base.addColorStop(0, '#322957');
    base.addColorStop(0.52, '#211c38');
    base.addColorStop(1, '#432842');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 768, 768);
    const key = ctx.createRadialGradient(271, 244, 20, 386, 335, 560);
    key.addColorStop(0, '#baa7ff4d');
    key.addColorStop(0.88, '#16132638');
    key.addColorStop(1, '#16132660');
    ctx.fillStyle = key;
    ctx.fillRect(0, 0, 768, 768);
    const warm = ctx.createRadialGradient(740, 775, 35, 720, 678, 570);
    warm.addColorStop(0, '#ff68494d');
    warm.addColorStop(1, '#ff684900');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, 768, 768);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;

    this.view = new THREE.Mesh(new THREE.PlaneGeometry(50, 50), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
    this.view.position.set(0, 0, -15);
    this.view.userData = { isActive: true, sceneObjectType: 'BACKGROUND', showOutline: false };
    this.add(this.view);
  }

  onPointerDown() { this.onClick(); }
  getMesh() { return this.view; }
}
