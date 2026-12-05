import { describe, it, expect } from 'vitest';
import { Meta, SKINS, dailySeed, todayKey } from '../src/meta';
import * as G from '../src/game';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe('gem bank and skins', () => {
  it('banks gems across runs', () => {
    const m = new Meta(mem()); m.deposit(12); m.deposit(0); m.deposit(8);
    expect(m.bank).toBe(20); expect(m.lifetime).toBe(20);
  });
  it('buying a skin spends bank but not lifetime, and cannot overspend', () => {
    const m = new Meta(mem()); m.deposit(50);
    expect(m.buy('crimson')).toBe(false); expect(m.bank).toBe(50);
    m.deposit(20); expect(m.buy('crimson')).toBe(true);
    expect(m.bank).toBe(70 - SKINS[1].cost); expect(m.lifetime).toBe(70); expect(m.owned('crimson')).toBe(true);
    expect(m.buy('crimson')).toBe(false);
  });
  it('only owned skins can be selected; selection persists', () => {
    const s = mem(), m = new Meta(s);
    expect(m.select('moonlit')).toBe(false); expect(m.selected.id).toBe('ember');
    m.deposit(200); m.buy('moonlit'); expect(m.select('moonlit')).toBe(true);
    expect(new Meta(s).selected.id).toBe('moonlit');
  });
  it('the gilded skin unlocks from lifetime gems and cannot be bought', () => {
    const m = new Meta(mem()); expect(m.owned('gilded')).toBe(false); expect(m.canBuy('gilded')).toBe(false);
    m.deposit(300); expect(m.owned('gilded')).toBe(true); expect(m.select('gilded')).toBe(true);
  });
  it('survives corrupt storage', () => {
    const s = mem(); s.setItem('dunedash.skins', '{oops'); s.setItem('dunedash.bank', 'abc');
    const m = new Meta(s); expect(m.bank).toBe(0); expect(m.owned('crimson')).toBe(false);
  });
});

describe('daily run', () => {
  it('seed is stable per date, differs between dates and is positive', () => {
    expect(dailySeed('2026-12-04')).toBe(dailySeed('2026-12-04'));
    expect(dailySeed('2026-12-04')).not.toBe(dailySeed('2026-12-05'));
    expect(dailySeed('2026-12-04')).toBeGreaterThan(0);
    expect(todayKey(new Date(2026, 11, 4))).toBe('2026-12-04');
  });
  it('same seed gives the same course', () => {
    const run = () => { const w = G.newWorld(dailySeed('2026-12-04')); for (let i = 0; i < 3000; i++) G.step(w, 1 / 120, { jumpPressed: false, jumpHeld: false, duck: false }); return w.obs; };
    expect(run()).toEqual(run());
  });
  it('tracks its own best per day and ever, separate from the normal best', () => {
    const s = mem(), m = new Meta(s);
    expect(m.recordDaily('2026-12-04', 300)).toBe(true); expect(m.recordDaily('2026-12-04', 200)).toBe(false);
    expect(m.recordDaily('2026-12-05', 150)).toBe(true);
    expect(m.dailyBest('2026-12-04')).toBe(300); expect(m.dailyBest('2026-12-05')).toBe(150); expect(m.dailyBestEver).toBe(300);
    expect(s.getItem('dunedash.best')).toBeNull();
  });
});
