// One place for every number that shapes the match: pitch size, team colours,
// match length, player speed and ball feel. Nothing here reads the network or
// the clock outside the game; tune a value here and the whole game follows.

// Logical pitch the renderer scales to the window. The scoreboard lives above it.
export const VIEW_W = 960;
export const VIEW_H = 640;
export const SCOREBAR_H = 64;

// The playing field itself, inside the view.
export const FIELD = { x: 48, y: 96, w: 864, h: 480 };
export const GOAL_MOUTH = 132; // height of the opening in the goal line
export const GOAL_DEPTH = 26; // how far the net sticks out past the line

export const MATCH_SECONDS = 180; // a full match lasts three minutes
export const STEP = 1 / 60; // fixed simulation step

export const BALL_RADIUS = 9;
export const PLAYER_RADIUS = 15;
export const BALL_FRICTION = 0.62; // per-second damping on the ball
export const PLAYER_SPEED = 235; // px/s at full sprint
export const PLAYER_ACCEL = 1500; // px/s^2, how quickly a player gets going
export const KICK_POWER = 560; // pass speed
export const SHOT_POWER = 780; // shot speed
export const DRIBBLE_RANGE = 26; // ball sticks to a player inside this gap
export const GK_SAVE_SPEED = 950; // a keeper can smother even a hard shot; outfielders cannot

// Five-a-side: a keeper plus two defenders and two forwards per team.
// Home attacks right, away attacks left. Numbers are shirt numbers.
export const HOME = {
  name: 'EMBERFIELD',
  short: 'EMB',
  shirt: '#ff6b35',
  trim: '#ffd166',
  shorts: '#23232e',
  skin: ['#f2c89b', '#e8b07f', '#c98d5f', '#8a5a3b', '#f7d7a8'],
  attack: 1,
};

export const AWAY = {
  name: 'TIDE ROVERS',
  short: 'TID',
  shirt: '#14b8b0',
  trim: '#e8fff8',
  shorts: '#10233a',
  skin: ['#f2c89b', '#e8b07f', '#c98d5f', '#8a5a3b', '#f7d7a8'],
  attack: -1,
};

// Where each shirt lines up at kick-off, as fractions of the field.
// The keeper hugs his own line; defenders sit deep; forwards push up.
export const FORMATION = [
  { role: 'GK', x: 0.04, y: 0.5, num: 1 },
  { role: 'DF', x: 0.22, y: 0.26, num: 2 },
  { role: 'DF', x: 0.22, y: 0.74, num: 3 },
  { role: 'FW', x: 0.42, y: 0.32, num: 9 },
  { role: 'FW', x: 0.42, y: 0.68, num: 10 },
];

export const TEAM_NAMES = { home: HOME.name, away: AWAY.name };
