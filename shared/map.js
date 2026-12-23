// Карта «Онсэн». Общая для сервера и клиента: препятствия, бассейны, лучи.
export const HALF = 24;
const box = (k, x, z, w, d, h) => ({ k, x, z, w, d, h });
const cyl = (k, x, z, r, h) => ({ k, x, z, r, h });

export const OBSTACLES = [
  box('house', -14, -15, 9, 6, 4), box('house', 15, 14, 6, 9, 4),
  box('wall', 0, -13, 8, 0.5, 2), box('wall', -17, 4, 0.5, 9, 2), box('wall', 7, 18, 0.5, 6, 2), box('wall', 17, -5, 7, 0.5, 2),
  box('crate', 9, -9, 1.6, 1.6, 1.5), box('crate', 10.7, -8.4, 1.3, 1.3, 1.2), box('crate', -9, 12, 1.6, 1.6, 1.5),
  box('crate', -7.2, 12.5, 1.3, 1.3, 1.2), box('crate', 19, 3, 1.6, 1.6, 1.5), box('crate', -20, -7, 1.6, 1.6, 1.5),
  box('bench', 3, 9.5, 2.6, 0.7, 0.55), box('bench', -5, -8.5, 2.6, 0.7, 0.55), box('bench', 12, 3, 0.7, 2.6, 0.55),
  cyl('gate', -2.2, 17, 0.3, 5), cyl('gate', 2.2, 17, 0.3, 5),
  cyl('rock', 7.6, 5.6, 1.1, 1.4), cyl('rock', -7.4, -2.6, 0.9, 1.2), cyl('rock', -13, 18, 1.4, 1.7), cyl('rock', 20, -18, 1.6, 1.9),
  ...[[-11, -6], [12, -16], [-20, 14], [-3, 21], [20, -10], [4, -19], [-12, 8], [11, 9.5], [-21, -20], [21, 21]].map(([x, z]) => cyl('tree', x, z, 0.4, 5)),
  ...[[4.8, -5], [-6, 5.6], [16, -1], [-9, -11], [-1.5, 13], [8, 13]].map(([x, z]) => cyl('lamp', x, z, 0.28, 1.6)),
];
export const POOLS = [{ x: 0, z: 0, r: 4.6 }, { x: -14.5, z: -2, r: 2.4 }, { x: 14, z: -11.5, r: 2.8 }];
export const inPool = (x, z) => POOLS.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < p.r * p.r);

/** Выталкивает круг радиуса r из препятствий и держит его внутри карты. */
export function collide(p, r) {
  for (const o of OBSTACLES) {
    if (o.r) {
      const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), m = o.r + r;
      if (d < m) { const k = d > 1e-6 ? m / d : 0; p.x = o.x + (k ? dx * k : m); p.z = o.z + dz * k; }
      continue;
    }
    const hw = o.w / 2, hd = o.d / 2, lx = p.x - o.x, lz = p.z - o.z;
    const cx = Math.max(-hw, Math.min(hw, lx)), cz = Math.max(-hd, Math.min(hd, lz));
    const dx = lx - cx, dz = lz - cz, d = Math.hypot(dx, dz);
    if (d >= r) continue;
    if (d > 1e-6) { p.x = o.x + cx + dx / d * r; p.z = o.z + cz + dz / d * r; }
    else if (hw - Math.abs(lx) < hd - Math.abs(lz)) p.x = o.x + (lx < 0 ? -1 : 1) * (hw + r);
    else p.z = o.z + (lz < 0 ? -1 : 1) * (hd + r);
  }
  const lim = HALF - r;
  p.x = Math.max(-lim, Math.min(lim, p.x)); p.z = Math.max(-lim, Math.min(lim, p.z));
}

export function raySphere(o, d, cx, cy, cz, r) {
  const x = cx - o.x, y = cy - o.y, z = cz - o.z, t = x * d.x + y * d.y + z * d.z;
  const m = x * x + y * y + z * z - t * t;
  if (t < 0 || m > r * r) return Infinity;
  return Math.max(0, t - Math.sqrt(r * r - m));
}

/** Расстояние по лучу до ближайшего препятствия или земли (не больше max). */
export function rayWorld(o, d, max = 100) {
  let best = max;
  if (d.y < 0) best = Math.min(best, -o.y / d.y);
  // ограда вокруг парка: за неё не улетают ни пули, ни камера
  if (d.x) best = Math.min(best, Math.max(0, ((d.x > 0 ? HALF : -HALF) - o.x) / d.x));
  if (d.z) best = Math.min(best, Math.max(0, ((d.z > 0 ? HALF : -HALF) - o.z) / d.z));
  for (const b of OBSTACLES) {
    let t0 = 0, t1 = best;
    const slab = (p, v, lo, hi) => {
      if (Math.abs(v) < 1e-9) { if (p < lo || p > hi) t1 = -1; return; }
      const a = (lo - p) / v, c = (hi - p) / v;
      t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
    };
    slab(o.y, d.y, 0, b.h);
    if (b.r) {
      const x = o.x - b.x, z = o.z - b.z, A = d.x * d.x + d.z * d.z, B = x * d.x + z * d.z, C = x * x + z * z - b.r * b.r;
      if (A < 1e-9) { if (C > 0) continue; } else {
        const D = B * B - A * C;
        if (D < 0) continue;
        t0 = Math.max(t0, (-B - Math.sqrt(D)) / A); t1 = Math.min(t1, (-B + Math.sqrt(D)) / A);
      }
    } else { slab(o.x, d.x, b.x - b.w / 2, b.x + b.w / 2); slab(o.z, d.z, b.z - b.d / 2, b.z + b.d / 2); }
    if (t0 <= t1 && t0 < best) best = t0;
  }
  return best;
}

/** Есть ли чистая линия между точками на высоте y. */
export function clear(ax, az, bx, bz, y = 1) {
  const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
  return rayWorld({ x: ax, y, z: az }, { x: dx / l, y: 0, z: dz / l }, l) >= l - 1e-6;
}
