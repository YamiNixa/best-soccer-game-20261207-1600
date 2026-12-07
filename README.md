# Emberfield FC vs Tide Rovers

A five-a-side arcade soccer match you can finish in three minutes. Top-down
2D, plain static files — open `game/index.html` in a desktop browser and play.

You are Emberfield FC (orange), against the Tide Rovers (teal), driven by an
AI that chases, marks, passes and shoots — and chases harder when it trails.
First to the most goals when the three-minute clock runs out wins.

## Controls

- **WASD / arrow keys** — move the controlled player (ringed in gold)
- **Space** — pass to the best-placed teammate
- **X / Shift** — shoot at goal
- **Click a teammate** — switch control to them (or press **C** to cycle)
- **Enter** — kick off · **P** — pause · **R** — play again after full time
- **M** — mute

The controlled player switches automatically to whoever has the ball, or to
the nearest Emberfield player to it. After every goal there is a kick-off;
at full time the result screen shows the score and lets you restart.

## How it is built

- `game/src/config.js` — pitch, teams, match length and tuning numbers
- `game/src/physics.js` — match state, ball and player movement, goals
- `game/src/ai.js` — teammates and opponents: chase, mark, pass, shoot
- `game/src/render.js` — pitch, goals, players, scoreboard and clock
- `game/src/input.js` — keyboard and mouse
- `game/src/audio.js` — synthesized WebAudio whistle, kicks and crowd
- `game/src/main.js` — the loop, screens and screenshot staging
- `main.ts` — copies `game/` and `screenshots/` to the output directory and
  writes `dossier.json` with the vendored make.fun library

No build step, no network requests, no audio files. Sounds are synthesized
in the browser. `?demo=1` runs an autopilot; `?shot=start|play|goal|end`
stages a scene for a screenshot.
