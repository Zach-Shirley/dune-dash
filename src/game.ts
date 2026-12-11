// Pure runner simulation: no DOM or canvas here, so it can be unit-tested and bot-played.
export const FOX_X = 90;
export const GRAVITY = 2500;
export const JUMP_V = 800;
export const SPEED0 = 300;
export const SPEED_MAX = 800;
export const RUNWAY = 300;          // distance run before the first obstacle appears
export const WORLD_W = 760;       // distance at which obstacles spawn, in world units

export type ObsType = 'cactus' | 'cactus2' | 'tall' | 'weed' | 'bat' | 'spikes' | 'boulder';
export interface Obs { type: ObsType; x: number; w: number; h: number; y: number; vx: number } // y = height of the bottom edge above the ground
export interface Pick { kind: 'gem' | 'shield' | 'magnet'; x: number; y: number } // y = centre height above ground
export const GEM_POINTS = 10;
export const MAGNET_TIME = 6;          // seconds a magnet lasts
export const MAGNET_RANGE = 280;       // world units within which gems are pulled
export const MAGNET_MIN_SCORE = 400;   // magnets only appear once the score passes this
const MAGNET_PULL = 700;               // units per second a pulled gem travels
export interface Fox { y: number; vy: number; duck: boolean; grounded: boolean }
export interface World {
  t: number; dist: number; speed: number; fox: Fox; obs: Obs[]; gap: number; dead: boolean; seed: number; rngState: number; ducking: boolean;
  pick: Pick[]; gems: number; shield: boolean; inv: number; saves: number; magnet: number;
}
export interface Input { jumpPressed: boolean; jumpHeld: boolean; duck: boolean }

export function makeRng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function newWorld(seed = 1): World {
  return { t: 0, dist: 0, speed: SPEED0, fox: { y: 0, vy: 0, duck: false, grounded: true }, obs: [], gap: 520, dead: false, seed, rngState: seed >>> 0, ducking: false, pick: [], gems: 0, shield: false, inv: 0, saves: 0, magnet: 0 };
}
export const score = (w: World) => Math.floor(w.dist / 10) + w.gems * GEM_POINTS;
const run = (w: World) => Math.floor(w.dist / 10);
/** Speed ramps with distance, easing toward the cap. */
export const speedAt = (dist: number) => SPEED0 + (SPEED_MAX - SPEED0) * (1 - Math.exp(-dist / 14000));

export function foxBox(f: Fox) {
  return f.duck && f.grounded ? { x: FOX_X + 2, w: 40, y: f.y, h: 20 } : { x: FOX_X + 5, w: 24, y: f.y, h: 38 };
}
const hit = (a: { x: number; w: number; y: number; h: number }, o: Obs) =>
  a.x < o.x + o.w - 3 && a.x + a.w > o.x + 3 && a.y < o.y + o.h - 3 && a.y + a.h > o.y + 3;

function spawn(w: World, rnd: () => number) {
  const d = run(w);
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
  // pickups come from their own random stream so obstacle layouts stay unchanged
  const pr = makeRng(w.seed * 31 + Math.floor(w.dist) * 3 + 11);
  if (pr() < 0.5) for (let i = -1; i <= 1; i++) w.pick.push({ kind: 'gem', x: o.x + o.w / 2 + i * 38, y: i === 0 ? 118 : 90 });
  else if (d > 250 && !w.shield && !w.pick.some(p => p.kind === 'shield') && pr() < 0.35) w.pick.push({ kind: 'shield', x: o.x + o.w + 140, y: 26 });
  // magnets use a third stream so gem/shield placement is untouched
  const mr = makeRng(w.seed * 17 + Math.floor(w.dist) * 5 + 3);
  if (score(w) >= MAGNET_MIN_SCORE && w.magnet <= 0 && !w.pick.some(p => p.kind === 'magnet') && mr() < 0.3)
    w.pick.push({ kind: 'magnet', x: o.x + o.w + 260, y: 60 });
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
  w.inv = Math.max(0, w.inv - dt);
  for (const o of w.obs) o.x -= (w.speed + o.vx) * dt;
  for (const p of w.pick) p.x -= w.speed * dt;
  w.obs = w.obs.filter(o => o.x + o.w > -60);
  const last = w.obs[w.obs.length - 1];
  const rnd = makeRng(w.seed + Math.floor(w.dist) * 7 + w.obs.length);
  // a short clear runway at the start so the first obstacle isn't on top of a new player
  if (w.dist > RUNWAY && (!last || last.x < WORLD_W - w.gap)) spawn(w, rnd);
  const box = foxBox(f);
  // magnet: pull nearby gems toward the fox
  w.magnet = Math.max(0, w.magnet - dt);
  if (w.magnet > 0) {
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    for (const p of w.pick) {
      if (p.kind !== 'gem') continue;
      const dx = cx - p.x, dy = cy - p.y, d = Math.hypot(dx, dy);
      if (d < MAGNET_RANGE && d > 0.001) { const m = Math.min(d, MAGNET_PULL * dt); p.x += dx / d * m; p.y += dy / d * m; }
    }
  }
  // pickups
  w.pick = w.pick.filter(p => {
    if (p.x < -40) return false;
    if (box.x < p.x + 11 && box.x + box.w > p.x - 11 && box.y < p.y + 11 && box.y + box.h > p.y - 11) {
      if (p.kind === 'gem') w.gems++; else if (p.kind === 'magnet') w.magnet = MAGNET_TIME; else w.shield = true;
      return false;
    }
    return true;
  });
  if (w.inv > 0) return;
  for (const o of w.obs) if (hit(box, o)) {
    if (w.shield) { w.shield = false; w.inv = 0.8; w.saves++; w.obs = w.obs.filter(q => q !== o); } else w.dead = true;
    break;
  }
}
