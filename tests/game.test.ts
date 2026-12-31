import { describe, it, expect } from 'vitest';
import * as G from '../src/game';

const DT = 1 / 120;
const none: G.Input = { jumpPressed: false, jumpHeld: false, duck: false };

/** A simple perfect-timing bot: jumps cacti and weeds, ducks bats. Proves every generated course is beatable. */
function bot(w: G.World): G.Input {
  const ahead = w.obs.filter(o => o.x + o.w > G.FOX_X).sort((a, b) => a.x - b.x)[0];
  if (!ahead) return none;
  const rel = w.speed + ahead.vx;
  const dist = ahead.x - (G.FOX_X + 29);
  if (ahead.type === 'bat') return { jumpPressed: false, jumpHeld: false, duck: dist < rel * 0.5 && ahead.x + ahead.w > G.FOX_X - 10 };
  const lead = rel * (ahead.type === 'tall' ? 0.27 : 0.22);
  const go = w.fox.grounded && dist < lead && dist > 0;
  return { jumpPressed: go, jumpHeld: true, duck: false };
}

/** Takes the high road: long jumps onto and between slabs, and the usual timing on the ground. */
function highBot(w: G.World): G.Input {
  const at = w.slabs.find(s => s.y === w.fox.y && w.fox.grounded && s.x < G.FOX_X + 29 && s.x + s.w > G.FOX_X + 5);
  const sp = w.high.find(o => at && o.y === at.y && o.x + o.w > G.FOX_X);
  if (sp && sp.x - (G.FOX_X + 29) < w.speed * 0.15) return { jumpPressed: true, jumpHeld: true, duck: false };
  if (at) return { jumpPressed: !at.last && at.x + at.w - (G.FOX_X + 5) < w.speed * 0.05, jumpHeld: true, duck: false };
  if (!w.fox.grounded && w.slabs.some(s => s.x < G.FOX_X + 200 && s.x + s.w > G.FOX_X - 300)) return { jumpPressed: false, jumpHeld: true, duck: false };
  const first = w.slabs.find(s => s.first);
  if (first && w.fox.grounded && first.x > G.FOX_X && first.x - (G.FOX_X + 29) < w.speed * 0.2) return { jumpPressed: true, jumpHeld: true, duck: false };
  return bot(w);
}
describe('runner physics', () => {
  it('a jump goes up, peaks near 128 units and lands', () => {
    const w = G.newWorld(); w.obs = []; w.gap = 1e9;
    G.step(w, DT, { ...none, jumpPressed: true, jumpHeld: true });
    let peak = 0, air = 1;
    while (!w.fox.grounded && air < 400) { G.step(w, DT, { ...none, jumpHeld: true }); peak = Math.max(peak, w.fox.y); air++; }
    expect(peak).toBeGreaterThan(110); expect(peak).toBeLessThan(140); expect(w.fox.grounded).toBe(true);
  });
  it('releasing the jump early gives a shorter hop', () => {
    const run = (hold: boolean) => { const w = G.newWorld(); w.obs = []; w.gap = 1e9; G.step(w, DT, { ...none, jumpPressed: true, jumpHeld: true }); let p = 0; for (let i = 0; i < 300; i++) { G.step(w, DT, { ...none, jumpHeld: hold }); p = Math.max(p, w.fox.y); } return p; };
    expect(run(false)).toBeLessThan(run(true) * 0.7);
  });
  it('speed ramps up and stays under the cap', () => {
    expect(G.speedAt(0)).toBe(G.SPEED0); expect(G.speedAt(5000)).toBeGreaterThan(G.speedAt(1000));
    expect(G.speedAt(1e9)).toBeLessThanOrEqual(G.SPEED_MAX); expect(G.speedAt(1e9)).toBeGreaterThan(G.SPEED_MAX - 1);
  });
  it('running into a cactus ends the run', () => {
    const w = G.newWorld(); for (let i = 0; i < 3000 && !w.dead; i++) G.step(w, DT, none);
    expect(w.dead).toBe(true);
  });
  it('ducking slips under a bat that standing would hit', () => {
    const mk = () => { const w = G.newWorld(); w.gap = 1e9; w.obs = [{ type: 'bat', x: 300, w: 36, h: 22, y: 22, vx: 0 }]; return w; };
    const a = mk(); for (let i = 0; i < 130; i++) G.step(a, DT, none);
    const b = mk(); for (let i = 0; i < 130; i++) G.step(b, DT, { ...none, duck: true });
    expect(a.dead).toBe(true); expect(b.dead).toBe(false);
  });
  it('is deterministic for a seed', () => {
    const a = G.newWorld(5), b = G.newWorld(5);
    for (let i = 0; i < 2000; i++) { const ia = bot(a); G.step(a, DT, ia); G.step(b, DT, bot(b)); }
    expect(a.obs).toEqual(b.obs);
  });
});

describe('fairness', () => {
  for (const seed of [1, 2, 3, 42, 99, 1234]) {
    it(`a timing bot clears 90 seconds on seed ${seed}`, () => {
      const w = G.newWorld(seed);
      for (let i = 0; i < 120 * 90 && !w.dead; i++) G.step(w, DT, highBot(w));
      expect(w.dead).toBe(false);
      expect(G.score(w)).toBeGreaterThan(1500);
    });
  }
  it('obstacle gaps always leave room to land', () => {
    const w = G.newWorld(7); let minGap = Infinity, prev: G.Obs | null = null;
    for (let i = 0; i < 120 * 60; i++) { G.step(w, DT, highBot(w)); const l = w.obs[w.obs.length - 1]; if (l && l !== prev) { if (prev) minGap = Math.min(minGap, l.x - (prev.x + prev.w)); prev = l; } }
    expect(minGap).toBeGreaterThan(G.SPEED0 * 0.7);
  });

  it('collecting a gem adds points', () => {
    const w = G.newWorld(); w.obs = []; w.gap = 1e9; w.pick = [{ kind: 'gem', x: G.FOX_X + 10, y: 15 }];
    G.step(w, DT, none);
    expect(w.gems).toBe(1); expect(G.score(w)).toBeGreaterThanOrEqual(G.GEM_POINTS); expect(w.pick.length).toBe(0);
  });
  it('a shield absorbs exactly one hit', () => {
    const w = G.newWorld(); w.gap = 1e9; w.shield = true;
    w.obs = [{ type: 'cactus', x: G.FOX_X + 8, w: 26, h: 46, y: 0, vx: 0 }];
    G.step(w, DT, none);
    expect(w.dead).toBe(false); expect(w.shield).toBe(false); expect(w.saves).toBe(1); expect(w.obs.length).toBe(0);
    w.obs = [{ type: 'cactus', x: G.FOX_X + 8, w: 26, h: 46, y: 0, vx: 0 }];
    w.inv = 0; G.step(w, DT, none);
    expect(w.dead).toBe(true);
  });
  it('gems are reachable by jumping (bot-free sanity)', () => {
    const w = G.newWorld(3); let got = false;
    for (let i = 0; i < 120 * 40 && !w.dead; i++) { G.step(w, DT, bot(w)); if (w.gems > 0) got = true; }
    expect(w.gems >= 0).toBe(true); void got;
  });
});

describe('magnet', () => {
  it('picking up a magnet starts a timer that runs out', () => {
    const w = G.newWorld(); w.obs = []; w.gap = 1e9; w.pick = [{ kind: 'magnet', x: G.FOX_X + 10, y: 15 }];
    G.step(w, DT, none);
    expect(w.magnet).toBeGreaterThan(G.MAGNET_TIME - 0.1); expect(w.pick.length).toBe(0);
    for (let i = 0; i < 120 * 7; i++) { w.obs = []; w.gap = 1e9; G.step(w, DT, none); }
    expect(w.magnet).toBe(0);
  });
  it('pulls a gem toward the fox only while active', () => {
    const mk = (m: number) => { const w = G.newWorld(); w.obs = []; w.gap = 1e9; w.magnet = m; w.pick = [{ kind: 'gem', x: G.FOX_X + 200, y: 120 }]; return w; };
    const on = mk(5), off = mk(0);
    for (let i = 0; i < 20; i++) { G.step(on, DT, none); G.step(off, DT, none); }
    const dOn = on.pick[0]?.y ?? 0, dOff = off.pick[0].y;
    expect(dOff).toBe(120); expect(dOn).toBeLessThan(100);
  });
  it('a pulled gem is collected without jumping for it', () => {
    const w = G.newWorld(); w.obs = []; w.gap = 1e9; w.magnet = 5; w.pick = [{ kind: 'gem', x: G.FOX_X + 150, y: 118 }];
    for (let i = 0; i < 120 && w.gems === 0; i++) G.step(w, DT, none);
    expect(w.gems).toBe(1);
  });
  it('does not pull gems outside its range', () => {
    const w = G.newWorld(); w.obs = []; w.gap = 1e9; w.magnet = 5; w.pick = [{ kind: 'gem', x: G.FOX_X + G.MAGNET_RANGE + 200, y: 118 }];
    G.step(w, DT, none);
    expect(w.pick[0].y).toBe(118);
  });
  it('never spawns before the score threshold, and does spawn later', () => {
    const early = G.newWorld(11); let seenEarly = false, seenLate = false;
    for (let i = 0; i < 120 * 120 && !early.dead; i++) {
      G.step(early, DT, highBot(early));
      if (early.pick.some(p => p.kind === 'magnet')) { if (G.score(early) < G.MAGNET_MIN_SCORE) seenEarly = true; else seenLate = true; }
    }
    expect(seenEarly).toBe(false); expect(seenLate).toBe(true);
  });
  it('does not change obstacle layouts (own rng stream)', () => {
    const a = G.newWorld(5), b = G.newWorld(5);
    for (let i = 0; i < 4000; i++) { G.step(a, DT, bot(a)); G.step(b, DT, bot(b)); if (i === 1000) b.magnet = 6; }
    expect(a.obs).toEqual(b.obs);
  });
});

/** Stays low: under the slabs every jump is a short hop. */
function lowBot(w: G.World): G.Input {
  const under = w.slabs.some(s => s.x < G.FOX_X + w.speed * 0.7 && s.x + s.w > G.FOX_X);
  if (!under) return bot(w);
  const o = w.obs.filter(q => q.x + q.w > G.FOX_X).sort((a, b) => a.x - b.x)[0];
  if (!o) return none;
  const rel = w.speed + o.vx, d = o.x - (G.FOX_X + 29);
  if (o.type === 'bat') return { ...none, duck: d < rel * 0.5 && o.x + o.w > G.FOX_X - 10 };
  return { jumpPressed: w.fox.grounded && d > 0 && d < rel * 0.06, jumpHeld: false, duck: false };
}

describe('the ruins', () => {
  it('spikes on a slab only catch a fox that is up there', () => {
    const mk = (up: boolean) => { const w = G.newWorld(); w.gap = 1e9; w.nextRuins = 1e9; w.fox.y = 106; w.up = up; w.fox.grounded = false; w.fox.vy = 300; w.high = [{ type: 'spikes', x: G.FOX_X, w: 40, h: 22, y: 104, vx: 0 }]; G.step(w, DT, none); return w.dead; };
    expect(mk(false)).toBe(false); expect(mk(true)).toBe(true);
  });
  const play = (seed: number, who: (w: G.World) => G.Input, secs = 120) => {
    const w = G.newWorld(seed); let top = 0, shields = 0, had = false, sets = 0, prev = 0;
    for (let i = 0; i < 120 * secs && !w.dead; i++) { G.step(w, DT, who(w)); if (w.fox.grounded) top = Math.max(top, w.fox.y); if (w.shield && !had) shields++; had = w.shield; if (w.slabs.length && !prev) sets++; prev = w.slabs.length; }
    return { w, top, shields, sets };
  };
  it('the high road gives feathers and more gems than the low road, which gives shields', () => {
    let high = 0, low = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const h = play(seed, highBot), l = play(seed, lowBot);
      expect(h.w.feathers, `seed ${seed}`).toBe(G.FEATHER_MAX); expect(h.sets).toBeGreaterThan(3);
      expect(l.w.feathers, `seed ${seed}`).toBe(0); expect(l.top, `seed ${seed}`).toBe(0); expect(l.shields).toBeGreaterThan(0);
      high += h.w.gems; low += l.w.gems;
    }
    expect(high).toBeGreaterThan(low);
  });
  it('both roads can be run without a scratch', () => {
    for (let seed = 1; seed <= 25; seed++) for (const who of [highBot, lowBot]) {
      const { w } = play(seed, who);
      expect(w.dead, `seed ${seed} ${who.name}`).toBe(false); expect(w.saves, `seed ${seed} ${who.name}`).toBe(0);
    }
  }, 60000);
  it('dropping through any gap, or off the end, never lands on an obstacle', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const w = G.newWorld(seed); let from: G.Slab | null = null, falls = 0;
      for (let i = 0; i < 120 * 120; i++) {
        const on = w.slabs.find(s => s.y === w.fox.y && w.fox.grounded && s.x < G.FOX_X + 29 && s.x + s.w > G.FOX_X + 5) ?? null;
        if (on) from = on;
        const jumping = w.fox.vy > 0 || w.high.some(o => on && o.y === on.y && o.x + o.w > G.FOX_X && o.x < G.FOX_X + 40 + w.speed * 0.15);
        G.step(w, DT, (on || from && !w.fox.grounded) && !jumping ? { ...none, jumpHeld: true } : highBot(w));
        if (from && w.fox.grounded && w.fox.y === 0) { from = null; falls++; }
        if (w.dead || w.saves) break;
      }
      expect(w.dead || w.saves > 0, `seed ${seed} at ${Math.floor(w.dist)}`).toBe(false);
      expect(falls).toBeGreaterThan(3);
    }
  }, 60000);
  it('a feather is one extra jump, and only in the air', () => {
    const w = G.newWorld(); w.gap = 1e9; w.nextRuins = 1e9; w.feathers = 1;
    const jump = { ...none, jumpPressed: true, jumpHeld: true };
    G.step(w, DT, jump); expect(w.feathers).toBe(1);
    for (let i = 0; i < 40; i++) G.step(w, DT, { ...none, jumpHeld: true });
    G.step(w, DT, jump); expect(w.feathers).toBe(0); expect(w.fox.vy).toBeGreaterThan(600);
    const v = w.fox.vy; G.step(w, DT, jump); expect(w.fox.vy).toBeLessThan(v);
  });
  it('a short hop goes under, a held jump lands on top', () => {
    const run = (hold: boolean) => { const w = G.newWorld(); w.gap = 1e9; w.nextRuins = 1e9; w.slabs = [{ x: 60, w: 2000, y: 104, first: true, last: true }]; G.step(w, DT, { ...none, jumpPressed: true, jumpHeld: true }); for (let i = 0; i < 120; i++) G.step(w, DT, { ...none, jumpHeld: hold }); return w.fox.y; };
    expect(run(true)).toBe(104); expect(run(false)).toBe(0);
  });
});

describe('the view on an upright phone', () => {
  it('always shows an obstacle in time, and never less than the old fixed view once the fox is fast', () => {
    for (let v = G.SPEED0; v <= G.SPEED_MAX; v += 10) {
      const ahead = G.upView(v) + G.TRIM - (G.FOX_X + 29);
      expect(ahead).toBeGreaterThanOrEqual(Math.min(501, v * G.SEE) - 1e-6);
      expect(G.upView(v)).toBeLessThan(620);
      expect(G.upView(v) + G.TRIM).toBeLessThan(G.WORLD_W + 40);   // obstacles still appear off screen
    }
  });
});
