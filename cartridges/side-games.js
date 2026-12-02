import { cell, drawBackdrop, ground, height, hero, mix, random, rect, width } from './art.js';

const floor = 146;
const gravity = 510;
const difficulty = { relaxed: 0.78, standard: 1, hard: 1.28 };
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const horizontal = (input) => Number(input.has('right')) - Number(input.has('left'));
const wantsJump = (input) => input.has('a') || input.has('up');

function land(player, surfaces, dt) {
  const prior = player.y;
  player.vy += gravity * dt;
  player.y += player.vy * dt;
  const surface = player.vy >= 0 && surfaces.find(({ x, w, y }) => (
    player.x >= x + 1 && player.x <= x + w - 1 && prior <= y && player.y >= y
  ));
  player.grounded = Boolean(surface);
  if (surface) {
    player.y = surface.y;
    player.vy = 0;
  }
}

function drawBarrier(ctx, x, y, w, h, color) {
  rect(ctx, '#292c23', x, y, w, h);
  rect(ctx, mix(color, '#eeb06c', 0.63), x + 1, y, w - 2, 2);
  for (let offset = 2; offset + 3 < w; offset += 5) {
    rect(ctx, '#836041', x + offset, y + 4, 2, Math.max(1, h - 6));
  }
}

function drawPatrol(ctx, x, y, heavy) {
  rect(ctx, '#2d2e2b', x - 7, y - 6, 14, 10);
  rect(ctx, heavy ? '#c86d49' : '#c3925d', x - 5, y - 4, 10, 5);
  rect(ctx, '#f5d890', x - 2, y - 2, 4, 2);
  rect(ctx, '#a54d34', x - 4, y + 4, 2, 2);
  rect(ctx, '#a54d34', x + 2, y + 4, 2, 2);
}

function drawSide(ctx, spec, background, state) {
  const { camera, time, surfaces, blockers, cells, patrols, player } = state;
  drawBackdrop(ctx, spec, background, camera, time);
  for (const tile of surfaces) ground(ctx, tile.x - camera, tile.y, tile.w, spec.sceneColor);
  for (const object of blockers) drawBarrier(ctx, object.x - camera, object.y, object.w, object.h, spec.sceneColor);
  for (const item of cells) {
    if (!item.used && item.x - camera > -8 && item.x - camera < width + 8) {
      cell(ctx, item.x - camera, item.y + Math.sin(time * 8 + item.x) * 1.25);
    }
  }
  for (const patrol of patrols) drawPatrol(ctx, patrol.x - camera, patrol.y, spec.enemies === 'heavy');
  if (!player.invulnerable || Math.floor(time * 12) % 2 === 0) {
    if (player.burst > 0) {
      rect(ctx, '#bb744d', player.x - camera - player.face * 17, player.y - 7, 9, 2);
      rect(ctx, '#e69b68', player.x - camera - player.face * 23, player.y - 4, 7, 1);
    }
    hero(ctx, spec.hero, spec.heroColor, player.x - camera, player.y, {
      face: player.face, duck: player.duck, tick: player.grounded && (state.moving || spec.template === 'runner') ? time : 0,
    });
  }
}

function pickupCells(state, cues) {
  for (const item of state.cells) {
    if (!item.used && Math.abs(item.x - state.player.x) < 11 && Math.abs(item.y - (state.player.y - 7)) < 12) {
      item.used = true;
      state.score += 30;
      state.collected++;
      cues.push('cell');
    }
  }
}

function controls(player, held, pressed, dt, cues) {
  player.cooldown = Math.max(0, player.cooldown - dt);
  player.burst = Math.max(0, player.burst - dt);
  if (wantsJump(pressed) && player.grounded) {
    player.vy = -190;
    player.grounded = false;
    cues.push('jump');
  }
  if (pressed.has('b') && player.cooldown === 0) {
    player.burst = 0.19;
    player.cooldown = 1.75;
    cues.push('boost');
  }
  const direction = horizontal(held);
  if (direction) player.face = direction;
  return direction;
}

function touchBlocker(player, blockers) {
  const top = player.y - (player.duck ? 7 : 11);
  return blockers.some(({ x, y, w, h }) => player.x + 4 > x && player.x - 4 < x + w
    && player.y > y + 1 && top < y + h);
}

function touchPatrol(player, patrols) {
  const centerY = player.y - (player.duck ? 3 : 7);
  return patrols.some(({ x, y }) => Math.abs(player.x - x) < 10 && Math.abs(centerY - y) < 9);
}

function makePlayer(x) {
  return { x, y: floor, vy: 0, grounded: true, face: 1, duck: false, cooldown: 0, burst: 0, invulnerable: 0 };
}

export function createRunner(spec, background) {
  const rng = random(41819);
  const intensity = difficulty[spec.difficulty];
  const stageSpeed = 35 + spec.pace * 9;
  const state = {
    camera: 0, time: 0, score: 0, collected: 0, record: 0, ended: false, won: false, reason: '',
    player: makePlayer(59), surfaces: [{ x: 0, w: 333, y: floor }],
    cells: [{ x: 93, y: 136 }, { x: 122, y: 136 }, { x: 177, y: 122 }, { x: 203, y: 111 }, { x: 230, y: 122 }],
    blockers: spec.obstacles === 'off' ? [] : [{ x: 266, y: floor - 13, w: 13, h: 13 }],
    patrols: spec.enemies === 'off' ? [] : [{ x: 305, y: floor - 18, origin: 305, phase: Math.PI * 0.55 }],
  };
  let next = 333;
  let segment = 0;
  function stream() {
    const mixed = spec.obstacles === 'mixed';
    const gap = mixed && segment % 3 === 0 ? Math.round((23 + rng() * 11) * intensity) : 0;
    const span = 150 + Math.round(rng() * 70 / intensity);
    const start = next + gap;
    state.surfaces.push({ x: start, w: span, y: floor });
    if (spec.obstacles !== 'off' && (segment % 3 !== 0 || !mixed)) {
      state.blockers.push({ x: start + 53, y: floor - 14, w: 13, h: 14 });
    }
    state.cells.push({ x: start + 24, y: floor - 14 }, { x: start + 65, y: floor - 34 }, { x: start + 102, y: floor - 14 });
    if (spec.enemies !== 'off' && segment % (spec.enemies === 'heavy' ? 2 : 3) === 1) {
      state.patrols.push({ x: start + 126, y: floor - 17, origin: start + 126, phase: rng() * Math.PI });
    }
    next = start + span;
    segment++;
  }
  while (next < 550) stream();

  return {
    state,
    step(dt, held, pressed) {
      const cues = [];
      const { player } = state;
      state.time += dt;
      const direction = controls(player, held, pressed, dt, cues);
      player.duck = player.grounded && held.has('down');
      const boost = player.burst > 0 ? 38 : 0;
      const offset = clamp(player.x - state.camera + (direction * 67 + boost) * dt, 29, 154);
      state.camera += (stageSpeed * intensity + boost * 0.33) * dt;
      player.x = state.camera + offset;
      while (next < state.camera + 525) stream();
      if (state.surfaces[0].x + state.surfaces[0].w < state.camera - 20) {
        state.surfaces = state.surfaces.filter(({ x, w }) => x + w >= state.camera - 20);
        state.cells = state.cells.filter(({ x }) => x >= state.camera - 20);
        state.blockers = state.blockers.filter(({ x }) => x >= state.camera - 20);
        state.patrols = state.patrols.filter(({ origin }) => origin >= state.camera - 40);
      }
      for (const patrol of state.patrols) patrol.x = patrol.origin + 14 * Math.sin(state.time * 2.1 * intensity + patrol.phase);
      land(player, state.surfaces, dt);
      pickupCells(state, cues);
      const distanceScore = Math.floor(state.camera / 6);
      state.score += distanceScore - state.record;
      state.record = distanceScore;
      if (player.y > height + 10 || touchBlocker(player, state.blockers) || touchPatrol(player, state.patrols)) {
        state.ended = true;
        state.reason = player.y > height + 10 ? 'Track lost' : 'Impact';
        cues.push('failed');
      }
      return cues;
    },
    draw(ctx) { drawSide(ctx, spec, background, state); },
  };
}

function buildPlatformCourse(spec) {
  const solids = spec.obstacles === 'mixed'
    ? [[0, 208, floor], [239, 218, floor], [491, 192, floor], [719, 263, floor]]
    : [[0, 982, floor]];
  solids.push([151, 56, 122], [217, 49, 106], [281, 78, 122], [383, 52, 119], [452, 57, 102],
    [529, 72, 124], [612, 56, 117], [678, 61, 103], [757, 65, 123], [847, 54, 110]);
  const surfaces = solids.map(([x, w, y]) => ({ x, w, y })).sort((a, b) => a.y - b.y);
  const blockers = spec.obstacles === 'off' ? [] : [[117, 14], [340, 15], [605, 10], [843, 15]]
    .map(([x, h]) => ({ x, y: floor - h, w: 12, h }));
  const cells = [[177, 112], [243, 96], [318, 112], [410, 109], [478, 92], [559, 114],
    [636, 106], [703, 93], [788, 112], [872, 101]].map(([x, y]) => ({ x, y }));
  const positions = spec.enemies === 'heavy' ? [184, 315, 401, 555, 635, 788, 898] : [315, 554, 792];
  const patrols = spec.enemies === 'off' ? [] : positions.map((origin, i) => ({ x: origin, origin, y: 138, phase: i * 1.7 }));
  return { surfaces, blockers, cells, patrols };
}

export function createPlatformer(spec, background) {
  const intensity = difficulty[spec.difficulty];
  const maxLives = spec.difficulty === 'relaxed' ? 4 : spec.difficulty === 'hard' ? 2 : 3;
  const state = {
    ...buildPlatformCourse(spec), player: makePlayer(44), camera: 0, time: 0, score: 0, collected: 0,
    lives: maxLives, ended: false, won: false, reason: '', moving: false, checkpoint: 44,
  };
  const speed = 66 + spec.pace * 10;
  const goal = 937;

  return {
    state,
    step(dt, held, pressed) {
      const cues = [];
      const { player } = state;
      state.time += dt;
      player.invulnerable = Math.max(0, player.invulnerable - dt);
      const direction = controls(player, held, pressed, dt, cues);
      state.moving = direction !== 0 || player.burst > 0;
      player.x = clamp(player.x + (direction * speed + (player.burst > 0 ? player.face * 63 : 0)) * dt, 8, 970);
      land(player, state.surfaces, dt);
      for (const patrol of state.patrols) patrol.x = patrol.origin + 16 * Math.sin(state.time * 2.4 * intensity + patrol.phase);
      pickupCells(state, cues);
      if (player.grounded && player.y === floor) {
        for (const x of [275, 530, 757]) if (player.x > x) state.checkpoint = x;
      }
      const fell = player.y > height + 12;
      const hit = player.burst === 0 && (touchBlocker(player, state.blockers) || touchPatrol(player, state.patrols));
      if (fell || (hit && player.invulnerable === 0)) {
        state.lives--;
        if (state.lives < 1) {
          state.ended = true;
          state.reason = 'Signal lost';
          cues.push('failed');
        } else {
          Object.assign(player, makePlayer(state.checkpoint), { invulnerable: 1.05 });
          cues.push('impact');
        }
      }
      if (player.x >= goal - 6 && player.y > 102) {
        state.ended = state.won = true;
        state.score += 150;
        state.reason = 'Beacon reached';
        cues.push('clear');
      }
      const target = clamp(player.x - 89, 0, 660);
      state.camera += (target - state.camera) * Math.min(dt * 9, 1);
      return cues;
    },
    draw(ctx) {
      drawSide(ctx, spec, background, state);
      const x = goal - state.camera;
      if (x >= -20 && x < width + 20) {
        rect(ctx, '#343732', x - 12, 103, 24, 43);
        rect(ctx, '#e4a86d', x - 10, 103, 20, 3);
        rect(ctx, '#56604d', x - 6, 116, 12, 25);
        rect(ctx, '#ebbc83', x - 2, 108, 4, 3);
      }
    },
  };
}
