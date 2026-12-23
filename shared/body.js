// Тело капибары: движение одинаково для гражданских, ИИ и людей — по походке никого не отличить.
// Этим же кодом клиент предсказывает собственный шаг.
import { collide, inPool, raySphere } from './map.js';

export const RADIUS = 0.45, WALK = 2, RUN = 4.8, AIM = 1.5, MUZZLE = 1.15;
export const IDLE = 0, WALKING = 1, RUNNING = 2, GRAZE = 3, SIT = 4, DEAD = 5;
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const turn = (a, b, m) => a + Math.max(-m, Math.min(m, wrap(b - a)));

/** inp: {mx,mz — направление, run, act: 0|GRAZE|SIT, draw, yaw} */
export function moveBody(e, inp, dt) {
  const len = Math.hypot(inp.mx, inp.mz), going = len > 0.1;
  let top = 0;
  if (going) top = (inp.draw ? AIM : inp.run ? RUN : WALK) * (inPool(e.x, e.z) ? 0.7 : 1);
  e.v += Math.max(-14 * dt, Math.min(14 * dt, top - e.v));
  let dx = Math.sin(e.yaw), dz = Math.cos(e.yaw);
  if (inp.draw) {
    e.yaw = turn(e.yaw, inp.yaw, 12 * dt);
    if (going) { dx = inp.mx / len; dz = inp.mz / len; }
  } else if (going) {
    e.yaw = turn(e.yaw, Math.atan2(inp.mx, inp.mz), 7 * dt);
    dx = Math.sin(e.yaw); dz = Math.cos(e.yaw);
  }
  e.x += dx * e.v * dt; e.z += dz * e.v * dt;
  collide(e, RADIUS);
  e.anim = e.v > 0.3 ? (e.v > 3 ? RUNNING : WALKING) : !going && !inp.draw && (inp.act === GRAZE || inp.act === SIT) ? inp.act : IDLE;
}

export const sinkOf = (x, z, anim) => (inPool(x, z) ? 0.35 : 0) + (anim === SIT ? 0.18 : 0);

/** Попадание луча в капибару: {t, head} или null. */
export function rayBody(o, d, x, z, yaw, anim) {
  const s = Math.sin(yaw), c = Math.cos(yaw), y = -sinkOf(x, z, anim);
  const graze = anim === GRAZE;
  const head = raySphere(o, d, x + s * 0.72, y + (graze ? 0.4 : 0.95), z + c * 0.72, 0.27);
  const body = Math.min(raySphere(o, d, x + s * 0.24, y + 0.6, z + c * 0.24, 0.42), raySphere(o, d, x - s * 0.26, y + 0.6, z - c * 0.26, 0.44));
  if (head === Infinity && body === Infinity) return null;
  return { t: Math.min(head, body), head: head < body };
}
export const aimDir = (yaw, pitch) => ({ x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) });
