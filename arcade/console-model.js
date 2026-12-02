import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createPlasticGrain } from '../genesis/artwork.js';

const wordmark = new Path2D('M0 6 6 0h29v7H9l-2 2v15l2 2h26v7H6l-6-6zM16 13h19v7H16z');

function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  object.castShadow = object.receiveShadow = !material.transparent && material.visible;
  parent.add(object);
  return object;
}

function box(parent, size, material, at, radius = 0.02) {
  return mesh(parent, new RoundedBoxGeometry(...size, 3, radius), material, ...at);
}

function faceCylinder(parent, radius, depth, material, at, segments = 32) {
  const disc = mesh(parent, new THREE.CylinderGeometry(radius, radius, depth, segments), material, ...at);
  disc.rotation.x = Math.PI / 2;
  return disc;
}

function track(part, partType, glowTarget = part, draggable = false) {
  part.userData = { ...part.userData, sceneObjectType: 'GAME_BOY', partType, glowTarget,
    isActive: partType !== 'body', showOutline: partType !== 'body' && partType !== 'screen', isDraggable: draggable };
  return part;
}

function shape(width, height, radius) {
  const s = new THREE.Shape();
  const x = width / 2;
  const y = height / 2;
  return s.moveTo(-x + radius, -y).lineTo(x - radius, -y)
    .quadraticCurveTo(x, -y, x, -y + radius).lineTo(x, y - radius)
    .quadraticCurveTo(x, y, x - radius, y).lineTo(-x + radius, y)
    .quadraticCurveTo(-x, y, -x, y - radius).lineTo(-x, -y + radius)
    .quadraticCurveTo(-x, -y, -x + radius, -y);
}

function shellProfile(pocket) {
  const outline = new THREE.Shape();
  outline.moveTo(-0.98, 1.77);
  if (pocket) {
    outline.lineTo(-0.748, 1.77).lineTo(-0.748, 0.31)
      .quadraticCurveTo(-0.748, 0.20, -0.638, 0.20)
      .lineTo(0.638, 0.20).quadraticCurveTo(0.748, 0.20, 0.748, 0.31)
      .lineTo(0.748, 1.77);
  }
  return outline.lineTo(0.97, 1.77).quadraticCurveTo(1.074, 1.77, 1.074, 1.666)
    .lineTo(1.074, -1.40).quadraticCurveTo(1.074, -1.53, 0.96, -1.61)
    .lineTo(0.75, -1.76).quadraticCurveTo(0.681, -1.807, 0.59, -1.807)
    .lineTo(-0.96, -1.807).quadraticCurveTo(-1.082, -1.807, -1.082, -1.68)
    .lineTo(-1.082, 1.66).quadraticCurveTo(-1.082, 1.77, -0.98, 1.77);
}

function extrude(parent, outline, depth, bevel, material, [x, y, z]) {
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth, steps: 1, curveSegments: 10, bevelEnabled: true,
    bevelSize: bevel, bevelThickness: bevel * 0.85, bevelSegments: 4,
  });
  return mesh(parent, geometry, material, x, y, z);
}

function decal(parent, size, position, paint, back = false) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(size[0] * 512);
  canvas.height = Math.round(size[1] * 512);
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(512, 512);
  const print = (value, x, y, fontSize, color, align = 'left', family = 'monospace') => {
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.font = `700 ${fontSize}px ${family}`;
    ctx.fillText(value, x, -y);
  };
  paint(ctx, print);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const artwork = mesh(parent, new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({
    map: texture, transparent: true, depthWrite: false, toneMapped: false,
  }), ...position);
  artwork.rotation.y = back ? Math.PI : 0;
  return artwork;
}

function makeSurfaceKit() {
  const grain = createPlasticGrain();
  const polymer = (color, roughness, bumpScale = 0.017) => new THREE.MeshPhysicalMaterial({
    color, roughness, bumpMap: grain, bumpScale, clearcoat: 0.21, clearcoatRoughness: 0.64, envMapIntensity: 0.62,
  });
  return {
    cream: polymer(0xddd1b8, 0.62),
    rear: polymer(0x3e3e35, 0.58),
    frame: polymer(0x262a26, 0.54, 0.009),
    gasket: polymer(0x131814, 0.79, 0.008),
    black: polymer(0x41423b, 0.57, 0.022),
    orange: polymer(0xca5229, 0.42, 0.012),
    orangeText: new THREE.Color(0xce633b),
    cavity: new THREE.MeshStandardMaterial({ color: 0x101511, roughness: 0.82, envMapIntensity: 0.26 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x8c8471, roughness: 0.36, metalness: 0.72 }),
    inset: new THREE.MeshStandardMaterial({ color: 0x9a8c71, roughness: 0.63, envMapIntensity: 0.36 }),
    bar: new THREE.MeshStandardMaterial({ color: 0x8f5433, roughness: 0.45, metalness: 0.35 }),
  };
}

function shell(root, m) {
  const picks = [];
  const solid = shellProfile(false);
  const front = extrude(root, solid, 0.390, 0.057, m.cream, [0, 0, -0.119]);
  const seam = extrude(root, solid, 0.028, 0.037, m.gasket, [0, 0, -0.157]);
  const back = extrude(root, shellProfile(true), 0.266, 0.040, m.rear, [0, 0, -0.426]);
  [front, seam, back].forEach((part) => picks.push(track(part, 'body', part, true)));

  // The rear U-shaped shell leaves the card bay physically open from the top.
  picks.push(track(box(root, [1.46, 1.45, 0.045], m.cavity, [0, 0.99, -0.18], 0.025), 'body', back, true));
  for (const side of [-1, 1]) {
    picks.push(track(box(root, [0.044, 1.52, 0.14], m.steel, [side * 0.746, 1.02, -0.30], 0.010), 'body', back, true));
    box(root, [0.08, 0.23, 0.075], m.bar, [side * 0.832, 1.58, -0.442], 0.009);
    for (let i = 0; i < 12; i++) {
      box(root, [0.012, 0.028, 0.195], m.gasket, [side * 1.113, -1.28 + i * 0.061, -0.172], 0.004);
    }
  }
  box(root, [1.46, 0.09, 0.25], m.cavity, [0, 0.340, -0.302], 0.021);
  for (let i = 0; i < 20; i++) {
    box(root, [0.036, 0.016, 0.092], m.bar, [-0.625 + i * 0.0658, 0.390, -0.267], 0.004);
  }

  const backPlate = box(root, [1.60, 0.94, 0.043], m.frame, [0, -0.955, -0.466], 0.056);
  picks.push(track(backPlate, 'body', back, true));
  for (let i = 0; i < 11; i++) {
    box(root, [0.060, 0.172, 0.026], m.gasket, [-0.60 + i * 0.12, -0.65, -0.484], 0.01);
  }
  for (const x of [-0.935, 0.94]) {
    for (const y of [-1.465, 1.510]) {
      const socket = new THREE.Group();
      socket.position.set(x, y, -0.463);
      socket.rotation.y = Math.PI;
      root.add(socket);
      screw(socket, m, 0, 0, 0, 0.069, x + y);
    }
  }
  decal(root, [1.53, 0.86], [0, -0.955, -0.496], (_, text) => {
    text('CARTRIDGE / CRG–01', -0.62, -0.018, 0.078, '#bfb5a2');
    text('SERVICE ACCESS', -0.62, -0.156, 0.050, '#a09786');
    text('01 / PROGRAM BAY', -0.62, -0.258, 0.050, '#a09786');
  }, true);
  return picks;
}

function screw(group, m, x, y, z, r, angle) {
  faceCylinder(group, r, 0.021, m.inset, [x, y, z], 32);
  faceCylinder(group, r * 0.68, 0.021, m.steel, [x, y, z + 0.009], 24);
  const notch = box(group, [r * 0.96, r * 0.23, 0.004], m.gasket, [x, y, z + 0.021], 0.002);
  notch.rotation.z = angle;
}

function display(root, m, lcd) {
  const y = 0.744;
  const bezel = extrude(root, shape(1.941, 1.366, 0.094), 0.068, 0.028, m.frame, [0, y, 0.31]);
  const recess = extrude(root, shape(1.810, 1.079, 0.055), 0.015, 0.019, m.gasket, [0, y + 0.004, 0.389]);
  const lcdTexture = new THREE.CanvasTexture(lcd);
  lcdTexture.colorSpace = THREE.SRGBColorSpace;
  lcdTexture.minFilter = lcdTexture.magFilter = THREE.NearestFilter;
  lcdTexture.generateMipmaps = false;
  const pixels = mesh(root, new THREE.PlaneGeometry(1.760, 0.99), new THREE.MeshBasicMaterial({
    map: lcdTexture, toneMapped: false,
  }), 0, y + 0.004, 0.421);
  pixels.castShadow = pixels.receiveShadow = false;

  // The separate cover lens retains a grazing reflection without obscuring the signal below it.
  const glass = mesh(root, new THREE.ShapeGeometry(shape(1.802, 1.060, 0.058), 24), new THREE.MeshPhysicalMaterial({
    color: 0xafb6a0, roughness: 0.17, metalness: 0.62, clearcoat: 1, clearcoatRoughness: 0.095,
    envMapIntensity: 0.60, transparent: true, opacity: 0.12, depthWrite: false,
  }), 0, y + 0.004, 0.426);
  glass.renderOrder = 4;
  const led = new THREE.MeshStandardMaterial({ color: 0x6d482e, roughness: 0.36, emissive: 0xfe6126, emissiveIntensity: 0 });
  faceCylinder(root, 0.034, 0.017, m.gasket, [-0.840, 0.204, 0.401]);
  faceCylinder(root, 0.023, 0.019, led, [-0.840, 0.204, 0.410]);
  decal(root, [1.8, 1.37], [0, y, 0.411], (_, text) => {
    text('MATRIX DISPLAY', -0.86, 0.604, 0.041, '#b3ad98');
    text('POWER', -0.779, -0.593, 0.041, '#b3ad98');
    text('320 × 180', 0.876, -0.593, 0.043, '#98957f', 'right');
  });
  return { lcdTexture, led, picks: [bezel, recess, pixels].map((part) => track(part, 'screen', bezel, true)) };
}

function button(root, m, x, y, label, color, primary) {
  const radius = primary ? 0.173 : 0.153;
  faceCylinder(root, radius + 0.044, 0.035, m.inset, [x, y, 0.354]);
  faceCylinder(root, radius + 0.027, 0.032, m.gasket, [x, y, 0.368]);
  const cap = new THREE.Group();
  cap.position.set(x, y, 0.355);
  root.add(cap);
  faceCylinder(cap, radius, 0.099, m.black, [0, 0, 0.039]);
  const crown = extrude(cap, shape(radius * 1.73, radius * 1.65, 0.081), 0.030, 0.021, color, [0, 0, 0.078]);
  decal(cap, [0.34, 0.32], [0, 0, 0.129], (_, text) => text(label, 0, -0.002, 0.104, '#f1e5cd', 'center'));
  const hit = box(cap, [radius * 2.35, radius * 2.35, 0.11], new THREE.MeshBasicMaterial({ visible: false }), [0, 0, 0.088]);
  return { cap, hit: track(hit, label.toLowerCase(), crown) };
}

function dpad(root, m) {
  const pivot = new THREE.Group();
  pivot.position.set(-0.606, -0.665, 0.366);
  root.add(pivot);
  extrude(root, shape(0.692, 0.692, 0.135), 0.022, 0.014, m.inset, [-0.606, -0.665, 0.325]);
  faceCylinder(root, 0.283, 0.027, m.gasket, [-0.606, -0.665, 0.368]);
  const hitAreas = new THREE.Group();
  root.add(hitAreas);
  hitAreas.position.copy(pivot.position);
  const picks = [];
  for (const [direction, x, y, rotation] of [
    ['up', 0, 0.201, 0], ['right', 0.201, 0, -Math.PI / 2],
    ['down', 0, -0.201, Math.PI], ['left', -0.201, 0, Math.PI / 2],
  ]) {
    const cap = box(pivot, [0.200, 0.279, 0.098], m.black, [x, y, 0.047], 0.036);
    cap.rotation.z = rotation;
    const notch = box(pivot, [0.076, 0.020, 0.005], m.inset,
      [x * 1.36, y * 1.36, 0.098], 0.005);
    notch.rotation.z = rotation;
    const hit = box(hitAreas, [0.222, 0.245, 0.12], new THREE.MeshBasicMaterial({ visible: false }), [x, y, 0.046]);
    hit.rotation.z = rotation;
    picks.push(track(hit, direction, cap));
  }
  faceCylinder(pivot, 0.112, 0.086, m.black, [0, 0, 0.048], 8);
  faceCylinder(pivot, 0.047, 0.004, m.gasket, [0, 0, 0.094]);
  return { pivot, picks };
}

function auxiliary(root, m, action, x, y) {
  box(root, [0.327, 0.158, 0.035], m.inset, [x, y, 0.357], 0.055);
  box(root, [0.292, 0.128, 0.030], m.gasket, [x, y, 0.371], 0.043);
  const cap = new THREE.Group();
  cap.position.set(x, y, 0.372);
  root.add(cap);
  const surface = box(cap, [0.250, 0.092, 0.070], m.black, [0, 0, 0.030], 0.032);
  box(cap, [0.118, 0.012, 0.006], m.inset, [0, 0, 0.067], 0.003);
  const hit = box(cap, [0.385, 0.324, 0.068], new THREE.MeshBasicMaterial({ visible: false }), [0, -0.043, 0.060], 0.014);
  return { cap, hit: track(hit, action, surface) };
}

function switches(root, m) {
  const power = new THREE.Group();
  root.add(power);
  power.position.set(-0.824, 1.841, 0.252);
  const trackBase = box(root, [0.372, 0.071, 0.175], m.gasket, [-0.768, 1.816, 0.251], 0.027);
  box(power, [0.172, 0.077, 0.137], m.orange, [0, 0.040, 0], 0.026);
  for (let i = -1; i <= 1; i++) box(power, [0.010, 0.006, 0.081], m.bar, [i * 0.035, 0.077, 0], 0.003);
  const powerHit = box(root, [0.373, 0.153, 0.293], new THREE.MeshBasicMaterial({ visible: false }), [-0.774, 1.850, 0.269]);

  const volume = new THREE.Group();
  volume.position.set(1.096, 0.307, 0.086);
  root.add(volume);
  const wheel = faceCylinder(volume, 0.188, 0.136, m.gasket, [0, 0, 0]);
  faceCylinder(volume, 0.143, 0.151, m.black, [0, 0, 0]);
  for (let i = 0; i < 24; i++) {
    const angle = i * Math.PI / 12;
    const tooth = box(volume, [0.027, 0.036, 0.131], m.black, [Math.sin(angle) * 0.185, Math.cos(angle) * 0.185, 0], 0.008);
    tooth.rotation.z = -angle;
  }
  box(volume, [0.020, 0.058, 0.010], m.orange, [0, 0.117, 0.080], 0.003);
  const volumeHit = box(root, [0.189, 0.36, 0.24], new THREE.MeshBasicMaterial({ visible: false }), [1.196, 0.307, 0.124]);
  return { power, volume, picks: [track(powerHit, 'power', power), track(volumeHit, 'volume', wheel, true), track(trackBase, 'power', power)] };
}

export function createConsoleModel(lcd) {
  const root = new THREE.Group();
  root.name = 'CARTRIDGE CRG–01';
  const m = makeSurfaceKit();
  const picks = shell(root, m);
  const screen = display(root, m, lcd);
  const cross = dpad(root, m);
  const a = button(root, m, 0.700, -0.475, 'A', m.orange, true);
  const b = button(root, m, 0.408, -0.827, 'B', m.black, false);
  const select = auxiliary(root, m, 'select', -0.466, -1.261);
  const start = auxiliary(root, m, 'start', -0.041, -1.261);
  const controls = switches(root, m);
  picks.push(...screen.picks, ...cross.picks, a.hit, b.hit, select.hit, start.hit, ...controls.picks);

  for (const [x, y, angle] of [[-0.964, 1.62, -0.37], [0.951, 1.62, 0.31], [-0.944, -1.60, 0.72]]) {
    screw(root, m, x, y, 0.332, 0.068, angle);
  }
  for (let i = 0; i < 8; i++) {
    const port = box(root, [0.058, 0.194 - i * 0.008, 0.027], m.inset, [0.299 + i * 0.080, -1.413 + i * 0.033, 0.329], 0.014);
    port.rotation.z = -0.34;
    const aperture = box(root, [0.032, 0.164 - i * 0.008, 0.018], m.gasket, [port.position.x, port.position.y, 0.340], 0.011);
    aperture.rotation.z = port.rotation.z;
  }
  const witness = box(root, [0.164, 0.027, 0.016], m.orange, [-0.682, -1.584, 0.336], 0.005);
  witness.castShadow = false;
  decal(root, [2.15, 3.55], [0, 0, 0.3265], (ctx, text) => {
    ctx.save();
    ctx.translate(-0.842, -1.653);
    ctx.scale(0.0032, 0.0032);
    ctx.fillStyle = '#' + m.orangeText.getHexString();
    ctx.fill(wordmark);
    ctx.restore();
    text('CARTRIDGE', -0.686, 1.595, 0.122, '#34342b', 'left', 'system-ui');
    text('CRG–01', 0.838, 1.588, 0.063, '#60594a', 'right');
    text('POWER', -0.734, 1.743, 0.042, '#7d4b35', 'center');
    text('VOL', 1.016, 0.314, 0.038, '#5b5547', 'center');
    text('SELECT', -0.466, -1.405, 0.059, '#514c3f', 'center');
    text('START', -0.041, -1.405, 0.059, '#514c3f', 'center');
    text('PROGRAM SYSTEM', -0.682, -1.684, 0.052, '#60594a');
  });

  return { root, picks, cross: cross.pivot, lcdTexture: screen.lcdTexture, led: screen.led,
    power: controls.power, volume: controls.volume,
    buttons: { a: a.cap, b: b.cap, start: start.cap, select: select.cap } };
}
