// Сервер: отдаёт игру и держит комнаты. PORT=8080 npm start
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { Room } from '../shared/sim.js';

const TICK = 1 / 30, MAX_ROOMS = 50;

export async function startServer(port = 0) {
  const page = await readFile(new URL('../dist/index.html', import.meta.url)).catch(() => 'Сначала выполните npm run build');
  const http = createServer((req, res) => {
    const path = req.url.split('?')[0];
    if (path !== '/' && path !== '/index.html') { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
    res.end(page);
  });
  const rooms = new Map();
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 1024 });
  const say = (ws, msg) => { if (ws.readyState === 1 && ws.bufferedAmount < 1e6) ws.send(JSON.stringify(msg)); };

  wss.on('connection', (ws) => {
    const id = randomUUID().slice(0, 8);
    let hub = null, count = 0, mark = Date.now();
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', (raw) => {
      if (Date.now() - mark > 1000) { mark = Date.now(); count = 0; }
      if (++count > 150) return ws.close(1008);
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'join' && !hub) {
        const code = String(m.room || '').toUpperCase().replace(/[^A-ZА-ЯЁ0-9]/g, '').slice(0, 12) || 'ОНСЭН';
        if (!rooms.has(code)) {
          if (rooms.size >= MAX_ROOMS) { say(ws, { t: 'no', why: 'Сервер заполнен' }); return ws.close(); }
          rooms.set(code, { room: new Room(), socks: new Map(), n: 0 });
        }
        const h = rooms.get(code);
        h.socks.set(id, ws);
        if (!h.room.join(id, m.name)) { h.socks.delete(id); say(ws, { t: 'no', why: 'В комнате уже 8 игроков' }); return ws.close(); }
        hub = h; hub.code = code;
        say(ws, { t: 'hi', id, room: code });
      } else if (hub && m.t === 'i') hub.room.input(id, m);
      else if (hub && m.t === 'buy') hub.room.buy(id, m.item);
    });
    ws.on('close', () => {
      if (!hub) return;
      hub.socks.delete(id); hub.room.leave(id);
      if (!hub.socks.size) rooms.delete(hub.code);
    });
  });

  let last = performance.now(), acc = 0;
  const loop = setInterval(() => {
    const now = performance.now();
    acc = Math.min(acc + (now - last) / 1000, 0.25); last = now;
    while (acc >= TICK) {
      acc -= TICK;
      for (const h of rooms.values()) {
        h.room.step(TICK);
        for (const { to, msg } of h.room.drain()) for (const [id, ws] of h.socks) if (!to || to === id) say(ws, msg);
        if (++h.n % 2 === 0) for (const [id, ws] of h.socks) say(ws, h.room.snapshot(id));
      }
    }
  }, 10);
  const ping = setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } } }, 15000);
  await new Promise((ok) => http.listen(port, ok));
  return { port: http.address().port, rooms, stop() { clearInterval(loop); clearInterval(ping); for (const c of wss.clients) c.terminate(); http.close(); } };
}

if (process.argv[1] && import.meta.url.endsWith('/server/index.js') && process.argv[1].endsWith('index.js')) {
  const s = await startServer(Number(process.env.PORT) || 8080);
  console.log(`Капибары ждут: http://localhost:${s.port}`);
}
