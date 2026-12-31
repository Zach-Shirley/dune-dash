// Pure runner simulation: no DOM or canvas here, so it can be unit-tested and bot-played.
export const FOX_X = 90;
export const GRAVITY = 2500;
export const JUMP_V = 800;
export const SPEED0 = 300;
export const SPEED_MAX = 800;
export const RUNWAY = 300;          // distance run before the first obstacle appears
export const WORLD_W = 760;       // distance at which obstacles spawn, in world units
/** An upright phone: how much of the left side is trimmed off, and how much of the world shows. It starts close and pulls
 *  back as the fox speeds up, so an obstacle is always seen at least SEE seconds ahead, or 501 units, the most it ever needs. */
export const TRIM = 40, SEE = 1.15;
export const upView = (speed: number) => FOX_X + 29 - TRIM + Math.min(501, speed * SEE);

export type ObsType = 'cactus' | 'cactus2' | 'tall' | 'weed' | 'bat' | 'spikes' | 'boulder';
export interface Obs { type: ObsType; x: number; w: number; h: number; y: number; vx: number } // y = height of the bottom edge above the ground
export interface Pick { kind: 'gem' | 'shield' | 'magnet' | 'feather'; x: number; y: number } // y = centre height above ground
export const GEM_POINTS = 10;
export const MAGNET_TIME = 6;          // seconds a magnet lasts
export const MAGNET_RANGE = 280;       // world units within which gems are pulled
export const MAGNET_MIN_SCORE = 400;   // magnets only appear once the score passes this
const MAGNET_PULL = 700;               // units per second a pulled gem travels
// The ruins: now and then the path splits. A long jump lands on stone slabs that hold gems and end in a feather;
// staying low means ducking bats on the ground below, where there is a shield.
export interface Slab { x: number; w: number; y: number; first: boolean; last: boolean }
export const RUINS_FIRST = 1500, RUINS_EVERY = 9500;   // world units run before the first ruins, and between them
export const FEATHER_MAX = 3;                          // a feather is one extra jump in the air
export interface Fox { y: number; vy: number; duck: boolean; grounded: boolean }
export interface World {
  t: number; dist: number; speed: number; fox: Fox; obs: Obs[]; gap: number; dead: boolean; seed: number; rngState: number; ducking: boolean;
  pick: Pick[]; gems: number; shield: boolean; inv: number; saves: number; magnet: number;
  slabs: Slab[]; nextRuins: number; feathers: number; airJumps: number; coyote: number;
  up: boolean;                  // did the fox last stand on a slab, rather than the ground?
  ruins: number; high: Obs[];   // how many ruins so far, and the spikes on their slabs
}
export interface Input { jumpPressed: boolean; jumpHeld: boolean; duck: boolean }

export function makeRng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function newWorld(seed = 1): World {
  return { t: 0, dist: 0, speed: SPEED0, fox: { y: 0, vy: 0, duck: false, grounded: true }, obs: [], gap: 520, dead: false, seed, rngState: seed >>> 0, ducking: false, pick: [], gems: 0, shield: false, inv: 0, saves: 0, magnet: 0, slabs: [], nextRuins: RUINS_FIRST, feathers: 0, airJumps: 0, coyote: 0, ruins: 0, high: [], up: false };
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

/** Lays out one set of ruins, ahead of the screen. Its own random stream, so the obstacles' stream is untouched. */
function buildRuins(w: World) {
  const r = makeRng(w.seed * 13 + Math.floor(w.dist) + 5), n = 3 + Math.floor(r() * 2);
  let x = WORLD_W + 80 + w.speed * 0.55, y = 104;
  const start = x;
  for (let i = 0; i < n; i++) {
    const last = i === n - 1;
    // after the first ruins, some slabs are longer and have spikes to jump: the high road pays more but is the risky one
    const spiky = !last && i > 0 && w.ruins > 0 && r() < 0.85, width = w.speed * (spiky ? 1.55 + r() * 0.2 : 0.75 + r() * 0.3);
    if (spiky) w.high.push({ type: 'spikes', x: x + width * 0.45, w: 40, h: 22, y, vx: 0 });
    w.slabs.push({ x, w: width, y, first: i === 0, last });
    if (last) w.pick.push({ kind: 'feather', x: x + width * 0.6, y: y + 30 });
    else for (let k = 0; k < 3; k++) w.pick.push({ kind: 'gem', x: x + width * (spiky ? 0.7 : 0.5) + (k - 1) * 38, y: y + 24 });
    x += width + w.speed * (0.3 + r() * 0.1);
    y = Math.max(96, Math.min(112, y + (r() < 0.5 ? -8 : 8)));
  }
  // the low road's prize: a shield every other time, and a row of gems when there isn't one
  const lx = start + (x - start) * 0.62;
  const shield = !w.shield && w.ruins % 2 === 0;
  if (shield) w.pick.push({ kind: 'shield', x: lx, y: 26 });
  else for (let k = 0; k < 5; k++) w.pick.push({ kind: 'gem', x: lx + k * 36, y: 26 });
  w.ruins++;
  w.nextRuins = w.dist + (x - start) + RUINS_EVERY;
}
/** Nothing may stand where you jump up, where you could drop through a gap, or where you come back down. */
function blocked(w: World, o: Obs) {
  // tumbleweeds, boulders and bats close in on their own, so judge where they'll be when they reach the fox
  const x = o.x - o.vx * (o.x - FOX_X) / w.speed, width = o.w;
  const room = w.speed * 0.55;
  return w.slabs.some(s => s.first && x + width > s.x - room && x < s.x + w.speed * 0.35 || x + width > s.x + s.w - 40 && x < s.x + s.w + room);
}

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
  let calm = 1;   // the low road leaves more room between things
  if (blocked(w, o)) return;
  if (w.slabs.some(s => o.x < s.x + s.w)) {   // the low road: nothing but bats to duck
    Object.assign(o, { type: 'bat', w: 36, h: 22, y: 22, vx: 40 });
    if (blocked(w, o)) return;
    calm = 1.2;
  }
  w.obs.push(o);
  w.gap = o.w + w.speed * (0.8 + rnd() * 0.75) * calm + (o.vx ? o.vx * 0.5 : 0);   // always enough for a jump and landing
  if (w.slabs.some(s => o.x < s.x + s.w + 200)) return;                    // the ruins bring their own pickups
  // pickups come from their own random stream so obstacle layouts stay unchanged
  const pr = makeRng(w.seed * 31 + Math.floor(w.dist) * 3 + 11);
  if (pr() < 0.5) for (let i = -1; i <= 1; i++) w.pick.push({ kind: 'gem', x: o.x + o.w / 2 + i * 38, y: i === 0 ? 118 : 90 });
  else if (d > 250 && !w.shield && !w.pick.some(p => p.kind === 'shield') && pr() < 0.35) w.pick.push({ kind: 'shield', x: o.x + o.w + 140, y: 26 });
  // magnets use a third stream so gem/shield placement is untouched
  const mr = makeRng(w.seed * 17 + Math.floor(w.dist) * 5 + 3);
  if (score(w) >= MAGNET_MIN_SCORE && w.magnet <= 0 && !w.pick.some(p => p.kind === 'magnet') && mr() < 0.3)
    w.pick.push({ kind: 'magnet', x: o.x + o.w + 260, y: 60 });
}

/** Is the fox above this slab? */
const over = (s: Slab) => FOX_X + 29 > s.x && FOX_X + 5 < s.x + s.w;

/** Advances the world by dt seconds (callers use a fixed small dt). */
export function step(w: World, dt: number, inp: Input) {
  if (w.dead) return;
  const f = w.fox;
  w.t += dt;
  w.speed = speedAt(w.dist);
  w.dist += w.speed * dt;
  // jump / duck
  w.coyote = f.grounded ? 0.07 : Math.max(0, w.coyote - dt);   // a jump just after running off an edge still counts
  if (inp.jumpPressed) {
    if (f.grounded || w.coyote > 0) { f.vy = JUMP_V; f.grounded = false; w.coyote = 0; }
    else if (w.feathers > 0) { w.feathers--; w.airJumps++; f.vy = JUMP_V * 0.95; }
  }
  f.duck = inp.duck;
  let g = GRAVITY;
  if (!f.grounded) {
    if (!inp.jumpHeld && f.vy > 0) g *= 2.2;          // release early for a short hop
    if (inp.duck) g *= 2.6;                            // fast fall
    const y0 = f.y;
    f.vy -= g * dt; f.y += f.vy * dt;
    if (f.vy <= 0) for (const s of w.slabs) if (y0 >= s.y && f.y <= s.y && over(s) && (w.up || !w.high.some(o => o.x < FOX_X + 40 + w.speed * 0.3 && o.x + o.w > FOX_X - 10))) { f.y = s.y; f.vy = 0; f.grounded = true; }
    if (f.y <= 0) { f.y = 0; f.vy = 0; f.grounded = true; }
  }
  if (f.grounded) w.up = f.y > 0;
  // the ruins move with the ground; running off an edge starts a fall
  for (const s of w.slabs) s.x -= w.speed * dt;
  w.slabs = w.slabs.filter(s => s.x + s.w > -120);
  if (f.grounded && f.y > 0 && !w.slabs.some(s => s.y === f.y && over(s))) { f.grounded = false; f.vy = 0; }
  if (w.dist > w.nextRuins && !w.slabs.length) buildRuins(w);
  // obstacles
  w.inv = Math.max(0, w.inv - dt);
  for (const o of w.obs) o.x -= (w.speed + o.vx) * dt;
  for (const o of w.high) o.x -= w.speed * dt;
  w.high = w.high.filter(o => o.x + o.w > -60);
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
      if (p.kind === 'gem') w.gems++; else if (p.kind === 'magnet') w.magnet = MAGNET_TIME; else if (p.kind === 'feather') w.feathers = Math.min(FEATHER_MAX, w.feathers + 1); else w.shield = true;
      return false;
    }
    return true;
  });
  if (w.inv > 0) return;
  // spikes on a slab can't catch a fox coming up from underneath
  for (const o of [...w.obs, ...(w.up ? w.high : [])]) if (hit(box, o)) {
    if (w.shield) { w.shield = false; w.inv = 0.8; w.saves++; w.obs = w.obs.filter(q => q !== o); w.high = w.high.filter(q => q !== o); } else w.dead = true;
    break;
  }
}
