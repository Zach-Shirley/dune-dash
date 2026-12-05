// Persistent meta-progress: gem bank, fox skins and daily-run bests. Storage is injectable so it can be unit-tested.
export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }
export interface Skin { id: string; name: string; cost: number; lifetime?: number; fur: string; belly: string; dark: string; scarf: string | null; tip: string }

export const SKINS: Skin[] = [
  { id: 'ember', name: 'Ember', cost: 0, fur: '#ff9a4a', belly: '#ffd9a8', dark: '#c8602a', scarf: null, tip: '#ffd9a8' },
  { id: 'crimson', name: 'Crimson scarf', cost: 60, fur: '#ff9a4a', belly: '#ffd9a8', dark: '#c8602a', scarf: '#e8203c', tip: '#ffd9a8' },
  { id: 'moonlit', name: 'Moonlit', cost: 150, fur: '#8fa8ff', belly: '#e4ecff', dark: '#4a5db0', scarf: '#c58cff', tip: '#ffffff' },
  { id: 'gilded', name: 'Gilded', cost: 0, lifetime: 300, fur: '#f2c04a', belly: '#fff0b8', dark: '#a8741e', scarf: '#5ff0d0', tip: '#fff6d0' },
];
export const skinById = (id: string) => SKINS.find(s => s.id === id) ?? SKINS[0];

/** Daily seed from a local date string like 2026-12-04. Always a positive integer. */
export function dailySeed(date: string): number {
  let h = 2166136261;
  for (const c of date) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0) % 1000000 + 1;
}
export const todayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export class Meta {
  constructor(private s: Store) {}
  private num(k: string) { const v = Number(this.s.getItem(k)); return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0; }
  get bank() { return this.num('dunedash.bank'); }
  get lifetime() { return this.num('dunedash.lifetime'); }
  /** Banks gems collected in a run. */
  deposit(n: number) { if (n <= 0) return; this.s.setItem('dunedash.bank', String(this.bank + n)); this.s.setItem('dunedash.lifetime', String(this.lifetime + n)); }
  private ownedSet(): Set<string> { try { return new Set<string>(JSON.parse(this.s.getItem('dunedash.skins') || '[]')); } catch { return new Set(); } }
  owned(id: string) { const k = skinById(id); return k.id === 'ember' || this.ownedSet().has(k.id) || (k.lifetime !== undefined && this.lifetime >= k.lifetime); }
  canBuy(id: string) { const k = skinById(id); return !this.owned(k.id) && k.lifetime === undefined && this.bank >= k.cost; }
  buy(id: string) {
    const k = skinById(id); if (!this.canBuy(k.id)) return false;
    const set = this.ownedSet(); set.add(k.id);
    this.s.setItem('dunedash.skins', JSON.stringify([...set])); this.s.setItem('dunedash.bank', String(this.bank - k.cost)); return true;
  }
  get selected(): Skin { const k = skinById(this.s.getItem('dunedash.skin') || 'ember'); return this.owned(k.id) ? k : SKINS[0]; }
  select(id: string) { if (this.owned(id)) { this.s.setItem('dunedash.skin', id); return true; } return false; }
  dailyBest(date: string) { return this.num(`dunedash.daily.${date}`); }
  get dailyBestEver() { return this.num('dunedash.dailybest'); }
  /** Records a daily-run score; returns true if it beat today's best. */
  recordDaily(date: string, score: number) {
    if (score > this.dailyBestEver) this.s.setItem('dunedash.dailybest', String(score));
    if (score > this.dailyBest(date)) { this.s.setItem(`dunedash.daily.${date}`, String(score)); return true; }
    return false;
  }
}
