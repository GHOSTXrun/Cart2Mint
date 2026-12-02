import { ACESFilmicToneMapping, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three';
import { createCartridge } from '../genesis/cartridge-model.js';
import { createStudioReflections, disposeScene } from '../genesis/scene-resources.js';

export function mountReleaseModel(stage, canvas, edition, { interactive = false } = {}) {
  const context = canvas.getContext('webgl2') || canvas.getContext('webgl');
  if (!context) return;
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const scene = new Scene();
  let room;
  let zoom = 1;
  const listeners = new AbortController();
  const observer = new ResizeObserver(paint);
  function cleanup() {
    if (listeners.signal.aborted) return;
    listeners.abort();
    observer.disconnect();
    room?.dispose();
    disposeScene(scene);
    renderer.dispose();
  }
  const camera = new PerspectiveCamera(30, 1, 0.1, 60);
  function paint() {
    const { clientWidth: w, clientHeight: h } = stage;
    if (!w || !h) return;
    camera.aspect = w / h;
    const distance = Math.max(10, 14 / camera.aspect);
    camera.position.set(0, 0.25, distance / zoom);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.35));
    renderer.setSize(w, h, false);
    renderer.render(scene, camera);
    stage.dataset.rendered = 'true';
  }
  try {
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.outputColorSpace = SRGBColorSpace;
    room = createStudioReflections(renderer);
    scene.environment = room.texture;
    const { model, setEdition } = createCartridge();
    setEdition(edition);
    model.rotation.set(-0.12, 0.24, -0.055);
    scene.add(model);
    if (interactive) {
      let drag;
      const rotate = (x, y) => {
        model.rotation.y += x;
        model.rotation.x = Math.max(-0.55, Math.min(0.55, model.rotation.x + y));
        paint();
      };
      const events = { signal: listeners.signal };
      canvas.addEventListener('pointerdown', (event) => {
        if (!event.isPrimary || event.button !== 0) return;
        drag = { x: event.clientX, y: event.clientY, id: event.pointerId };
        canvas.setPointerCapture(event.pointerId);
      }, events);
      canvas.addEventListener('pointermove', (event) => {
        if (drag?.id !== event.pointerId) return;
        rotate((event.clientX - drag.x) * 0.009, (event.clientY - drag.y) * 0.009);
        drag = { x: event.clientX, y: event.clientY, id: event.pointerId };
      }, events);
      canvas.addEventListener('lostpointercapture', () => { drag = null; }, events);
      canvas.addEventListener('keydown', (event) => {
        const directions = { ArrowLeft: [-0.14, 0], ArrowRight: [0.14, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] };
        if (Object.hasOwn(directions, event.key)) rotate(...directions[event.key]);
        else if (['+', '=', '-'].includes(event.key)) {
          zoom = Math.max(0.8, Math.min(1.4, zoom + (event.key === '-' ? -0.1 : 0.1)));
          paint();
        } else return;
        event.preventDefault();
      }, events);
    }
    const key = new DirectionalLight(0xffe5c7, 2.3);
    key.position.set(-3, 6, 4);
    const fill = new DirectionalLight(0xe3ebf0, 1.03);
    fill.position.set(4, 1, 4);
    scene.add(key, fill, new HemisphereLight(0xfff2d8, 0x65534a, 0.49));
    observer.observe(stage);
    window.addEventListener('pagehide', (event) => { if (!event.persisted) cleanup(); }, { signal: listeners.signal });
    canvas.addEventListener('webglcontextlost', () => { delete stage.dataset.rendered; cleanup(); }, { signal: listeners.signal });
    paint();
    return cleanup;
  } catch (error) {
    cleanup();
    throw error;
  }
}
