// Игра по Wi-Fi между телефонами: комната живёт на телефоне хозяина, сервер не нужен.
// Доставкой занимается android/src/app/capybara/LanNet.java через window.CapyApp.
import { localGame } from './net.js';
export const app = globalThis.CapyApp || null;

let hear = null, found = null;
globalThis.onCapyNet = (kind, cid, data) => { if (kind === 'found') { if (found) { const [a, n, ...name] = data.split('|'); found(a, +n, name.join('|')); } } else if (hear) hear(kind, cid, data); };
export function scanLan(fn, bridge = app) { found = fn; if (bridge) bridge.scan(!!fn); }

export function hostLan(name, on, lost, bridge = app) {
  const address = bridge.host(name || 'Капибара');
  if (address.startsWith('error:')) { setTimeout(() => lost('Не получилось открыть игру. Закройте другие копии приложения и попробуйте снова.')); return { send() {}, close() {}, tick() {} }; }
  const guests = new Map(), say = (cid, m) => bridge.sendTo(cid, JSON.stringify(m));
  const game = localGame(name, on, {
    event(to, msg) { for (const [cid, id] of guests) if (!to || to === id) say(cid, msg); },
    snap(room) { for (const [cid, id] of guests) say(cid, room.snapshot(id)); },
  });
  hear = (kind, cid, data) => {
    const id = guests.get(cid);
    if (kind === 'close' && id) { guests.delete(cid); game.room.leave(id); }
    if (kind !== 'msg') return;
    let m; try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'join' && !id) {
      const nid = 'g' + cid; guests.set(cid, nid);
      if (!game.room.join(nid, m.name)) { guests.delete(cid); say(cid, { t: 'no', why: 'В игре уже 8 игроков' }); return; }
      say(cid, { t: 'hi', id: nid });
    } else if (id && m.t === 'i') game.room.input(id, m);
    else if (id && m.t === 'buy') game.room.buy(id, m.item);
  };
  return { ...game, address, close() { hear = null; bridge.stopHost(); } };
}

export function joinLan(name, address, on, lost, bridge = app) {
  let shut = false;
  const send = (m) => bridge.send(JSON.stringify(m)), end = (why) => { if (shut) return; shut = true; hear = null; bridge.leave(); lost(why); };
  hear = (kind, cid, data) => {
    if (kind === 'connected') send({ t: 'join', name });
    if (kind === 'error') end('Не удалось подключиться. Проверьте, что вы в одной сети Wi-Fi.');
    if (kind === 'disconnected') end('Хозяин закрыл игру или связь пропала');
    if (kind === 'msg') { const m = JSON.parse(data); if (m.t === 'no') end(m.why); else on(m); }
  };
  bridge.join(address);
  return { send, close() { shut = true; hear = null; bridge.leave(); }, tick() {} };
}
