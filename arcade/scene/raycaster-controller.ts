import * as THREE from 'three';

export default class RaycasterController {
  private camera: THREE.Camera;
  private raycaster: THREE.Raycaster;
  private meshes: THREE.Object3D[];

  private canvas: HTMLCanvasElement;

  constructor(camera: THREE.Camera, canvas: HTMLCanvasElement) {
    this.camera = camera;
    this.canvas = canvas;

    this.meshes = [];

    this.init();
  }

  public getRaycaster(): THREE.Raycaster {
    return this.raycaster;
  }

  public checkIntersection(x: number, y: number): THREE.Intersection | null {
    const bounds = this.canvas.getBoundingClientRect();
    const mousePositionX: number = ((x - bounds.left) / bounds.width) * 2 - 1;
    const mousePositionY: number = -((y - bounds.top) / bounds.height) * 2 + 1;
    const mousePosition: THREE.Vector2 = new THREE.Vector2(mousePositionX, mousePositionY);

    this.raycaster.setFromCamera(mousePosition, this.camera);
    const intersects: THREE.Intersection[] = this.raycaster.intersectObjects(this.meshes, false);

    return intersects.find(({ object }) => !object.userData.rackHidden) ?? null;
  }

  public addMeshes(meshes: THREE.Object3D[]): void {
    this.meshes = [...this.meshes, ...meshes];
  }

  private init(): void {
    this.raycaster = new THREE.Raycaster();
  }
}
