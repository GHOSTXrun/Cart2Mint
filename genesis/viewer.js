import * as THREE from 'three';
import { createCartridge } from './cartridge-model.js';
import { createStudioReflections, disposeScene } from './scene-resources.js';

export const views = {
  quarter: { name: '3/4 View', yaw: 0.51, pitch: 0.27 },
  front: { name: 'Front', yaw: 0, pitch: 0 },
  side: { name: 'Side', yaw: Math.PI / 2, pitch: 0 },
  back: { name: 'Back', yaw: Math.PI, pitch: 0 },
};

const minZoom = 0.58;
const maxZoom = 2.20;

export function showcaseLights(scene, castShadow) {
  const key = new THREE.SpotLight(0xfff6e9, 120, 28, .59, .69, 1.25);
  key.position.set(6, 8, 10);
  key.castShadow = castShadow;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 3.4;
  key.shadow.normalBias = .025;
  const signal = new THREE.PointLight(0xf04a24, 27, 16, 2);
  signal.position.set(-5, 1, 4);
  const cool = new THREE.PointLight(0xc9dcf6, 12, 16, 2);
  cool.position.set(6, 1.5, -1);
  const rim = new THREE.DirectionalLight(0xf4f5ff, .86);
  rim.position.set(2, 4, -6);
  scene.add(key, signal, cool, rim, new THREE.HemisphereLight(0xffffff, 0x796d62, .78));
  return { key, signal };
}

export function showcaseFloor() {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(32, 32), new THREE.ShadowMaterial({
    color: 0x2a2825, opacity: .105, depthWrite: false,
  }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -3.15;
  floor.receiveShadow = true;
  return floor;
}

function inspectionLights(scene) {
  const key = new THREE.DirectionalLight(0xfff6e6, 1.95);
  key.position.set(-3.75, 5.95, 5.50);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 4;
  Object.assign(key.shadow.camera, { left: -7, right: 7, bottom: -6, top: 6, far: 23 });
  key.shadow.normalBias = 0.025;
  const fill = new THREE.DirectionalLight(0xe9efff, 0.54);
  fill.position.set(5, 1, 5);
  const rim = new THREE.DirectionalLight(0xf4f5ff, 1.25);
  rim.position.set(3.8, 4, -4);
  const backFill = new THREE.DirectionalLight(0xfff4de, 0.68);
  backFill.position.set(-4, 1.7, -5);
  scene.add(key, fill, rim, backFill, new THREE.HemisphereLight(0xfffbf4, 0x7b694b, 0.65));
  return { key };
}

export function mountViewer({ canvas, stage, pins, onReady, onViewChange, onZoomChange, onUnavailable,
  showcase = false, initiallyExploded = false }) {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const coarsePointer = matchMedia('(pointer: coarse)');
  const shadows = !showcase || !coarsePointer.matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: shadows, alpha: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = showcase ? 0.99 : 0.97;
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const reflections = createStudioReflections(renderer);
  scene.environment = reflections.texture;

  const camera = new THREE.PerspectiveCamera(32, 1, 0.08, 55);
  const cartridge = createCartridge();
  scene.add(cartridge.model);

  const { key, signal } = showcase ? showcaseLights(scene, shadows) : inspectionLights(scene);
  const shadowOpacity = showcase ? .105 : .126;
  const shadow = showcase ? showcaseFloor() : new THREE.Mesh(new THREE.PlaneGeometry(28, 28), new THREE.ShadowMaterial({
    color: 0x544735, opacity: shadowOpacity, depthWrite: false,
  }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.receiveShadow = true;
  scene.add(shadow);

  const controller = new AbortController();
  const options = { signal: controller.signal };
  const aim = new THREE.Vector3();
  const projected = new THREE.Vector3();
  const light = new THREE.Vector2();
  const lightTarget = new THREE.Vector2();
  const touches = new Map();
  let width = 0;
  let height = 0;
  let frame = 0;
  let lastFrame = null;
  let ready = false;
  let lost = false;
  let mode = initiallyExploded ? 'exploded' : 'assembled';
  let explosion = initiallyExploded ? 1 : 0;
  if (initiallyExploded) cartridge.setExplosion(explosion);
  let transparency = 0;
  let zoom = 1;
  let zoomTarget = 1;
  let yaw = views.quarter.yaw;
  let pitch = views.quarter.pitch;
  let yawTarget = yaw;
  let pitchTarget = pitch;
  let view = 'quarter';
  let modeSettled;

  function finishModeChange() {
    const settled = modeSettled;
    modeSettled = null;
    settled?.();
  }

  function invalidate() {
    if (!frame && !document.hidden && !lost) frame = requestAnimationFrame(render);
  }

  function resize() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, coarsePointer.matches ? 1.35 : 1.65));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    invalidate();
  }

  function moveToward(value, target, step) {
    return value + THREE.MathUtils.clamp(target - value, -step, step);
  }

  function damp(value, target, blend) {
    return Math.abs(value - target) < 0.001 ? target : THREE.MathUtils.lerp(value, target, blend);
  }

  function render(now) {
    frame = 0;
    if (!width || !height || document.hidden || lost) return;
    const delta = lastFrame === null ? 1 / 60 : Math.min((now - lastFrame) / 1000, 0.055);
    lastFrame = now;
    const blend = reducedMotion.matches ? 1 : 1 - Math.exp(-14 * delta);
    const explosionTarget = mode === 'exploded' ? 1 : 0;
    const transparencyTarget = mode === 'transparent' ? 1 : 0;
    const nextExplosion = moveToward(explosion, explosionTarget, reducedMotion.matches ? 1 : delta / 0.88);
    const nextTransparency = moveToward(transparency, transparencyTarget, reducedMotion.matches ? 1 : delta / 0.36);
    if (nextExplosion !== explosion) cartridge.setExplosion(nextExplosion);
    if (nextTransparency !== transparency) cartridge.setTransparency(nextTransparency);
    explosion = nextExplosion;
    transparency = nextTransparency;

    zoom = damp(zoom, zoomTarget, blend);
    yaw = damp(yaw, yawTarget, blend);
    pitch = damp(pitch, pitchTarget, blend);
    light.lerp(lightTarget, blend);
    if (showcase) {
      key.position.set(4 + light.x * 9, 6 - light.y * 8, 10);
      signal.position.x = -4 + light.x * 7;
    } else key.position.set(-3.75 + light.x * 3.0, 5.95 - light.y * 1.75, 5.5);

    const opened = THREE.MathUtils.smoothstep(explosion, 0, 1);
    const spanX = THREE.MathUtils.lerp(5.58, 12.84, opened);
    const spanY = THREE.MathUtils.lerp(4.79, 6.51, opened);
    const fit = Math.max(spanY, spanX / camera.aspect) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    const framing = showcase ? THREE.MathUtils.lerp(1.15, 1, opened) : 1;
    const distance = fit / (zoom * framing);
    const horizontalOffset = Math.sin(2 * yaw) * THREE.MathUtils.lerp(0.16, 0.08, opened);
    aim.set(Math.cos(yaw) * horizontalOffset, -0.12 + opened * 0.10, -Math.sin(yaw) * horizontalOffset);
    camera.position.set(
      aim.x + Math.sin(yaw) * Math.cos(pitch) * distance,
      aim.y + Math.sin(pitch) * distance,
      aim.z + Math.cos(yaw) * Math.cos(pitch) * distance,
    );
    camera.lookAt(aim);
    camera.updateMatrixWorld();
    shadow.position.y = showcase ? -3.15 : -2.26 - opened * 0.67;
    shadow.material.opacity = shadowOpacity - transparency * 0.060;
    renderer.render(scene, camera);

    // Each HTML marker follows an anchor attached to the corresponding 3D part.
    for (const [id, pin] of Object.entries(pins)) {
      let show = mode === 'exploded' && explosion > 0.76;
      if (show) {
        cartridge.parts[id].marker.getWorldPosition(projected).project(camera);
        const x = (projected.x + 1) * width / 2;
        const y = (1 - projected.y) * height / 2;
        show = projected.z < 1 && x > 15 && x < width - 15 && y > 15 && y < height - 15;
        if (show) pin.style.left = `${x}px`;
        if (show) pin.style.top = `${y}px`;
      }
      pin.hidden = !show;
    }

    if (!ready) {
      ready = true;
      onReady();
    }
    if (explosion === explosionTarget && transparency === transparencyTarget) finishModeChange();
    if (explosion !== explosionTarget || transparency !== transparencyTarget || zoom !== zoomTarget || yaw !== yawTarget ||
        pitch !== pitchTarget || light.distanceToSquared(lightTarget) > 0.000004) invalidate();
    else lastFrame = null;
  }

  function setZoom(value) {
    zoomTarget = THREE.MathUtils.clamp(value, minZoom, maxZoom);
    onZoomChange(zoomTarget, zoomTarget <= minZoom, zoomTarget >= maxZoom);
    invalidate();
  }

  function zoomBy(factor) {
    setZoom(zoomTarget * factor);
  }

  function setView(id) {
    const next = views[id];
    yawTarget = yaw + THREE.MathUtils.euclideanModulo(next.yaw - yaw + Math.PI, Math.PI * 2) - Math.PI;
    pitchTarget = next.pitch;
    view = id;
    onViewChange(view);
    invalidate();
  }

  function rotate(dx, dy) {
    yawTarget -= dx;
    pitchTarget = THREE.MathUtils.clamp(pitchTarget + dy, -1.40, 1.40);
    if (view !== 'free') {
      view = 'free';
      onViewChange(view);
    }
    invalidate();
  }

  function pointerDistance() {
    const [first, second] = touches.values();
    return first && second ? Math.hypot(first.x - second.x, first.y - second.y) : 0;
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || touches.size >= 2) return;
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    canvas.setPointerCapture(event.pointerId);
    stage.classList.add('is-dragging');
  }, options);

  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse' && !reducedMotion.matches) {
      const rect = stage.getBoundingClientRect();
      lightTarget.set(
        THREE.MathUtils.clamp((event.clientX - rect.left) / rect.width * 2 - 1, -1, 1),
        THREE.MathUtils.clamp((event.clientY - rect.top) / rect.height * 2 - 1, -1, 1),
      );
      invalidate();
    }
    const previous = touches.get(event.pointerId);
    if (!previous) return;
    const before = pointerDistance();
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (before > 3) zoomBy(pointerDistance() / before);
    else if (touches.size === 1) rotate((event.clientX - previous.x) * 0.009, (event.clientY - previous.y) * 0.009);
  }, options);

  function releasePointer(event) {
    touches.delete(event.pointerId);
    if (!touches.size) stage.classList.remove('is-dragging');
  }

  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(name, releasePointer, options);
  }
  canvas.addEventListener('pointerleave', () => {
    lightTarget.set(0, 0);
    invalidate();
  }, options);
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1);
    zoomBy(Math.exp(-delta * 0.0011));
  }, { ...options, passive: false });

  function resetView() {
    setZoom(1);
    setView('quarter');
  }

  const keyActions = {
    ArrowLeft: () => rotate(-0.14, 0),
    ArrowRight: () => rotate(0.14, 0),
    ArrowUp: () => rotate(0, 0.12),
    ArrowDown: () => rotate(0, -0.12),
    '+': () => zoomBy(1.14),
    '=': () => zoomBy(1.14),
    '-': () => zoomBy(1 / 1.14),
    Home: resetView,
  };

  canvas.addEventListener('keydown', (event) => {
    const action = keyActions[event.key];
    if (typeof action !== 'function' || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    action();
  }, options);
  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
    cancelAnimationFrame(frame);
    finishModeChange();
    onUnavailable('3D rendering stopped. Reload the page to reopen the model.');
  }, options);
  document.addEventListener('visibilitychange', () => {
    lastFrame = null;
    if (document.hidden) finishModeChange();
    else invalidate();
  }, options);
  reducedMotion.addEventListener('change', invalidate, options);

  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  resize();
  addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    cancelAnimationFrame(frame);
    finishModeChange();
    observer.disconnect();
    controller.abort();
    disposeScene(scene);
    reflections.dispose();
    key.shadow.dispose();
    renderer.dispose();
  }, options);

  return {
    resetView,
    setView,
    setMode(value) {
      finishModeChange();
      mode = value;
      invalidate();
      if (lost || document.hidden) return Promise.resolve();
      return new Promise((settled) => { modeSettled = settled; });
    },
    setEdition(edition) {
      cartridge.setEdition(edition);
      signal?.color.setHex(edition?.accent ?? 0xf04a24);
      invalidate();
    },
    zoomBy,
  };
}
