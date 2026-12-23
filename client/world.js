// Парк: земля, бассейны, постройки. Всё неподвижное сшито в одну сетку.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OBSTACLES, POOLS, HALF } from '../shared/map.js';

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler();
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** Деталь: геометрия + цвет + место. Цвет пишется в вершины, чтобы хватило одного материала. */
export function part(geo, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  g.applyMatrix4(m4.compose(new THREE.Vector3(x, y, z), q.setFromEuler(eu.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
export const fuse = (parts) => mergeGeometries(parts);
export const BOX = new THREE.BoxGeometry(1, 1, 1), BALL = new THREE.SphereGeometry(1, 14, 10), TUBE = new THREE.CylinderGeometry(1, 1, 1, 12);
const ROCK = new THREE.DodecahedronGeometry(1, 1), CONE = new THREE.ConeGeometry(1, 1, 4);

function groundTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d'), k = 1024 / (HALF * 2 + 40), at = (v) => (v + HALF + 20) * k;
  g.fillStyle = '#7f9a52'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 9000; i++) { g.fillStyle = ['#8aa65a', '#738e49', '#94ad62', '#6b8545'][i & 3]; g.globalAlpha = 0.5; g.fillRect(rnd() * 1024, rnd() * 1024, 2 + rnd() * 3, 2 + rnd() * 5); }
  g.globalAlpha = 1; g.strokeStyle = '#d9c092'; g.lineCap = 'round'; g.lineWidth = 2.6 * k;
  const path = (...p) => { g.beginPath(); g.moveTo(at(p[0]), at(p[1])); for (let i = 2; i < p.length; i += 4) g.quadraticCurveTo(at(p[i]), at(p[i + 1]), at(p[i + 2]), at(p[i + 3])); g.stroke(); };
  path(0, 40, 0, 20, 0, 6); path(-5, 0, -9, -8, -14, -11); path(5, 2, 10, 5, 11, 14); path(4, -3, 9, -6, 14, -11); path(0, 6, -6, 8, -22, 10);
  g.fillStyle = '#c9b083'; for (const p of POOLS) { g.beginPath(); g.arc(at(p.x), at(p.z), (p.r + 1.3) * k, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const BUILD = {
  house(o, P) {
    P.push(part(BOX, '#f0dfc0', o.x, 1.7, o.z, o.w, 3.4, o.d), part(BOX, '#7a4a30', o.x, 0.15, o.z, o.w + 0.1, 0.3, o.d + 0.1));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.push(part(BOX, '#6b3d28', o.x + sx * o.w / 2, 1.7, o.z + sz * o.d / 2, 0.3, 3.4, 0.3));
    P.push(part(CONE, '#3c5560', o.x, 4.3, o.z, (o.w + 1.8) / 1.414, 2, (o.d + 1.8) / 1.414, 0, 0, 0));
    for (const s of [-1, 1]) {
      const along = o.w > o.d;
      for (let i = -1; i <= 1; i++) P.push(along ? part(BOX, '#c25b3a', o.x + i * 1.1, 1.9, o.z + s * (o.d / 2 + 0.03), 0.95, 1.1, 0.05) : part(BOX, '#c25b3a', o.x + s * (o.w / 2 + 0.03), 1.9, o.z + i * 1.1, 0.05, 1.1, 0.95));
    }
  },
  wall(o, P) { P.push(part(BOX, '#efe2c8', o.x, o.h / 2 - 0.1, o.z, o.w, o.h - 0.2, o.d), part(BOX, '#3c5560', o.x, o.h - 0.05, o.z, o.w + 0.25, 0.2, o.d + 0.25), part(BOX, '#8a7a66', o.x, 0.15, o.z, o.w + 0.06, 0.3, o.d + 0.06)); },
  crate(o, P) { P.push(part(BOX, '#b98046', o.x, o.h / 2, o.z, o.w - 0.06, o.h - 0.04, o.d - 0.06)); for (const y of [0.1, o.h - 0.1]) P.push(part(BOX, '#8d5a2c', o.x, y, o.z, o.w, 0.18, o.d)); for (let i = 0; i < 7; i++) P.push(part(BALL, '#f58a1f', o.x + (rnd() - 0.5) * o.w * 0.7, o.h + 0.03, o.z + (rnd() - 0.5) * o.d * 0.7, 0.16, 0.15, 0.16)); },
  bench(o, P) { P.push(part(BOX, '#a5673a', o.x, 0.48, o.z, o.w, 0.12, o.d)); const l = o.w > o.d; for (const s of [-1, 1]) P.push(part(BOX, '#6b3d28', o.x + (l ? s * o.w * 0.4 : 0), 0.22, o.z + (l ? 0 : s * o.d * 0.4), l ? 0.12 : o.w, 0.44, l ? o.d : 0.12)); },
  gate(o, P) { P.push(part(TUBE, '#c8412c', o.x, 2.5, o.z, 0.24, 5, 0.24), part(TUBE, '#2c2a2a', o.x, 0.25, o.z, 0.3, 0.5, 0.3)); if (o.x > 0) P.push(part(BOX, '#c8412c', 0, 4, o.z, 5.4, 0.28, 0.24), part(BOX, '#2c2a2a', 0, 5.1, o.z, 6.8, 0.22, 0.55), part(BOX, '#c8412c', 0, 4.88, o.z, 6.4, 0.26, 0.38)); },
  rock(o, P) { P.push(part(ROCK, '#8f8d86', o.x, o.h * 0.42, o.z, o.r * 1.05, o.h * 0.62, o.r * 1.05, 0, rnd() * 6)); },
  tree(o, P) {
    P.push(part(TUBE, '#6d4a38', o.x, 1.5, o.z, 0.26, 3, 0.26));
    const pink = rnd() < 0.55, cs = pink ? ['#f3a9b4', '#f7c1c6', '#e98fa0'] : ['#5f8f4e', '#74a35a', '#4e7c45'];
    for (let i = 0; i < 6; i++) { const a = i * 1.05 + rnd(), r = i ? 1.05 : 0, s = 0.95 + rnd() * 0.5; P.push(part(ROCK, cs[i % 3], o.x + Math.cos(a) * r, 3.5 + (i ? rnd() * 0.7 : 1), o.z + Math.sin(a) * r, s, s * 0.8, s, 0, a)); }
  },
  lamp(o, P) { P.push(part(BOX, '#96938b', o.x, 0.1, o.z, 0.6, 0.2, 0.6), part(TUBE, '#a3a098', o.x, 0.6, o.z, 0.14, 0.9, 0.14), part(BOX, '#ffd98a', o.x, 1.2, o.z, 0.36, 0.34, 0.36), part(CONE, '#7f7c75', o.x, 1.52, o.z, 0.5, 0.34, 0.5, 0, 0.785)); },
};
export function buildWorld(scene) {
  scene.background = new THREE.Color('#f3c89b'); scene.fog = new THREE.Fog('#f3c89b', 32, 95);
  scene.add(new THREE.HemisphereLight('#ffe9cf', '#7d8a62', 1.7));
  const sun = new THREE.DirectionalLight('#ffd2a0', 2.6); sun.position.set(-26, 30, 14); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 90 }); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + 40, HALF * 2 + 40), new THREE.MeshLambertMaterial({ map: groundTexture() }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const far = new THREE.Mesh(new THREE.CircleGeometry(140, 32), new THREE.MeshLambertMaterial({ color: '#7f9a52' })); far.rotation.x = -Math.PI / 2; far.position.y = -0.05; scene.add(far);

  const P = [];
  for (const o of OBSTACLES) BUILD[o.k](o, P);
  for (const p of POOLS) for (let i = 0, n = Math.round(p.r * 5); i < n; i++) { const a = i / n * 6.283, s = 0.3 + rnd() * 0.2; P.push(part(ROCK, ['#9a978e', '#86847c', '#aaa79d'][i % 3], p.x + Math.cos(a) * (p.r + 0.15), 0.03, p.z + Math.sin(a) * (p.r + 0.15), s, 0.16, s, 0, a)); }
  // бамбуковая ограда и холмы вокруг
  for (let i = -HALF; i <= HALF; i += 0.55) for (const s of [-1, 1]) { const h = 2 + rnd() * 0.5, c = i & 1 ? '#a9b26a' : '#959f58'; P.push(part(BOX, c, i, h / 2, s * (HALF + 0.3), 0.42, h, 0.2), part(BOX, c, s * (HALF + 0.3), h / 2, i, 0.2, h, 0.42)); }
  for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283, r = 46 + rnd() * 26, s = 9 + rnd() * 12; P.push(part(ROCK, i & 1 ? '#8c9f62' : '#a3a26c', Math.cos(a) * r, -1, Math.sin(a) * r, s, s * 0.55, s, 0, a)); }
  const still = new THREE.Mesh(fuse(P), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  still.castShadow = still.receiveShadow = true; scene.add(still);

  const water = new THREE.MeshPhongMaterial({ color: '#58b8b4', transparent: true, opacity: 0.86, shininess: 90, specular: '#ffe2b8' });
  for (const p of POOLS) { const w = new THREE.Mesh(new THREE.CircleGeometry(p.r, 40), water); w.rotation.x = -Math.PI / 2; w.position.set(p.x, 0.12, p.z); scene.add(w); }
  const sc = document.createElement('canvas'); sc.width = sc.height = 64; const sg = sc.getContext('2d'), gr = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,250,240,.5)'); gr.addColorStop(1, 'rgba(255,250,240,0)'); sg.fillStyle = gr; sg.fillRect(0, 0, 64, 64);
  const st = new THREE.CanvasTexture(sc), steam = [];
  for (const p of POOLS) for (let i = 0; i < p.r * 3; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: st, transparent: true, depthWrite: false })); const a = rnd() * 6.283, r = Math.sqrt(rnd()) * p.r; s.userData = { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r, o: rnd() }; steam.push(s); scene.add(s); }
  return { sun, tick(t) { for (const s of steam) { const k = (t * 0.12 + s.userData.o) % 1; s.position.set(s.userData.x + Math.sin(t * 0.3 + s.userData.o * 9) * 0.4, 0.2 + k * 2.6, s.userData.z); s.scale.setScalar(1.2 + k * 2); s.material.opacity = Math.sin(k * Math.PI) * 0.55; } } };
}
