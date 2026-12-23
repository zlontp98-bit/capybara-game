import test from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../server/index.js';

test('Двое входят в одну комнату, ходят и видят друг друга; после выхода комната закрывается', async () => {
  const srv = await startServer(0);
  const player = (name) => new Promise((ok) => {
    const ws = new WebSocket(`ws://localhost:${srv.port}/ws`), p = { ws, snap: null, hi: null, board: null };
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name, room: 'тест' })));
    ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 's') p.snap = m; if (m.t === 'board') p.board = m.list; if (m.t === 'hi') p.hi = m; if (p.hi && p.snap) ok(p); });
  });
  try {
    const a = await player('Аня'), b = await player('Боря');
    assert.equal(srv.rooms.size, 1); assert.equal(a.hi.room, 'ТЕСТ');
    assert.deepEqual(b.board.filter((x) => !x.ai).map((x) => x.name).sort(), ['Аня', 'Боря']);
    const room = [...srv.rooms.values()][0].room;
    assert.ok(room.agents.get(b.hi.id).alive, 'вошедший во время закупки сразу в игре');
    room.until = room.time;
    a.ws.send('мусор{'); a.ws.send('null');
    const id = a.snap.me.e, was = a.snap.e[id];
    for (let i = 1; i < 25; i++) { a.ws.send(JSON.stringify({ t: 'i', s: i, mx: Math.sign(-was[1]) || 1, mz: 0, run: true, yaw: 0, pitch: 0 })); await new Promise((r) => setTimeout(r, 33)); }
    const seen = b.snap.e[id];
    assert.ok(Math.hypot(seen[1] - was[1], seen[2] - was[2]) > 0.3, 'второй видит движение первого');
    a.ws.close(); b.ws.close(); await new Promise((r) => setTimeout(r, 200));
    assert.equal(srv.rooms.size, 0);
  } finally { srv.stop(); }
});
