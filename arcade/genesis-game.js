export const lcdWidth = 320;
export const lcdHeight = 180;
export const floorY = 138;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function createGenesis(seed = 0xC470) {
  let rng = seed >>> 0;
  const rolls = (min, max) => {
    rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0;
    return min + Math.floor(rng / 4294967296 * (max - min + 1));
  };

  const state = {
    time: 0,
    scroll: 0,
    cells: 0,
    score: 0,
    cooldown: 0,
    burst: 0,
    ended: false,
    reason: '',
    player: { x: 60, y: floorY, vx: 0, vy: 0, grounded: true, duck: false },
    ground: [{ from: -80, to: 356 }],
    obstacles: [{ x: 243, y: floorY - 17, w: 14, h: 17, kind: 'block' }],
    pickups: [{ x: 169, y: floorY - 13 }, { x: 251, y: floorY - 38 }, { x: 326, y: floorY - 13 }],
  };
  let tail = 356;
  let section = 0;
  let coyote = 0;
  let jumpBuffer = 0;

  function extendWorld() {
    while (tail < state.scroll + lcdWidth + 410) {
      const gap = rolls(30, Math.min(53, 40 + section));
      const from = tail + gap;
      const to = from + rolls(190, 277);
      state.ground.push({ from, to });
      const obstacleX = from + rolls(87, 109);
      if (section % 3 === 2) {
        state.obstacles.push({ x: obstacleX, y: floorY - 32, w: 24, h: 20, kind: 'beam' });
        state.pickups.push({ x: obstacleX + 11, y: floorY - 5 });
      } else {
        state.obstacles.push({ x: obstacleX, y: floorY - 17, w: 14, h: 17, kind: 'block' });
        state.pickups.push({ x: obstacleX + 7, y: floorY - 38 });
      }
      state.pickups.push({ x: from + 29, y: floorY - 13 }, { x: to - 37, y: floorY - 13 });
      tail = to;
      section += 1;
    }
  }

  function step(dt, held, pressed) {
    if (state.ended) return [];
    const events = [];
    const player = state.player;
    state.time += dt;
    state.cooldown = Math.max(0, state.cooldown - dt);
    state.burst = Math.max(0, state.burst - dt);
    if (pressed.has('b') && state.cooldown === 0) {
      state.burst = 0.20;
      state.cooldown = 2.5;
      if (!player.grounded) player.vy = Math.min(player.vy, 28);
      events.push('boost');
    }
    const speed = Math.min(137, 79 + state.time * 1.25);
    state.scroll += (speed + (state.burst > 0 ? 99 : 0)) * dt;
    const direction = Number(held.has('right')) - Number(held.has('left'));
    player.vx += (direction * 105 - player.vx) * Math.min(1, dt * 14);
    player.x = clamp(player.x + player.vx * dt, 31, 158);
    const worldX = state.scroll + player.x;
    const onPlatform = state.ground.some(({ from, to }) => worldX + 3 > from && worldX - 3 < to);
    player.grounded = player.grounded && onPlatform;
    coyote = player.grounded ? 0.095 : Math.max(0, coyote - dt);
    jumpBuffer = pressed.has('a') || pressed.has('up') ? 0.115 : Math.max(0, jumpBuffer - dt);
    player.duck = held.has('down') && player.grounded;
    if (jumpBuffer && coyote) {
      player.vy = -251;
      player.grounded = false;
      player.duck = false;
      coyote = 0;
      jumpBuffer = 0;
      events.push('jump');
    }

    if (!player.grounded) {
      const previousY = player.y;
      const gravity = held.has('down') && player.vy > 0 ? 1140 : 728;
      player.vy += gravity * dt;
      player.y += player.vy * dt;
      if (onPlatform && previousY <= floorY && player.y >= floorY) {
        player.y = floorY;
        player.vy = 0;
        player.grounded = true;
      }
    }

    const top = player.y - (player.duck ? 9 : 16);
    for (const item of state.obstacles) {
      const contact = worldX + 5 > item.x && worldX - 5 < item.x + item.w && player.y > item.y && top < item.y + item.h;
      if (!contact) continue;
      if (state.burst > 0) {
        item.clear = true;
        events.push('impact');
      } else {
        state.ended = true;
        state.reason = 'Circuit collision';
      }
      break;
    }
    for (const item of state.pickups) {
      if (Math.abs(item.x - worldX) < 11 && item.y > top - 6 && item.y < player.y + 4) {
        item.clear = true;
        state.cells += 1;
        events.push('cell');
      }
    }
    if (player.y > lcdHeight + 17) {
      state.ended = true;
      state.reason = 'Missed the platform';
    }
    if (state.ended) events.push('failed');

    state.score = Math.floor(state.scroll / 8) + state.cells * 25;
    state.ground = state.ground.filter(({ to }) => to > state.scroll - 48);
    state.obstacles = state.obstacles.filter((item) => !item.clear && item.x + item.w > state.scroll - 35);
    state.pickups = state.pickups.filter((item) => !item.clear && item.x > state.scroll - 35);
    extendWorld();
    return events;
  }

  extendWorld();
  return { state, step };
}
