// Клавиатура, мышь и сенсорный экран сводятся к одному состоянию.
import { GRAZE, SIT } from '../shared/body.js';
const $ = (s) => document.querySelector(s);
export const isTouch = matchMedia('(pointer:coarse)').matches || /[?&]touch/.test(location.search);

export class Input {
  constructor(canvas) {
    this.c = canvas; this.on = false; this.yaw = 0; this.pitch = -0.12; this.sens = 1; this.keys = new Set();
    this.draw = false; this.act = 0; this.fire = false; this.tap = false; this.reload = false; this.slot = 2; this.runT = false; this.stick = [0, 0]; this.free = false; this.edge = 0;
    this.onpause = this.onshop = () => {};
    addEventListener('keydown', (e) => {
      if (!this.on || e.target.tagName === 'INPUT') return;
      if (['Tab', 'Space'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code); if (e.repeat) return;
      if (e.code === 'KeyQ') this.draw = !this.draw;
      if (e.code === 'KeyE') this.act = this.act === GRAZE ? 0 : GRAZE;
      if (e.code === 'KeyC') this.act = this.act === SIT ? 0 : SIT;
      if (e.code === 'KeyR') this.reload = true;
      if (/^Digit[123]$/.test(e.code)) this.slot = +e.code[5];
      if (e.code === 'KeyB') this.onshop();
      if ((e.code === 'Escape' || e.code === 'KeyP') && document.pointerLockElement !== canvas) this.onpause();
      if (/^(Key[WASD]|Arrow)/.test(e.code)) this.act = 0;
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.fire = false; });
    addEventListener('contextmenu', (e) => { if (this.on) e.preventDefault(); });
    document.addEventListener('pointerlockchange', () => { const l = document.pointerLockElement === canvas; if (!l && this.locked && this.on && !this.letgo) this.onpause(); this.locked = l; this.letgo = false; });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.on || isTouch) return;
      if (!this.locked && !this.free) { this.lock(); return; }
      if (e.button === 2) this.draw = !this.draw;
      if (e.button === 0) { if (this.draw) this.fire = this.tap = true; else this.draw = true; }
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.fire = false; });
    addEventListener('mousemove', (e) => {
      if (!this.on || isTouch || !(this.locked || this.free)) return;
      this.look(e.movementX * 0.0024, e.movementY * 0.0024);
      if (this.free) { const x = e.clientX / innerWidth; this.edge = x < 0.05 ? -1 : x > 0.95 ? 1 : 0; }
    });
    this.touch();
  }
  look(dx, dy) { this.yaw -= dx * this.sens; this.pitch = Math.max(-1.1, Math.min(0.7, this.pitch - dy * this.sens)); }
  /** Захват мыши; если страница его запрещает, камера крутится и без него. */
  lock() {
    if (isTouch || this.free) return;
    const no = () => { this.free = true; };
    try { const p = this.c.requestPointerLock(); if (p && p.catch) p.catch((e) => { if (e.name !== 'NotAllowedError' || !document.hasFocus() || window !== top) no(); }); } catch { no(); }
  }
  unlock() { if (this.locked) { this.letgo = true; document.exitPointerLock(); } }
  touch() {
    if (!isTouch) return;
    let mv = null, lk = null, ox = 0, oy = 0, lx = 0, ly = 0;
    const st = $('#stick'), nub = $('#stick i');
    const drag = (e) => {
      if (e.pointerId === mv) { let x = e.clientX - ox, y = e.clientY - oy; const l = Math.hypot(x, y), k = l > 42 ? 42 / l : 1; nub.style.transform = `translate(${x * k}px,${y * k}px)`; this.stick = l > 12 ? [x / l, y / l] : [0, 0]; if (l > 12) this.act = 0; }
      if (e.pointerId === lk) { this.look((e.clientX - lx) * 0.006, (e.clientY - ly) * 0.005); lx = e.clientX; ly = e.clientY; }
    };
    this.c.addEventListener('pointerdown', (e) => {
      if (!this.on) return;
      if (e.clientX < innerWidth * 0.42 && mv === null) { mv = e.pointerId; const r = st.getBoundingClientRect(); ox = r.left + r.width / 2; oy = r.top + r.height / 2; drag(e); } else if (lk === null) { lk = e.pointerId; lx = e.clientX; ly = e.clientY; }
    });
    addEventListener('pointermove', drag);
    const up = (e) => { if (e.pointerId === mv) { mv = null; this.stick = [0, 0]; nub.style.transform = ''; } if (e.pointerId === lk) lk = null; };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
    for (const b of document.querySelectorAll('#touch button')) {
      const k = b.dataset.k;
      b.addEventListener('pointerdown', (e) => {
        if (k === 'fire') { if (this.draw) this.fire = this.tap = true; else this.draw = true; if (lk === null) { lk = e.pointerId; lx = e.clientX; ly = e.clientY; } }
        if (k === 'draw') this.draw = !this.draw;
        if (k === 'run') this.runT = !this.runT;
        if (k === 'graze') this.act = this.act === GRAZE ? 0 : GRAZE;
        if (k === 'sit') this.act = this.act === SIT ? 0 : SIT;
        if (k === 'swap') this.slot = this.slot % 3 + 1;
        if (k === 'reload') this.reload = true;
        if (k === 'pause') this.onpause();
        if (k === 'shop') this.onshop();
      });
      if (k === 'fire') for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => { this.fire = false; });
    }
  }
  paint() { if (isTouch) for (const b of document.querySelectorAll('#touch button')) { const k = b.dataset.k; b.classList.toggle('on', (k === 'draw' && this.draw) || (k === 'run' && this.runT) || (k === 'graze' && this.act === GRAZE) || (k === 'sit' && this.act === SIT)); } }
  /** Направление шага в мире. Длина всегда 0 или 1: наклон стика не выдаст человека. */
  move() {
    const K = this.keys, has = (...a) => a.some((k) => K.has(k));
    let x = this.stick[0] + (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0), y = -this.stick[1] + (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0);
    const l = Math.hypot(x, y); if (l < 0.1) return { mx: 0, mz: 0 };
    x /= l; y /= l; const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return { mx: s * y - c * x, mz: c * y + s * x };
  }
  get run() { return this.runT || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'); }
}
