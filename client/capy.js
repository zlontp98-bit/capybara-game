// Модель капибары и её походка. Окрас зависит только от номера, а номера тасуются каждый раунд.
import * as THREE from 'three';
import { part, fuse, BOX, BALL, TUBE } from './world.js';
import { sinkOf, WALKING, RUNNING, GRAZE, SIT, DEAD } from '../shared/body.js';

const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
const COATS = [['#a06b3f', '#8a5933', '#5c3a24'], ['#8f5f3b', '#7a4e2e', '#4c3020'], ['#b07c4c', '#98683c', '#66432b']];
const GEO = COATS.map(([fur, back, dark], i) => ({
  body: fuse([
    part(BALL, fur, 0, 0.6, -0.2, 0.4, 0.39, 0.52), part(BALL, fur, 0, 0.62, 0.2, 0.35, 0.36, 0.42), part(BALL, back, 0, 0.72, -0.12, 0.33, 0.3, 0.56),
  ]),
  head: fuse([
    part(BALL, fur, 0, 0, 0.02, 0.25, 0.25, 0.28), part(BOX, fur, 0, -0.03, 0.27, 0.32, 0.27, 0.34), part(BALL, fur, 0, 0.02, 0.42, 0.17, 0.16, 0.1), part(BALL, dark, 0, 0.05, 0.48, 0.12, 0.09, 0.06),
    ...[-1, 1].flatMap((s) => [part(BALL, dark, s * 0.17, 0.23, -0.06, 0.07, 0.08, 0.04), part(BALL, '#181210', s * 0.185, 0.09, 0.2, 0.035, 0.04, 0.05), part(BALL, '#ffffff', s * 0.208, 0.108, 0.225, 0.01, 0.012, 0.012)]),
    ...(i === 1 ? [part(BALL, '#f58a1f', 0, 0.34, 0, 0.12, 0.11, 0.12), part(BOX, '#4f8a4a', 0.03, 0.46, 0, 0.09, 0.02, 0.05)] : []),
  ]),
  leg: fuse([part(TUBE, fur, 0, -0.14, 0, 0.1, 0.3, 0.11), part(BALL, dark, 0, -0.3, 0.04, 0.11, 0.05, 0.14)]),
}));
const G = '#2f3438', W = '#8d5a2c';
const barrel = (l, r, z) => part(TUBE, G, 0, 0.1, z + l / 2, r, l, r, Math.PI / 2);
const GUNS = [null,
  fuse([part(BOX, '#fff8e8', -0.04, 0, 0, 0.001, 0.001, 0.001)]),
  fuse([part(BOX, G, 0, 0.1, 0.1, 0.09, 0.12, 0.36), part(BOX, G, 0, 0, 0, 0.08, 0.2, 0.1)]),
  fuse([part(BOX, '#e8a33d', 0, 0.11, 0.14, 0.11, 0.15, 0.46), part(BOX, G, 0, 0, 0, 0.1, 0.22, 0.12)]),
  fuse([part(BOX, G, 0, 0.1, 0.1, 0.11, 0.15, 0.42), barrel(0.2, 0.03, 0.3), part(BOX, G, 0, -0.06, 0.16, 0.07, 0.26, 0.09)]),
  fuse([part(BOX, W, 0, 0.07, -0.15, 0.1, 0.14, 0.36), barrel(0.75, 0.04, 0), part(BOX, W, 0, 0.03, 0.4, 0.11, 0.09, 0.22)]),
  fuse([part(BOX, G, 0, 0.1, 0.1, 0.1, 0.15, 0.55), part(BOX, W, 0, 0.06, -0.28, 0.09, 0.14, 0.28), barrel(0.42, 0.028, 0.36), part(BOX, G, 0, -0.06, 0.18, 0.07, 0.24, 0.11, 0.3), part(BOX, W, 0, 0.09, 0.44, 0.11, 0.1, 0.22)]),
  fuse([part(BOX, '#4a5d3f', 0, 0.07, 0, 0.1, 0.15, 0.8), barrel(0.75, 0.026, 0.38), part(TUBE, '#15181a', 0, 0.25, 0.08, 0.05, 0.34, 0.05, Math.PI / 2)]),
];
const LEGS = [[-0.2, 0.32], [0.2, 0.32], [-0.22, -0.42], [0.22, -0.42]];
const shade = new THREE.MeshBasicMaterial({ color: '#2c2a1c', transparent: true, opacity: 0.28, depthWrite: false }), disc = new THREE.CircleGeometry(0.62, 18);

export class Capy {
  constructor(id, shadows) {
    const g = GEO[id % 3], mk = (geo) => { const m = new THREE.Mesh(geo, mat); m.castShadow = shadows; return m; };
    this.g = new THREE.Group(); this.tilt = new THREE.Group(); this.g.add(this.tilt);
    this.body = mk(g.body); this.head = mk(g.head); this.head.position.set(0, 0.9, 0.58);
    this.legs = LEGS.map(([x, z]) => { const l = mk(g.leg); l.position.set(x, 0.33, z); return l; });
    this.gun = mk(GUNS[2]); this.gun.visible = false;
    this.tilt.add(this.body, this.head, this.gun, ...this.legs);
    if (!shadows) { const s = new THREE.Mesh(disc, shade); s.rotation.x = -Math.PI / 2; s.position.y = 0.03; this.g.add(s); this.blob = s; }
    this.t = id * 1.7; this.up = 0; this.sink = 0; this.dip = 0; this.fall = 0; this.kick = 0;
  }
  pose(x, z, yaw, anim, w, pitch, dt) {
    const k = 1 - Math.exp(-10 * dt), going = anim === WALKING || anim === RUNNING, run = anim === RUNNING;
    this.t += dt * (run ? 15 : anim === WALKING ? 8 : 2);
    this.g.position.set(x, 0, z); this.g.rotation.y = yaw;
    this.sink += (sinkOf(x, z, anim) - this.sink) * k;
    this.fall += ((anim === DEAD ? 1 : 0) - this.fall) * k;
    this.dip += ((anim === GRAZE ? 1 : 0) - this.dip) * k;
    this.up += ((w ? 1 : 0) - this.up) * k * 1.6; this.up = Math.min(1, this.up);
    this.kick *= 1 - k;
    const bob = going ? Math.abs(Math.sin(this.t)) * (run ? 0.09 : 0.03) : Math.sin(this.t) * 0.008;
    this.tilt.position.y = bob - this.sink + this.fall * 0.38;
    this.tilt.rotation.z = this.fall * 1.5; this.tilt.rotation.x = run ? Math.sin(this.t) * 0.06 : 0;
    this.legs.forEach((l, i) => { l.rotation.x = going ? Math.sin(this.t + (i === 0 || i === 3 ? 0 : Math.PI)) * (run ? 0.9 : 0.5) : 0; });
    this.head.position.y = 0.9 - this.dip * 0.5; this.head.rotation.x = this.dip * (0.7 + Math.sin(this.t * 4) * 0.08) + (anim === SIT ? -0.1 : 0);
    if (w) this.gun.geometry = GUNS[w];
    this.gun.visible = this.up > 0.05 && !this.fall.toFixed(1).startsWith('1');
    this.gun.position.set(0, 0.78 + this.up * 0.27, 0.05 - this.kick * 0.12); this.gun.rotation.x = -(pitch || 0) - this.kick * 0.2; this.gun.scale.setScalar(Math.max(0.01, this.up));
  }
}
