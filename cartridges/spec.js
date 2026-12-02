export const runtimeId = 'cartridge.canvas.v1';
export const formatId = 'cartridge.package';
export const maxImageData = 420_000;

export const templates = {
  runner: {
    name: 'Endless Runner', title: 'Relay Run', backdrop: 'yard', sceneColor: '#975b37', heroColor: '#f8d18b',
    description: 'Race the freight line. Jump over breaks in the track and collect signal cells.',
    controls: { move: 'Move', a: 'Jump', b: 'Dash' },
    shell: 'ivory', enemies: 'off',
  },
  platformer: {
    name: 'Platformer', title: 'Beacon Ascent', backdrop: 'mesa', sceneColor: '#615d72', heroColor: '#f6bd77',
    description: 'Cross the abandoned relay towers and reach the far beacon.',
    controls: { move: 'Move', a: 'Jump', b: 'Dash' },
    shell: 'copper', enemies: 'patrol',
  },
  shooter: {
    name: 'Space Shooter', title: 'Signal Patrol', backdrop: 'orbit', sceneColor: '#426c72', heroColor: '#f2cc86',
    description: 'Pilot a survey ship through the debris field and clear the interceptors.',
    controls: { move: 'Steer', a: 'Fire', b: 'Pulse' },
    shell: 'graphite', enemies: 'patrol',
  },
  racing: {
    name: 'Racing', title: 'Switchback Trial', backdrop: 'road', sceneColor: '#925c46', heroColor: '#e78055',
    description: 'Steer through the canyon course and reach the finish before time runs out.',
    controls: { move: 'Steer', a: 'Accelerate', b: 'Brake' },
    labels: { obstacles: 'Track hazards', enemies: 'Traffic', hero: 'Vehicle' },
    shell: 'red', enemies: 'patrol',
    settings: {
      course: { label: 'Course length', default: 'standard', options: { sprint: 'Sprint', standard: 'Circuit', endurance: 'Endurance' } },
      grip: { label: 'Handling', default: 'balanced', options: { stable: 'Stable', balanced: 'Balanced', quick: 'Quick' } },
    },
  },
  dungeon: {
    name: 'Dungeon Explorer', title: 'Vault Survey', backdrop: 'vault', sceneColor: '#56747a', heroColor: '#f2b775',
    description: 'Collect the lost relay cores, fend off sentries and unlock the exit.',
    controls: { move: 'Move', a: 'Strike', b: 'Scan' },
    labels: { obstacles: 'Floor traps', enemies: 'Sentries', hero: 'Explorer' },
    shell: 'olive', enemies: 'patrol',
    settings: {
      maze: { label: 'Vault size', default: 'standard', options: { compact: 'Compact', standard: 'Standard', expanded: 'Expanded' } },
      lantern: { label: 'Lamp range', default: 'standard', options: { narrow: 'Narrow', standard: 'Standard', wide: 'Wide' } },
    },
  },
  brick: {
    name: 'Brick Breaker', title: 'Circuit Array', backdrop: 'chamber', sceneColor: '#52645d', heroColor: '#f0ab6c',
    description: 'Serve the signal ball, break every block and use the field pulse to widen your paddle.',
    controls: { move: 'Slide', a: 'Serve', b: 'Widen' },
    labels: { obstacles: 'Bumpers', enemies: 'Reinforcement', hero: 'Paddle' },
    shell: 'black', enemies: 'patrol',
    settings: {
      formation: { label: 'Block formation', default: 'bus', options: { bus: 'Bus', cascade: 'Cascade', matrix: 'Matrix' } },
      paddle: { label: 'Paddle width', default: 'balanced', options: { wide: 'Wide', balanced: 'Balanced', narrow: 'Narrow' } },
    },
  },
};

export const backdrops = { yard: 'Rail Yard', mesa: 'Mesa', orbit: 'Orbit', road: 'Salt Flats', vault: 'Ice Vault', chamber: 'Circuit Chamber' };
export const heroes = { scout: 'Scout', courier: 'Courier', warden: 'Warden' };
export const shells = {
  ivory: { name: 'Warm Ivory', shell: 0xcfc3a8, rear: 0x52534e, accent: 0xd76235 },
  copper: { name: 'Burnt Copper', shell: 0x9e563a, rear: 0x433d32, accent: 0xe7a06c },
  graphite: { name: 'Graphite', shell: 0x535a59, rear: 0x343730, accent: 0xe17a49 },
  orange: { name: 'Industrial Orange', shell: 0x9c5237, rear: 0x3e3932, accent: 0xe6a368 },
  steel: { name: 'Steel Blue', shell: 0x476374, rear: 0x313e48, accent: 0x9bd0cf },
  red: { name: 'Racing Red', shell: 0xa1372c, rear: 0x4a2b26, accent: 0xe78155 },
  olive: { name: 'Military Olive', shell: 0x646849, rear: 0x383e2d, accent: 0xb9ad62 },
  black: { name: 'Graphite Black', shell: 0x383c40, rear: 0x29292b, accent: 0xe48453 },
};

export const difficulties = { relaxed: 'Relaxed', standard: 'Standard', hard: 'Hard' };
export const obstacles = { off: 'Off', barriers: 'Barriers', mixed: 'Mixed' };
export const enemies = { off: 'Off', patrol: 'Patrols', heavy: 'Heavy' };

export function newDraft(template = 'runner') {
  const kit = templates[template];
  const draft = {
    template, title: kit.title, description: kit.description, version: '1.0.0', hero: 'scout',
    heroColor: kit.heroColor, sceneColor: kit.sceneColor, backdrop: kit.backdrop, background: null,
    pace: 3, difficulty: 'standard', obstacles: 'mixed', enemies: kit.enemies, shell: kit.shell, cover: null,
  };
  if (kit.settings) draft.settings = Object.fromEntries(Object.entries(kit.settings).map(([key, setting]) => [key, setting.default]));
  return draft;
}

function match(value, choices, label) {
  if (Object.hasOwn(choices, value)) return value;
  throw new Error(`Choose a valid ${label}.`);
}

function text(value, min, max, label) {
  if (typeof value !== 'string') throw new Error(`Enter a valid ${label}.`);
  const normalized = value.trim().replace(/[\r\n\t]+/g, ' ');
  if (normalized.length < min || normalized.length > max || /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw new Error(`Use ${min}–${max} characters for the ${label}.`);
  }
  return normalized;
}

function tint(value) {
  if (typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value)) return value.toLowerCase();
  throw new Error('Choose a valid color.');
}

export function imageData(value, optional = true) {
  if (value === null && optional) return null;
  if (typeof value === 'string' && value.length <= maxImageData &&
    /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+={0,2}$/i.test(value)) return value;
  throw new Error('This image could not be read.');
}

export function validateDraft(value) {
  if (!value || typeof value !== 'object') throw new Error('The game settings are missing.');
  const version = typeof value.version === 'string' ? value.version.trim() : null;
  if (typeof version !== 'string' || !/^(?:0|[1-9]\d{0,2})\.(?:0|[1-9]\d{0,2})\.(?:0|[1-9]\d{0,2})$/.test(version)) {
    throw new Error('Use a version like 1.0.0.');
  }
  if (!Number.isInteger(value.pace) || value.pace < 1 || value.pace > 5) throw new Error('Choose a game speed from 1 to 5.');
  const template = match(value.template, templates, 'template');
  const game = {
    template,
    title: text(value.title, 1, 32, 'game name'),
    description: text(value.description, 0, 180, 'description'),
    version,
    hero: match(value.hero, heroes, 'character'),
    heroColor: tint(value.heroColor),
    sceneColor: tint(value.sceneColor),
    backdrop: match(value.backdrop, backdrops, 'background'),
    background: imageData(value.background),
    pace: value.pace,
    difficulty: match(value.difficulty, difficulties, 'difficulty'),
    obstacles: match(value.obstacles, obstacles, 'obstacle setting'),
    enemies: match(value.enemies, enemies, 'enemy setting'),
    shell: match(value.shell, shells, 'shell finish'),
    cover: imageData(value.cover),
  };
  const settings = templates[template].settings;
  if (settings) {
    game.settings = Object.fromEntries(Object.entries(settings).map(([key, setting]) => [
      key, match(value.settings?.[key] ?? setting.default, setting.options, setting.label.toLowerCase()),
    ]));
  }
  return game;
}
