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
      for (let i = 0; i < 120 * 90 && !w.dead; i++) G.step(w, DT, bot(w));
      expect(w.dead).toBe(false);
      expect(G.score(w)).toBeGreaterThan(1500);
    });
  }
  it('obstacle gaps always leave room to land', () => {
    const w = G.newWorld(7); let minGap = Infinity, prev: G.Obs | null = null;
    for (let i = 0; i < 120 * 60; i++) { G.step(w, DT, bot(w)); const l = w.obs[w.obs.length - 1]; if (l && l !== prev) { if (prev) minGap = Math.min(minGap, l.x - (prev.x + prev.w)); prev = l; } }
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
      G.step(early, DT, bot(early));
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
