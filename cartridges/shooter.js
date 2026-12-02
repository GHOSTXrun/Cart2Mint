import { drawBackdrop, height, hero, ink, random, rect, width } from './art.js';

const level = { relaxed: 0.8, standard: 1, hard: 1.3 };
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function craft(ctx, item) {
  if (item.rock) {
    rect(ctx, '#55504a', item.x - 6, item.y - 7, 12, 14);
    rect(ctx, '#776852', item.x - 8, item.y - 4, 16, 9);
    rect(ctx, '#9d866d', item.x - 3, item.y - 5, 6, 3);
    rect(ctx, '#443c38', item.x + 1, item.y + 1, 5, 4);
    return;
  }
  rect(ctx, '#292a27', item.x - 10, item.y - 2, 20, 7);
  rect(ctx, item.beacon ? '#9ca887' : '#b77758', item.x - 8, item.y - 4, 16, 5);
  rect(ctx, item.beacon ? '#e8d69d' : '#d69c71', item.x - 4, item.y - 6, 8, 7);
  rect(ctx, '#f0c897', item.x - 2, item.y - 1, 4, 2);
}

export function createShooter(spec, background) {
  const rng = random(727961);
  const intensity = level[spec.difficulty];
  const player = { x: width / 2, y: height - 25, invulnerable: 0 };
  const state = {
    time: 0, score: 0, collected: 0, lives: spec.difficulty === 'hard' ? 2 : 3,
    player, ended: false, won: false, reason: '', missiles: [], hostiles: [], targets: [],
  };
  let nextEnemy = 1.10;
  let nextRock = 1.6;
  let nextFire = 0;
  let pulse = 0;
  let pulseTime = 0;
  let count = 0;
  const target = spec.difficulty === 'hard' ? 16 : 12;

  function spawn(rock, y = -10) {
    const x = rock ? 19 + rng() * 285 : 48 + ((count * 79 + 104) % 221);
    state.targets.push({
      x, y, origin: x, wave: rng() * Math.PI * 2, hp: rock || spec.enemies !== 'heavy' ? 1 : 2,
      rock, beacon: !rock && spec.enemies === 'off', shootAt: state.time + 1.8 + rng() * 2,
    });
    count++;
  }

  function defeat(item, cues) {
    item.used = true;
    state.score += item.rock ? 12 : 50;
    if (!item.rock) state.collected++;
    cues.push('cell');
  }

  spawn(false, 45);
  return {
    state,
    step(dt, held, pressed) {
      const cues = [];
      state.time += dt;
      const speed = 71 + spec.pace * 12;
      const dx = Number(held.has('right')) - Number(held.has('left'));
      const dy = Number(held.has('down')) - Number(held.has('up'));
      const diagonal = dx && dy ? Math.SQRT1_2 : 1;
      player.x = clamp(player.x + dx * speed * dt * diagonal, 10, width - 10);
      player.y = clamp(player.y + dy * speed * dt * diagonal, 35, height - 7);
      player.invulnerable = Math.max(0, player.invulnerable - dt);
      pulse = Math.max(0, pulse - dt);

      if (state.time >= nextEnemy) {
        spawn(false);
        nextEnemy = state.time + (spec.enemies === 'heavy' ? 0.85 : 1.12) / intensity;
      }
      if (spec.obstacles !== 'off' && state.time >= nextRock) {
        spawn(true);
        nextRock = state.time + (spec.obstacles === 'mixed' ? 1.7 : 2.8) / intensity;
      }
      if ((held.has('a') || pressed.has('a')) && state.time >= nextFire) {
        state.missiles.push({ x: player.x, y: player.y - 11, used: false });
        nextFire = state.time + 0.155;
        cues.push('fire');
      }
      if (pressed.has('b') && state.time >= pulseTime) {
        pulseTime = state.time + 2.5;
        pulse = 0.22;
        for (const item of state.targets) if (item.y > 9 && item.y < height) defeat(item, cues);
        state.hostiles.length = 0;
        cues.push('pulse');
      }

      for (const item of state.targets) {
        if (item.used) continue;
        item.y += (item.rock ? 42 : 22 + spec.pace * 3.6) * dt * intensity;
        item.x = clamp(item.origin + (item.beacon ? 0 : 17 * Math.sin(state.time * 2.0 + item.wave)), 10, width - 10);
        if (!item.rock && !item.beacon && item.y > 12 && item.y < 112 && state.time > item.shootAt) {
          state.hostiles.push({ x: item.x, y: item.y + 5 });
          item.shootAt += 2.6 / intensity;
        }
        if (!item.beacon && player.invulnerable === 0 && Math.abs(item.x - player.x) < 12 && Math.abs(item.y - (player.y - 5)) < 11) {
          state.lives--;
          player.invulnerable = 1.1;
          item.used = true;
          cues.push('impact');
        }
      }
      for (const shot of state.missiles) {
        shot.y -= (122 + spec.pace * 8) * dt;
        const hit = state.targets.find((item) => !item.used && Math.abs(item.x - shot.x) < 10 && Math.abs(item.y - shot.y) < 8);
        if (!hit) continue;
        shot.used = true;
        hit.hp--;
        if (hit.hp === 0) defeat(hit, cues);
      }
      for (const fire of state.hostiles) {
        fire.y += 67 * dt * intensity;
        if (player.invulnerable === 0 && Math.abs(fire.x - player.x) < 6 && Math.abs(fire.y - (player.y - 5)) < 6) {
          state.lives--;
          player.invulnerable = 1.1;
          fire.used = true;
          cues.push('impact');
        }
      }
      state.hostiles = state.hostiles.filter(({ y, used }) => y < height + 9 && !used);
      state.targets = state.targets.filter(({ y, used }) => y < height + 14 && !used);
      state.missiles = state.missiles.filter(({ y, used }) => y > -7 && !used);
      if (state.lives < 1 || state.collected >= target) {
        state.ended = true;
        state.won = state.collected >= target;
        state.reason = state.won ? 'Sector cleared' : 'Ship lost';
        cues.push(state.won ? 'clear' : 'failed');
      }
      return cues;
    },
    draw(ctx) {
      drawBackdrop(ctx, spec, background, state.time * 12, state.time);
      for (const item of state.targets) craft(ctx, item);
      for (const shot of state.missiles) rect(ctx, ink, shot.x - 1, shot.y, 2, 7);
      for (const fire of state.hostiles) rect(ctx, '#df875e', fire.x - 1, fire.y, 2, 5);
      if (player.invulnerable === 0 || Math.floor(state.time * 14) % 2 === 0) {
        hero(ctx, spec.hero, spec.heroColor, player.x, player.y, { ship: true, tick: state.time });
      }
      if (pulse > 0) {
        ctx.globalAlpha = pulse * 1.3;
        rect(ctx, '#ebcf9b', 0, 0, width, height);
        ctx.globalAlpha = 1;
      }
    },
  };
}
