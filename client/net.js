// Два способа играть с одним интерфейсом: комната прямо в браузере или на сервере.
import { Room } from '../shared/sim.js';
const TICK = 1 / 30;

export function localGame(name, on, relay) {
  const room = new Room(); let acc = 0, n = 0;
  room.join('me', name); on({ t: 'hi', id: 'me' });
  return {
    room, send: (m) => (m.t === 'buy' ? room.buy('me', m.item) : room.input('me', m)), close() {},
    tick(dt) {
      acc = Math.min(acc + dt, 0.25);
      while (acc >= TICK) { acc -= TICK; room.step(TICK); 
        for (const { to, msg } of room.drain()) { if (!to || to === 'me') on(msg); if (relay) relay.event(to, msg); }
        if (++n % 2 === 0) { on(room.snapshot('me')); if (relay) relay.snap(room); }
      }
    },
  };
}
export function onlineGame(name, code, on, lost) {
  const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  let shut = false, why = '';
  ws.onopen = () => ws.send(JSON.stringify({ t: 'join', name, room: code }));
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'no') why = m.why; else on(m); };
  ws.onclose = () => { if (!shut) lost(why || 'Связь с сервером прервалась'); };
  return { send: (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); }, close() { shut = true; ws.close(); }, tick() {} };
}
