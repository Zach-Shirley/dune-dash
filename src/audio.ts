// All sound is synthesised with Web Audio: no audio files.
// Music: a slow, warm "late night card table" loop (soft electric-piano chords, a sparse melody, brushed pulse), written for this game.
import { store } from './store';
let ctx: AudioContext | null = null;
let master: GainNode, sfxBus: GainNode, musicBus: GainNode;
const prefs = { music: store.getItem('dunedash.music') !== '0', sfx: store.getItem('dunedash.sfx') !== '0' };

function ensure(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = prefs.sfx ? 0.9 : 0; sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = prefs.music ? 0.3 : 0; musicBus.connect(master);
  return ctx;
}
export function unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume(); if (c && !timer) startMusic(); }
export const getPrefs = () => ({ ...prefs });
export function setMusic(on: boolean) { prefs.music = on; store.setItem('dunedash.music', on ? '1' : '0'); if (ctx) musicBus.gain.setTargetAtTime(on ? 0.3 : 0, ctx.currentTime, 0.1); }
export function setSfx(on: boolean) { prefs.sfx = on; store.setItem('dunedash.sfx', on ? '1' : '0'); if (ctx) sfxBus.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 0.05); }

let noiseBuf: AudioBuffer | null = null;
function noise(c: AudioContext) {
  if (noiseBuf) return noiseBuf;
  noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}
function env(g: GainNode, t: number, peak: number, a: number, d: number) {
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);
// Soft electric-piano note: sine + quiet octave, fast attack, long decay.
function keys(bus: GainNode, t: number, m: number, vol: number, decay = 1.6) {
  const c = ctx!;
  for (const [mult, amp, type] of [[1, 1, 'sine'], [2, 0.3, 'sine'], [4.01, 0.08, 'triangle']] as const) {
    const o = c.createOscillator(); o.type = type; o.frequency.value = mtof(m) * mult;
    const g = c.createGain(); env(g, t, vol * amp, 0.006, decay / (mult ** 0.4));
    o.connect(g).connect(bus); o.start(t); o.stop(t + decay + 0.1);
  }
}
function swish(bus: GainNode, t: number, vol: number, dur: number, f0: number, f1: number) {
  const c = ctx!; const n = c.createBufferSource(); n.buffer = noise(c);
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = c.createGain(); env(g, t, vol, 0.005, dur);
  n.connect(f).connect(g).connect(bus); n.start(t); n.stop(t + dur + 0.05);
}

export type Sfx = 'jump' | 'land' | 'duck' | 'die' | 'ding' | 'click' | 'gem' | 'shield' | 'pop';
export function sfx(kind: Sfx, n = 0) {
  const c = ctx; if (!c || !prefs.sfx) return; // audio only starts after the first tap or key
  const t = c.currentTime + 0.003;
  switch (kind) {
    case 'jump': { const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(330, t); o.frequency.exponentialRampToValueAtTime(760, t + 0.14);
      const g = c.createGain(); env(g, t, 0.16, 0.005, 0.18); o.connect(g).connect(sfxBus); o.start(t); o.stop(t + 0.25); swish(sfxBus, t, 0.06, 0.1, 2500, 5000); break; }
    case 'land': swish(sfxBus, t, 0.12, 0.08, 500, 180); break;
    case 'duck': swish(sfxBus, t, 0.1, 0.1, 3000, 700); break;
    case 'gem': keys(sfxBus, t, 96 + (n % 5) * 2, 0.09, 0.35); break;
    case 'shield': keys(sfxBus, t, 79, 0.1, 0.5); keys(sfxBus, t + 0.06, 86, 0.1, 0.5); keys(sfxBus, t + 0.12, 91, 0.1, 0.7); break;
    case 'pop': swish(sfxBus, t, 0.2, 0.25, 4000, 300); keys(sfxBus, t, 67, 0.12, 0.3); break;
    case 'click': keys(sfxBus, t, 84, 0.07, 0.18); break;
    case 'ding': keys(sfxBus, t, 84 + (n % 4) * 2, 0.12, 0.7); keys(sfxBus, t + 0.07, 91 + (n % 4) * 2, 0.08, 0.6); break;
    case 'die': { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(300, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.5);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      const g = c.createGain(); env(g, t, 0.22, 0.005, 0.5); o.connect(lp).connect(g).connect(sfxBus); o.start(t); o.stop(t + 0.6); swish(sfxBus, t, 0.2, 0.3, 1200, 200); break; }
  }
}
export function setMusicSpeed(x: number) { tempo = x; }

let timer = 0, step = 0, nextTime = 0;
let tempo = 1;
const BASE_STEP = 60 / 116 / 2;
// Driving night-desert loop: pulsing bass, a bright arpeggio and a hi-hat. Dm � Bb � F � C, eight eighth-notes per bar.
const ROOTS = [38, 34, 41, 36];
const ARP = [[0, 7, 12, 15, 12, 7, 12, 19], [0, 7, 10, 14, 10, 7, 10, 19], [0, 7, 12, 16, 12, 7, 12, 19], [0, 7, 12, 16, 12, 7, 12, 14]];
function scheduleStep(t: number, s: number) {
  const c = ctx!; const bar = Math.floor(s / 8) % 4, pos = s % 8, root = ROOTS[bar];
  // bass
  { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = mtof(root + (pos % 4 === 3 ? 12 : 0));
    const g = c.createGain(); env(g, t, pos % 2 ? 0.05 : 0.11, 0.01, STEP() * 1.6); o.connect(g).connect(musicBus); o.start(t); o.stop(t + STEP() * 2); }
  if (pos === 0 || pos === 4) swish(musicBus, t, 0.07, 0.12, 250, 80);
  if (pos % 2 === 1) swish(musicBus, t, 0.02, 0.04, 7500, 6000);
  const cycle = Math.floor(s / 32) % 4;
  if (cycle > 0 || bar > 1) keys(musicBus, t, root + 36 + ARP[bar][pos], cycle > 1 ? 0.045 : 0.03, 0.5);
  if (cycle === 3 && pos === 0) keys(musicBus, t, root + 48, 0.05, 1.4);
}
const STEP = () => BASE_STEP / tempo;
function startMusic() {
  const c = ctx!; nextTime = c.currentTime + 0.1;
  timer = window.setInterval(() => {
    if (c.state !== 'running') return;
    while (nextTime < c.currentTime + 0.25) { scheduleStep(nextTime, step++); nextTime += STEP(); }
  }, 50);
}
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend(); else { ctx.resume(); nextTime = ctx.currentTime + 0.1; }
});
