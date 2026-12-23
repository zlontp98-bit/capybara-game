import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../shared/sim.js';
import { clear } from '../shared/map.js';
import { MUZZLE } from '../shared/body.js';
import { weaponIndex } from '../shared/weapons.js';

const DT = 1 / 30;
const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const run = (r, sec) => { for (let i = 0; i < sec * 30; i++) r.step(DT); };
/** Дуэль без ИИ: два человека на чистой линии, стадо убрано в угол. */
function duel() {
  const r = new Room({ rng: seeded(1), rules: { agents: 2 } });
  r.join('a', 'Аня'); r.join('b', 'Боря');
  r.newMatch();
  const A = r.agents.get('a'), B = r.agents.get('b');
  r.ents.forEach((e) => { if (!e.agent) { e.x = -23; e.z = 23; } });
  Object.assign(A.ent, { x: -3, z: 7, yaw: Math.PI / 2 }); Object.assign(B.ent, { x: 3, z: 7, yaw: 0 });
  return { r, A, B };
}
const aim = (A, v, extra = {}) => ({ mx: 0, mz: 0, draw: true, slot: 2, yaw: Math.atan2(v.x - A.ent.x, v.z - A.ent.z), pitch: Math.atan2(0.6 - MUZZLE, Math.hypot(v.x - A.ent.x, v.z - A.ent.z)), ...extra });

test('Снимок не выдаёт, кто агент', () => {
  const r = new Room({ rng: seeded(2) });
  r.join('a', 'Аня'); r.join('b', 'Боря'); run(r, 20);
  const s = r.snapshot('a');
  assert.equal(s.e.length, r.R.herd);
  assert.ok(s.e.every((e) => e.length === 6));
  assert.equal(s.ag, undefined);
  const txt = JSON.stringify(s);
  assert.ok(!txt.includes('Боря') && !txt.includes('agent'));
});

test('Магазин: деньги списываются, дорогое и покупка вне закупки не проходят', () => {
  const { r, A } = duel();
  assert.equal(r.buy('a', 'rifle'), false);
  assert.equal(r.buy('a', 'pistol'), false);
  assert.equal(r.buy('a', 'hand'), true);
  assert.equal(A.money, 100); assert.equal(A.side, weaponIndex('hand'));
  A.money = 9000; run(r, r.R.buy + 0.1);
  assert.equal(r.buy('a', 'rifle'), false);
});

test('Убийство агента: награда, победа в раунде, новый раунд; погибший теряет оружие', () => {
  const { r, A, B } = duel();
  B.money = 5000; r.buy('b', 'rifle'); r.buy('a', 'hand');
  run(r, r.R.buy + 0.1);
  for (let i = 0; i < 200 && r.phase === 'live'; i++) { r.input('a', aim(A, B.ent, { fire: i % 15 === 0 })); r.step(DT); }
  assert.equal(r.phase, 'end'); assert.equal(B.alive, false);
  assert.equal(A.kills, 1); assert.equal(A.score, 3);
  assert.equal(A.money, 100 + 300 + r.R.win);
  run(r, r.R.end + 0.1);
  assert.equal(r.round, 2); assert.equal(B.main, 0); assert.equal(A.side, weaponIndex('hand'), 'выживший сохраняет');
});

test('Гражданская: штраф и разоблачение', () => {
  const { r, A } = duel();
  const c = r.ents.find((e) => !e.agent);
  Object.assign(c, { x: -3, z: 8.4 }); run(r, r.R.buy); Object.assign(c, { x: -3, z: 8.4, b: { mode: 'idle', t: 99, act: 0, stuck: 0 } });
  r.step(DT);
  for (let i = 0; i < 40; i++) { r.input('a', aim(A, c, { slot: 3, fire: i > 15 })); r.step(DT); }
  assert.equal(c.alive, false); assert.equal(A.money, 500); assert.ok(r.reveals.has(A.ent.id)); assert.equal(r.phase, 'live');
});

test('Стена останавливает пулю, глушитель не выдаёт', () => {
  const { r, A, B } = duel();
  A.silencer = true; Object.assign(A.ent, { x: 0, z: -11 }); Object.assign(B.ent, { x: 0, z: -15 });
  assert.equal(clear(0, -11, 0, -15), false);
  run(r, r.R.buy + 0.1);
  for (let i = 0; i < 40; i++) { r.input('a', aim(A, B.ent, { fire: i % 12 === 0 })); r.step(DT); }
  assert.equal(B.ent.hp, 100); assert.ok(A.ammo[A.side][0] < 12); assert.equal(r.reveals.has(A.ent.id), false);
});

test('Мусор из сети не ломает комнату', () => {
  const { r, A } = duel(); run(r, r.R.buy + 0.1);
  for (const m of [null, 5, {}, { mx: NaN, mz: 'x', yaw: Infinity, pitch: {}, slot: 99, act: 5, rt: -1 }, { mx: 1e9 }]) { r.input('a', m); r.step(DT); }
  r.buy('a', '__proto__'); r.buy('a', {}); r.buy('zzz', 'rifle');
  assert.ok(Number.isFinite(A.ent.x) && Number.isFinite(A.ent.yaw) && A.ent.v <= 5);
});
