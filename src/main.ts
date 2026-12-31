import './style.css';
import * as G from './game';
import * as A from './audio';
import { Meta, SKINS, dailySeed, todayKey, type Skin } from './meta';
import { store } from './store';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const cv = $<HTMLCanvasElement>('cv'), ctx = cv.getContext('2d')!;

// ---------- state ----------
let w = G.newWorld(Math.floor(Math.random() * 1e6));
type Phase = 'ready' | 'play' | 'dead' | 'pause';
let phase: Phase = 'ready';
let best = Number(store.getItem('dunedash.best') || 0), runs = Number(store.getItem('dunedash.runs') || 0);
let jumpHeld = false, duckKey = false, duckTouch = false, jumpBuf = 0, deadAt = 0, flash = 0, lastMilestone = 0, wasGrounded = true, wasDuck = false;
const hooks = { invincible: false };
const meta = new Meta(store);
let daily = false, dayKey = todayKey(), skin: Skin = meta.selected, seenMagnet = 0;
interface Part { x: number; y: number; vx: number; vy: number; life: number; max: number; r: number; c: string }
let parts: Part[] = [];

// ---------- layout ----------
let W = 0, H = 0, S = 1, GY = 0, cam = 0;   // cam: how far the view has tilted up to follow the fox
let wideS = 1, up = false;                // up: an upright phone, where the view starts close and pulls back with speed
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // at least 620 world units across, so a narrow phone still sees obstacles coming
  wideS = Math.max(Math.min(H / 340, W / 620), W / G.WORLD_W); up = W / 620 < H / 340 && W < H;
  if (up) S = W / G.upView(w ? w.speed : G.SPEED0); else S = wideS;
  GY = H * 0.74;
}
addEventListener('resize', resize); resize();

// ---------- palette (shifts through the "night" as you run) ----------
type Pal = { top: string; bot: string; moon: string; far: string; near: string; ground: string; glow: string; night: number };
const PALS: Pal[] = [
  { top: '#120a2a', bot: '#4a2565', moon: '#ffe3a8', far: '#2a1650', near: '#1d0f3a', ground: '#150a2c', glow: '#ff9a4a', night: 0.7 },
  { top: '#060d26', bot: '#143a6a', moon: '#dff3ff', far: '#0f2850', near: '#0a1c3c', ground: '#071428', glow: '#5fd0ff', night: 1 },
  { top: '#1a0b22', bot: '#8a3a50', moon: '#ffd2a0', far: '#4a1c3c', near: '#33132e', ground: '#220d22', glow: '#ff7a5a', night: 0.3 },
  { top: '#14396b', bot: '#e9915a', moon: '#fff0b8', far: '#5a3a6a', near: '#3c2552', ground: '#2a1a3a', glow: '#ffc36b', night: 0 },
  { top: '#04141c', bot: '#0f5058', moon: '#e0fff4', far: '#0b3a44', near: '#082a34', ground: '#051d26', glow: '#5ff0d0', night: 1 },
];
const hex = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => { const x = hex(a), y = hex(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
function pal(dist: number): Pal {
  const f = dist / 16000, i = Math.floor(f) % PALS.length, t = f - Math.floor(f), a = PALS[i], b = PALS[(i + 1) % PALS.length];
  const e = t < 0.7 ? 0 : (t - 0.7) / 0.3; // hold each palette, then blend
  return { top: mix(a.top, b.top, e), bot: mix(a.bot, b.bot, e), moon: mix(a.moon, b.moon, e), far: mix(a.far, b.far, e), near: mix(a.near, b.near, e), ground: mix(a.ground, b.ground, e), glow: mix(a.glow, b.glow, e), night: a.night + (b.night - a.night) * e };
}

// ---------- fixed stars ----------
const stars = Array.from({ length: 70 }, (_, i) => ({ x: (i * 97.3) % 1, y: ((i * 53.7) % 1) * 0.6, r: 0.6 + ((i * 31) % 10) / 10 * 1.4, p: i * 1.7 }));

// ---------- drawing ----------
function dune(par: number, amp: number, base: number, freq: number, color: string) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, H);
  const off = w.dist * par;
  for (let x = 0; x <= W + 8; x += 8) {
    const wx = x / S + off;
    ctx.lineTo(x, base - (Math.sin(wx * freq) * 0.6 + Math.sin(wx * freq * 2.3 + 1.7) * 0.4) * amp * S);
  }
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
}
function drawBackground() {
  const p = pal(w.dist);
  const g = ctx.createLinearGradient(0, 0, 0, GY); g.addColorStop(0, p.top); g.addColorStop(1, p.bot);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const tm = performance.now() / 1000;
  ctx.fillStyle = '#fff';
  for (const s of stars) { ctx.globalAlpha = (0.35 + 0.35 * Math.sin(tm * 1.5 + s.p)) * p.night; ctx.beginPath(); ctx.arc(((s.x * W) - w.dist * 0.01 * S + W * 4) % W, s.y * GY, s.r, 0, 6.3); ctx.fill(); }
  ctx.globalAlpha = 1;
  // giant moon with halo
  const mx = W * 0.72, my = GY * 0.42, mr = Math.min(W, GY) * 0.17;
  const halo = ctx.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 3.2); halo.addColorStop(0, p.glow + '55'); halo.addColorStop(1, p.glow + '00');
  ctx.fillStyle = halo; ctx.fillRect(0, 0, W, GY);
  ctx.fillStyle = p.moon; ctx.beginPath(); ctx.arc(mx, my, mr, 0, 6.3); ctx.fill();
  ctx.fillStyle = `rgba(0,0,0,${0.08 * p.night})`; for (const [dx, dy, r] of [[-0.3, -0.2, 0.18], [0.25, 0.1, 0.24], [-0.1, 0.35, 0.12]]) { ctx.beginPath(); ctx.arc(mx + dx * mr, my + dy * mr, r * mr, 0, 6.3); ctx.fill(); }
  dune(0.05, 38, GY - 20 * S, 0.006, p.far);
  dune(0.2, 26, GY + 4 * S, 0.011, p.near);
  // ground band
  ctx.fillStyle = p.ground; ctx.fillRect(0, GY, W, H - GY);
  ctx.fillStyle = p.glow + '66'; ctx.fillRect(0, GY, W, 2);
  // sand streaks
  ctx.fillStyle = 'rgba(255,255,255,.07)';
  for (let i = 0; i < 18; i++) { const x = (((i * 173) % 1000) - w.dist * 1.0 * (0.6 + (i % 3) * 0.25)) ; const xx = ((x % 1000) + 1000) % 1000 / 1000 * (W + 200) - 100; ctx.fillRect(xx, GY + (8 + (i * 37) % 80) * S * 0.5, (14 + (i % 4) * 10) * S * 0.6, 2); }
}
function px(x: number) { return x * S; }
function drawObstacle(o: G.Obs) {
  const p = pal(w.dist);
  const x = px(o.x), y = GY - px(o.y), wd = px(o.w), h = px(o.h);
  ctx.save();
  if (o.type === 'cactus' || o.type === 'cactus2' || o.type === 'tall') {
    const n = o.type === 'cactus2' ? 2 : 1, cw = o.type === 'cactus2' ? wd / 2 : wd;
    for (let k = 0; k < n; k++) {
      const cx = x + k * cw, hh = h * (k ? 0.78 : 1);
      ctx.fillStyle = '#0b2a2a'; ctx.strokeStyle = p.glow + 'aa'; ctx.lineWidth = 2;
      rr(cx + cw * 0.28, GY - hh, cw * 0.44, hh, cw * 0.22);
      if (hh > 40 * S) { // arms
        rr(cx, GY - hh * 0.62, cw * 0.38, hh * 0.12, cw * 0.06); rr(cx, GY - hh * 0.62 - hh * 0.2, cw * 0.14, hh * 0.32, cw * 0.07);
        rr(cx + cw * 0.62, GY - hh * 0.5, cw * 0.38, hh * 0.12, cw * 0.06); rr(cx + cw * 0.86, GY - hh * 0.5 - hh * 0.22, cw * 0.14, hh * 0.34, cw * 0.07);
      }
    }
  } else if (o.type === 'spikes') {
    ctx.fillStyle = '#1a0f33'; ctx.strokeStyle = p.glow + 'cc'; ctx.lineWidth = 2;
    const n = 5, sw = wd / n;
    for (let k = 0; k < n; k++) { const hh = h * (k % 2 ? 0.75 : 1); ctx.beginPath(); ctx.moveTo(x + k * sw, y); ctx.lineTo(x + k * sw + sw / 2, y - hh); ctx.lineTo(x + (k + 1) * sw, y); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  } else if (o.type === 'boulder') {
    const r = h / 2; ctx.translate(x + r, y - r); ctx.rotate(-w.t * 3);
    ctx.fillStyle = '#2a2342'; ctx.strokeStyle = p.glow + 'aa'; ctx.lineWidth = 2;
    ctx.beginPath(); for (let k = 0; k < 9; k++) { const a = k / 9 * 6.283, rr2 = r * (0.85 + ((k * 7) % 3) * 0.08); ctx.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2); } ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.beginPath(); ctx.moveTo(-r * 0.4, -r * 0.2); ctx.lineTo(r * 0.1, r * 0.1); ctx.lineTo(r * 0.3, r * 0.5); ctx.stroke();
  } else if (o.type === 'weed') {
    const r = h / 2; ctx.translate(x + r, y - r); ctx.rotate(-w.t * 6);
    ctx.strokeStyle = '#c9923f'; ctx.lineWidth = 2; ctx.fillStyle = 'rgba(80,40,10,.5)';
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.3); ctx.fill(); ctx.stroke();
    for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(0, 0, r * (0.35 + i * 0.1), i, i + 3.4); ctx.stroke(); }
  } else { // bat: glowing wisp-bat with flapping wings
    const f = Math.sin(w.t * 18) * 0.7;
    ctx.translate(x + wd / 2, y - h / 2);
    ctx.fillStyle = '#1b0f3a'; ctx.strokeStyle = '#c58cff'; ctx.lineWidth = 2;
    for (const sgn of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(sgn * wd * 0.35, -h * (0.9 + f), sgn * wd * 0.62, -h * 0.1 + f * h * 0.4); ctx.quadraticCurveTo(sgn * wd * 0.35, h * 0.1, 0, h * 0.35); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    ctx.beginPath(); ctx.ellipse(0, 0, wd * 0.14, h * 0.4, 0, 0, 6.3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff5ad8'; ctx.beginPath(); ctx.arc(-3 * S, -2 * S, 1.6 * S, 0, 6.3); ctx.arc(3 * S, -2 * S, 1.6 * S, 0, 6.3); ctx.fill();
  }
  ctx.restore();
}
function rr(x: number, y: number, w2: number, h: number, r: number) {
  ctx.beginPath(); ctx.roundRect(x, y, w2, h, r); ctx.fill(); ctx.stroke();
}
function drawFox() {
  const f = w.fox, p = pal(w.dist);
  const FOX = skin.fur, FOX2 = skin.belly, FOXD = skin.dark, scarf = skin.scarf ?? p.glow;
  const fx = px(G.FOX_X + 17), fy = GY - px(f.y);
  const run = f.grounded && !w.dead;
  const ph = w.dist * 0.075;
  const duck = f.duck && f.grounded;
  ctx.save(); ctx.translate(fx, fy); ctx.scale(S, S);
  if (w.dead) { ctx.translate(0, -8); ctx.rotate(-1.35 + Math.sin((performance.now() - deadAt) / 90) * 0.04); }
  if (duck) ctx.scale(1.18, 0.62);
  // scarf (behind)
  ctx.strokeStyle = scarf; ctx.shadowColor = scarf; ctx.shadowBlur = 12; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(10, -28);
  for (let i = 1; i <= 8; i++) ctx.lineTo(10 - i * 6.5, -28 + Math.sin(w.t * 14 - i * 0.7) * (2 + i * 0.7) + (f.grounded ? 0 : -f.vy * 0.004 * i) + i * (duck ? 0 : 0.6));
  ctx.stroke(); ctx.shadowBlur = 0;
  // tail
  const tw = Math.sin(w.t * 10) * 4;
  ctx.fillStyle = FOX; ctx.beginPath(); ctx.moveTo(-14, -24); ctx.quadraticCurveTo(-40, -34 + tw, -44, -18 + tw); ctx.quadraticCurveTo(-28, -16, -14, -18); ctx.fill();
  ctx.fillStyle = skin.tip; ctx.beginPath(); ctx.moveTo(-34, -29 + tw); ctx.quadraticCurveTo(-46, -24 + tw, -44, -18 + tw); ctx.quadraticCurveTo(-38, -20 + tw, -34, -29 + tw); ctx.fill();
  // legs
  ctx.strokeStyle = FOXD; ctx.lineWidth = 5.5; ctx.lineCap = 'round';
  const leg = (hx: number, a: number) => {
    const sw = run ? Math.sin(ph + a) * 11 : f.vy > 0 ? (a ? -8 : 7) : (a ? 5 : -6);
    const lift = run ? Math.max(0, Math.cos(ph + a)) * 5 : 4;
    ctx.beginPath(); ctx.moveTo(hx, -16); ctx.lineTo(hx + sw, -2 - lift); ctx.stroke();
  };
  leg(-12, 0); leg(12, Math.PI); ctx.strokeStyle = mix(FOXD, '#000000', 0.2); leg(-6, Math.PI); leg(18, 0);
  // body
  ctx.fillStyle = FOX; ctx.beginPath(); ctx.ellipse(2, -24, 23, 13, 0, 0, 6.3); ctx.fill();
  ctx.fillStyle = FOX2; ctx.beginPath(); ctx.ellipse(6, -19, 15, 6, 0, 0, 6.3); ctx.fill();
  // head
  ctx.fillStyle = FOX; ctx.beginPath(); ctx.arc(22, -35 + (duck ? 3 : 0), 11, 0, 6.3); ctx.fill();
  ctx.beginPath(); ctx.moveTo(14, -42); ctx.lineTo(15, -58); ctx.lineTo(24, -44); ctx.fill();
  ctx.beginPath(); ctx.moveTo(23, -44); ctx.lineTo(30, -58); ctx.lineTo(32, -40); ctx.fill();
  ctx.fillStyle = FOX2; ctx.beginPath(); ctx.moveTo(28, -34); ctx.lineTo(41, -31); ctx.lineTo(28, -26); ctx.fill();
  ctx.fillStyle = '#2a1200'; ctx.beginPath(); ctx.arc(41, -31, 2, 0, 6.3); ctx.fill();
  if (w.dead) { ctx.strokeStyle = '#2a1200'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(23, -40); ctx.lineTo(29, -34); ctx.moveTo(29, -40); ctx.lineTo(23, -34); ctx.stroke(); }
  else { ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(26, -37, 3.2, 0, 6.3); ctx.fill(); ctx.fillStyle = '#2a1200'; ctx.beginPath(); ctx.arc(27, -37, 1.7, 0, 6.3); ctx.fill(); }
  ctx.restore();
}
function drawRuins() {
  const p = pal(w.dist), stone = mix(p.near, '#d9b27a', 0.45), dark = mix(p.near, '#000000', 0.25), lit = mix(stone, p.moon, 0.45);
  for (const s of w.slabs) {
    const x = px(s.x), y = GY - px(s.y), wd = px(s.w), th = px(15);
    if (x > W + 20 + px(G.TRIM) || x + wd < -20) continue;
    // pillars stand behind the runner, dim enough to see obstacles in front of them
    const n = Math.max(2, Math.round(s.w / 130));
    for (let i = 0; i < n; i++) { const cx = x + wd * (i + 0.5) / n; ctx.fillStyle = dark; ctx.globalAlpha = 0.55; ctx.fillRect(cx - px(8), y + th, px(16), GY - y - th); ctx.fillRect(cx - px(12), y + th, px(24), px(7)); }
    ctx.globalAlpha = 1;
    ctx.fillStyle = stone; ctx.beginPath(); ctx.roundRect(x, y, wd, th, px(4)); ctx.fill();
    ctx.fillStyle = lit; ctx.beginPath(); ctx.roundRect(x, y, wd, px(4), px(2)); ctx.fill();
    ctx.strokeStyle = dark; ctx.globalAlpha = 0.5; ctx.lineWidth = 1.5; ctx.beginPath(); for (let k = 1; k * 44 < s.w; k++) { ctx.moveTo(x + px(k * 44), y + px(4)); ctx.lineTo(x + px(k * 44), y + th); } ctx.stroke(); ctx.globalAlpha = 1;
    if (s.first) signpost(x - w.speed * 0.3 * S, s);
  }
}
/** The sign at the fork: up for a feather, low for the shield (or gems). */
function signpost(x: number, s: G.Slab) {
  const low = w.pick.find(q => q.y === 26 && q.x > s.x)?.kind ?? 'gem';
  ctx.fillStyle = '#7a4a26'; ctx.fillRect(x - px(3), GY - px(92), px(6), px(92));
  const board = (y: number, up: boolean) => {
    ctx.save(); ctx.translate(x, GY - px(y)); ctx.rotate(up ? -0.32 : 0.04);
    ctx.fillStyle = '#c98d4e'; ctx.strokeStyle = '#5a3216'; ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(px(-24), px(-13)); ctx.lineTo(px(24), px(-13)); ctx.lineTo(px(38), 0); ctx.lineTo(px(24), px(13)); ctx.lineTo(px(-24), px(13)); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (up) feather(0, 0, px(11)); else if (low === 'shield') badge(0, 0, px(10)); else { ctx.fillStyle = '#5fe8d2'; ctx.beginPath(); ctx.moveTo(0, px(-9)); ctx.lineTo(px(7), 0); ctx.lineTo(0, px(9)); ctx.lineTo(px(-7), 0); ctx.closePath(); ctx.fill(); }
    ctx.restore();
  };
  board(82, true); board(48, false);
}
function badge(x: number, y: number, r: number) {
  ctx.fillStyle = '#e4f3ff'; ctx.strokeStyle = '#3f7fc0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.8, y - r * 0.55); ctx.lineTo(x + r * 0.6, y + r * 0.5); ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.6, y + r * 0.5); ctx.lineTo(x - r * 0.8, y - r * 0.55); ctx.closePath(); ctx.fill(); ctx.stroke();
}
function feather(x: number, y: number, r: number) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(0.6);
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(0, -r * 1.2); ctx.quadraticCurveTo(r * 0.75, -r * 0.3, 0, r * 0.75); ctx.quadraticCurveTo(-r * 0.75, -r * 0.3, 0, -r * 1.2); ctx.fill();
  ctx.fillStyle = '#ffd28a'; ctx.beginPath(); ctx.moveTo(0, -r * 1.2); ctx.quadraticCurveTo(r * 0.5, -r * 0.7, r * 0.34, -r * 0.35); ctx.lineTo(0, -r * 0.6); ctx.fill();
  ctx.strokeStyle = '#b98a4a'; ctx.lineWidth = Math.max(1, r * 0.12); ctx.beginPath(); ctx.moveTo(0, -r * 0.9); ctx.lineTo(0, r * 1.2); ctx.stroke();
  ctx.restore();
}
function drawPicks() {
  const p0 = pal(w.dist);
  for (const p of w.pick) {
    const x = px(p.x), y = GY - px(p.y) + Math.sin(w.t * 4 + p.x * 0.05) * 3 * S, r = (p.kind === 'gem' ? 9 : 13) * S;
    ctx.save(); ctx.translate(x, y); ctx.shadowColor = p.kind === 'gem' ? '#7ef0e0' : p.kind === 'magnet' ? '#ff5a78' : p.kind === 'feather' ? '#ffd28a' : '#9ad0ff'; ctx.shadowBlur = 14;
    if (p.kind === 'feather') { ctx.fillStyle = 'rgba(255,210,138,.22)'; ctx.beginPath(); ctx.arc(0, 0, r * 1.3, 0, 6.3); ctx.fill(); ctx.shadowBlur = 0; feather(0, 0, r); }
    else if (p.kind === 'gem') {
      ctx.rotate(0.15 * Math.sin(w.t * 3)); ctx.scale(Math.abs(Math.cos(w.t * 2.6 + p.x * 0.02)) * 0.45 + 0.55, 1);
      ctx.fillStyle = '#5fe8d2'; ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.8, 0); ctx.lineTo(0, r); ctx.lineTo(-r * 0.8, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r * 0.8, 0); ctx.lineTo(0, -r * 0.1); ctx.closePath(); ctx.fill();
    } else if (p.kind === 'magnet') { // horseshoe magnet
      ctx.fillStyle = 'rgba(255,90,120,.18)'; ctx.beginPath(); ctx.arc(0, 0, r * 1.15, 0, 6.3); ctx.fill();
      ctx.lineWidth = r * 0.55; ctx.lineCap = 'butt'; ctx.strokeStyle = '#ff5a78';
      ctx.beginPath(); ctx.arc(0, -r * 0.05, r * 0.6, Math.PI, 0); ctx.lineTo(r * 0.6, r * 0.5); ctx.moveTo(-r * 0.6, -r * 0.05); ctx.lineTo(-r * 0.6, r * 0.5); ctx.stroke();
      ctx.strokeStyle = '#f4ecff'; ctx.beginPath(); ctx.moveTo(-r * 0.6, r * 0.5); ctx.lineTo(-r * 0.6, r * 0.8); ctx.moveTo(r * 0.6, r * 0.5); ctx.lineTo(r * 0.6, r * 0.8); ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(120,190,255,.25)'; ctx.strokeStyle = '#9ad0ff'; ctx.lineWidth = 2.5 * S;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#d6ecff'; ctx.beginPath(); ctx.moveTo(0, -r * 0.55); ctx.lineTo(r * 0.45, -r * 0.2); ctx.lineTo(r * 0.3, r * 0.4); ctx.lineTo(0, r * 0.62); ctx.lineTo(-r * 0.3, r * 0.4); ctx.lineTo(-r * 0.45, -r * 0.2); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  void p0;
}
function drawShield() {
  if (!w.shield && w.inv <= 0) return;
  const f = w.fox, x = px(G.FOX_X + 18), y = GY - px(f.y) - px(f.duck && f.grounded ? 12 : 24), r = px(f.duck && f.grounded ? 34 : 40);
  ctx.save(); ctx.globalAlpha = w.shield ? 0.75 : Math.min(1, w.inv * 2) * Math.abs(Math.sin(w.t * 30)); ctx.strokeStyle = '#9ad0ff'; ctx.fillStyle = 'rgba(130,190,255,.14)'; ctx.lineWidth = 3 * S; ctx.shadowColor = '#9ad0ff'; ctx.shadowBlur = 16;
  ctx.beginPath(); ctx.arc(x, y, r * (1 + Math.sin(w.t * 6) * 0.03), 0, 6.3); ctx.fill(); ctx.stroke(); ctx.restore();
}
function drawMagnet() {
  if (w.magnet <= 0) return;
  const f = w.fox, x = px(G.FOX_X + 18), y = GY - px(f.y) - 24 * S;
  ctx.save(); ctx.strokeStyle = '#ff5a78'; ctx.lineWidth = 2 * S; ctx.shadowColor = '#ff5a78'; ctx.shadowBlur = 12;
  for (let i = 0; i < 3; i++) { const k = ((w.t * 1.2 + i / 3) % 1); ctx.globalAlpha = (1 - k) * 0.5; ctx.beginPath(); ctx.arc(x, y, px(40 + k * (G.MAGNET_RANGE - 40)), 0, 6.3); ctx.stroke(); }
  ctx.restore();
}
function drawParts(dt: number) {
  for (const q of parts) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 300 * dt; }
  parts = parts.filter(q => q.life > 0);
  for (const q of parts) { ctx.globalAlpha = Math.max(0, q.life / q.max) * 0.8; ctx.fillStyle = q.c; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * S, 0, 6.3); ctx.fill(); }
  ctx.globalAlpha = 1;
}
let seenFeathers = 0, seenAir = 0, seenGems = 0, seenShield = false, seenSaves = 0;
function sparkle(c: string, n = 8) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, v = 60 + Math.random() * 160; parts.push({ x: px(G.FOX_X + 18), y: GY - px(w.fox.y) - 24 * S, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: 0.5, max: 0.5, r: 2 + Math.random() * 2, c }); }
}
function dust(n: number, big = false) {
  const p = pal(w.dist);
  for (let i = 0; i < n; i++) parts.push({ x: px(G.FOX_X + 8) + Math.random() * 10, y: GY - px(w.fox.grounded ? w.fox.y : 0) - 2, vx: -(40 + Math.random() * 120) * (big ? 1.4 : 0.8), vy: -(10 + Math.random() * (big ? 90 : 40)), life: 0.4 + Math.random() * 0.3, max: 0.7, r: 1.5 + Math.random() * 2.5, c: i % 3 ? '#d9b27a' : p.glow });
}

// ---------- short tips and the feather counter ----------
let tellTimer = 0, forkTold = false;
function tell(text: string) {
  $('tell').textContent = text; $('tell').hidden = !text;
  clearTimeout(tellTimer); if (text) tellTimer = window.setTimeout(() => { $('tell').hidden = true; }, 4500);
}
/** In the first few runs: how to jump at the start, and how to duck when the first bat is on its way. */
const coarse = matchMedia('(pointer: coarse)').matches;
let toldJump = false, toldDuck = false;
function teach() {
  if (runs > 3) return;
  if (!toldJump) { toldJump = true; if (!store.getItem('dunedash.ducked')) tell(coarse ? 'Tap to jump. Hold for a higher jump' : 'Space to jump. Hold it to jump higher'); }
  if (w.fox.duck && w.obs.some(o => o.type === 'bat' && o.x < 400)) store.setItem('dunedash.ducked', '1');
  if (!toldDuck && !w.slabs.length && w.obs.some(o => o.type === 'bat')) { toldDuck = true; if (!store.getItem('dunedash.ducked')) tell(coarse ? 'A bat! Hold the bottom of the screen to duck' : 'A bat! Hold ↓ to duck'); }
}
const FEATHER_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 3C11 4 6 9 6 17c8 0 13-5 14-14z" fill="#fff"/><path d="M20 3c-4 .5-7 2-9 4l5 1z" fill="#ffd28a"/><path d="M17 6 4 20" stroke="#b98a4a" stroke-width="1.6" stroke-linecap="round"/></svg>';
function showFeathers() { const el = $('feathers'); el.hidden = w.feathers === 0; el.innerHTML = FEATHER_SVG.repeat(w.feathers); el.setAttribute('aria-label', `${w.feathers} extra jumps`); }

// ---------- loop ----------
const DT = 1 / 120; let acc = 0, last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (phase === 'play') {
    acc += dt;
    while (acc >= DT) {
      jumpBuf = Math.max(0, jumpBuf - DT);
      // a press in the air uses a feather, unless the fox is about to land: then it waits and becomes a normal jump
      const under = Math.max(0, ...w.slabs.filter(s => s.y <= w.fox.y && s.x < G.FOX_X + 29 && s.x + s.w > G.FOX_X + 5).map(s => s.y));
      const landing = w.fox.vy < 0 && w.fox.y - under < -w.fox.vy * 0.09;
      const press = jumpBuf > 0 && (w.fox.grounded || w.coyote > 0 || w.feathers > 0 && !landing);
      if (press) jumpBuf = 0;
      G.step(w, DT, { jumpPressed: press, jumpHeld, duck: duckKey || duckTouch });
      if (press) { A.sfx('jump'); dust(4); }
      if (w.gems > seenGems) { seenGems = w.gems; A.sfx('gem', w.gems); sparkle('#7ef0e0'); }
      if (w.airJumps > seenAir) { seenAir = w.airJumps; sparkle('#ffffff', 12); if (!store.getItem('dunedash.flew')) { store.setItem('dunedash.flew', '1'); tell(''); } }
      if (w.feathers > seenFeathers) { A.sfx('shield'); sparkle('#ffd28a', 14); if (!store.getItem('dunedash.flew')) tell('Feather! Jump again while you\'re in the air'); }
      if (w.feathers !== seenFeathers) { seenFeathers = w.feathers; showFeathers(); }
      if (w.shield && !seenShield) A.sfx('shield');
      seenShield = w.shield;
      if (w.saves > seenSaves) { seenSaves = w.saves; A.sfx('pop'); flash = 1; sparkle('#9ad0ff', 22); }
      if (w.fox.grounded && !wasGrounded) { A.sfx('land'); dust(6, true); }
      if (w.fox.duck && w.fox.grounded && !wasDuck) A.sfx('duck');
      wasGrounded = w.fox.grounded; wasDuck = w.fox.duck && w.fox.grounded;
      if (w.fox.grounded && Math.random() < 0.25) dust(1);
      if (!forkTold && w.slabs[0]?.first && w.slabs[0].x < G.WORLD_W * 0.8 && w.slabs[0].x > G.FOX_X) { forkTold = true; if (!store.getItem('dunedash.flew')) { toldDuck = true; tell(`Hold jump for the high road, or stay low: hold ${coarse ? 'the bottom of the screen' : '↓'} to duck`); } }
      if (w.dead && hooks.invincible) { w.dead = false; w.obs = w.obs.filter(o => o.x > G.FOX_X + 80 || o.x + o.w < G.FOX_X - 20); }
      if (w.dead) { die(); break; }
      acc -= DT;
    }
    teach();
    const sc = G.score(w); $('score').textContent = String(sc); if (sc > (daily ? meta.dailyBest(dayKey) : best)) $('best').textContent = String(sc);
    const ring = $('mag-ring'); ring.hidden = w.magnet <= 0;
    if (w.magnet > 0) ring.style.setProperty('--p', String(Math.round(w.magnet / G.MAGNET_TIME * 360)));
    if (w.magnet > seenMagnet) { A.sfx('shield'); sparkle('#ff5a78', 16); }
    seenMagnet = w.magnet;
    const m = Math.floor(sc / 100);
    if (m > lastMilestone) { lastMilestone = m; flash = 1; A.sfx('ding', m); }
    A.setMusicSpeed(1 + (w.speed - G.SPEED0) / (G.SPEED_MAX - G.SPEED0) * 0.22);
  }
  if (up) S += (W / G.upView(phase === 'ready' ? G.SPEED0 : w.speed) - S) * Math.min(1, dt * 4);
  cam += (Math.max(0, Math.min(1, (w.fox.y - 80) / 60)) * 56 - cam) * Math.min(1, dt * 5);
  GY = H * 0.74 + cam * S;
  flash = Math.max(0, flash - dt * 2.5);
  ctx.save();
  if (phase === 'dead') { const k = Math.max(0, 1 - (now - deadAt) / 350); ctx.translate((Math.random() - .5) * 10 * k, (Math.random() - .5) * 10 * k); }
  drawBackground();
  ctx.save(); if (up) ctx.translate(-px(G.TRIM), 0);
  drawRuins();
  for (const o of w.obs) drawObstacle(o);
  for (const o of w.high) drawObstacle(o);
  drawPicks();
  drawParts(dt);
  drawFox();
  drawShield();
  drawMagnet();
  ctx.restore();
  if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash * 0.12})`; ctx.fillRect(0, 0, W, H); }
  if (phase === 'play' && w.speed > 480) { // speed streaks
    ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 1;
    for (let i = 0; i < 8; i++) { const y = GY * (0.1 + ((i * 0.137 + w.t * 0.3) % 0.8)), x = ((i * 313 - w.dist * 2.5 * S) % (W + 300) + W + 300) % (W + 300) - 150; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 70 * S * (w.speed / 800), y); ctx.stroke(); }
  }
  ctx.restore();
  requestAnimationFrame(frame);
}

// ---------- flow ----------
const show = (id: string) => { $(id).hidden = false; }, hide = (id: string) => { $(id).hidden = true; };
function begin(isDaily = false) {
  daily = isDaily === true; dayKey = todayKey();
  w = G.newWorld(daily ? dailySeed(dayKey) : Math.floor(Math.random() * 1e6)); seenMagnet = 0; $('mag-ring').hidden = true; parts = []; seenGems = 0; seenShield = false; seenSaves = 0; seenFeathers = 0; seenAir = 0; forkTold = false; toldJump = toldDuck = false; showFeathers(); tell(''); lastMilestone = 0; wasGrounded = true; jumpBuf = 0;
  $('score').textContent = '0'; $('best').textContent = String(daily ? meta.dailyBest(dayKey) : best); $('best-l').textContent = daily ? 'Daily best' : 'Best';
  ['start', 'over', 'pause'].forEach(hide); show('hud'); show('touch');
  phase = 'play'; acc = 0; last = performance.now();
  A.unlock(); A.sfx('click');
  setTimeout(() => $('touch').hidden = true, 6000);
}
/** Saves the score and gems of the run that just ended. Call once per run. */
function saveRun() {
  const sc = G.score(w); runs++; store.setItem('dunedash.runs', String(runs));
  meta.deposit(w.gems);
  let isBest: boolean;
  if (daily) isBest = meta.recordDaily(dayKey, sc);
  else { isBest = sc > best; if (isBest) { best = sc; store.setItem('dunedash.best', String(best)); } }
  return { sc, isBest };
}
function die() {
  tell(''); phase = 'dead'; deadAt = performance.now(); A.sfx('die');
  const { sc, isBest } = saveRun();
  const shownBest = daily ? meta.dailyBest(dayKey) : best;
  $('best').textContent = String(shownBest);
  setTimeout(() => {
    if (phase !== 'dead') return;
    $('over-title').textContent = isBest && sc > 0 ? (daily ? 'New daily best!' : 'New best!') : ['Tripped!', 'Ouch!', 'Sandy landing.'][runs % 3];
    $('over-score').textContent = String(sc);
    $('over-text').textContent = (isBest ? 'You beat your record.' : `${daily ? 'Daily best' : 'Best'}: ${shownBest} · top speed ×${(w.speed / G.SPEED0).toFixed(1)}`) + (w.gems ? `\n+${w.gems} gem${w.gems === 1 ? '' : 's'} · ${meta.bank} banked` : '');
    $('again-btn').textContent = daily ? 'Run daily again' : 'Run again';
    show('over');
  }, 650);
}
function pause(on: boolean) {
  if (on && phase === 'play') { phase = 'pause'; refreshPause(); show('pause'); }
  else if (!on && phase === 'pause') { hide('pause'); phase = 'play'; last = performance.now(); acc = 0; }
}
function toMenu() { if (phase === 'pause') saveRun(); daily = false; ['over', 'pause'].forEach(hide); hide('hud'); hide('touch'); tell(''); phase = 'ready'; w = G.newWorld(1); w.obs = []; w.gap = 1e9; refreshRecords(); show('start'); }
function refreshSkins() {
  skin = meta.selected; $('bank').textContent = `${meta.bank} gems banked`;
  const row = $('skins'); row.textContent = '';
  for (const k of SKINS) {
    const owned = meta.owned(k.id), b = document.createElement('button');
    b.type = 'button'; b.className = 'skin'; b.dataset.id = k.id; b.setAttribute('aria-pressed', String(owned && skin.id === k.id));
    const sw = document.createElement('i'); sw.style.background = `linear-gradient(135deg, ${k.fur} 50%, ${k.scarf ?? '#5ff0d0'} 50%)`;
    const nm = document.createElement('span'); nm.textContent = k.name;
    const st = document.createElement('small');
    st.textContent = owned ? (skin.id === k.id ? 'Selected' : 'Owned') : k.lifetime !== undefined ? `Bank ${k.lifetime} lifetime` : `${k.cost} gems`;
    if (!owned && !meta.canBuy(k.id)) b.classList.add('locked');
    b.append(sw, nm, st);
    b.onclick = () => { if (!owned) { if (meta.buy(k.id)) { meta.select(k.id); A.sfx('gem', 3); } } else meta.select(k.id); refreshSkins(); };
    row.append(b);
  }
}
function refreshRecords() { refreshSkins(); const db = meta.dailyBest(todayKey()); $('daily-best').textContent = db ? `Today's best ${db}` : 'Same course for everyone today'; $('records').textContent = best ? `Best ${best} · ${runs} run${runs === 1 ? '' : 's'}` : 'No runs yet. Beat 100 to see the dunes change.'; }
function refreshPause() {
  const p = A.getPrefs();
  $('music-btn').setAttribute('aria-pressed', String(p.music)); $('sfx-btn').setAttribute('aria-pressed', String(p.sfx));
}
function pressJump() { jumpHeld = true; jumpBuf = 0.12; }

$('play-btn').onclick = () => begin(); $('daily-btn').onclick = () => begin(true); $('again-btn').onclick = () => { if (performance.now() - deadAt > 500) begin(daily); };
$('over-menu').onclick = toMenu; $('quit-btn').onclick = toMenu;
$('pause-btn').onclick = () => pause(true); $('resume-btn').onclick = () => pause(false);
$('mute-btn').onclick = () => { const on = !(A.getPrefs().music || A.getPrefs().sfx); A.setMusic(on); A.setSfx(on); $('mute-btn').classList.toggle('off', !on); };
$('music-btn').onclick = () => { A.setMusic(!A.getPrefs().music); refreshPause(); };
$('sfx-btn').onclick = () => { A.setSfx(!A.getPrefs().sfx); refreshPause(); };

let tabbed = false;   // moving between buttons with Tab, not the mouse (:focus-visible also matches a clicked button once a key is pressed)
addEventListener('pointerdown', () => { tabbed = false; }, true);
addEventListener('keydown', e => {
  if (e.repeat && ['Space', 'ArrowUp', 'KeyW'].includes(e.code)) { e.preventDefault(); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') { if (phase === 'play' || phase === 'pause') pause(phase === 'play'); return; }
  if (e.code === 'Tab') tabbed = true;
  // a button reached with Tab does its own job (during a run these keys always jump)
  if (tabbed && phase !== 'play' && ['Space', 'Enter'].includes(e.code) && e.target instanceof Element && e.target.matches('.overlay button')) return;
  if (['Space', 'ArrowUp', 'KeyW', 'Enter'].includes(e.code)) {
    e.preventDefault();
    if (phase === 'ready') begin();
    else if (phase === 'dead') { if (performance.now() - deadAt > 500 && !$('over').hidden) begin(daily); }
    else if (phase === 'play') { A.unlock(); pressJump(); }
    else if (phase === 'pause' && e.code === 'Enter') pause(false);
  } else if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); duckKey = true; }
});
addEventListener('keyup', e => {
  if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) jumpHeld = false;
  if (e.code === 'ArrowDown' || e.code === 'KeyS') duckKey = false;
});
const ptrs = new Map<number, 'jump' | 'duck'>();
cv.addEventListener('pointerdown', e => {
  if (phase !== 'play') return;
  A.unlock();
  const kind = e.clientY > H * 0.8 ? 'duck' : 'jump';
  ptrs.set(e.pointerId, kind);
  if (kind === 'duck') duckTouch = true; else pressJump();
  cv.setPointerCapture(e.pointerId);
});
const release = (e: PointerEvent) => {
  const k = ptrs.get(e.pointerId); ptrs.delete(e.pointerId);
  if (k === 'duck' && ![...ptrs.values()].includes('duck')) duckTouch = false;
  if (k === 'jump' && ![...ptrs.values()].includes('jump')) jumpHeld = false;
};
cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
// Clicking into another window pauses too. Any held key or touch is let go, because its keyup will go to the other window.
addEventListener('blur', () => { jumpHeld = false; duckKey = false; duckTouch = false; ptrs.clear(); pause(true); });

// ---------- boot ----------
w.obs = []; w.gap = 1e9; refreshRecords(); $('best').textContent = String(best);
(window as unknown as Record<string, unknown>).__dd = {
  get world() { return w; }, get phase() { return phase; }, hooks, G, begin, meta, get daily() { return daily; },
  /** Test helper: act on the next obstacle like a careful player. */
  autoplay: (on: boolean) => { clearInterval(ap); if (on) ap = window.setInterval(() => {
    if (phase !== 'play') return;
    const o = w.obs.filter(q => q.x + q.w > G.FOX_X).sort((a, b) => a.x - b.x)[0]; if (!o) { duckKey = false; return; }
    const rel = w.speed + o.vx, d = o.x - (G.FOX_X + 29);
    if (o.type === 'bat') duckKey = d < rel * 0.5 && o.x + o.w > G.FOX_X - 10;
    else { duckKey = false; if (w.fox.grounded && d < rel * (o.type === 'tall' ? 0.27 : 0.22) && d > 0) { pressJump(); setTimeout(() => (jumpHeld = false), 400); } }
  }, 8); },
};
let ap = 0;
requestAnimationFrame(frame);
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {}));
}
