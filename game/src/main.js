// Boot and the one loop. The match runs in fixed 1/60 s steps: the human
// drives one Emberfield player (auto-switching to whoever has the ball or is
// closest to it), the AI drives the other nine, and the physics step moves
// the world. Screens: title, play, paused, full time.
//
// ?shot=start|play|goal|end stages that scene for a screenshot and sets
// window.__shotReady once painted. ?clock=N starts the match with N seconds
// left (handy for watching a match end). ?mute=1 starts silent.

import { FIELD, KICK_POWER, MATCH_SECONDS, SHOT_POWER, STEP } from './config.js';
import { createMatch, startMatch, stepMatch, kickBall, bestPassTarget, shotTarget, nearestToBall, drivePlayer, EVENT_GOAL_HOME, EVENT_GOAL_AWAY, EVENT_FULL_TIME } from './physics.js';
import { stepAI } from './ai.js';
import { createRenderer } from './render.js';
import { createInput, ACTION_PASS, ACTION_SHOOT, ACTION_CONFIRM, ACTION_RESTART, ACTION_SWITCH, ACTION_MUTE, ACTION_PAUSE } from './input.js';
import { createSound } from './audio.js';

const MAX_FRAME = 0.25;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const clockParam = Number.parseInt(params.get('clock') ?? '', 10);
// ?demo=1 plays itself: an attract-mode autopilot that chases the ball and
// shoots when the goal opens up. It exists so a headless run can prove the
// match plays end to end — move, pass, shoot, score, full time.
const demo = params.get('demo') === '1';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const debug = document.getElementById('debug');
const match = createMatch();
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const sound = createSound();
if (params.get('mute') === '1') sound.setMuted(true);

let screen = 'title'; // title | play | paused
let controlled = match.players[3]; // a forward to start with
let manualControl = null;
let accumulator = 0;
let last = performance.now();
const errors = [];

window.addEventListener('error', (e) => { errors.push(String(e.message || e.error)); });

function announce(message) { status.textContent = message; }

// Who the human drives right now: the ball-carrier if he is ours, otherwise
// the nearest outfield Emberfield player to the ball — unless a click picked
// someone, in which case that pick holds until possession changes.
function pickControlled() {
  const b = match.ball;
  if (b.owner && b.owner.team === 'home') return b.owner;
  if (manualControl && match.ball.lastTouch === 'home') return manualControl;
  return nearestToBall(match, 'home') || match.players[3];
}

function writeDebug() {
  const state = {
    phase: match.phase, screen,
    score: `${match.scoreHome}-${match.scoreAway}`,
    clock: Math.round(match.clock),
    ball: { x: Math.round(match.ball.x), y: Math.round(match.ball.y), owner: match.ball.owner ? `${match.ball.owner.team}#${match.ball.owner.num}` : null },
    controlled: controlled ? `${controlled.team}#${controlled.num}` : null,
    shots: `${match.shotsHome}-${match.shotsAway}`, passes: match.passes,
    errors,
  };
  debug.textContent = JSON.stringify(state);
  window.__ember = state;
  window.__emberReady = true;
}

function kickOff() {
  startMatch(match);
  if (Number.isInteger(clockParam) && clockParam > 0) match.clock = Math.min(clockParam, MATCH_SECONDS);
  screen = 'play';
  controlled = pickControlled();
  sound.unlock();
  sound.whistle(true);
  announce('Kick-off! Emberfield versus Tide Rovers.');
}

function fullTime() {
  screen = 'play'; // the renderer reads match.phase for the result banner
  sound.whistle(true);
  const result = match.scoreHome > match.scoreAway ? 'Emberfield win'
    : match.scoreHome < match.scoreAway ? 'Tide Rovers win' : 'a draw';
  announce(`Full time. ${match.scoreHome} ${match.scoreAway}. ${result}. Press R to play again.`);
}

function handleActions() {
  const actions = input.takeActions();
  if (actions & ACTION_MUTE) {
    sound.setMuted(!sound.isMuted());
    announce(sound.isMuted() ? 'Sound off.' : 'Sound on.');
  }
  if (actions & ACTION_PAUSE) {
    if (screen === 'play' && match.phase === 'play') { screen = 'paused'; announce('Paused.'); }
    else if (screen === 'paused') { screen = 'play'; announce('Playing.'); }
  }
  if (actions & ACTION_CONFIRM) {
    sound.unlock();
    if (screen === 'title') kickOff();
    else if (screen === 'paused') { screen = 'play'; announce('Playing.'); }
    else if (match.phase === 'fulltime') kickOff();
  }
  if (actions & ACTION_RESTART && match.phase === 'fulltime') kickOff();
  if (actions & ACTION_SWITCH && match.phase === 'play') {
    const mates = match.players.filter((p) => p.team === 'home' && p.role !== 'GK');
    const i = mates.indexOf(controlled);
    manualControl = mates[(i + 1) % mates.length];
    controlled = manualControl;
  }
  if (actions & ACTION_PASS && match.phase === 'play' && match.ball.owner === controlled) {
    const mate = bestPassTarget(match, controlled);
    if (mate) {
      kickBall(match, controlled, mate.x, mate.y, KICK_POWER);
      match.passes += 1;
      sound.pass();
    }
  }
  if (actions & ACTION_SHOOT && match.phase === 'play' && match.ball.owner === controlled) {
    const aim = shotTarget('home');
    kickBall(match, controlled, aim.x, aim.y, SHOT_POWER);
    match.shotsHome += 1;
    sound.kick(1);
  }
  // A click on a teammate switches control to them.
  const click = input.takeClick();
  if (click && match.phase === 'play') {
    sound.unlock();
    let best = null, bestD = 60;
    for (const p of match.players) {
      if (p.team !== 'home') continue;
      const d = Math.hypot(p.x - click.x, p.y - click.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best) { manualControl = best; controlled = best; sound.click(); }
  }
}

function step() {
  if (match.phase === 'fulltime') return;
  let dir = input.direction();
  if (demo && match.phase === 'play') {
    // Autopilot: run at the ball, and shoot when the goal is in range.
    const b = match.ball;
    controlled = pickControlled();
    dir = { x: b.x - controlled.x, y: b.y - controlled.y };
    const len = Math.hypot(dir.x, dir.y) || 1;
    dir = { x: dir.x / len, y: dir.y / len };
    if (match.ball.owner === controlled) {
      const gx = FIELD.x + FIELD.w;
      if (Math.hypot(gx - b.x, (FIELD.y + FIELD.h / 2) - b.y) < 330) {
        const aim = shotTarget('home');
        kickBall(match, controlled, aim.x, aim.y, SHOT_POWER);
        match.shotsHome += 1;
        sound.kick(1);
      } else if (Math.random() < 0.02) {
        const mate = bestPassTarget(match, controlled);
        if (mate) { kickBall(match, controlled, mate.x, mate.y, KICK_POWER); match.passes += 1; }
      }
    }
  }
  if (match.phase === 'play') {
    controlled = pickControlled();
    if (controlled) drivePlayer(controlled, dir.x, dir.y, STEP);
  }
  const notable = stepAI(match, match.phase === 'play' ? controlled : null, STEP);
  if (notable === 'shoot') sound.kick(0.9);
  else if (notable === 'pass') sound.pass();
  const events = stepMatch(match, STEP);
  if (events & EVENT_GOAL_HOME) { sound.cheer(); announce(`Goal! Emberfield score. ${match.scoreHome} ${match.scoreAway}.`); }
  if (events & EVENT_GOAL_AWAY) { sound.groan(); announce(`Goal for Tide Rovers. ${match.scoreHome} ${match.scoreAway}.`); }
  if (events & EVENT_FULL_TIME) fullTime();
}

function frame(now) {
  requestAnimationFrame(frame);
  accumulator += Math.min((now - last) / 1000, MAX_FRAME);
  last = now;
  handleActions();
  if (screen !== 'paused') {
    while (accumulator >= STEP && screen !== 'paused') {
      step();
      accumulator -= STEP;
      if (match.phase === 'fulltime') { accumulator = 0; break; }
    }
  } else {
    accumulator = 0;
  }
  renderer.draw(match, match.phase === 'play' ? controlled : null, screen === 'paused' ? 'paused' : screen);
  writeDebug();
}

// ---- screenshot staging: paint one frozen scene instead of running ----

function stageShot(name) {
  if (name === 'start') {
    startMatch(match);
    match.clock = MATCH_SECONDS;
  } else if (name === 'play') {
    startMatch(match);
    match.clock = 107; // 1:47 left, mid-match
    match.scoreHome = 1; match.scoreAway = 1;
    // Ball at the feet of an Emberfield forward, midfield, both teams spread.
    const fwd = match.players[3];
    fwd.x = FIELD.x + FIELD.w * 0.58; fwd.y = FIELD.y + FIELD.h * 0.42;
    match.ball.x = fwd.x + 20; match.ball.y = fwd.y + 6;
    match.ball.owner = fwd;
    match.players[8].x = FIELD.x + FIELD.w * 0.66; match.players[8].y = FIELD.y + FIELD.h * 0.5;
    match.players[4].x = FIELD.x + FIELD.w * 0.5; match.players[4].y = FIELD.y + FIELD.h * 0.62;
    controlled = fwd;
    screen = 'play';
  } else if (name === 'goal') {
    startMatch(match);
    match.clock = 143;
    match.scoreHome = 1; match.scoreAway = 0;
    match.phase = 'goal'; match.phaseT = 0.6; match.goalScorer = 'home';
    match.ball.x = FIELD.x + FIELD.w + 14; match.ball.y = FIELD.y + FIELD.h / 2;
    controlled = null;
    screen = 'play';
  } else if (name === 'end') {
    startMatch(match);
    match.clock = 0;
    match.scoreHome = 2; match.scoreAway = 1;
    match.phase = 'fulltime'; match.phaseT = 0;
    match.ball.x = FIELD.x + FIELD.w / 2; match.ball.y = FIELD.y + FIELD.h / 2;
    controlled = null;
    screen = 'play';
  }
  let painted = 0;
  function paint() {
    renderer.draw(match, controlled, screen);
    writeDebug();
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'play' && match.phase === 'play') {
    screen = 'paused';
    announce('Paused.');
  }
});

if (shot) stageShot(shot);
else {
  announce('Emberfield versus Tide Rovers. Press Enter to kick off.');
  if (demo) kickOff();
  requestAnimationFrame(frame);
}
