import { afterEach, describe, expect, it, vi } from 'vitest';
import { store } from '../src/store';

afterEach(() => { vi.unstubAllGlobals(); });

describe('saved data', () => {
  it('reads and writes the existing keys unchanged', () => {
    const m = new Map([['dunedash.best', '120']]);
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) });
    expect(store.getItem('dunedash.best')).toBe('120');
    store.setItem('dunedash.best', '150');
    expect(m.get('dunedash.best')).toBe('150');
  });
  it('keeps working for the visit when the browser blocks storage', () => {
    const blocked = () => { throw new Error('blocked'); };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    expect(store.getItem('fresh')).toBe(null);
    store.setItem('fresh', '7');
    expect(store.getItem('fresh')).toBe('7');
  });
  it('the sound settings load when storage is blocked', async () => {
    vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } });
    vi.stubGlobal('document', { addEventListener() {} });
    vi.resetModules();
    const { getPrefs } = await import('../src/audio');
    expect(getPrefs()).toEqual({ music: true, sfx: true });
  });
});
