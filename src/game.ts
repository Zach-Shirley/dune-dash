// Pure runner simulation: no DOM or canvas here, so it can be unit-tested and bot-played.
export const FOX_X = 90;
export const GRAVITY = 2500;
export const JUMP_V = 800;
export const SPEED0 = 300;
export const SPEED_MAX = 800;
export const WORLD_W = 760;       // distance at which obstacles spawn, in world units

export type ObsType = 'cactus' | 'cactus2' | 'tall' | 'weed' | 'bat' | 'spikes' | 'boulder';
export interface Obs { type: ObsType; x: number; w: number; h: number; y: number; vx: number } // y = height of the bottom edge above the ground
export interface Fox { y: number; vy: number; duck: boolean; grounded: boolean }
export interface World {
  t: number; dist: number; speed: number; fox: Fox; obs: Obs[]; gap: number; dead: boolean; seed: number; rngState: number; ducking: boolean;
}
export interface Input { jumpPressed: boolean; jumpHeld: boolean; duck: boolean }

export function makeRng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function newWorld(seed = 1): World {
  return { t: 0, dist: 0, speed: SPEED0, fox: { y: 0, vy: 0, duck: false, grounded: true }, obs: [], gap: 520, dead: false, seed, rngState: seed >>> 0, ducking: false };
}
export const score = (w: World) => Math.floor(w.dist / 10);
/** Speed ramps with distance, easing toward the cap. */
export const speedAt = (dist: number) => SPEED0 + (SPEED_MAX - SPEED0) * (1 - Math.exp(-dist / 14000));

export function foxBox(f: Fox) {
  return f.duck && f.grounded ? { x: FOX_X + 2, w: 40, y: f.y, h: 20 } : { x: FOX_X + 5, w: 24, y: f.y, h: 38 };
}
const hit = (a: { x: number; w: number; y: number; h: number }, o: Obs) =>
  a.x < o.x + o.w - 3 && a.x + a.w > o.x + 3 && a.y < o.y + o.h - 3 && a.y + a.h > o.y + 3;

function spawn(w: World, rnd: () => number) {
  const d = score(w);
  const pool: ObsType[] = ['cactus', 'cactus', 'cactus2', 'tall', 'weed'];
  if (d > 150) pool.push('spikes');
  if (d > 200) pool.push('weed', 'bat');
  if (d > 400) pool.push('boulder');
  if (d > 600) pool.push('bat', 'tall');
  const type = pool[Math.floor(rnd() * pool.length)];
  let o: Obs;
  switch (type) {
    case 'cactus': o = { type, x: 0, w: 26, h: 46, y: 0, vx: 0 }; break;
    case 'cactus2': o = { type, x: 0, w: 54, h: 46, y: 0, vx: 0 }; break;
    case 'tall': o = { type, x: 0, w: 28, h: 68, y: 0, vx: 0 }; break;
    case 'weed': o = { type, x: 0, w: 34, h: 34, y: 0, vx: 70 + rnd() * 40 }; break;
    case 'spikes': o = { type, x: 0, w: 72, h: 22, y: 0, vx: 0 }; break;
    case 'boulder': o = { type, x: 0, w: 46, h: 46, y: 0, vx: 25 }; break;
    default: o = { type, x: 0, w: 36, h: 22, y: 22, vx: 40 }; break; // bat: bottom edge at 22, so ducking (20 tall) slips under
  }
  o.x = WORLD_W + 40;
  w.obs.push(o);
  // gap to the next obstacle: always enough for a jump and landing
  w.gap = o.w + w.speed * (0.8 + rnd() * 0.75) + (o.vx ? o.vx * 0.5 : 0);
}

/** Advances the world by dt seconds (callers use a fixed small dt). */
export function step(w: World, dt: number, inp: Input) {
  if (w.dead) return;
  const f = w.fox;
  w.t += dt;
  w.speed = speedAt(w.dist);
  w.dist += w.speed * dt;
  // jump / duck
  if (inp.jumpPressed && f.grounded) { f.vy = JUMP_V; f.grounded = false; }
  f.duck = inp.duck;
  let g = GRAVITY;
  if (!f.grounded) {
    if (!inp.jumpHeld && f.vy > 0) g *= 2.2;          // release early for a short hop
    if (inp.duck) g *= 2.6;                            // fast fall
    f.vy -= g * dt; f.y += f.vy * dt;
    if (f.y <= 0) { f.y = 0; f.vy = 0; f.grounded = true; }
  }
  // obstacles
  for (const o of w.obs) o.x -= (w.speed + o.vx) * dt;
  w.obs = w.obs.filter(o => o.x + o.w > -60);
  const last = w.obs[w.obs.length - 1];
  const rnd = makeRng(w.seed + Math.floor(w.dist) * 7 + w.obs.length);
  if (!last || last.x < WORLD_W - w.gap) spawn(w, rnd);
  const box = foxBox(f);
  for (const o of w.obs) if (hit(box, o)) { w.dead = true; break; }
}
