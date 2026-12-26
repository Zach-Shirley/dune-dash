// Saved data. If the browser blocks storage, the game still runs and remembers things until the page closes.
const mem = new Map<string, string>();
export const store = {
  getItem(k: string): string | null {
    if (mem.has(k)) return mem.get(k)!;
    try { return localStorage.getItem(k); } catch { return null; }
  },
  setItem(k: string, v: string) {
    try { localStorage.setItem(k, v); mem.delete(k); } catch { mem.set(k, v); }
  },
};
