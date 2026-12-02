import { drawBackdrop, height, mix, paddleArt, rect, text, width } from './art.js';

const edges = { left: 18, right: width - 18, top: 24 };
const paddleY = 155;
const radius = 3;
const spans = { wide: 67, balanced: 52, narrow: 40 };
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const overlaps = (ball, box) => ball.x + radius > box.x && ball.x - radius < box.x + box.w &&
  ball.y + radius > box.y && ball.y - radius < box.y + box.h;

function formation(spec) {
  const shape = spec.settings.formation;
  const rows = shape === 'matrix' ? 5 : 4;
  const palette = ['#cf8352', '#a27e53', '#b6a367', '#84947a', '#98756c'];
  const bricks = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < 9; column++) {
      if (shape === 'cascade' && (column < row || column > 8 - row)) continue;
      if (shape === 'matrix' && (column === 2 || column === 6) && row % 2 === 1) continue;
      const hp = spec.enemies === 'heavy' ? 2 : spec.enemies === 'patrol' && row === 0 && column % 2 === 0 ? 2 : 1;
      bricks.push({ x: 27 + column * 30, y: 33 + row * 13, w: 26, h: 9, hp, color: palette[row] });
    }
  }
  return bricks;
}

function reflectBox(ball, box, oldX, oldY) {
  const vertical = oldY + radius <= box.y || oldY - radius >= box.y + box.h;
  const horizontal = oldX + radius <= box.x || oldX - radius >= box.x + box.w;
  const insetX = Math.min(ball.x + radius - box.x, box.x + box.w + radius - ball.x);
  const insetY = Math.min(ball.y + radius - box.y, box.y + box.h + radius - ball.y);
  if (vertical || (!horizontal && insetY < insetX)) {
    ball.y = ball.vy > 0 ? box.y - radius : box.y + box.h + radius;
    ball.vy *= -1;
  } else {
    ball.x = ball.vx > 0 ? box.x - radius : box.x + box.w + radius;
    ball.vx *= -1;
  }
}

export function createBrickBreaker(spec, background) {
  const baseSpan = spans[spec.settings.paddle];
  const bricks = formation(spec);
  const ball = { x: 160, y: paddleY - radius, vx: 0, vy: 0 };
  const bumpers = spec.obstacles === 'off' ? [] : [
    { x: 45, y: 110, w: 17, h: 6 }, { x: width - 62, y: 110, w: 17, h: 6 },
  ];
  if (spec.obstacles === 'mixed') bumpers.push({ x: 151, y: 99, w: 18, h: 6 });
  const baseSpeed = (88 + spec.pace * 10) * (spec.difficulty === 'hard' ? 1.13 : spec.difficulty === 'relaxed' ? 0.91 : 1);
  const state = {
    time: 0, x: 160, ball, bricks, bumpers, serving: true, span: baseSpan, pulse: 0, recharge: 0,
    lives: spec.difficulty === 'hard' ? 3 : spec.difficulty === 'relaxed' ? 6 : 4,
    score: 0, collected: 0, ended: false, won: false, reason: '',
  };

  function step(dt, held, pressed) {
    if (state.ended) return [];
    const cues = [];
    state.time += dt;
    state.pulse = Math.max(0, state.pulse - dt);
    state.recharge = Math.max(0, state.recharge - dt);
    if (pressed.has('b') && !state.recharge) {
      state.pulse = 2.3;
      state.recharge = 5.4;
      cues.push('pulse');
    }
    state.span = baseSpan + (state.pulse > 0 ? 25 : 0);
    const half = state.span / 2;
    const direction = Number(held.has('right')) - Number(held.has('left'));
    state.x = clamp(state.x + direction * (128 + spec.pace * 11) * dt, edges.left + half, edges.right - half);
    if (state.serving) {
      ball.x = state.x;
      ball.y = paddleY - radius - 1;
      if (!pressed.has('a')) return cues;
      state.serving = false;
      ball.vx = (direction || (state.lives % 2 ? -1 : 1)) * baseSpeed * 0.36;
      ball.vy = -baseSpeed * 0.93;
      cues.push('fire');
    }
    const oldX = ball.x;
    const oldY = ball.y;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (ball.x < edges.left + radius || ball.x > edges.right - radius) {
      ball.x = clamp(ball.x, edges.left + radius, edges.right - radius);
      ball.vx *= -1;
    }
    if (ball.y < edges.top + radius) {
      ball.y = edges.top + radius;
      ball.vy = Math.abs(ball.vy);
    }
    if (ball.vy > 0 && oldY + radius <= paddleY && ball.y + radius >= paddleY &&
      Math.abs(ball.x - state.x) <= half + radius) {
      const landing = clamp((ball.x - state.x) / half, -1, 1);
      const angle = (Math.abs(landing) < 0.12 ? (ball.vx < 0 ? -0.12 : 0.12) : landing) * 1.06;
      const speed = baseSpeed + Math.min(42, state.collected * 1.3);
      ball.x = clamp(ball.x, edges.left + radius, edges.right - radius);
      ball.y = paddleY - radius;
      ball.vx = Math.sin(angle) * speed;
      ball.vy = -Math.cos(angle) * speed;
      cues.push('impact');
    }
    const brick = bricks.find((item) => item.hp && overlaps(ball, item));
    if (brick) {
      reflectBox(ball, brick, oldX, oldY);
      brick.hp--;
      state.score += brick.hp ? 15 : 60;
      if (!brick.hp) state.collected++;
      cues.push(brick.hp ? 'impact' : 'cell');
      if (state.collected === bricks.length) {
        state.ended = state.won = true;
        state.score += 90 * state.lives;
        state.reason = 'Array cleared';
        cues.push('clear');
      }
    } else {
      const bumper = bumpers.find((item) => overlaps(ball, item));
      if (bumper) reflectBox(ball, bumper, oldX, oldY);
    }
    if (!state.ended && ball.y > height + radius) {
      state.lives--;
      if (state.lives === 0) {
        state.ended = true;
        state.reason = 'Signal depleted';
        cues.push('failed');
      } else {
        state.serving = true;
        ball.x = state.x;
        ball.y = paddleY - radius - 1;
        cues.push('impact');
      }
    }
    return cues;
  }

  function draw(ctx) {
    drawBackdrop(ctx, spec, background, state.time * 7, state.time);
    const lane = edges.right - edges.left;
    rect(ctx, '#232d27a0', edges.left, edges.top, lane, height - edges.top);
    rect(ctx, '#798175', edges.left - 1, edges.top - 1, lane + 2, 1);
    rect(ctx, '#798175', edges.left - 1, edges.top, 1, height - edges.top);
    rect(ctx, '#798175', edges.right, edges.top, 1, height - edges.top);
    for (const brick of bricks) {
      if (!brick.hp) continue;
      rect(ctx, '#1f2722', brick.x - 1, brick.y, brick.w + 2, brick.h + 1);
      rect(ctx, brick.color, brick.x, brick.y, brick.w, brick.h);
      rect(ctx, mix(brick.color, '#f8e5b8', 0.58), brick.x, brick.y, brick.w, 1);
      rect(ctx, '#6c624c', brick.x + 5, brick.y + 5, brick.w - 10, 1);
      if (brick.hp > 1) rect(ctx, '#ede1bb', brick.x + brick.w / 2 - 2, brick.y + 3, 4, 2);
    }
    for (const bumper of bumpers) {
      rect(ctx, '#394441', bumper.x, bumper.y, bumper.w, bumper.h);
      rect(ctx, '#9eab94', bumper.x + 1, bumper.y, bumper.w - 2, 1);
    }
    if (state.pulse) rect(ctx, '#c69b6d50', state.x - state.span / 2, paddleY - 3, state.span, 11);
    paddleArt(ctx, spec.hero, spec.heroColor, state.x, paddleY, state.span);
    rect(ctx, '#d9bd87', ball.x - 2, ball.y - 2, 5, 5);
    rect(ctx, '#fff0c0', ball.x - 1, ball.y - 1, 2, 2);
    if (state.serving) text(ctx, 'A TO SERVE', 160, 168, 8, '#e5c797', 'center');
    else text(ctx, state.recharge ? 'FIELD ' + Math.ceil(state.recharge) : 'FIELD READY', 160, 168, 7, '#d3b583', 'center');
  }

  return { state, step, draw, target: bricks.length };
}
