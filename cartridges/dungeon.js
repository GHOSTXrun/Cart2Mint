import { cell, drawBackdrop, height, hero, mix, random, rect, width } from './art.js';

const sizes = { compact: [15, 9], standard: [19, 11], expanded: [23, 13] };
const lamps = { narrow: 3, standard: 4, wide: 6 };
const vectors = [
  { key: 'up', x: 0, y: -1 }, { key: 'right', x: 1, y: 0 },
  { key: 'down', x: 0, y: 1 }, { key: 'left', x: -1, y: 0 },
];
const same = (a, b) => a.x === b.x && a.y === b.y;
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const at = ({ x, y }, direction, amount = 1) => ({ x: x + direction.x * amount, y: y + direction.y * amount });
const open = (map, { x, y }) => map[y]?.[x] === 1;

function carve(columns, rows, rng) {
  const map = Array.from({ length: rows }, () => Array(columns).fill(0));
  const stack = [{ x: 1, y: 1 }];
  map[1][1] = 1;
  while (stack.length) {
    const from = stack.at(-1);
    const options = vectors.filter((direction) => {
      const { x, y } = at(from, direction, 2);
      return x > 0 && y > 0 && x < columns - 1 && y < rows - 1 && !map[y][x];
    });
    if (!options.length) {
      stack.pop();
      continue;
    }
    const direction = options[Math.floor(rng() * options.length)];
    const next = at(from, direction, 2);
    const middle = at(from, direction);
    map[next.y][next.x] = map[middle.y][middle.x] = 1;
    stack.push(next);
  }
  for (let y = 2; y < rows - 2; y++) {
    for (let x = 2; x < columns - 2; x++) {
      if (!map[y][x] && rng() < 0.065 &&
        ((map[y][x - 1] && map[y][x + 1]) || (map[y - 1][x] && map[y + 1][x]))) map[y][x] = 1;
    }
  }
  return map;
}

export function createDungeon(spec, background) {
  const [columns, rows] = sizes[spec.settings.maze];
  const rng = random(8712 + columns * 17);
  const map = carve(columns, rows, rng);
  const entry = { x: 1, y: 1 };
  const exit = { x: columns - 2, y: rows - 2 };
  const choices = map.flatMap((row, y) => row.flatMap((tile, x) =>
    tile && dist({ x, y }, entry) > 4 && dist({ x, y }, exit) > 2 ? [{ x, y }] : []));
  const relics = [];
  const traps = [];
  const sentries = [];
  const coreCount = columns === 15 ? 3 : columns === 19 ? 4 : 5;

  function pick(gap) {
    const occupied = [...relics, ...traps, ...sentries];
    const available = choices.filter((point) => !occupied.some((other) => same(point, other)));
    const spread = available.filter((point) => !occupied.some((other) => dist(point, other) < gap));
    const positions = spread.length ? spread : available;
    return positions[Math.floor(rng() * positions.length)];
  }

  for (let i = 0; i < coreCount; i++) relics.push({ ...pick(5), taken: false });
  if (spec.obstacles !== 'off') {
    for (let i = 0; i < (spec.obstacles === 'mixed' ? 6 : 3); i++) traps.push({ ...pick(3), active: i % 2 === 0 });
  }
  if (spec.enemies !== 'off') {
    for (let i = 0; i < (spec.enemies === 'heavy' ? 5 : 3); i++) {
      sentries.push({ ...pick(4), hp: spec.enemies === 'heavy' ? 2 : 1, direction: vectors[i % 4] });
    }
  }
  const player = { ...entry, face: 1, hurt: 0 };
  const visited = map.map((row) => row.map(() => false));
  const lamp = lamps[spec.settings.lantern];
  const state = {
    map, entry, exit, relics, traps, sentries, player, time: 0, scan: 0, strike: 0,
    score: 0, collected: 0, lives: spec.difficulty === 'hard' ? 2 : spec.difficulty === 'relaxed' ? 5 : 4,
    ended: false, won: false, reason: '',
  };
  let nextMove = 0;
  let nextSentry = 1.4;
  let nextScan = 0;
  let nextStrike = 0;

  function reveal() {
    const radius = state.scan > 0 ? lamp + 4 : lamp;
    for (let y = Math.max(0, player.y - radius); y <= Math.min(rows - 1, player.y + radius); y++) {
      for (let x = Math.max(0, player.x - radius); x <= Math.min(columns - 1, player.x + radius); x++) {
        if (dist({ x, y }, player) <= radius) visited[y][x] = true;
      }
    }
  }
  reveal();

  function damage(cues) {
    if (player.hurt > 0 || state.ended) return;
    player.hurt = 1.5;
    state.lives--;
    if (!state.lives) {
      state.ended = true;
      state.reason = 'Survey team lost';
      cues.push('failed');
    } else cues.push('impact');
  }

  function moveEnemies() {
    for (const sentry of sentries) {
      if (!sentry.hp) continue;
      const options = vectors.filter((direction) => open(map, at(sentry, direction)));
      if (dist(player, sentry) < 6) options.sort((a, b) => dist(at(sentry, a), player) - dist(at(sentry, b), player));
      else options.sort((a, b) => Number(a === sentry.direction) - Number(b === sentry.direction));
      const direction = options[0];
      if (!direction) continue;
      Object.assign(sentry, at(sentry, direction), { direction });
    }
  }

  function step(dt, held, pressed) {
    if (state.ended) return [];
    const cues = [];
    state.time += dt;
    state.scan = Math.max(0, state.scan - dt);
    state.strike = Math.max(0, state.strike - dt);
    player.hurt = Math.max(0, player.hurt - dt);
    const edge = vectors.find(({ key }) => pressed.has(key));
    const direction = edge ?? vectors.find(({ key }) => held.has(key));
    if (direction && (edge || state.time >= nextMove)) {
      nextMove = state.time + 0.20 - spec.pace * 0.018;
      const target = at(player, direction);
      if (direction.x) player.face = direction.x;
      if (open(map, target)) {
        Object.assign(player, target);
        const trap = traps.find((item) => same(item, player));
        if (trap && (trap.active || Math.floor(state.time * 1.6) % 2 === 0)) damage(cues);
        reveal();
      }
    }
    if (pressed.has('b') && state.time >= nextScan) {
      state.scan = 1.45;
      nextScan = state.time + 4;
      reveal();
      cues.push('pulse');
    }
    if (pressed.has('a') && state.time >= nextStrike) {
      state.strike = 0.19;
      nextStrike = state.time + 0.32;
      for (const sentry of sentries) {
        if (!sentry.hp || dist(sentry, player) > 1) continue;
        sentry.hp--;
        if (!sentry.hp) state.score += 55;
      }
      cues.push('impact');
    }
    if (state.time >= nextSentry && !state.scan) {
      moveEnemies();
      nextSentry = state.time + (spec.difficulty === 'hard' ? 0.68 : spec.difficulty === 'relaxed' ? 1.25 : 0.94);
    }
    if (!state.scan && sentries.some((sentry) => sentry.hp && same(sentry, player))) damage(cues);
    const core = relics.find((item) => !item.taken && same(item, player));
    if (core) {
      core.taken = true;
      state.collected++;
      state.score += 120;
      cues.push('cell');
    }
    if (!state.ended && state.collected === coreCount && same(exit, player)) {
      state.ended = state.won = true;
      state.score += 270 + 25 * state.lives;
      state.reason = 'Vault exit secured';
      cues.push('clear');
    }
    return cues;
  }

  const tile = Math.min(12, Math.floor(300 / columns), Math.floor(147 / rows));
  const left = Math.floor((width - columns * tile) / 2);
  const top = 21 + Math.floor((height - 22 - rows * tile) / 2);
  const floorInk = mix(spec.sceneColor, '#101b20', 0.34);
  const wallInk = mix(spec.sceneColor, '#c8dcce', 0.26);
  const bedrock = mix(spec.sceneColor, '#1c2a2d', 0.69);
  const xPixel = (point) => left + point.x * tile + tile / 2;
  const yPixel = (point) => top + point.y * tile + tile / 2;
  const lit = (point) => dist(point, player) <= (state.scan > 0 ? lamp + 4 : lamp);

  function draw(ctx) {
    drawBackdrop(ctx, spec, background, 0, state.time);
    rect(ctx, '#111e1dc8', left - 3, top - 3, columns * tile + 6, rows * tile + 6);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const px = left + x * tile;
        const py = top + y * tile;
        if (!visited[y][x]) {
          rect(ctx, '#172524', px, py, tile - 1, tile - 1);
          continue;
        }
        const line = map[y][x] ? floorInk : wallInk;
        rect(ctx, lit({ x, y }) ? line : bedrock, px, py, tile - 1, tile - 1);
        if (lit({ x, y }) && !map[y][x]) rect(ctx, '#a2bead', px, py, tile - 1, 1);
      }
    }
    for (const trap of traps) {
      if (!lit(trap)) continue;
      const x = xPixel(trap);
      const y = yPixel(trap);
      rect(ctx, '#303131', x - 4, y - 3, 8, 6);
      rect(ctx, trap.active || Math.floor(state.time * 1.6) % 2 === 0 ? '#d49464' : '#72756a', x - 3, y, 6, 1);
    }
    for (const core of relics) if (!core.taken && lit(core)) cell(ctx, xPixel(core), yPixel(core));
    if (visited[exit.y][exit.x]) {
      const x = xPixel(exit);
      const y = yPixel(exit);
      rect(ctx, '#26302c', x - 4, y - 4, 8, 9);
      rect(ctx, state.collected === coreCount ? '#afe09a' : '#b16c51', x - 3, y - 3, 6, 2);
    }
    for (const sentry of sentries) {
      if (!sentry.hp || !lit(sentry)) continue;
      const x = xPixel(sentry);
      const y = yPixel(sentry);
      rect(ctx, '#26302d', x - 5, y - 4, 10, 9);
      rect(ctx, '#b77557', x - 3, y - 3, 6, 6);
      rect(ctx, '#ead299', x - 2, y - 1, 4, 1);
    }
    if (!player.hurt || Math.floor(state.time * 14) % 2 === 0) {
      hero(ctx, spec.hero, spec.heroColor, xPixel(player), yPixel(player) + 5, { scale: 0.8, face: player.face });
    }
    if (state.strike) {
      const x = xPixel(player);
      const y = yPixel(player);
      ctx.strokeStyle = '#edc586';
      ctx.strokeRect(x - 8.5, y - 8.5, 17, 17);
    }
  }

  return { state, step, draw, target: coreCount };
}
