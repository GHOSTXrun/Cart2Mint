// Interactive Game Boy — src/scene/game-boy-scene/cartridges/data/cartridges-config.ts (MIT).
import { Vector3 } from 'three';
import { officialPrograms } from '../../cartridges/official.js';

export const programs = officialPrograms;
export const CARTRIDGE_TYPES = Object.keys(programs);

const rows = [
  { x: 2.67, y: 1.64, z: -0.25, pitch: -3, yaw: 11, roll: 5, amplitude: 0.031, speed: 0.36 },
  { x: 3.14, y: 0.01, z: 0.08, pitch: 2, yaw: 6, roll: -3, amplitude: 0.034, speed: 0.45 },
  { x: 2.72, y: -1.57, z: 0.17, pitch: 4, yaw: 12, roll: 4, amplitude: 0.03, speed: 0.39 },
];
const gallery = [-1, 1].flatMap((side) => rows.map((row) => ({
  position: new Vector3(side * row.x, row.y, row.z),
  rotation: new Vector3(row.pitch, -side * row.yaw, side * row.roll),
  amplitude: row.amplitude,
  speed: row.speed,
})));

export const CARTRIDGES_CONFIG = {
  positions: {
    insert: {
      middle: new Vector3(-2.6, 3.6, 1.2),
      beforeInsert: new Vector3(0, 2.8, -0.28),
      slot: new Vector3(0, 1.03, -0.28),
    },
    eject: {
      beforeEject: new Vector3(0, 2.8, -0.28),
      middle: new Vector3(-2.2, 3.5, -0.3),
    },
  },
  gallery,
  landscape: gallery.slice(0, 3).reverse(),
  floating: [
    {
      portraitPosition: new Vector3(-0.89, 2.49, 0.50),
      rotation: new Vector3(0, 5, 2),
      amplitude: 0.05,
      speed: 0.3,
    },
    {
      portraitPosition: new Vector3(0, 2.50, 0.38),
      rotation: new Vector3(-3, 0, -1),
      amplitude: 0.03,
      speed: 0.4,
    },
    {
      portraitPosition: new Vector3(0.89, 2.49, 0.25),
      rotation: new Vector3(0, -5, -2),
      amplitude: 0.04,
      speed: 0.5,
    },
  ],
};
