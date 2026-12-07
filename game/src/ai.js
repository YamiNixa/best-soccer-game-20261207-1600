// The brains of the other nine players — and of your teammates when you are
// not the one on the ball. Chasers hunt the ball, markers pick up the nearest
// danger, keepers guard their line, and a ball-carrier dribbles upfield and
// shoots when the goal is in range. A team that trails by two chases harder:
// it shoots from further out and presses higher, which is how comebacks start.

import { FIELD, GOAL_MOUTH, KICK_POWER, PLAYER_SPEED, SHOT_POWER } from './config.js';
import {
  bestPassTarget, goalCentre, kickBall, nearestToBall, shotTarget, steer,
} from './physics.js';

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

// Where a player should stand when his team does not have the ball: his
// formation spot, dragged toward the ball so the team stays compact.
function anchorSpot(p, ball) {
  const pull = 0.35;
  return {
    x: p.homeX + (ball.x - p.homeX) * pull * 0.55,
    y: p.homeY + (ball.y - p.homeY) * pull,
  };
}

// Keepers live on their line, shuffle with the ball, and rush out only when
// the ball is loose and close in front of them.
function keeperMove(match, p, dt) {
  const b = match.ball;
  const gx = p.team === 'home' ? FIELD.x + 26 : FIELD.x + FIELD.w - 26;
  const ballNear = Math.abs(b.x - gx) < 220 && !b.owner;
  const tx = ballNear ? clamp(b.x, FIELD.x + 10, FIELD.x + FIELD.w - 10) : gx;
  const ty = clamp(b.y, FIELD.y + FIELD.h / 2 - GOAL_MOUTH / 2, FIELD.y + FIELD.h / 2 + GOAL_MOUTH / 2);
  steer(p, tx, ty, dt, PLAYER_SPEED * (ballNear ? 1.05 : 0.85));
}

// A ball-carrier: dribble toward the goal he attacks, pass if a teammate is
// clearly better placed, shoot when the angle opens up.
function carrierMove(match, p, dt) {
  const b = match.ball;
  const target = goalCentre(p.team === 'home' ? 'home' : 'away');
  const goalDist = Math.hypot(target.x - b.x, target.y - b.y);
  const trailing = p.team === 'home'
    ? match.scoreAway - match.scoreHome
    : match.scoreHome - match.scoreAway;
  const shootRange = 270 + (trailing >= 2 ? 70 : 0) + (p.role === 'FW' ? 40 : 0);

  // A presser is breathing down his neck: get rid of it quickly.
  let nearestFoe = Infinity;
  for (const o of match.players) {
    if (o.team !== p.team) nearestFoe = Math.min(nearestFoe, Math.hypot(o.x - p.x, o.y - p.y));
  }
  if (nearestFoe < 46 && Math.random() < 0.35) {
    const mate = bestPassTarget(match, p);
    if (mate) {
      kickBall(match, p, mate.x, mate.y, KICK_POWER);
      match.passes += 1;
      return 'pass';
    }
  }

  if (goalDist < shootRange && p.kickCd <= 0) {
    const aim = shotTarget(p.team);
    kickBall(match, p, aim.x, aim.y, SHOT_POWER);
    if (p.team === 'home') match.shotsHome += 1; else match.shotsAway += 1;
    return 'shoot';
  }

  // A teammate is sprinting into space ahead: slip the ball through to him
  // instead of dribbling into the crowd.
  if (p.kickCd <= 0 && Math.random() < 0.12) {
    const mate = bestPassTarget(match, p);
    if (mate) {
      const fwd = (mate.x - p.x) * (p.team === 'home' ? 1 : -1);
      if (fwd > 120) {
        kickBall(match, p, mate.x + (p.team === 'home' ? 60 : -60), mate.y, KICK_POWER + 60);
        match.passes += 1;
        return 'pass';
      }
    }
  }

  // Otherwise dribble upfield, veering away from the nearest opponent.
  let tx = target.x, ty = target.y;
  for (const o of match.players) {
    if (o.team === p.team) continue;
    const d = Math.hypot(o.x - p.x, o.y - p.y);
    if (d < 90) { ty += (p.y < o.y ? -1 : 1) * (90 - d) * 0.9; }
  }
  steer(p, tx, clamp(ty, FIELD.y + 20, FIELD.y + FIELD.h - 20), dt, PLAYER_SPEED * 0.92);
  return null;
}

// Everyone else on the team without the ball: chase, mark, or hold shape.
function offBallMove(match, p, dt, controlled) {
  const b = match.ball;
  if (p.role === 'GK') { keeperMove(match, p, dt); return; }
  if (controlled === p) return; // the human drives this one; main.js handles it

  const chasing = nearestToBall(match, p.team);
  if (chasing === p && !b.owner) {
    steer(p, b.x, b.y, dt, PLAYER_SPEED * 0.98);
    return;
  }
  if (b.owner && b.owner.team !== p.team) {
    // Press the carrier with the closest man; the rest mark up.
    if (chasing === p) { steer(p, b.x, b.y, dt, PLAYER_SPEED * 0.98); return; }
    const foe = match.players
      .filter((o) => o.team !== p.team && o.role !== 'GK')
      .sort((a, c) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(c.x - p.x, c.y - p.y))[0];
    if (foe) { steer(p, foe.x, foe.y - 30, dt, PLAYER_SPEED * 0.9); return; }
  }
  // Our ball: spread out to offer a pass. Their ball: fall back to shape.
  const spot = anchorSpot(p, b);
  if (b.owner && b.owner.team === p.team) {
    const dir = p.team === 'home' ? 1 : -1;
    steer(p, clamp(spot.x + dir * 70, FIELD.x + 30, FIELD.x + FIELD.w - 30), spot.y, dt, PLAYER_SPEED * 0.85);
  } else {
    steer(p, spot.x, spot.y, dt, PLAYER_SPEED * 0.85);
  }
}

// Run one tick of AI for every player except the human-controlled one.
// Returns 'pass' | 'shoot' | null when an AI carrier did something notable.
export function stepAI(match, controlled, dt) {
  let notable = null;
  for (const p of match.players) {
    if (p === controlled) continue;
    if (match.ball.owner === p) {
      const r = carrierMove(match, p, dt);
      if (r) notable = r;
    } else {
      offBallMove(match, p, dt, controlled);
    }
  }
  return notable;
}
