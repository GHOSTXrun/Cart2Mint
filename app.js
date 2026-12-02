import * as THREE from "three";
import { createCartridge } from "./genesis/cartridge-model.js";
import { createStudioReflections, disposeScene } from "./genesis/scene-resources.js";
import { editions, project } from "./project.js";

(() => {
  const canvas = document.querySelector("#product-canvas");
  const orbitArea = document.querySelector("#orbit-area");
  const loader = document.querySelector("#materialize");
  const loaderFill = document.querySelector("#materialize-fill");
  const loaderValue = document.querySelector("#materialize-value");
  const progressFill = document.querySelector("#progress-fill");
  const modeReadout = document.querySelector("#mode-readout");
  const viewControl = document.querySelector("#view-control");
  const zoomIn = document.querySelector("#zoom-in");
  const zoomOut = document.querySelector("#zoom-out");
  const zoomValue = document.querySelector("#zoom-value");
  const status = document.querySelector("#interaction-status");
  const scenes = [...document.querySelectorAll("[data-scene]")];
  const sequenceLinks = [...document.querySelectorAll("[data-sequence]")];
  const finishButtons = [...document.querySelectorAll("[data-finish]")];
  const hotspots = [...document.querySelectorAll("[data-hotspot]")];
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const coarsePointer = matchMedia("(pointer: coarse)");
  const compactLayout = matchMedia("(max-width: 850px), (max-aspect-ratio: 1/1)");
  const events = new AbortController();
  const listen = { signal: events.signal };

  let activeScene = -1;
  let targetProgress = 0;
  let smoothProgress = 0;
  let zoom = 1;
  let freeView = false;
  let selectedEdition = editions.genesis;
  let sceneEnabled = false;
  let frame = 0;
  let lastFrame = null;
  let lastInput = 0;

  const clamp01 = (value) => Math.min(1, Math.max(0, value));
  const smoothstep = (start, end, value) => {
    const x = clamp01((value - start) / (end - start));
    return x * x * (3 - 2 * x);
  };

  const scheduleRender = (fromInput = false) => {
    if (fromInput) lastInput = performance.now();
    if (sceneEnabled && !frame && !document.hidden) frame = requestAnimationFrame(render);
  };

  const setScene = (index) => {
    if (activeScene === index) return;
    activeScene = index;
    scenes.forEach((scene, sceneIndex) => scene.classList.toggle("is-active", sceneIndex === index));
    sequenceLinks.forEach((link, linkIndex) => {
      link.classList.toggle("is-active", linkIndex === index);
      if (linkIndex === index) link.setAttribute("aria-current", "step");
      else link.removeAttribute("aria-current");
    });
    modeReadout.textContent = scenes[index].dataset.mode;
    document.body.classList.toggle("show-hotspots", sceneEnabled && (index === 1 || index === 2));
    hotspots.forEach((hotspot) => hotspot.setAttribute("aria-expanded", "false"));
  };

  const updateScroll = () => {
    const range = document.documentElement.scrollHeight - innerHeight;
    targetProgress = range > 0 ? clamp01(scrollY / range) : 0;
    progressFill.style.transform = `scaleX(${targetProgress})`;
    const center = scrollY + innerHeight * .5;
    const index = scenes.findLastIndex((section) => section.offsetTop <= center);
    setScene(Math.max(0, index));
    scheduleRender(true);
  };

  const pane = document.querySelector("#feature-dialog");
  const features = {
    social: ["Official X profile pending", "The official CARTRIDGE profile will be linked here once announced."],
  };
  const showMessage = (title, text) => {
    pane.querySelector("#feature-title").textContent = title;
    pane.querySelector("#feature-description").textContent = text;
    if (!pane.open) pane.showModal();
  };
  document.querySelectorAll("[data-feature]").forEach((button) => {
    button.addEventListener("click", () => {
      if (button.dataset.feature === "wallet") location.assign("./launch/");
      else showMessage(...features[button.dataset.feature]);
    }, listen);
  });

  if (project.xUrl) {
    const link = document.querySelector("#x-link");
    link.href = project.xUrl;
    link.hidden = false;
    document.querySelector("#x-status").hidden = true;
  }
  const contractControl = document.querySelector("#contract-control");
  if (project.mint) {
    contractControl.disabled = false;
    contractControl.querySelector("#contract-status").textContent = `${project.mint.slice(0, 4)}…${project.mint.slice(-4)}`;
    contractControl.setAttribute("aria-label", `Copy ${project.ticker} contract address`);
    contractControl.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(project.mint);
        status.textContent = `${project.ticker} contract address copied.`;
      } catch {
        showMessage(`${project.ticker} contract address`, project.mint);
      }
    }, listen);
  } else {
    contractControl.setAttribute("aria-label", `${project.ticker} contract address. Unreleased.`);
  }

  const editionId = document.querySelector("#edition-id");
  const editionGenre = document.querySelector("#edition-genre");
  const editionDescription = document.querySelector("#edition-description");
  finishButtons.forEach((button) => button.addEventListener("click", () => {
    const next = editions[button.dataset.finish];
    if (!next || next === selectedEdition) return;
    selectedEdition = next;
    finishButtons.forEach((item) => {
      const active = item === button;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    editionId.textContent = `No. ${next.serial}`;
    editionGenre.textContent = next.genre;
    editionDescription.textContent = next.description;
    scheduleRender(true);
  }, listen));

  hotspots.forEach((hotspot) => hotspot.addEventListener("click", () => {
    const expanded = hotspot.getAttribute("aria-expanded") === "true";
    hotspots.forEach((item) => item.setAttribute("aria-expanded", "false"));
    hotspot.setAttribute("aria-expanded", String(!expanded));
    status.textContent = expanded ? "Annotation closed." : hotspot.querySelector("small").textContent;
  }, listen));

  const setLoadProgress = (fraction) => {
    loaderValue.textContent = String(Math.floor(fraction * 100)).padStart(2, "0");
    loaderFill.style.transform = `scaleX(${fraction})`;
  };
  const unavailable = () => {
    sceneEnabled = false;
    cancelAnimationFrame(frame);
    document.body.classList.remove("is-loading", "is-dark", "show-hotspots", "is-ready");
    document.body.classList.add("no-webgl");
    orbitArea.hidden = true;
    hotspots.forEach((hotspot) => { hotspot.hidden = true; });
    document.querySelector("#webgl-note").hidden = false;
    updateScroll();
  };

  addEventListener("scroll", updateScroll, { ...listen, passive: true });
  document.documentElement.classList.add("js");
  document.body.classList.add("is-loading");
  updateScroll();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !coarsePointer.matches, alpha: true, powerPreference: "high-performance" });
  } catch {
    unavailable();
    return;
  }
  setLoadProgress(.24);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .99;
  renderer.shadowMap.enabled = !coarsePointer.matches;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const warm = new THREE.Color(0xeff0fa);
  const night = new THREE.Color(0x19172d);
  scene.background = warm.clone();
  scene.fog = new THREE.FogExp2(0xe9e4da, .021);
  const camera = new THREE.PerspectiveCamera(37, innerWidth / innerHeight, .1, 60);
  camera.position.set(0, .15, 11.5);

  const rig = new THREE.Group();
  const product = new THREE.Group();
  rig.add(product);
  scene.add(rig);

  let reflections;
  let cartridge;
  try {
    reflections = createStudioReflections(renderer);
    scene.environment = reflections.texture;
    cartridge = createCartridge();
    product.add(cartridge.model);
  } catch (error) {
    console.error("Unable to prepare the cartridge model.", error);
    reflections?.dispose();
    disposeScene(scene);
    renderer.dispose();
    unavailable();
    return;
  }
  setLoadProgress(.76);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(32, 32), new THREE.ShadowMaterial({ color: 0x2a2825, transparent: true, opacity: .13 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -3.15;
  floor.receiveShadow = true;
  scene.add(floor);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.55, .008, 8, 180), new THREE.MeshBasicMaterial({ color: 0xf04a24, transparent: true, opacity: .34, depthWrite: false }));
  ring.rotation.x = 1.22;
  scene.add(ring);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x796d62, .78));
  const keyLight = new THREE.SpotLight(0xfff6e9, 120, 28, .59, .69, 1.25);
  keyLight.position.set(6, 8, 10);
  keyLight.castShadow = !coarsePointer.matches;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.radius = 3.4;
  keyLight.shadow.normalBias = .025;
  scene.add(keyLight);
  const signalLight = new THREE.PointLight(0xf04a24, 27, 16, 2);
  signalLight.position.set(-5, 1, 4);
  scene.add(signalLight);
  const coolLight = new THREE.PointLight(0xc9dcf6, 12, 16, 2);
  coolLight.position.set(6, 1.5, -1);
  scene.add(coolLight);
  const rimLight = new THREE.DirectionalLight(0xf4f5ff, .86);
  rimLight.position.set(2, 4, -6);
  scene.add(rimLight);

  const pointer = new THREE.Vector2();
  const pointerSmooth = new THREE.Vector2();
  const dragTarget = new THREE.Vector2();
  const contacts = new Map();
  const worldPosition = new THREE.Vector3();
  const neutralPointer = new THREE.Vector2();
  let modelShown = false;

  const setFreeView = (enabled) => {
    freeView = enabled;
    viewControl.setAttribute("aria-pressed", String(freeView));
    viewControl.querySelector("span").textContent = freeView ? "View unlocked" : "Free view";
    orbitArea.hidden = !freeView;
    orbitArea.tabIndex = freeView ? 0 : -1;
    if (freeView) {
      dragTarget.set(product.rotation.y, product.rotation.x);
      orbitArea.focus({ preventScroll: true });
    } else {
      contacts.forEach((_, id) => {
        if (orbitArea.hasPointerCapture(id)) orbitArea.releasePointerCapture(id);
      });
      contacts.clear();
      orbitArea.classList.remove("is-dragging");
    }
    status.textContent = freeView ? "Free view enabled. Drag the cartridge to rotate it." : "Camera returned to the guided sequence.";
    scheduleRender(true);
  };
  viewControl.addEventListener("click", () => setFreeView(!freeView), listen);

  const setZoom = (level) => {
    zoom = THREE.MathUtils.clamp(level, .78, 1.25);
    zoomValue.value = `${Math.round(zoom * 100)}%`;
    zoomOut.disabled = zoom === .78;
    zoomIn.disabled = zoom === 1.25;
    scheduleRender(true);
  };
  zoomIn.addEventListener("click", () => setZoom(zoom + .08), listen);
  zoomOut.addEventListener("click", () => setZoom(zoom - .08), listen);

  addEventListener("pointermove", (event) => {
    if (reducedMotion.matches || event.pointerType !== "mouse") return;
    pointer.x = event.clientX / innerWidth - .5;
    pointer.y = event.clientY / innerHeight - .5;
    document.documentElement.style.setProperty("--light-x", `${event.clientX / innerWidth * 100}%`);
    document.documentElement.style.setProperty("--light-y", `${event.clientY / innerHeight * 100}%`);
    scheduleRender(true);
  }, { ...listen, passive: true });

  const rotate = (x, y) => {
    dragTarget.x += x;
    dragTarget.y = THREE.MathUtils.clamp(dragTarget.y + y, -1.35, 1.35);
    scheduleRender(true);
  };
  const pinchDistance = () => {
    const [first, second] = contacts.values();
    return second ? first.distanceTo(second) : 0;
  };
  orbitArea.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || contacts.size >= 2) return;
    contacts.set(event.pointerId, new THREE.Vector2(event.clientX, event.clientY));
    orbitArea.setPointerCapture(event.pointerId);
    orbitArea.classList.add("is-dragging");
  }, listen);
  orbitArea.addEventListener("pointermove", (event) => {
    const previous = contacts.get(event.pointerId);
    if (!previous) return;
    const before = pinchDistance();
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    previous.set(event.clientX, event.clientY);
    if (before > 3) setZoom(zoom * pinchDistance() / before);
    else if (contacts.size === 1) rotate(dx * .005, dy * .005);
  }, listen);
  const releasePointer = (event) => {
    contacts.delete(event.pointerId);
    if (!contacts.size) orbitArea.classList.remove("is-dragging");
  };
  ["pointerup", "pointercancel", "lostpointercapture"].forEach((name) => orbitArea.addEventListener(name, releasePointer, listen));

  const viewKeys = {
    ArrowLeft: () => rotate(-.15, 0), ArrowRight: () => rotate(.15, 0),
    ArrowUp: () => rotate(0, -.12), ArrowDown: () => rotate(0, .12),
    "+": () => setZoom(zoom + .08), "=": () => setZoom(zoom + .08), "-": () => setZoom(zoom - .08),
    Escape: () => { setFreeView(false); viewControl.focus({ preventScroll: true }); },
  };
  orbitArea.addEventListener("keydown", (event) => {
    if (!Object.hasOwn(viewKeys, event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    viewKeys[event.key]();
  }, listen);

  const updateHotspots = () => {
    const show = (activeScene === 1 || activeScene === 2) && smoothProgress > .137 && smoothProgress < .515;
    camera.updateMatrixWorld();
    hotspots.forEach((hotspot) => {
      if (!show) {
        hotspot.hidden = true;
        return;
      }
      cartridge.parts[hotspot.dataset.hotspot].marker.getWorldPosition(worldPosition).project(camera);
      const x = (worldPosition.x * .5 + .5) * innerWidth;
      const y = (-worldPosition.y * .5 + .5) * innerHeight;
      const visible = Math.abs(worldPosition.z) < 1 && x > 18 && x < innerWidth - 18 && y > 70 && y < innerHeight - 18;
      hotspot.hidden = !visible;
      if (!visible) return;
      hotspot.classList.toggle("is-left", x > innerWidth - (compactLayout.matches ? 165 : 225));
      hotspot.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
    });
  };

  const easeTo = (value, target, blend, tolerance = .00045) =>
    Math.abs(value - target) < tolerance ? target : THREE.MathUtils.lerp(value, target, blend);

  function render(time) {
    frame = 0;
    if (!sceneEnabled || document.hidden) return;
    const delta = lastFrame === null ? 1 / 60 : Math.min((time - lastFrame) / 1000, .05);
    lastFrame = time;
    const reduced = reducedMotion.matches;
    const easing = (rate) => reduced ? 1 : 1 - Math.pow(1 - rate, delta * 60);
    smoothProgress = easeTo(smoothProgress, targetProgress, reduced ? 1 : Math.min(1, delta * 4.2), .00012);
    pointerSmooth.lerp(reduced ? neutralPointer : pointer, easing(.035));
    const progress = smoothProgress;

    // The showcase's scroll envelope opens, holds, and reverses with scroll direction.
    // These stops frame the cartridge anatomy, clear housing, and final assembly.
    const explodeIn = smoothstep(.108, .224, progress);
    const inspect = smoothstep(.245, .369, progress);
    const press = smoothstep(.459, .568, progress) * (1 - smoothstep(.626, .733, progress));
    const explodeOut = smoothstep(.819, .968, progress);
    const explode = (explodeIn * (1 - .73 * inspect) + press * .34) * (1 - explodeOut);
    const xray = smoothstep(.282, .368, progress) * (1 - smoothstep(.458, .557, progress));
    const dark = smoothstep(.292, .362, progress) * (1 - smoothstep(.465, .543, progress));
    cartridge.setExplosion(explode);
    cartridge.setTransparency(xray);

    const edition = activeScene === 4 || activeScene === 5 ? selectedEdition : editions.genesis;
    cartridge.setEdition(edition);
    signalLight.color.setHex(edition.accent ?? 0xf04a24);
    scene.background.copy(warm).lerp(night, dark);
    scene.fog.color.copy(scene.background);
    document.body.classList.toggle("is-dark", dark > .65);
    floor.material.opacity = .105 * (1 - dark);

    const compact = compactLayout.matches;
    const desktopFit = THREE.MathUtils.clamp(camera.aspect / 1.65, .52, 1.04);
    const mobileFit = Math.min(.96, camera.aspect * 1.96);
    const side = 1 - 2 * smoothstep(.092, .188, progress) + 2 * smoothstep(.245, .352, progress)
      - 2 * smoothstep(.430, .550, progress) + 2 * smoothstep(.628, .735, progress) - 2 * smoothstep(.819, .946, progress);
    const stageRotation = progress * Math.PI * .82;
    const genesisTurn = (compact ? -.13 : -.40) * (1 - smoothstep(.065, .157, progress));
    const anatomyTurn = -.81 * smoothstep(.093, .204, progress) * (1 - smoothstep(.252, .354, progress));
    const insideTurn = -.52 * smoothstep(.266, .373, progress) * (1 - smoothstep(.446, .545, progress));
    const coverTurn = -2.06 * smoothstep(.547, .743, progress);
    const collectionTurn = (compact ? -.08 : -.22) * smoothstep(.715, .780, progress) * (1 - smoothstep(.829, .94, progress));
    const guidedY = -.28 + stageRotation + genesisTurn + anatomyTurn + insideTurn + coverTurn + collectionTurn + pointerSmooth.x * .22;
    const guidedX = .15 + Math.sin(progress * Math.PI * 2) * .11 + pointerSmooth.y * .12;
    const guidedEquivalent = product.rotation.y + THREE.MathUtils.euclideanModulo(guidedY - product.rotation.y + Math.PI, Math.PI * 2) - Math.PI;
    const rigX = compact ? 0 : .34 + side * (2.30 + explode * .17) * desktopFit;
    const rigY = compact ? 3.17 : .12;
    const scale = zoom * (compact ? mobileFit / (1 + 1.32 * explode) : (1.20 - explode * .70) * desktopFit);
    const cameraZ = compact ? 12.8 : 11.5;

    const travel = modelShown ? easing(.035) : 1;
    rig.position.x = easeTo(rig.position.x, rigX, travel);
    rig.position.y = easeTo(rig.position.y, rigY, travel);
    product.rotation.y = easeTo(product.rotation.y, freeView ? dragTarget.x : guidedEquivalent, modelShown ? easing(.045) : 1);
    product.rotation.x = easeTo(product.rotation.x, freeView ? dragTarget.y : guidedX, modelShown ? easing(.045) : 1);
    product.rotation.z = reduced ? 0 : Math.sin(time * .00034) * .012;
    product.scale.setScalar(easeTo(product.scale.x, scale, modelShown ? easing(.06) : 1));
    ring.position.set(rig.position.x * .72, compact ? rig.position.y - .3 : -.05, 0);
    ring.scale.setScalar(compact ? mobileFit * .73 : desktopFit);
    if (!reduced) ring.rotation.z += .00045 * delta * 60;
    ring.material.opacity = .17 + explode * .19;
    keyLight.position.x = 4 + pointerSmooth.x * 9;
    keyLight.position.y = 6 - pointerSmooth.y * 8;
    signalLight.position.x = -4 + pointerSmooth.x * 7;

    camera.position.z = easeTo(camera.position.z, cameraZ, travel);
    camera.lookAt(compact ? 0 : .35, compact ? 1 : 0, 0);
    updateHotspots();
    renderer.render(scene, camera);

    if (!modelShown) {
      modelShown = true;
      setLoadProgress(1);
      loader.classList.add("is-complete");
      document.body.classList.remove("is-loading");
      document.body.classList.add("is-ready");
    }
    const moving = Math.abs(targetProgress - progress) > .0001 || Math.abs(product.scale.x - scale) > .0003
      || Math.abs(product.rotation.y - (freeView ? dragTarget.x : guidedEquivalent)) > .0004
      || Math.abs(product.rotation.x - (freeView ? dragTarget.y : guidedX)) > .0004
      || Math.abs(rig.position.x - rigX) > .0004 || Math.abs(rig.position.y - rigY) > .0004
      || Math.abs(camera.position.z - cameraZ) > .0004 || (!reduced && pointerSmooth.distanceToSquared(pointer) > .000001);
    if (moving || (!reduced && !coarsePointer.matches && time - lastInput < 850)) scheduleRender();
    else lastFrame = null;
  }

  const resize = () => {
    camera.aspect = innerWidth / innerHeight;
    camera.fov = compactLayout.matches ? 46 : 37;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, coarsePointer.matches || compactLayout.matches ? 1.2 : 1.55));
    renderer.setSize(innerWidth, innerHeight, false);
    updateScroll();
  };
  canvas.addEventListener("webglcontextlost", unavailable, listen);
  addEventListener("resize", resize, { ...listen, passive: true });
  addEventListener("pageshow", updateScroll, listen);
  document.addEventListener("visibilitychange", () => {
    lastFrame = null;
    scheduleRender();
  }, listen);
  reducedMotion.addEventListener("change", () => scheduleRender(true), listen);
  addEventListener("pagehide", (event) => {
    if (event.persisted) return;
    sceneEnabled = false;
    events.abort();
    cancelAnimationFrame(frame);
    disposeScene(scene);
    reflections.dispose();
    keyLight.shadow.dispose();
    renderer.dispose();
  }, listen);

  sceneEnabled = true;
  smoothProgress = targetProgress;
  activeScene = -1;
  resize();
})();
