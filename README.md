# Dune Dash

**Status: v1.0 (December 2026).** Playable on desktop and phones, installable, plays offline.

An endless runner under a giant moon. You are Ember, a little fennec fox with a glowing scarf, sprinting across night dunes. Jump the cacti, spike beds, boulders and tumbleweeds, duck the glowing bats, and keep going as the dunes get faster. The sky cycles from dusk through deep night and dawn to a golden day as you go.

**Play:** https://zach-shirley.github.io/dune-dash/ · also in the [Foundry Arcade](https://foundry-arcade.vercel.app)

![Dune Dash](docs/screenshot.png)

## How to play

- **Jump**: Space, ↑, W, or tap. Hold for a high jump, release early for a short hop. A jump pressed a hair before landing still counts.
- **Duck**: ↓ or S, or hold the lower edge of the screen on touch. Ducking in the air makes you fall faster.
- **Ruins**: now and then the path splits, with a signpost to show what each way holds. Hold jump to land on the **high road**: gems, spikes to jump, and a **feather** at the end. Stay on the **low road** and duck the bats: a shield every other time, gems the rest. You can change your mind part way.
- A **feather** is one extra jump in mid-air. You can carry three.
- Speed ramps up with distance and levels off at about 2.7 times the start speed. Your best score is saved.
- Esc or P pauses. The game also pauses if you switch tabs.

## Run it locally

```
npm install
npm run dev        # http://127.0.0.1:5421
npm test
npm run build      # base "/"
BASE_PATH=/play/dune-dash/ npm run build   # or: npx vite build --base=/play/dune-dash/
```

On Git Bash for Windows, set `MSYS_NO_PATHCONV=1` before passing `BASE_PATH`, or the shell rewrites `/play/...` into a Windows path.

## How it works

Vite and TypeScript with no runtime dependencies. `src/game.ts` is a pure fixed-step simulation (gravity, variable jump, ducking, speed curve, seeded obstacle spawning, collisions). `src/main.ts` draws everything on one canvas: the moon, parallax dunes, stars, obstacles, and Ember herself, all drawn in code. Music and effects are synthesised with Web Audio (`src/audio.ts`); the music speeds up slightly with the run. `build/pwa-plugin.ts` writes a service worker that precaches every built file relative to its own scope, so the same build works at `/` or under a sub-path.

## Verification

- `npm test`: physics tests (jump height, short hop, speed curve, collisions, ducking under a bat, determinism) and fairness tests: a timing bot plays six seeds for 90 simulated seconds each and must never die, and gaps between obstacles must always leave room to land. In the ruins, scripted runners take the high road and the low road on 25 courses each without a scratch, and dropping through any gap never lands on an obstacle.
- Headless Chromium (Playwright) `scripts/smoke.mjs`: starting a run, a keyboard jump, an autoplay run that reaches high speed, death and the game-over screen, restart, pause, 375×667 and 812×375 layouts with no sideways scroll, and an offline reload. No console errors.
- A separate AI agent play-tested the live site in a browser.
- Not tested: real iOS and Android devices, and how the music sounds on phone speakers.

## Known limitations

- Timing was tuned by simulation, not by human play data, so the speed curve may feel too easy or too hard.
- The best score is stored per device (localStorage). There's no online leaderboard.

All rights reserved; source is public to read.

## New in this version

Gems (+10 each) float over obstacles; a shield bubble absorbs one crash.
