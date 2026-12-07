// The match state and the physics that move it: players run, the ball rolls
// and bounces off the touchlines, goals are scored through the mouths, and a
// kick-off resets the teams after every goal. No rendering or input here —
// main.js calls step() once per fixed tick and reads the events it returns.

import {
  BALL_FRICTION, BALL_RADIUS, DRIBBLE_RANGE, FIELD, FORMATION, GOAL_DEPTH,
  GOAL_MOUTH, HOME, AWAY, KICK_POWER, MATCH_SECONDS, PLAYER_ACCEL,
  PLAYER_RADIUS, PLAYER_SPEED, SHOT_POWER, STEP, GK_SAVE_SPEED,
} from './config.js';

export const EVENT_NONE = 0;
export const EVENT_GOAL_HOME = 1;
export const EVENT_GOAL_AWAY = 2;
export const EVENT_FULL_TIME = 4;
export const EVENT_KICK = 8;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }

function makePlayer(team, slot, index) {
  const fx = team.attack === 1 ? slot.x : 1 - slot.x;
  return {
    team, role: slot.role, num: slot.num, index,
    x: FIELD.x + fx * FIELD.w,
    y: FIELD.y + slot.y * FIELD.h,
    vx: 0, vy: 0,
    homeX: FIELD.x + fx * FIELD.w,
    homeY: FIELD.y + slot.y * FIELD.h,
    tackleCd: 0, kickCd: 0, speedMul: 1,
  };
}

export function createMatch() {
  const players = [];
  for (let i = 0; i < FORMATION.length; i++) players.push(makePlayer('home', FORMATION[i], i));
  for (let i = 0; i < FORMATION.length; i++) players.push(makePlayer('away', FORMATION[i], i));
  const match = {
    players,
    ball: { x: FIELD.x + FIELD.w / 2, y: FIELD.y + FIELD.h / 2, vx: 0, vy: 0, owner: null, lastTouch: 'home' },
    scoreHome: 0,
    scoreAway: 0,
    clock: MATCH_SECONDS,
    phase: 'title', // title | play | goal | fulltime
    phaseT: 0,
    goalScorer: null,
    momentum: 0, // +1 home on a roll, -1 away on a roll; fades with time
    shotsHome: 0,
    shotsAway: 0,
    passes: 0,
  };
  return match;
}

function resetPositions(match, kickoffTeam) {
  for (const p of match.players) {
    p.x = p.homeX; p.y = p.homeY; p.vx = 0; p.vy = 0;
  }
  // The conceding team kicks off: their forwards start beside the ball.
  const kickers = match.players.filter((p) => p.team === kickoffTeam && p.role === 'FW');
  if (kickers[0]) { kickers[0].x = FIELD.x + FIELD.w / 2 - 18; kickers[0].y = FIELD.y + FIELD.h / 2; }
  if (kickers[1]) { kickers[1].x = FIELD.x + FIELD.w / 2 + 18; kickers[1].y = FIELD.y + FIELD.h / 2 + 8; }
  match.ball.x = FIELD.x + FIELD.w / 2;
  match.ball.y = FIELD.y + FIELD.h / 2;
  match.ball.vx = 0; match.ball.vy = 0; match.ball.owner = null;
}

export function startMatch(match) {
  match.scoreHome = 0; match.scoreAway = 0;
  match.clock = MATCH_SECONDS; match.momentum = 0;
  match.shotsHome = 0; match.shotsAway = 0; match.passes = 0;
  resetPositions(match, 'home');
  match.phase = 'play';
  match.phaseT = 0;
}

export function goalLineY() {
  return { top: FIELD.y + FIELD.h / 2 - GOAL_MOUTH / 2, bottom: FIELD.y + FIELD.h / 2 + GOAL_MOUTH / 2 };
}

// Move one player toward a target point at up to top speed.
export function steer(p, tx, ty, dt, top = PLAYER_SPEED) {
  const dx = tx - p.x, dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) { p.vx *= 0.8; p.vy *= 0.8; return; }
  const want = Math.min(top * p.speedMul, d * 6);
  p.vx += (dx / d) * PLAYER_ACCEL * dt;
  p.vy += (dy / d) * PLAYER_ACCEL * dt;
  const sp = Math.hypot(p.vx, p.vy);
  if (sp > want) { p.vx = (p.vx / sp) * want; p.vy = (p.vy / sp) * want; }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.x = clamp(p.x, FIELD.x - GOAL_DEPTH, FIELD.x + FIELD.w + GOAL_DEPTH);
  p.y = clamp(p.y, FIELD.y, FIELD.y + FIELD.h);
}

// The controlled player runs straight from the input vector.
export function drivePlayer(p, ix, iy, dt) {
  const len = Math.hypot(ix, iy);
  if (len < 0.05) {
    p.vx *= Math.pow(0.0001, dt); p.vy *= Math.pow(0.0001, dt);
    p.x += p.vx * dt; p.y += p.vy * dt;
    return;
  }
  const nx = ix / Math.max(1, len), ny = iy / Math.max(1, len);
  p.vx += nx * PLAYER_ACCEL * dt;
  p.vy += ny * PLAYER_ACCEL * dt;
  const sp = Math.hypot(p.vx, p.vy);
  const top = PLAYER_SPEED * p.speedMul;
  if (sp > top) { p.vx = (p.vx / sp) * top; p.vy = (p.vy / sp) * top; }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.x = clamp(p.x, FIELD.x - GOAL_DEPTH, FIELD.x + FIELD.w + GOAL_DEPTH);
  p.y = clamp(p.y, FIELD.y, FIELD.y + FIELD.h);
}

export function nearestToBall(match, team) {
  let best = null, bestD = Infinity;
  for (const p of match.players) {
    if (p.team !== team || p.role === 'GK') continue;
    const d = dist(p.x, p.y, match.ball.x, match.ball.y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

// A player close enough to a slow ball takes control of it. Keepers can
// smother even a hard shot; everyone else can only trap a tame ball.
function claimBall(match, p) {
  const b = match.ball;
  if (dist(p.x, p.y, b.x, b.y) < PLAYER_RADIUS + BALL_RADIUS + 4) {
    const ballSpeed = Math.hypot(b.vx, b.vy);
    const limit = p.role === 'GK' ? GK_SAVE_SPEED : 420;
    if (ballSpeed < limit) {
      b.owner = p;
      b.lastTouch = p.team;
      return true;
    }
  }
  return false;
}

// Kick the ball from `p` toward a point, with the given power.
export function kickBall(match, p, tx, ty, power) {
  const b = match.ball;
  const dx = tx - b.x, dy = ty - b.y;
  const d = Math.hypot(dx, dy) || 1;
  b.vx = (dx / d) * power;
  b.vy = (dy / d) * power;
  b.owner = null;
  b.lastTouch = p.team;
  p.kickCd = 0.35;
  return EVENT_KICK;
}

// Find the best pass target: the teammate furthest upfield who is open.
export function bestPassTarget(match, p) {
  const mates = match.players.filter((q) => q.team === p.team && q !== p && q.role !== 'GK');
  let best = null, bestScore = -Infinity;
  for (const m of mates) {
    const fwd = (m.x - p.x) * (p.team === 'home' ? 1 : -1);
    let danger = 0;
    for (const o of match.players) {
      if (o.team !== p.team) danger += Math.max(0, 120 - dist(o.x, o.y, m.x, m.y));
    }
    const score = fwd * 1.4 - danger + Math.random() * 30;
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}

// Step the world one fixed tick. Returns an event bitmask.
export function stepMatch(match, dt) {
  let events = EVENT_NONE;
  const b = match.ball;

  if (match.phase === 'goal') {
    match.phaseT += dt;
    // Let the celebration breathe, then kick off again.
    if (match.phaseT > 2.6) {
      resetPositions(match, match.goalScorer === 'home' ? 'away' : 'home');
      match.phase = 'play';
      match.phaseT = 0;
    }
    return events;
  }
  if (match.phase !== 'play') return events;

  match.clock -= dt;
  if (match.clock <= 0) {
    match.clock = 0;
    match.phase = 'fulltime';
    match.phaseT = 0;
    return EVENT_FULL_TIME;
  }
  // Momentum fades; a team two goals down chases harder (their AI shoots sooner).
  match.momentum *= Math.pow(0.995, dt * 60);
  for (const p of match.players) {
    p.tackleCd = Math.max(0, p.tackleCd - dt);
    p.kickCd = Math.max(0, p.kickCd - dt);
    const trailing = p.team === 'home'
      ? match.scoreAway - match.scoreHome
      : match.scoreHome - match.scoreAway;
    p.speedMul = trailing >= 2 ? 1.07 : 1;
  }

  // Ball: owner dribbles it, otherwise it rolls with friction.
  if (b.owner) {
    const o = b.owner;
    const ox = o.vx, oy = o.vy;
    const sp = Math.hypot(ox, oy) || 1;
    b.x = o.x + (ox / sp) * DRIBBLE_RANGE + (sp < 8 ? 18 * (o.team === 'home' ? 1 : -1) : 0);
    b.y = o.y + (oy / sp) * DRIBBLE_RANGE;
    b.vx = ox; b.vy = oy;
  } else {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const damp = Math.pow(1 - BALL_FRICTION, dt);
    b.vx *= damp; b.vy *= damp;
    if (Math.hypot(b.vx, b.vy) < 6) { b.vx = 0; b.vy = 0; }
  }

  // Touchlines: the ball bounces off the top and bottom, and off the goal
  // line everywhere except inside the mouth — there it is a goal.
  const { top, bottom } = goalLineY();
  if (b.y < FIELD.y + BALL_RADIUS) { b.y = FIELD.y + BALL_RADIUS; b.vy = Math.abs(b.vy) * 0.7; }
  if (b.y > FIELD.y + FIELD.h - BALL_RADIUS) { b.y = FIELD.y + FIELD.h - BALL_RADIUS; b.vy = -Math.abs(b.vy) * 0.7; }
  if (b.x < FIELD.x + BALL_RADIUS) {
    if (b.y > top && b.y < bottom) {
      match.scoreAway += 1;
      match.goalScorer = 'away';
      match.phase = 'goal'; match.phaseT = 0;
      match.momentum = -1;
      return EVENT_GOAL_AWAY;
    }
    b.x = FIELD.x + BALL_RADIUS; b.vx = Math.abs(b.vx) * 0.7;
  }
  if (b.x > FIELD.x + FIELD.w - BALL_RADIUS) {
    if (b.y > top && b.y < bottom) {
      match.scoreHome += 1;
      match.goalScorer = 'home';
      match.phase = 'goal'; match.phaseT = 0;
      match.momentum = 1;
      return EVENT_GOAL_HOME;
    }
    b.x = FIELD.x + FIELD.w - BALL_RADIUS; b.vx = -Math.abs(b.vx) * 0.7;
  }

  // Anyone can claim a loose ball; a tackle can also win it off an owner.
  for (const p of match.players) {
    if (p.kickCd > 0) continue;
    if (!b.owner) claimBall(match, p);
    else if (b.owner.team !== p.team && p.tackleCd <= 0) {
      if (dist(p.x, p.y, b.x, b.y) < PLAYER_RADIUS + BALL_RADIUS + 2) {
        // A clean tackle wins the ball but leaves the tackler briefly planted.
        b.owner = p;
        b.lastTouch = p.team;
        p.tackleCd = 0.9;
        events |= EVENT_KICK;
      }
    }
  }

  return events;
}

// Aim point for a shot: pick a corner of the goal the team attacks.
export function shotTarget(team) {
  const gx = team === 'home' ? FIELD.x + FIELD.w + 30 : FIELD.x - 30;
  const { top, bottom } = goalLineY();
  const corner = Math.random() < 0.5 ? top + 16 : bottom - 16;
  return { x: gx, y: corner + (Math.random() * 20 - 10) };
}

export function goalCentre(team) {
  const gx = team === 'home' ? FIELD.x + FIELD.w : FIELD.x;
  return { x: gx, y: FIELD.y + FIELD.h / 2 };
}

export { STEP };
