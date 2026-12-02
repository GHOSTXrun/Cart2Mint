import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  boardPrintSize,
  createBoardPrint,
  createChipPrint,
  createEditionPrint,
  createFrontPrint,
  createInsertionPrint,
  createPlasticGrain,
  createRearPrint,
} from './artwork.js';

export const partSpecs = [
  { id: 'front', name: 'Front Housing', anchor: [-1.79, 1.17, 0.37], offset: [-2.51, 0.15, 1.76], hinge: [0.04, 0.10, -0.065], travel: [0.16, 0.74] },
  { id: 'rear', name: 'Rear Housing', anchor: [1.66, 0.81, -0.18], offset: [2.63, 0.26, -1.78], hinge: [-0.04, -0.135, 0.07], travel: [0.20, 0.76] },
  { id: 'board', name: 'Circuit Board', anchor: [-0.38, 0.88, 0.11], offset: [0, 0.16, 0], hinge: [-0.065, 0, -0.025], travel: [0.32, 0.85] },
  { id: 'memory', name: 'Program Memory', anchor: [0.18, 0.30, 0.25], offset: [0.73, 1.74, 0.89], hinge: [0.06, -0.12, 0.08], travel: [0.46, 1] },
  { id: 'connector', name: 'Contact Connector', anchor: [1.39, -1.62, 0.20], offset: [0.1, -0.83, 0.27], hinge: [-0.13, 0.10, 0.025], travel: [0.43, 0.96] },
  { id: 'fasteners', name: 'Fasteners', anchor: [0.81, 0.03, -0.51], offset: [1.44, 2.10, -1.80], hinge: [0.22, 0.12, -0.03], travel: [0, 0.66] },
];

// Coordinates describe the section seen from the front, with +Z toward the label.
const bodyOutline = [
  [-2.31, 1.31], [-2.04, 1.62], [2.00, 1.62], [2.30, 1.35],
  [2.30, -0.99], [2.10, -1.18], [2.10, -1.47], [1.88, -1.67],
  [-1.93, -1.67], [-2.15, -1.45], [-2.15, -1.17], [-2.31, -1.01],
];
const cavityOutline = [
  [-2.11, 1.24], [-1.94, 1.43], [1.91, 1.43], [2.10, 1.25],
  [2.10, -0.91], [1.93, -1.11], [1.93, -1.39], [1.80, -1.47],
  [-1.83, -1.47], [-1.96, -1.38], [-1.96, -1.11], [-2.11, -0.95],
];
const faceOutline = [
  [-2.16, 1.23], [-1.96, 1.48], [1.96, 1.48], [2.14, 1.26],
  [2.14, -0.87], [1.79, -1.25], [-1.84, -1.25], [-2.16, -0.95],
];
const windowOutline = [[0.73, 0.99], [0.90, 1.12], [1.61, 1.12], [1.86, 0.89], [1.86, -0.73], [1.63, -0.97], [0.73, -0.97]];
const boardOutline = [[-1.98, 1.15], [-1.76, 1.36], [1.77, 1.36], [1.96, 1.16], [1.96, -0.83], [1.57, -1.37], [-1.58, -1.37], [-1.98, -0.91]];
const screwSites = [[-1.76, 1.15], [1.76, 1.15], [-1.72, -1.02], [1.72, -1.02]];
const genesisFinish = { shell: 0xf15c45, rear: 0x2c1948, accent: 0xffbc93 };

function roundProfile(path, points, trim) {
  points.forEach(([x, y], index) => {
    const [px, py] = points.at(index - 1);
    const [nx, ny] = points[(index + 1) % points.length];
    const incomingLength = Math.hypot(px - x, py - y);
    const outgoingLength = Math.hypot(nx - x, ny - y);
    const before = Math.min(trim / incomingLength, 0.42);
    const after = Math.min(trim / outgoingLength, 0.42);
    const startX = x + (px - x) * before;
    const startY = y + (py - y) * before;
    if (index === 0) path.moveTo(startX, startY);
    else path.lineTo(startX, startY);
    path.quadraticCurveTo(x, y, x + (nx - x) * after, y + (ny - y) * after);
  });
  path.closePath();
  return path;
}

function roundHole(x, y, radius) {
  return new THREE.Path().absarc(x, y, radius, 0, Math.PI * 2, true);
}

function addMesh(group, geometry, material, x = 0, y = 0, z = 0, castsShadow = true) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = castsShadow;
  group.add(mesh);
  return mesh;
}

function mold(group, outline, material, z, depth, bevel, holes = [], trim = 0.10, castsShadow = true) {
  const shape = roundProfile(new THREE.Shape(), outline, trim);
  shape.holes.push(...holes);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel * 0.80,
    bevelSegments: 4,
    curveSegments: 8,
    steps: 1,
  });
  return addMesh(group, geometry, material, 0, 0, z, castsShadow);
}

function box(group, [width, height, depth], material, [x, y, z], radius = 0.02) {
  return addMesh(group, new RoundedBoxGeometry(width, height, depth, 3, radius), material, x, y, z);
}

function repeatedBoxes(group, [width, height, depth], material, positions, radius = 0.012) {
  const geometry = new RoundedBoxGeometry(width, height, depth, 2, radius);
  const mesh = new THREE.InstancedMesh(geometry, material, positions.length);
  const matrix = new THREE.Matrix4();
  positions.forEach(([x, y, z], index) => mesh.setMatrixAt(index, matrix.makeTranslation(x, y, z)));
  mesh.castShadow = true;
  group.add(mesh);
}

function print(group, [width, height], texture, [x, y, z], { alpha = false, back = false, roughness = 0.70 } = {}) {
  const material = new THREE.MeshStandardMaterial({ map: texture, transparent: alpha, depthWrite: !alpha, roughness });
  const mesh = addMesh(group, new THREE.PlaneGeometry(width, height), material, x, y, z, false);
  if (back) mesh.rotation.y = Math.PI;
  return material;
}

function cylinderZ(group, radius, depth, material, x, y, z) {
  const geometry = new THREE.CylinderGeometry(radius, radius, depth, 32);
  geometry.rotateX(Math.PI / 2);
  return addMesh(group, geometry, material, x, y, z);
}

function buildFront(group, materials) {
  const { ivory, warmGray, flare, housingDark, glass } = materials;
  mold(group, bodyOutline, ivory, 0.025, 0.225, 0.045, [roundProfile(new THREE.Path(), cavityOutline, 0.10)]);
  mold(group, faceOutline, ivory, 0.235, 0.091, 0.025, [roundProfile(new THREE.Path(), windowOutline, 0.086)]);

  box(group, [2.48, 1.73, 0.068], warmGray, [-0.64, 0.255, 0.338], 0.041);
  const label = print(group, [2.37, 1.65], createFrontPrint(), [-0.64, 0.255, 0.374]);
  const insertion = print(group, [0.82, 0.18], createInsertionPrint(), [0.03, -1.095, 0.35], { alpha: true });

  const glazing = windowOutline.map(([x, y]) => [1.29 + (x - 1.29) * 0.967, 0.075 + (y - 0.075) * 0.976]);
  mold(group, glazing, glass, 0.258, 0.052, 0.015, [], 0.082, false);

  const topRibs = [1.263, 1.345].flatMap((y) => [[-1.48, y, 0.353], [1.35, y, 0.353]]);
  repeatedBoxes(group, [0.69, 0.036, 0.027], warmGray, topRibs);
  box(group, [0.39, 0.105, 0.055], flare, [-1.45, -1.095, 0.345], 0.026);
  repeatedBoxes(group, [0.032, 0.065, 0.015], housingDark, [-1.55, -1.45, -1.35].map((x) => [x, -1.095, 0.374]), 0.007);

  const latchSites = [[-1.96, 0.73], [1.95, 0.75], [-1.94, -0.57], [1.94, -0.59]];
  repeatedBoxes(group, [0.15, 0.31, 0.20], ivory, latchSites.map(([x, y]) => [x, y, 0.142]));
  repeatedBoxes(group, [0.19, 0.13, 0.064], warmGray, latchSites.map(([x, y]) => [x * 0.976, y, 0.039]));
  return [label, insertion];
}

function buildRear(group, materials) {
  const { graphite, rim, housingDark, ivory } = materials;
  const rearPlate = mold(group, bodyOutline, graphite, -0.383, 0.117, 0.041, screwSites.map(([x, y]) => roundHole(x, y, 0.132)));
  rearPlate.receiveShadow = true;
  mold(group, bodyOutline, graphite, -0.251, 0.21, 0.020, [roundProfile(new THREE.Path(), cavityOutline, 0.10)]);
  mold(group, bodyOutline, rim, -0.047, 0.047, 0.015, [roundProfile(new THREE.Path(), cavityOutline, 0.10)]);

  box(group, [2.67, 1.31, 0.056], rim, [0, 0.19, -0.414], 0.027);
  const label = print(group, [2.53, 1.215], createRearPrint(), [0, 0.19, -0.445], { back: true });
  const lowerRibs = Array.from({ length: 13 }, (_, i) => [(i - 6) * 0.162, -0.81, -0.426]);
  repeatedBoxes(group, [0.070, 0.42, 0.065], housingDark, lowerRibs);
  repeatedBoxes(group, [0.88, 0.060, 0.043], rim, [[-0.66, 1.29, -0.424], [0.66, 1.29, -0.424]]);

  screwSites.forEach(([x, y]) => {
    const washer = new THREE.RingGeometry(0.089, 0.153, 32);
    washer.rotateY(Math.PI);
    addMesh(group, washer, housingDark, x, y, -0.416, false);
    const points = Array.from({ length: 32 }, (_, i) => {
      const angle = (i / 32) * Math.PI * 2;
      return [x + 0.156 * Math.cos(angle), y + 0.156 * Math.sin(angle)];
    });
    mold(group, points, rim, -0.273, 0.178, 0.009, [roundHole(x, y, 0.087)], 0.007);
  });

  const ribs = Array.from({ length: 9 }, (_, i) => [(i - 4) * 0.395, 0.01, -0.232]);
  repeatedBoxes(group, [0.048, 1.87, 0.082], rim, ribs);
  repeatedBoxes(group, [3.29, 0.052, 0.082], rim, [[0, 0.93, -0.232], [0, -0.91, -0.232]]);
  repeatedBoxes(group, [0.21, 0.075, 0.099], ivory, [[-1.62, 1.26, -0.175], [1.62, 1.26, -0.175]]);
  return label;
}

function buildBoard(group, materials) {
  const { board, laminate, silver, gold, ceramic, black } = materials;
  const boardHoles = () => screwSites.map(([x, y]) => roundHole(x, y, 0.102));
  mold(group, boardOutline, laminate, -0.074, 0.044, 0.009, boardHoles(), 0.06);
  const solderMask = mold(group, boardOutline, board, -0.031, 0.073, 0.01, boardHoles(), 0.06);
  solderMask.receiveShadow = true;
  print(group, boardPrintSize, createBoardPrint(), [0, 0, 0.051], { alpha: true });
  print(group, boardPrintSize, createBoardPrint(true), [0, 0, -0.083], { alpha: true, back: true });
  screwSites.forEach(([x, y]) => {
    addMesh(group, new THREE.RingGeometry(0.099, 0.156, 32), gold, x, y, 0.054, false);
    const back = addMesh(group, new THREE.RingGeometry(0.099, 0.156, 32), gold, x, y, -0.084, false);
    back.rotation.y = Math.PI;
  });

  box(group, [0.52, 0.43, 0.093], black, [1.25, 0.50, 0.103], 0.032);
  box(group, [0.37, 0.22, 0.102], black, [1.17, -0.49, 0.106], 0.022);
  box(group, [0.39, 0.216, 0.082], silver, [0.31, 0.94, 0.102], 0.037);
  box(group, [0.49, 0.25, 0.085], black, [-1.09, -0.63, 0.106]);
  cylinderZ(group, 0.022, 0.005, silver, 1.069, 0.622, 0.152);

  const controllerPins = Array.from({ length: 6 }, (_, i) => {
    const shift = (i - 2.5) * 0.063;
    return [[1.25 + shift, 0.255, 0.068], [1.25 + shift, 0.743, 0.068]];
  }).flat();
  repeatedBoxes(group, [0.033, 0.12, 0.025], silver, controllerPins, 0.01);

  const smdSites = [[-1.52, 0.58], [-1.52, 0.37], [-1.52, 0.16], [-1.52, -0.06], [0.79, -0.14], [1.09, -0.15], [1.39, -0.15], [1.57, -0.48], [1.52, -0.72], [-0.33, -0.65], [0, -0.65], [0.33, -0.65], [0.66, -0.65], [0.06, 0.85]];
  repeatedBoxes(group, [0.16, 0.077, 0.042], ceramic, smdSites.map(([x, y]) => [x, y, 0.083]), 0.008);
  repeatedBoxes(group, [0.043, 0.081, 0.043], silver, smdSites.flatMap(([x, y]) => [[x - 0.067, y, 0.085], [x + 0.067, y, 0.085]]), 0.009);
}

function buildMemory(group, materials) {
  const { black, silver } = materials;
  const centerX = -0.56;
  const centerY = 0.31;
  box(group, [1.31, 0.72, 0.135], black, [centerX, centerY, 0.141], 0.035);
  print(group, [1.21, 0.632], createChipPrint(), [centerX, centerY, 0.210]);
  const pins = Array.from({ length: 14 }, (_, i) => centerX + (i - 6.5) * 0.081);
  for (const direction of [-1, 1]) {
    repeatedBoxes(group, [0.046, 0.19, 0.033], silver, pins.map((x) => [x, centerY + direction * 0.392, 0.075]));
    repeatedBoxes(group, [0.046, 0.052, 0.078], silver, pins.map((x) => [x, centerY + direction * 0.351, 0.100]));
  }
}

function buildConnector(group, materials) {
  const { black, laminate, gold } = materials;
  box(group, [3.37, 0.42, 0.361], black, [0.01, -1.54, -0.018], 0.072);
  box(group, [3.07, 0.318, 0.083], laminate, [0, -1.532, 0.170], 0.031);
  box(group, [3.16, 0.075, 0.119], black, [0, -1.706, 0.180], 0.034);
  repeatedBoxes(group, [0.124, 0.37, 0.14], black, [[-1.589, -1.535, 0.175], [1.589, -1.535, 0.175]]);

  const fingers = Array.from({ length: 22 }, (_, i) => (i - 10.5) * 0.133).filter((_, i) => i !== 15);
  repeatedBoxes(group, [0.071, 0.227, 0.025], gold, fingers.map((x) => [x, -1.546, 0.219]), 0.012);
  box(group, [0.081, 0.271, 0.059], black, [(15 - 10.5) * 0.133, -1.55, 0.212]);
}

function buildFasteners(group, materials) {
  const { silver, black } = materials;
  const screws = screwSites.map(([x, y]) => {
    const screw = new THREE.Group();
    screw.position.set(x, y, -0.412);
    screw.rotation.y = Math.PI;
    group.add(screw);
    cylinderZ(screw, 0.048, 0.216, silver, 0, 0, -0.121);
    cylinderZ(screw, 0.10, 0.042, silver, 0, 0, 0.017);
    box(screw, [0.14, 0.022, 0.005], black, [0, 0, 0.04], 0.002);
    const thread = new THREE.TorusGeometry(0.048, 0.008, 6, 20);
    for (let i = 0; i < 4; i += 1) {
      addMesh(screw, thread, silver, 0, 0, -0.064 - i * 0.043, false).rotation.x = 0.21;
    }
    return screw;
  });
  return (progress) => {
    const lifted = THREE.MathUtils.smoothstep(progress, 0, 0.20);
    const spread = THREE.MathUtils.smoothstep(progress, 0.17, 0.66);
    screws.forEach((screw, index) => {
      const [x, y] = screwSites[index];
      screw.position.set(
        THREE.MathUtils.lerp(x, (index - 1.5) * 0.36, spread),
        THREE.MathUtils.lerp(y, 0, spread),
        -0.412 - lifted * 0.21,
      );
      screw.rotation.y = Math.PI - spread * 0.84;
    });
  };
}

export function createCartridge() {
  const model = new THREE.Group();
  model.name = 'CARTRIDGE GENESIS 0000';
  const grain = createPlasticGrain();
  const polymer = (color, roughness, bumpScale = 0.04) => new THREE.MeshPhysicalMaterial({
    color, roughness, bumpMap: grain, bumpScale, clearcoat: 0.17, clearcoatRoughness: 0.59, envMapIntensity: 0.72,
  });
  const material = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const materials = {
    ivory: polymer(genesisFinish.shell, 0.51),
    graphite: polymer(genesisFinish.rear, 0.59),
    warmGray: polymer(0x5f5d50, 0.60, 0.025),
    rim: polymer(0x292b28, 0.59, 0.021),
    housingDark: polymer(0x262722, 0.61, 0.017),
    flare: polymer(genesisFinish.accent, 0.45, 0.023),
    black: material(0x222622, 0.65),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0xa19d80, metalness: 0.05, roughness: 0.20, clearcoat: 0.94,
      clearcoatRoughness: 0.13, transparent: true, opacity: 0.30, depthWrite: false,
    }),
    board: material(0x463568, 0.48, 0.10),
    laminate: material(0x8e7545, 0.61),
    gold: material(0xd3a259, 0.27, 0.74),
    silver: material(0xb8b9ac, 0.29, 0.78),
    ceramic: material(0xaa8451, 0.62, 0.11),
  };

  // The base positions and explosion offsets follow the showcase's movable-part rig.
  const parts = Object.fromEntries(partSpecs.map((spec) => {
    const group = new THREE.Group();
    const marker = new THREE.Object3D();
    group.name = spec.name;
    group.userData.base = group.position.clone();
    group.userData.explode = new THREE.Vector3(...spec.offset);
    marker.position.set(...spec.anchor);
    group.add(marker);
    model.add(group);
    return [spec.id, { group, marker }];
  }));

  const [frontPrint, insertionPrint] = buildFront(parts.front.group, materials);
  const rearPrint = buildRear(parts.rear.group, materials);
  buildBoard(parts.board.group, materials);
  buildMemory(parts.memory.group, materials);
  buildConnector(parts.connector.group, materials);
  const poseFasteners = buildFasteners(parts.fasteners.group, materials);

  const housingMaterials = [
    [materials.ivory, 0.15], [materials.graphite, 0.17], [materials.rim, 0.22],
    [materials.housingDark, 0.21], [materials.warmGray, 0.20], [materials.flare, 0.36],
    [frontPrint, 0.052], [rearPrint, 0.074],
  ];
  const housingCasters = [];
  for (const { group } of [parts.front, parts.rear]) {
    group.traverse((part) => { if (part.castShadow) housingCasters.push(part); });
  }
  let clearHousing = false;

  function setExplosion(progress) {
    partSpecs.forEach(({ id, hinge, travel }) => {
      const { group } = parts[id];
      const amount = THREE.MathUtils.smoothstep(progress, ...travel);
      group.position.copy(group.userData.base).addScaledVector(group.userData.explode, amount);
      group.rotation.set(hinge[0] * amount, hinge[1] * amount, hinge[2] * amount);
    });
    poseFasteners(progress);
  }

  function setTransparency(amount) {
    const ghosted = amount > 0.002;
    if (clearHousing !== ghosted) {
      clearHousing = ghosted;
      housingCasters.forEach((mesh) => { mesh.castShadow = !ghosted; });
    }
    housingMaterials.forEach(([surface, clearOpacity]) => {
      surface.opacity = THREE.MathUtils.lerp(1, clearOpacity, amount);
      surface.depthWrite = !ghosted;
      if (surface.transparent === ghosted) return;
      surface.transparent = ghosted;
      surface.needsUpdate = true;
    });
    materials.glass.opacity = THREE.MathUtils.lerp(0.30, 0.11, amount);
    insertionPrint.opacity = 1 - 0.93 * amount;
  }

  let appliedEdition = null;
  function setEdition(edition) {
    const next = edition?.cover ? edition : null;
    if (appliedEdition === next) return;
    const nextFront = next ? createEditionPrint(next) : createFrontPrint();
    const nextRear = createRearPrint(next);
    frontPrint.map.dispose();
    rearPrint.map.dispose();
    frontPrint.map = nextFront;
    rearPrint.map = nextRear;
    const finish = next ?? genesisFinish;
    materials.ivory.color.setHex(finish.shell);
    materials.graphite.color.setHex(finish.rear);
    materials.flare.color.setHex(finish.accent);
    appliedEdition = next;
  }

  return { model, parts, setExplosion, setTransparency, setEdition };
}
