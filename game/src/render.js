// Everything the eye sees, drawn on one canvas: the striped pitch with its
// lines and nets, the two teams in their colours, the ball with its shadow,
// and the scoreboard bar with names, score and clock. Overlays for the title
// screen, the goal flash and the full-time result sit on top. The renderer
// only reads state — it never changes it.

import {
  BALL_RADIUS, FIELD, GOAL_DEPTH, GOAL_MOUTH, HOME, AWAY, PLAYER_RADIUS,
  VIEW_H, VIEW_W,
} from './config.js';

function fmtClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function pitchBase(ctx) {
  // Alternating mowing stripes.
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f9e4f' : '#2a8f47';
    ctx.fillRect(FIELD.x + (i * FIELD.w) / 12, FIELD.y, FIELD.w / 12, FIELD.h);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.strokeRect(FIELD.x, FIELD.y, FIELD.w, FIELD.h);
  // Halfway line and centre circle.
  ctx.beginPath();
  ctx.moveTo(FIELD.x + FIELD.w / 2, FIELD.y);
  ctx.lineTo(FIELD.x + FIELD.w / 2, FIELD.y + FIELD.h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(FIELD.x + FIELD.w / 2, FIELD.y + FIELD.h / 2, 70, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(FIELD.x + FIELD.w / 2, FIELD.y + FIELD.h / 2, 5, 0, Math.PI * 2);
  ctx.fill();
  // Penalty boxes.
  ctx.strokeRect(FIELD.x, FIELD.y + FIELD.h / 2 - 110, 110, 220);
  ctx.strokeRect(FIELD.x + FIELD.w - 110, FIELD.y + FIELD.h / 2 - 110, 110, 220);
  ctx.strokeRect(FIELD.x, FIELD.y + FIELD.h / 2 - 60, 48, 120);
  ctx.strokeRect(FIELD.x + FIELD.w - 48, FIELD.y + FIELD.h / 2 - 60, 48, 120);
  // Penalty spots.
  ctx.beginPath();
  ctx.arc(FIELD.x + 78, FIELD.y + FIELD.h / 2, 4, 0, Math.PI * 2);
  ctx.arc(FIELD.x + FIELD.w - 78, FIELD.y + FIELD.h / 2, 4, 0, Math.PI * 2);
  ctx.fill();
}

function drawGoal(ctx, left) {
  const top = FIELD.y + FIELD.h / 2 - GOAL_MOUTH / 2;
  const gx = left ? FIELD.x : FIELD.x + FIELD.w;
  const nx = left ? gx - GOAL_DEPTH : gx;
  // Net.
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(Math.min(gx, nx), top, GOAL_DEPTH, GOAL_MOUTH);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = top + (i * GOAL_MOUTH) / 4;
    ctx.beginPath(); ctx.moveTo(Math.min(gx, nx), y); ctx.lineTo(Math.max(gx, nx), y); ctx.stroke();
  }
  for (let i = 1; i < 4; i++) {
    const x = Math.min(gx, nx) + (i * GOAL_DEPTH) / 4;
    ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + GOAL_MOUTH); ctx.stroke();
  }
  // Posts and crossbar.
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(gx, top); ctx.lineTo(gx, top + GOAL_MOUTH);
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(gx, top, 5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(gx, top + GOAL_MOUTH, 5, 0, Math.PI * 2); ctx.fill();
}

function drawPlayer(ctx, p, controlled) {
  const team = p.team === 'home' ? HOME : AWAY;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(p.x + 3, p.y + 5, PLAYER_RADIUS, PLAYER_RADIUS * 0.45, 0, 0, Math.PI * 2); ctx.fill();
  // Shirt.
  ctx.fillStyle = team.shirt;
  ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_RADIUS, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = team.trim;
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_RADIUS - 1, 0, Math.PI * 2); ctx.stroke();
  // Head dot in the middle, shirt number below it.
  ctx.fillStyle = team.skin[p.index % team.skin.length];
  ctx.beginPath(); ctx.arc(p.x, p.y - 2, 5.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.num), p.x, p.y + 8);
  // The controlled player gets a bright ring and a small arrow.
  if (controlled) {
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(p.x, p.y, PLAYER_RADIUS + 6, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - PLAYER_RADIUS - 14);
    ctx.lineTo(p.x - 6, p.y - PLAYER_RADIUS - 5);
    ctx.lineTo(p.x + 6, p.y - PLAYER_RADIUS - 5);
    ctx.closePath(); ctx.fill();
  }
}

function drawBall(ctx, ball) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(ball.x + 3, ball.y + 5, BALL_RADIUS, BALL_RADIUS * 0.45, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f8f8f2';
  ctx.beginPath(); ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(ball.x, ball.y, BALL_RADIUS - 0.5, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#222';
  ctx.beginPath(); ctx.arc(ball.x, ball.y, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(ball.x - 5, ball.y - 4, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(ball.x + 5, ball.y - 4, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(ball.x - 5, ball.y + 4, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(ball.x + 5, ball.y + 4, 1.6, 0, Math.PI * 2); ctx.fill();
}

function drawScoreboard(ctx, match) {
  ctx.fillStyle = '#0d2b18';
  ctx.fillRect(0, 0, VIEW_W, 64);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(0, 64, VIEW_W, 3);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  // Home side.
  ctx.fillStyle = HOME.shirt;
  ctx.fillRect(24, 14, 26, 26);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(HOME.name, 60, 28);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = '#cfe8d4';
  ctx.fillText('You — orange', 60, 50);
  // Away side, right-aligned.
  ctx.fillStyle = AWAY.shirt;
  ctx.fillRect(VIEW_W - 50, 14, 26, 26);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(AWAY.name, VIEW_W - 60, 28);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = '#cfe8d4';
  ctx.fillText('CPU — teal', VIEW_W - 60, 50);
  // Score and clock in the middle.
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${match.scoreHome}  —  ${match.scoreAway}`, VIEW_W / 2, 26);
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillStyle = match.clock <= 30 && match.phase === 'play' ? '#ff6b6b' : '#ffd166';
  ctx.fillText(`⏱ ${fmtClock(match.clock)}`, VIEW_W / 2, 52);
  // Momentum note under the clock line: who has the wind behind them.
  if (match.momentum !== 0 && match.phase === 'play') {
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#9be7a8';
    ctx.fillText(match.momentum > 0 ? 'Emberfield have the momentum' : 'Tide Rovers have the momentum', VIEW_W / 2, 76);
  }
}

function banner(ctx, big, small) {
  ctx.fillStyle = 'rgba(6,20,11,0.72)';
  ctx.fillRect(0, VIEW_H / 2 - 74, VIEW_W, 148);
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 52px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(big, VIEW_W / 2, VIEW_H / 2 - 22);
  ctx.fillStyle = '#fff';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(small, VIEW_W / 2, VIEW_H / 2 + 34);
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;

  function draw(match, controlled, screen) {
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = '#0b1f14';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    drawScoreboard(ctx, match);
    pitchBase(ctx);
    drawGoal(ctx, true);
    drawGoal(ctx, false);
    // Away players first, then home, then the ball on top.
    for (const p of match.players) if (p.team === 'away') drawPlayer(ctx, p, false);
    for (const p of match.players) if (p.team === 'home') drawPlayer(ctx, p, controlled === p);
    drawBall(ctx, match.ball);

    if (screen === 'title') {
      banner(ctx, 'EMBERFIELD vs TIDE ROVERS', 'Five-a-side arcade soccer — press ENTER to kick off');
      ctx.fillStyle = '#d7ffe0';
      ctx.font = '17px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('WASD / arrows to move  •  SPACE to pass  •  X to shoot  •  Click a teammate to switch', VIEW_W / 2, VIEW_H / 2 + 108);
      ctx.fillText('Three-minute match. Most goals wins. R restarts, M mutes.', VIEW_W / 2, VIEW_H / 2 + 134);
    } else if (match.phase === 'goal') {
      const scorer = match.goalScorer === 'home' ? HOME.name : AWAY.name;
      banner(ctx, 'GOAL!', `${scorer} score — ${match.scoreHome} : ${match.scoreAway}`);
    } else if (match.phase === 'fulltime') {
      const result = match.scoreHome > match.scoreAway
        ? 'EMBERFIELD WIN!'
        : match.scoreHome < match.scoreAway ? 'TIDE ROVERS WIN' : 'IT’S A DRAW';
      banner(ctx, 'FULL TIME', `${result} — ${match.scoreHome} : ${match.scoreAway}. Press R to play again.`);
    } else if (screen === 'paused') {
      banner(ctx, 'PAUSED', 'Press P or Enter to carry on');
    }
  }

  return { draw, fmtClock };
}
