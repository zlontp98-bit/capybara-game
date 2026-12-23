import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../shared/sim.js';
import { OBSTACLES, HALF } from '../shared/map.js';

const DT = 1 / 30;
const seeded = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

test('Матчи с ИИ идут сами: раунды кончаются, никто не в стене', () => {
  const lens = []; let kills = 0, civ = 0, timeouts = 0;
  for (let s = 0; s < 3; s++) {
    const r = new Room({ rng: seeded(100 + s) }); r.join('h', 'Зритель');
    let t0 = 0, prev = '';
    for (let i = 0; i < 30 * 600; i++) {
      r.step(DT);
      if (r.phase !== prev) { if (r.phase === 'live') t0 = r.time; if (prev === 'live') lens.push(r.time - t0); prev = r.phase; }
      for (const { msg } of r.drain()) { if (msg.t === 'kill') msg.who ? kills++ : civ++; if (msg.t === 'end' && !msg.winner) timeouts++; }
    }
    for (const e of r.ents) {
      assert.ok(Math.abs(e.x) <= HALF && Math.abs(e.z) <= HALF);
      for (const o of OBSTACLES) if (o.w) assert.ok(Math.abs(e.x - o.x) > o.w / 2 || Math.abs(e.z - o.z) > o.d / 2, 'внутри ' + o.k);
    }
  }
  console.log({ rounds: lens.length, avg: lens.reduce((a, b) => a + b, 0) / lens.length, kills, civ, timeouts });
  assert.ok(lens.length > 9 && kills > 20);
});
