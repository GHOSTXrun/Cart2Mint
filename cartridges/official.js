import { editions } from '../project.js';
import { newDraft, shells, templates } from './spec.js';

function edition(id, serial, title, template, finish, description, cover, tuning) {
  const config = tuning ? { ...newDraft(template), title, description, shell: finish, ...tuning } : null;
  return {
    ...shells[finish],
    id, serial, title, name: title, template, finish, version: '1.0.0', creator: 'CARTRIDGE',
    genre: templates[template].name, description, config, cover,
  };
}

const lineup = [
  edition('genesis', '0000', 'GENESIS', 'runner', 'ivory', editions.genesis.description),
  edition('frontier', '0001', 'PIXEL FRONTIER', 'platformer', 'orange', editions.frontier.description,
    editions.frontier.cover, { hero: 'courier', heroColor: '#f6cc89', sceneColor: '#986147' }),
  edition('orbit', '0002', 'ORBIT DEFENDER', 'shooter', 'steel', editions.orbit.description,
    editions.orbit.cover, { heroColor: '#c0ddd3', sceneColor: '#426a76' }),
  edition('overdrive', '0003', 'OVERDRIVE', 'racing', 'red',
    'Take the canyon circuit. Outrun the traffic and reach the stripe before the clock expires.',
    { lines: ['OVERDRIVE', 'CIRCUIT'], ground: '#3d2627', ink: '#f3ddb8', accent: '#e88662', pattern: 'race' },
    { hero: 'courier' }),
  edition('below-zero', '0004', 'BELOW ZERO', 'dungeon', 'olive',
    'Explore an icebound vault. Recover every relay core and use your lamp to find the exit.',
    { lines: ['BELOW', 'ZERO'], ground: '#242e29', ink: '#dce7c0', accent: '#b9bc79', pattern: 'vault' },
    { hero: 'warden' }),
  edition('breakpoint', '0005', 'BREAKPOINT', 'brick', 'black',
    'Serve the signal ball into the circuit array. Clear every block before your paddles run out.',
    { lines: ['BREAK', 'POINT'], ground: '#262931', ink: '#ece1c8', accent: '#e38f60', pattern: 'matrix' },
    { hero: 'scout' }),
];

export const officialPrograms = Object.fromEntries(lineup.map((item) => [item.id, item]));
export const findOfficial = (id) => Object.hasOwn(officialPrograms, id) ? officialPrograms[id] : null;
export const officialPlayLink = (id) => '/arcade/?program=' + encodeURIComponent(id);
