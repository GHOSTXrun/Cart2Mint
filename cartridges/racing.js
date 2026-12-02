import { car, drawBackdrop, height, random, rect, text, width } from './art.js';

const horizon = 47;
const near = 155;
const sight = 380;
const distances = { sprint: 820, standard: 1320, endurance: 2080 };
const steering = { stable: 1.05, balanced: 1.38, quick: 1.75 };
const difficulty = {
  relaxed: { spacing: 1.25, grace: 18, durability: 4 },
  standard: { spacing: 1, grace: 12, durability: 3 },
  hard: { spacing: 0.83, grace: 7, durability: 2 },
};
const lanes = [-0.63, 0, 0.63];
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const curve = (distance) => Math.sin(distance / 141) * 30 + Math.sin(distance / 72) * 9;

function roadAt(distance, depth) {
  const perspective = 1 - depth / sight;
  const center = width / 2 + (curve(distance + depth) - curve(distance)) * perspective;
  return { center, span: 15 + 99 * perspective, y: horizon + (near - horizon) * perspective };
}

function road(ctx, distance) {
  for (let y = horizon; y < height; y += 2) {
    const depth = sight * (1 - (y - horizon) / (near - horizon));
    const { center, span } = roadAt(distance, depth);
    const left = center - span;
    const band = Math.floor((distance + depth) / 19) % 2 === 0;
    rect(ctx, band ? '#65534a' : '#55463e', left - 5, y, span * 2 + 10, 2);
    rect(ctx, band ? '#333631' : '#30332f', left, y, span * 2, 2);
    rect(ctx, band ? '#d69d6f' : '#a57158', left - 2, y, 2, 2);
    rect(ctx, band ? '#d69d6f' : '#a57158', center + span, y, 2, 2);
    if (band) {
      rect(ctx, '#a59477', center - span / 3, y, 1, 2);
      rect(ctx, '#a59477', center + span / 3, y, 1, 2);
    }
  }
}

function drawObject(ctx, item, distance) {
  const depth = item.distance - distance;
  const { center, span, y } = roadAt(distance, depth);
  const scale = 0.28 + (1 - depth / sight) * 0.72;
  const x = center + item.lane * span;
  if (item.kind === 'car') car(ctx, item.variant, item.color, x, y, scale);
  else {
    rect(ctx, '#382927', x - 10 * scale, y - 5 * scale, 20 * scale, 6 * scale);
    rect(ctx, '#efb777', x - 9 * scale, y - 6 * scale, 18 * scale, 2 * scale);
    for (let stripe = -6; stripe <= 6; stripe += 6) rect(ctx, '#a84e3a', x + stripe * scale, y - 5 * scale, 2 * scale, 4 * scale);
  }
}

export function createRacing(spec, background) {
  const rng = random(71953);
  const rules = difficulty[spec.difficulty];
  const course = distances[spec.settings.course];
  const grip = steering[spec.settings.grip];
  const maxSpeed = 119 + spec.pace * 12;
  const limit = Math.ceil(course / (maxSpeed * 0.67)) + rules.grace;
  const state = {
    time: 0, distance: 0, speed: maxSpeed * 0.44, lane: 0, cooldown: 0,
    course, remaining: limit, objects: [], lives: rules.durability,
    score: 0, collected: 0, ended: false, won: false, reason: '',
  };
  let nextCar = 168;
  let nextBarrier = 284;
  let carIndex = 0;

  function supply() {
    if (spec.enemies !== 'off') {
      while (nextCar < state.distance + sight && nextCar < course - 62) {
        const index = carIndex++;
        state.objects.push({
          kind: 'car', distance: nextCar, lane: index === 0 ? -0.63 : lanes[Math.floor(rng() * lanes.length)],
          variant: ['scout', 'courier', 'warden'][index % 3],
          color: ['#9ba98b', '#a87355', '#9aa9af'][index % 3], speed: 36 + rng() * 31,
        });
        nextCar += (spec.enemies === 'heavy' ? 101 : 161) * rules.spacing + rng() * 25;
      }
    }
    if (spec.obstacles !== 'off') {
      while (nextBarrier < state.distance + sight && nextBarrier < course - 44) {
        state.objects.push({ kind: 'barrier', distance: nextBarrier, lane: lanes[Math.floor(rng() * lanes.length)], speed: 0 });
        nextBarrier += (spec.obstacles === 'mixed' ? 158 : 211) * rules.spacing;
      }
    }
  }
  supply();

  function step(dt, held) {
    if (state.ended) return [];
    const cues = [];
    state.time += dt;
    state.remaining = Math.max(0, limit - state.time);
    state.cooldown = Math.max(0, state.cooldown - dt);
    const throttle = held.has('a') ? 1 : 0.68;
    const demand = held.has('b') ? 30 : maxSpeed * throttle;
    state.speed += (demand - state.speed) * Math.min(1, dt * (held.has('b') ? 5.2 : 1.9));
    const direction = Number(held.has('right')) - Number(held.has('left'));
    const movement = state.speed * dt;
    const drift = (curve(state.distance + movement + 65) - curve(state.distance + 65)) * 0.009;
    state.lane = clamp(state.lane + direction * grip * dt - drift, -0.87, 0.87);
    state.distance += movement;
    supply();

    for (const item of state.objects) {
      item.distance += item.speed * dt;
      const depth = item.distance - state.distance;
      if (!item.passed && !item.hit && Math.abs(depth) < 13 && Math.abs(state.lane - item.lane) < 0.22) {
        item.hit = true;
        if (state.cooldown === 0) {
          state.lives--;
          state.cooldown = 0.92;
          state.speed *= 0.54;
          cues.push('impact');
        }
      }
      if (!item.passed && depth < -14) {
        item.passed = true;
        if (item.kind === 'car' && !item.hit) state.collected++;
      }
    }
    state.objects = state.objects.filter((item) => item.distance > state.distance - 36);
    state.score = Math.floor(Math.min(course, state.distance) / 2) + state.collected * 60;
    if (state.lives === 0 || state.remaining === 0) {
      state.ended = true;
      state.reason = state.lives === 0 ? 'Chassis damaged' : 'Time expired';
      cues.push('failed');
    } else if (state.distance >= course) {
      state.ended = state.won = true;
      state.score += 200 + Math.floor(state.remaining * 15);
      state.reason = 'Finish reached';
      cues.push('clear');
    }
    return cues;
  }

  function draw(ctx) {
    drawBackdrop(ctx, spec, background, state.distance, state.time);
    road(ctx, state.distance);
    const visible = state.objects.filter((item) => item.distance - state.distance < sight && item.distance - state.distance > -24)
      .sort((a, b) => b.distance - a.distance);
    for (const item of visible) drawObject(ctx, item, state.distance);
    const finish = course - state.distance;
    if (finish >= 0 && finish < sight) {
      const { center, span, y } = roadAt(state.distance, finish);
      for (let i = 0; i < 12; i++) rect(ctx, i % 2 ? '#272a25' : '#e8dbb7', center - span + i * span / 6, y, span / 6, 4);
    }
    if (!state.cooldown || Math.floor(state.time * 14) % 2 === 0) {
      car(ctx, spec.hero, spec.heroColor, width / 2 + state.lane * 114, near + 2, 1.12);
    }
    rect(ctx, '#1d231ded', 0, 167, width, 13);
    text(ctx, 'SPEED ' + Math.round(state.speed), 8, 170, 7);
    text(ctx, Math.min(100, Math.floor(state.distance * 100 / course)) + '%', 160, 170, 7, '#e7c68f', 'center');
    text(ctx, 'TIME ' + Math.ceil(state.remaining), 312, 170, 7, '#e7c68f', 'right');
  }

  return { state, step, draw };
}
