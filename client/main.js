import * as THREE from 'three';
import { buildWorld } from './world.js';
import { Capy } from './capy.js';
import { Input, isTouch } from './input.js';
import { localGame, onlineGame } from './net.js';
import { app, hostLan, joinLan, scanLan } from './lan.js';
import { sfx, wakeAudio } from './audio.js';
import { WEAPONS, GEAR, weaponIndex } from '../shared/weapons.js';
import { rayWorld, HALF } from '../shared/map.js';
import { moveBody, rayBody, aimDir, wrap, MUZZLE, GRAZE, DEAD } from '../shared/body.js';

const $ = (s) => document.querySelector(s), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x !== undefined) e.textContent = x; return e; };
const canvas = $('#view'), renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 2)); renderer.shadowMap.enabled = !isTouch; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(65, 1, 0.1, 220), world = buildWorld(scene);
const resize = () => { renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

const input = new Input(canvas);
let game = null, myId = '', capys = new Map(), snaps = [], last = null, off = null, round = 0, board = [], podium = false;
let me = null, trail = [], seq = 0, sendAcc = 0, spec = 0, shopSeen = 0, recoil = 0, eye = new THREE.Vector3(0, 9, 26), bigT = 0;
let fx = [], tags = new Map(), snackMesh = [];
const clock = () => performance.now() / 1000;

// ── мелочи сцены ─────────────────────────────────────────────
const fruitG = new THREE.SphereGeometry(0.15, 10, 8), fruitM = new THREE.MeshLambertMaterial({ color: '#f58a1f' });
const tracerG = new THREE.BoxGeometry(0.03, 0.03, 1), puffG = new THREE.SphereGeometry(0.1, 6, 5), flashG = new THREE.SphereGeometry(0.2, 8, 6);
const flat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true });
function spark(geo, color, life, fn) { const m = new THREE.Mesh(geo, flat(color)); fx.push({ m, life, t: 0, fn }); scene.add(m); return m; }
function clearRound() { for (const c of capys.values()) scene.remove(c.g); capys.clear(); snaps = []; me = null; trail = []; last = null; off = null; for (const t of tags.values()) t.remove(); tags.clear(); }
const place = (x, z) => { const dx = x - cam.position.x, dz = z - cam.position.z, d = Math.hypot(dx, dz) || 1; return [d, (-dx * Math.cos(input.yaw) + dz * Math.sin(input.yaw)) / d * 0.8]; };

// ── сообщения ────────────────────────────────────────────────
function on(m) {
  if (m.t === 's') return snap(m);
  if (m.t === 'hi') { myId = m.id; started(m.room); }
  if (m.t === 'round') { clearRound(); round = m.n; $('#rd').textContent = `Раунд ${m.n} из ${m.of}`; input.draw = false; input.act = 0; input.slot = 2; input.runT = false; podium = false; $('#board').hidden = true; if (shopSeen !== m.n) { shopSeen = m.n; openShop(true); } }
  if (m.t === 'go') { openShop(false); big('Затеряйтесь в стаде', 'Среди капибар есть вооружённые агенты', 2.6); sfx.go(); }
  if (m.t === 'board') { board = m.list; paintBoard(); }
  if (m.t === 'end') { big(m.id === myId ? 'Раунд за вами' : m.winner ? `Раунд забирает ${m.winner}` : 'Время вышло', m.winner ? 'Последний агент в стаде' : 'Выжили несколько агентов', 5); }
  if (m.t === 'podium') { podium = true; big(board[0] && board[0].id === myId ? 'Вы главная капибара' : `Матч забирает ${board[0] ? board[0].name : ''}`, 'Новый матч скоро начнётся', 10); $('#board').hidden = false; }
  if (m.t === 'siren') { sfx.siren(); big('Сирена', 'Агенты на виду', 1.3); }
  if (m.t === 'pay') { const d = el('div', m.sum < 0 ? 'minus' : '', `${m.sum < 0 ? '−' : '+'}$${Math.abs(m.sum)} ${m.why}`); $('#pays').append(d); setTimeout(() => d.remove(), 3000); if (m.sum > 0) sfx.cash(); }
  if (m.t === 'bought') { sfx.cash(); const i = weaponIndex(m.item); if (i > 0) input.slot = WEAPONS[i].slot; }
  if (m.t === 'hit') { const h = $('#hitm'); h.className = ''; void h.offsetWidth; h.className = 'go' + (m.dead ? ' dead' : ''); sfx.hit(m.dead); }
  if (m.t === 'hurt') { $('#pain').style.opacity = 1; setTimeout(() => { $('#pain').style.opacity = 0; }, 120); sfx.hurt(); }
  if (m.t === 'kill') {
    const W = WEAPONS[m.w].name, d = el('div', m.byId === myId || m.whoId === myId ? 'me' : '', m.who ? `${m.by} → ${m.who} · ${W}${m.head ? ', в голову' : ''}` : `${m.by} → гражданская капибара`);
    $('#feed').append(d); while ($('#feed').children.length > 5) $('#feed').firstChild.remove(); setTimeout(() => d.remove(), 6000);
    if (m.whoId === myId) big('Вас раскрыли', `${m.by} · ${W}`, 3);
  }
  if (m.t === 'bite') { const c = capys.get(m.e); if (c) { c.kick = 1; const [d, p] = place(c.g.position.x, c.g.position.z); sfx.bite(d, p); } }
  if (m.t === 'shot') {
    const c = capys.get(m.e); if (c) c.kick = 1;
    const mine = me && m.e === me.id, [ox, oy, oz] = m.o, [d, p] = mine ? [0, 0] : place(ox, oz);
    sfx.shot(m.w, d, p, m.q);
    if (mine) recoil = Math.min(0.09, recoil + [0, 0, 0.012, 0.035, 0.008, 0.045, 0.014, 0.06][m.w]);
    if (!m.q) spark(flashG, '#ffe39a', 0.06, () => {}).position.set(ox, oy, oz);
    for (const e of m.ends) {
      const a = new THREE.Vector3(ox, oy, oz), b = new THREE.Vector3(e[0], e[1], e[2]), l = a.distanceTo(b);
      const t = spark(tracerG, m.q ? '#d8d2c4' : '#fff0b8', 0.09, () => {}); t.position.copy(a).lerp(b, 0.5); t.lookAt(b); t.scale.z = l;
      for (let i = 0; i < 3; i++) { const v = [(Math.random() - 0.5) * 2, Math.random() * 2, (Math.random() - 0.5) * 2]; spark(puffG, e[3] ? '#b98046' : '#e9dcc3', 0.35, (o, k, dt) => { o.position.x += v[0] * dt; o.position.y += (v[1] - k * 4) * dt; o.position.z += v[2] * dt; }).position.copy(b); }
    }
  }
}
function snap(s) {
  const o = s.tm - clock(); off = off === null || Math.abs(off - o) > 0.5 ? o : o > off ? o : off + (o - off) * 0.02;
  const prev = last; last = s; snaps.push(s); if (snaps.length > 20) snaps.shift();
  for (const e of s.e) {
    if (!capys.has(e[0])) { const c = new Capy(e[0], !isTouch); capys.set(e[0], c); scene.add(c.g); }
    if (e[4] === DEAD && prev && prev.e[e[0]] && prev.e[e[0]][4] !== DEAD) { const [d, p] = place(e[1], e[2]); sfx.squeal(d, p); }
  }
  const mine = s.me && s.me.e >= 0 && s.e[s.me.e];
  if (mine && s.me.alive) {
    if (!me || me.id !== mine[0]) { me = { id: mine[0], x: mine[1], z: mine[2], yaw: mine[3], v: 0, anim: 0 }; input.yaw = me.yaw; input.pitch = -0.12; trail = []; }
    // Сверка предсказания с сервером: небольшую ошибку гасим плавно.
    const t = trail.find((p) => p.s === s.ack);
    if (t) { trail = trail.filter((p) => p.s > s.ack); let ex = mine[1] - t.x, ez = mine[2] - t.z; const k = Math.hypot(ex, ez) > 1.5 ? 1 : 0.2; ex *= k; ez *= k; me.x += ex; me.z += ez; for (const p of trail) { p.x += ex; p.z += ez; } }
  } else me = null;
  hud(s);
}

// ── интерфейс ────────────────────────────────────────────────
const big = (a, b, sec) => { $('#big b').textContent = a; $('#big span').textContent = b || ''; $('#big').classList.add('on'); bigT = clock() + sec; };
function hud(s) {
  const m = s.me; if (!m) return;
  $('#clock').textContent = `${Math.floor(s.left / 60)}:${String(s.left % 60).padStart(2, '0')}`; $('#clock').className = s.ph === 'live' && s.left <= 30 ? 'hot' : '';
  $('#left').textContent = s.ph === 'buy' ? 'Закупка' : `Агентов: ${s.n}`; $('#money').textContent = '$' + m.money;
  $('#vit').hidden = $('#gun').hidden = !m.alive; $('#hp').textContent = '♥ ' + m.hp; $('#vest').textContent = m.vest ? 'Броня ' + m.vest : '';
  if (m.alive) { const W = WEAPONS[m.w]; $('#gname').textContent = W.name + (m.sil && !W.melee ? ' с глушителем' : ''); $('#ammo').textContent = m.rl ? 'Заряжаю' : m.ammo ? `${m.ammo[0]} / ${m.ammo[1]}` : ''; if (input.slot === 1 && !m.main) input.slot = 2; }
  if (!$('#shop').hidden) paintShop(s);
  $('#touch [data-k=shop]').hidden = s.ph !== 'buy';
  let tip = '';
  if (s.ph === 'live' && !m.alive) tip = m.e < 0 ? 'Вы войдёте в игру со следующего раунда' : isTouch ? 'Наблюдаете. Кнопка «Сменить» переключает агента' : 'Наблюдаете. Пробел переключает агента';
  else if (s.ph === 'buy' && $('#shop').hidden) tip = isTouch ? 'Скоро начнём' : 'B открывает лавку';
  else if (s.ph === 'live' && me && input.act !== GRAZE && s.sn.some((p) => Math.hypot(p[0] - me.x, p[1] - me.z) < 1.3)) tip = isTouch ? 'Мандарин! Нажмите «Жевать»' : 'Мандарин! E, чтобы съесть';
  $('#tip').textContent = tip;
}
function paintBoard() {
  const t = el('table'), h = el('tr'); for (const x of ['Капибара', 'Убийства', 'Очки']) h.append(el('th', '', x)); t.append(h);
  for (const a of board) { const r = el('tr', a.id === myId ? 'me' : ''); r.append(el('td', '', a.name + (a.ai ? ' (ИИ)' : '')), el('td', '', a.kills), el('td', '', a.score)); t.append(r); }
  $('#board').replaceChildren(t);
}
const cards = [];
for (const it of [...WEAPONS.filter((w) => w && w.price), ...GEAR]) {
  const b = el('button'); b.append(el('span', '', it.name), el('b', '', '$' + it.price), el('small', '', it.note)); b.onclick = () => game && game.send({ t: 'buy', item: it.id }); cards.push([it, b]); $('#goods').append(b);
}
function paintShop(s) {
  $('#stime').textContent = s.left; $('#smoney').textContent = '$' + s.me.money;
  for (const [it, b] of cards) { const i = weaponIndex(it.id), own = i > 0 ? s.me.main === i || s.me.side === i : it.id === 'vest' ? s.me.vest >= 100 : s.me.sil; b.className = own ? 'own' : ''; b.disabled = own || s.me.money < it.price; }
}
function openShop(v) {
  if (v && last && last.ph !== 'buy') return;
  $('#shop').hidden = !v; if (v) input.unlock(); else if (input.on && !isTouch && !input.locked && document.hasFocus()) input.lock();
}
input.onshop = () => openShop($('#shop').hidden);
$('#sclose').onclick = () => openShop(false);
input.onpause = () => { if ($('#shop').hidden && game) { $('#pause').hidden = !$('#pause').hidden; input.fire = false; } };
$('#resume').onclick = () => { $('#pause').hidden = true; input.lock(); };
$('#quit').onclick = () => quit('');

const store = { get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* хранилище закрыто */ } } };
$('#name').value = store.get('capy-name');
const code = new URLSearchParams(location.search).get('room'); if (code) $('#room').value = code;
const hosted = /^https?:$/.test(location.protocol) && window === top;
document.body.classList.toggle('touch', isTouch);
if (app) { $('#net').hidden = true; $('#lan').hidden = false; }
else if (!hosted) { $('#net').hidden = true; $('#note').textContent = 'Игра с друзьями включится, когда игра запущена с сервера.'; }
for (const k of isTouch ? ['Слева стик, справа обзор', '«Ствол» достаёт оружие, «Огонь» стреляет', '«Сменить»: основное, пистолет, резцы'] : ['WASD: ходьба, Shift: бег', 'Правая кнопка мыши или Q: достать и спрятать оружие', 'Левая кнопка: огонь, R: перезарядка', '1, 2, 3: основное, пистолет, резцы', 'E: жевать, C: сесть, Tab: счёт, B: лавка']) $('#keys').append(el('li', '', k));
function begin(make) { wakeAudio(); const n = $('#name').value.trim(); store.set('capy-name', n); $('#note').textContent = ''; $('#note').className = ''; $('#where').textContent = ''; shopSeen = 0; game = make(n); }
function started() { $('#menu').hidden = true; $('#hud').hidden = false; $('#touch').hidden = !isTouch; input.on = true; }
function quit(why) {
  if (game) game.close(); game = null; input.unlock(); input.on = false; clearRound();
  $('#menu').hidden = false; for (const s of ['#hud', '#touch', '#shop', '#pause']) $(s).hidden = true; $('#note').textContent = why; $('#note').className = why ? 'bad' : '';
}
$('#solo').onclick = () => begin((n) => localGame(n, on));
$('#online').onclick = () => begin((n) => onlineGame(n, $('#room').value.trim(), on, quit));
// Игра по Wi-Fi (только в приложении): хозяин держит комнату у себя, гости подключаются.
$('#host').onclick = () => { scanLan(null); begin((n) => hostLan(n, on, quit)); if (game) $('#where').textContent = game.address ? 'Ваш адрес для друзей: ' + game.address : 'Включите Wi-Fi или точку доступа, чтобы друзья вас нашли'; };
const dial = (a) => { scanLan(null); $('#found').hidden = true; begin((n) => joinLan(n, a, on, quit)); $('#note').textContent = 'Подключаюсь…'; };
$('#dial').onclick = () => { const a = $('#addr').value.trim(); if (a) dial(a); };
$('#find').onclick = () => {
  const seen = new Set(); $('#found').hidden = false; $('#flist').replaceChildren(); $('#fnote').textContent = 'Ищу игры в вашей сети…';
  scanLan((a, n, name) => { if (seen.has(a)) return; seen.add(a); $('#fnote').textContent = 'Нашлось рядом:'; const b = el('button', 'main', `${name || 'Капибара'} · ${a}`); b.onclick = () => dial(a); $('#flist').append(b); });
};
window.onCapyBack = () => { if (!game || !input.on) return false; if (!$('#shop').hidden) openShop(false); else input.onpause(); return true; };
addEventListener('keydown', (e) => { if (!game) return; if (e.code === 'Tab') $('#board').hidden = false; if (e.code === 'Space') spec++; });
addEventListener('keyup', (e) => { if (e.code === 'Tab' && !podium) $('#board').hidden = true; });
$('#touch [data-k=swap]').addEventListener('pointerdown', () => { spec++; });

// ── кадр ─────────────────────────────────────────────────────
const lerpA = (a, b, k) => a + wrap(b - a) * k;
/** Чужие капибары показаны чуть в прошлом, между двумя снимками. */
function between(t) {
  let i = snaps.length - 1; while (i > 0 && snaps[i].tm > t) i--;
  const a = snaps[i], b = snaps[i + 1] || a, k = b === a ? 0 : Math.max(0, Math.min(1, (t - a.tm) / (b.tm - a.tm)));
  return b.e.map((e, j) => { const p = a.e[j]; return [e[0], p[1] + (e[1] - p[1]) * k, p[2] + (e[2] - p[2]) * k, lerpA(p[3], e[3], k), e[4], e[5]]; });
}
function frame() {
  requestAnimationFrame(frame);
  const now = clock(), dt = Math.min(0.1, now - (frame.t || now)); frame.t = now;
  if (game) game.tick(dt);
  world.tick(now); if (now > bigT) $('#big').classList.remove('on');
  for (const f of fx) { f.t += dt; f.fn(f.m, f.t, dt); f.m.material.opacity = 1 - f.t / f.life; if (f.t >= f.life) { scene.remove(f.m); f.m.material.dispose(); } } fx = fx.filter((f) => f.t < f.life);
  if (last && snaps.length) play(now, dt); else idle(now);
  renderer.render(scene, cam);
}
const show = [];
function idle(t) {
  if (!show.length) for (let i = 0; i < 9; i++) { const c = new Capy(i, !isTouch); show.push(c); }
  show.forEach((c, i) => { if (!c.g.parent) scene.add(c.g); const a = i * 2.4 + 1, r = i < 3 ? 2.2 : 6.5 + i * 0.35; c.pose(Math.cos(a) * r, Math.sin(a) * r, a * 2.1, i < 3 ? 4 : i % 2 ? GRAZE : 0, i === 6 ? 6 : 0, 0, 1 / 60); });
  const a = t * 0.04 + 0.6; cam.fov = 50; cam.updateProjectionMatrix(); cam.position.set(Math.sin(a) * 10, 4.4, Math.cos(a) * 10); cam.lookAt(0, 1, 0);
  const shift = innerWidth > 800 ? -innerWidth * 0.17 : 0; if (shift) cam.setViewOffset(innerWidth, innerHeight, shift, 0, innerWidth, innerHeight);
}
function play(now, dt) {
  if (cam.view) cam.clearViewOffset(); for (const c of show) if (c.g.parent) scene.remove(c.g);
  const rt = now + off - 0.13, list = between(rt), live = last.ph === 'live', busy = !$('#shop').hidden || !$('#pause').hidden;
  if (input.edge && input.free) input.yaw -= input.edge * dt * 2;
  recoil *= Math.exp(-7 * dt);
  const pitch = input.pitch + recoil, W = last.me.alive ? WEAPONS[last.me.w] : null, armed = !!(me && input.draw && live), zoom = armed && W && W.zoom;
  // за кем смотрит камера
  let fx0, fz0, watch = null;
  if (me) { fx0 = me.x; fz0 = me.z; } else {
    const ag = last.ag || [], id = ag.length ? ag[spec % ag.length][0] : last.me.e; watch = list[id]; fx0 = watch ? watch[1] : 0; fz0 = watch ? watch[2] : 0;
  }
  const f = aimDir(input.yaw, pitch), rx = -Math.cos(input.yaw), rz = Math.sin(input.yaw);
  const back = zoom ? 0 : armed ? 2.3 : 3.8, side = zoom ? 0 : armed ? 0.65 : 0.25, h = zoom ? MUZZLE + 0.12 : armed ? 1.55 : 1.75;
  const pivot = { x: fx0 + rx * side, y: h, z: fz0 + rz * side }, bd = { x: -f.x, y: -f.y, z: -f.z };
  const room = Math.max(0.05, rayWorld(pivot, bd, back + 0.25) - 0.25), dist = Math.min(back, room);
  eye.set(pivot.x + bd.x * dist, Math.max(0.25, pivot.y + bd.y * dist), pivot.z + bd.z * dist);
  cam.position.lerp(eye, zoom ? 1 : 1 - Math.exp(-28 * dt)); cam.rotation.set(0, 0, 0); cam.lookAt(cam.position.x + f.x, cam.position.y + f.y, cam.position.z + f.z);
  const fov = zoom ? 18 : armed ? 55 : 65; if (Math.abs(cam.fov - fov) > 0.1) { cam.fov += (fov - cam.fov) * (1 - Math.exp(-14 * dt)); cam.updateProjectionMatrix(); }
  input.sens = zoom ? 0.3 : armed ? 0.75 : 1; $('#scope').classList.toggle('on', !!zoom);

  if (me) {
    // Куда смотрит прицел → направление от ствола до той же точки.
    let far = rayWorld(cam.position, f, 80);
    for (const e of list) { if (e[0] === me.id || e[4] === DEAD) continue; const r = rayBody(cam.position, f, e[1], e[2], e[3], e[4]); if (r && r.t < far && r.t > dist) far = r.t; }
    const tx = cam.position.x + f.x * far - me.x, ty = cam.position.y + f.y * far - MUZZLE, tz = cam.position.z + f.z * far - me.z;
    const near = Math.hypot(tx, tz) < 0.6, yaw = near ? input.yaw : Math.atan2(tx, tz), pt = near ? pitch : Math.atan2(ty, Math.hypot(tx, tz));
    sendAcc += dt;
    while (sendAcc >= 1 / 30) {
      sendAcc -= 1 / 30; const mv = busy ? { mx: 0, mz: 0 } : input.move(), going = mv.mx || mv.mz;
      const inp = { ...mv, run: !!(input.run && going), act: input.act, draw: input.draw && live, slot: input.slot, fire: !busy && (input.fire || input.tap), reload: input.reload, yaw, pitch: pt };
      input.tap = input.reload = false;
      game.send({ t: 'i', s: ++seq, rt, ...inp });
      if (last.ph !== 'buy') { me.px = me.x; me.pz = me.z; moveBody(me, inp, 1 / 30); trail.push({ s: seq, x: me.x, z: me.z }); if (trail.length > 60) trail.shift(); }
    }
    me.sx = me.sx === undefined ? me.x : me.sx + (me.x - me.sx) * Math.min(1, dt * 30); me.sz = me.sz === undefined ? me.z : me.sz + (me.z - me.sz) * Math.min(1, dt * 30);
    $('#cross').className = armed && !zoom ? 'on' : ''; $('#cross').style.setProperty('--g', (W && W.spread ? 4 + W.spread * 260 * (me.v > 0.5 ? 2 : 1) : 6) + 'px'); me.pt = pt;
  }
  $('#cross').hidden = !me; input.paint();
  for (const e of list) {
    const c = capys.get(e[0]); if (!c) continue;
    if (me && e[0] === me.id) { c.pose(me.sx, me.sz, me.yaw, last.ph === 'buy' ? e[4] : me.anim, input.draw && live ? last.me.w : 0, me.pt, dt); c.g.visible = !zoom && dist > 0.9; } else { c.g.visible = true; c.pose(e[1], e[2], e[3], e[4], e[5], 0, dt); }
  }
  last.sn.forEach((p, i) => { if (!snackMesh[i]) { snackMesh[i] = new THREE.Mesh(fruitG, fruitM); scene.add(snackMesh[i]); } snackMesh[i].position.set(p[0], 0.13, p[1]); });
  label(list);
}
const v3 = new THREE.Vector3();
function label(list) {
  const want = new Map(); for (const id of last.rv) if (!me || id !== me.id) want.set(id, 'Агент'); for (const [id, n] of last.ag || []) want.set(id, n);
  for (const [id, d] of tags) if (!want.has(id)) { d.remove(); tags.delete(id); }
  for (const [id, text] of want) {
    let d = tags.get(id); if (!d) { d = el('div'); tags.set(id, d); $('#tags').append(d); }
    d.textContent = text + ' ▾'; const e = list[id]; if (!e) continue; v3.set(e[1], 1.7, e[2]).project(cam); d.hidden = v3.z > 1; d.style.left = (v3.x + 1) * 50 + '%'; d.style.top = (1 - v3.y) * 50 + '%';
  }
}
if (/[?&]debug/.test(location.search)) window.__capy = { input, get game() { return game; }, get me() { return me; }, get last() { return last; } };
frame();
