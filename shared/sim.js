// Комната: вся игра решается здесь. В сети — на сервере, в тренировке — прямо в браузере.
// Клиенту никогда не сообщается, кто из стада агент: в снимке все капибары выглядят одинаково.
import { WEAPONS, GEAR, weaponIndex } from './weapons.js';
import { HALF, collide, clear, inPool, rayWorld } from './map.js';
import { moveBody, rayBody, aimDir, wrap, RADIUS, MUZZLE, IDLE, WALKING, RUNNING, GRAZE, SIT, DEAD } from './body.js';

export const RULES = {
  herd: 40, agents: 6, maxHumans: 8, rounds: 10,
  buy: 15, live: 120, end: 6, podium: 12, siren: 30,
  start: 800, cap: 16000, win: 3000, lose: 1500, survive: 1900, civilian: 300, snack: 100, snacks: 7,
};
const PISTOL = weaponIndex('pistol'), BITE = weaponIndex('bite');
const AI_NAMES = ['Бублик', 'Юдзу', 'Пельмень', 'Тапок', 'Кактус', 'Профессор', 'Мандарин', 'Булка'];
const idle = () => ({ mx: 0, mz: 0, run: false, act: 0, draw: false, slot: 2, fire: false, reload: false, yaw: 0, pitch: 0, rt: 0, s: 0 });
const num = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);
const r2 = (v) => Math.round(v * 100) / 100;

export class Room {
  constructor({ rng = Math.random, rules = {} } = {}) {
    this.rng = rng; this.R = { ...RULES, ...rules };
    this.agents = new Map(); this.ents = []; this.events = [];
    this.time = 0; this.round = 0; this.phase = 'wait'; this.until = 0;
    this.hist = []; this.reveals = new Map(); this.snacks = []; this.aiSeq = 0;
  }
  rand(a, b) { return a + this.rng() * (b - a); }
  emit(type, data = {}, to = null) { this.events.push({ to, msg: { t: type, ...data } }); }
  drain() { const e = this.events; this.events = []; return e; }

  // ── участники ─────────────────────────────────────────────
  humans() { return [...this.agents.values()].filter((a) => !a.ai); }
  addAgent(id, name, ai) {
    const a = { id, name, ai, money: this.R.start, score: 0, kills: 0, main: 0, side: PISTOL, vest: 0, silencer: false, hp: 0, alive: false, ent: null, inp: idle(), ammo: {}, sus: new Map() };
    this.agents.set(id, a);
    return a;
  }
  join(id, name) {
    if (this.humans().length >= this.R.maxHumans) return false;
    const clean = String(name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || 'Капибара';
    this.addAgent(id, clean, false);
    // Первый человек сразу начинает матч, остальные входят со следующего раунда.
    if (this.humans().length === 1) this.newMatch(); else if (this.phase === 'buy') this.enlist(this.agents.get(id));
    this.board();
    return true;
  }
  /** Опоздавший на закупку занимает место одной из гражданских. */
  enlist(a) {
    const e = this.ents.find((x) => !x.agent);
    if (e) this.embody(a, e);
  }
  leave(id) {
    const a = this.agents.get(id);
    if (!a) return;
    this.agents.delete(id);
    // Капибара остаётся в стаде и становится гражданской.
    if (a.ent) { a.ent.agent = null; a.ent.drawn = 0; }
    this.board();
    this.checkEnd();
  }
  board() {
    this.emit('board', { list: [...this.agents.values()].map((a) => ({ id: a.id, name: a.name, ai: a.ai, score: a.score, kills: a.kills })).sort((x, y) => y.score - x.score || y.kills - x.kills) });
  }

  // ── ход матча ─────────────────────────────────────────────
  newMatch() {
    this.round = 0;
    for (const a of this.agents.values()) Object.assign(a, { money: this.R.start, score: 0, kills: 0, main: 0, side: PISTOL, vest: 0, silencer: false, alive: false });
    this.startRound();
  }
  setPhase(p, sec) { this.phase = p; this.until = this.time + sec; }
  startRound() {
    this.round++;
    const total = Math.max(this.R.agents, this.humans().length);
    for (const a of [...this.agents.values()]) if (a.ai && this.agents.size > total) this.agents.delete(a.id);
    while (this.agents.size < total) {
      const used = new Set([...this.agents.values()].map((a) => a.name));
      this.addAgent('ai' + ++this.aiSeq, AI_NAMES.find((n) => !used.has(n)) || 'Капибот', true).money += (this.round - 1) * 800;
    }
    this.hist = []; this.reveals.clear(); this.ents = []; this.snacks = [];
    for (let i = 0; i < this.R.herd; i++) {
      const p = this.freeSpot(1.2);
      this.ents.push({ id: i, x: p.x, z: p.z, yaw: this.rand(-3.1, 3.1), v: 0, anim: IDLE, drawn: 0, hp: 60, alive: true, agent: null, panic: 0, inp: idle(), b: { mode: 'idle', t: this.rand(0, 4), act: this.rng() < 0.5 ? GRAZE : 0, stuck: 0 } });
    }
    for (let i = 0; i < this.R.snacks; i++) this.snacks.push(this.freeSpot(0));
    const pool = [...this.ents];
    for (const a of this.agents.values()) this.embody(a, pool.splice(Math.floor(this.rng() * pool.length), 1)[0]);
    this.setPhase('buy', this.R.buy);
    for (const a of this.agents.values()) if (a.ai) this.aiShop(a);
    this.emit('round', { n: this.round, of: this.R.rounds });
    this.board();
  }
  embody(a, e) {
    if (!a.alive) { a.main = 0; a.side = PISTOL; a.vest = 0; a.silencer = false; }
    e.agent = a; e.hp = 100;
    Object.assign(a, { ent: e, alive: true, inp: idle(), slot: a.main ? 1 : 2, ammo: {}, next: 0, reload: 0, ready: 0, held: false, sus: new Map(), target: null });
    a.inp.yaw = e.yaw;
    for (const w of [a.main, a.side]) this.fill(a, w);
  }
  fill(a, w) { if (w) a.ammo[w] = [WEAPONS[w].mag, WEAPONS[w].res]; }
  freeSpot(gap) {
    let p;
    for (let i = 0; i < 60; i++) {
      p = { x: this.rand(-HALF + 1, HALF - 1), z: this.rand(-HALF + 1, HALF - 1) };
      const q = { ...p }; collide(q, RADIUS + 0.2);
      if (Math.hypot(q.x - p.x, q.z - p.z) < 1e-6 && !(gap && this.ents.some((e) => Math.hypot(e.x - p.x, e.z - p.z) < gap))) break;
    }
    return p;
  }
  checkEnd() {
    if (this.phase !== 'live') return;
    const left = [...this.agents.values()].filter((a) => a.alive);
    if (left.length <= 1) this.endRound(left[0] || null);
  }
  endRound(winner) {
    for (const a of this.agents.values()) {
      const pay = a === winner ? this.R.win : a.alive ? this.R.survive : this.R.lose;
      this.pay(a, pay);
      if (a === winner) a.score += 2;
      this.emit('pay', { sum: pay, why: a === winner ? 'Победа в раунде' : a.alive ? 'Вы выжили' : 'Утешительные' }, a.id);
    }
    for (const a of this.agents.values()) if (a.alive) this.reveals.set(a.ent.id, Infinity);
    this.emit('end', { winner: winner ? winner.name : null, id: winner ? winner.id : null });
    this.setPhase('end', this.R.end);
    this.board();
  }
  pay(a, sum) { a.money = Math.max(0, Math.min(this.R.cap, a.money + sum)); }

  // ── магазин ───────────────────────────────────────────────
  buy(id, item) {
    const a = this.agents.get(id);
    if (!a || !a.alive || this.phase !== 'buy') return false;
    const i = weaponIndex(item), it = i > 0 ? WEAPONS[i] : GEAR.find((g) => g.id === item);
    if (!it || !it.price || a.money < it.price) return false;
    if (i > 0) {
      const key = it.slot === 1 ? 'main' : 'side';
      if (a[key] === i) return false;
      a[key] = i; a.slot = it.slot; a.inp.slot = it.slot; this.fill(a, i);
    } else if (item === 'vest') { if (a.vest >= 100) return false; a.vest = 100; }
    else { if (a.silencer) return false; a.silencer = true; }
    a.money -= it.price;
    this.emit('bought', { item }, id);
    return true;
  }
  aiShop(a) {
    for (const w of ['rifle', 'smg', 'shotgun', 'hand']) if (!a.main && this.rng() < 0.7) this.buy(a.id, w);
    for (const g of ['vest', 'silencer']) if (this.rng() < 0.6) this.buy(a.id, g);
  }

  // ── ввод человека (данным из сети не доверяем) ────────────
  input(id, m) {
    const a = this.agents.get(id);
    if (!a || a.ai || !m || typeof m !== 'object') return;
    a.inp = {
      mx: num(m.mx, -1, 1), mz: num(m.mz, -1, 1), run: m.run === true, act: m.act === GRAZE || m.act === SIT ? m.act : 0,
      draw: m.draw === true, slot: [1, 2, 3].includes(m.slot) ? m.slot : 2, fire: m.fire === true || (a.inp.fire && !a.inp.used),
      reload: m.reload === true, yaw: wrap(num(m.yaw, -100, 100)), pitch: num(m.pitch, -1.4, 1.4), rt: num(m.rt, 0, 1e9), s: num(m.s, 0, 1e9),
    };
  }

  // ── такт ──────────────────────────────────────────────────
  step(dt) {
    this.time += dt;
    if (this.phase === 'wait') return;
    if (this.time >= this.until) {
      if (this.phase === 'buy') { this.setPhase('live', this.R.live); this.emit('go'); this.checkEnd(); }
      else if (this.phase === 'live') this.endRound(null);
      else if (this.phase === 'end') {
        if (this.round >= this.R.rounds) { this.setPhase('podium', this.R.podium); this.emit('podium'); } else this.startRound();
      } else this.newMatch();
    }
    const live = this.phase === 'live';
    if (live) this.siren();
    for (const e of this.ents) {
      if (!e.alive) continue;
      const a = e.agent;
      let inp;
      if (this.phase === 'buy') { inp = { ...idle(), act: e.b.act, yaw: e.yaw }; } // на закупке стоят все, иначе агента видно
      else if (a && !a.ai) inp = a.inp;
      else if (a) inp = this.aiAgent(a, dt);
      else inp = this.civilian(e, dt);
      if (a) inp = this.handle(a, inp, live, dt);
      moveBody(e, inp, dt);
      if (live) this.eat(e, inp);
    }
    this.separate();
    this.hist.push({ tm: this.time, p: this.ents.map((e) => [e.x, e.z, e.yaw, e.anim]) });
    if (this.hist.length > 14) this.hist.shift();
    for (const [k, t] of this.reveals) if (t < this.time) this.reveals.delete(k);
  }
  separate() {
    const L = this.ents;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j];
      if (!a.alive || !b.alive) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d > 0.8 || d < 1e-6) continue;
      const k = (0.8 - d) * 0.15 / d;
      a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k;
      collide(a, RADIUS); collide(b, RADIUS);
    }
  }
  /** Под конец раунда сирена раз в 8 секунд на секунду выдаёт всех агентов — чтобы никто не отсиживался. */
  siren() {
    const left = this.until - this.time, slot = left < this.R.siren ? Math.ceil(left / 8) : 0;
    if (slot && slot !== this.sirenSlot) {
      this.emit('siren');
      for (const a of this.agents.values()) if (a.alive) this.reveal(a.ent, 1.2);
    }
    this.sirenSlot = slot;
  }
  reveal(e, sec) { this.reveals.set(e.id, Math.max(this.reveals.get(e.id) || 0, this.time + sec)); }
  eat(e, inp) {
    if (inp.act !== GRAZE || e.anim !== GRAZE) { e.chew = 0; return; }
    const i = this.snacks.findIndex((s) => Math.hypot(s.x - e.x, s.z - e.z) < 1.3);
    if (i < 0) { e.chew = 0; return; }
    e.chew = (e.chew || 0) + 1 / 30;
    if (e.chew < 1.2) return;
    e.chew = 0; this.snacks[i] = this.freeSpot(0);
    if (e.agent) { this.pay(e.agent, this.R.snack); this.emit('pay', { sum: this.R.snack, why: 'Мандарин' }, e.agent.id); }
  }

  // ── оружие ────────────────────────────────────────────────
  current(a) { return a.slot === 3 ? BITE : a.slot === 1 && a.main ? a.main : a.side; }
  handle(a, inp, live, dt) {
    const e = a.ent;
    if (!live) { e.drawn = 0; return { ...inp, draw: false }; }
    const want = inp.slot === 1 && !a.main ? 2 : inp.slot;
    if (want !== a.slot) { a.slot = want; a.reload = 0; a.ready = this.time + 0.35; }
    const w = this.current(a), W = WEAPONS[w];
    if (inp.draw && !e.drawn) a.ready = this.time + 0.35;
    e.drawn = inp.draw ? w : 0;
    if (!inp.draw) a.reload = 0;
    const am = a.ammo[w];
    if (a.reload && this.time >= a.reload) { const n = Math.min(W.mag - am[0], am[1]); am[0] += n; am[1] -= n; a.reload = 0; }
    if (am && inp.draw && !a.reload && am[1] > 0 && (am[0] === 0 || (inp.reload && am[0] < W.mag))) a.reload = this.time + W.reload;
    const fire = inp.fire && inp.draw;
    if (fire && (W.auto || !a.held) && this.time >= Math.max(a.next, a.ready) && !a.reload && (!am || am[0] > 0)) {
      a.next = this.time + W.gap; a.held = true;
      if (am) am[0]--;
      if (W.melee) this.bite(a, inp); else this.shoot(a, W, w, inp);
    }
    if (!inp.fire) a.held = false;
    a.inp.used = true;
    return inp;
  }
  /** Где были капибары в тот момент, который видел стрелок (не дальше 0,35 с назад). */
  past(a, rt) {
    if (a.ai || !rt) return null;
    const t = Math.max(this.time - 0.35, Math.min(this.time, rt));
    let best = null;
    for (const h of this.hist) if (!best || Math.abs(h.tm - t) < Math.abs(best.tm - t)) best = h;
    return best && best.p;
  }
  shoot(a, W, w, inp) {
    const e = a.ent, o = { x: e.x, y: MUZZLE, z: e.z }, past = this.past(a, inp.rt), quiet = a.silencer;
    const spread = W.spread * (e.v > 0.5 ? 2.2 : 1), dmg = new Map(), ends = [];
    for (let i = 0; i < (W.pellets || 1); i++) {
      const ang = this.rng() * 6.283, k = Math.sqrt(this.rng()) * spread;
      const d = aimDir(inp.yaw + Math.cos(ang) * k, inp.pitch + Math.sin(ang) * k);
      let far = rayWorld(o, d, 80), hit = null;
      for (const v of this.ents) {
        if (v === e || !v.alive) continue;
        const p = past ? past[v.id] : [v.x, v.z, v.yaw, v.anim];
        const h = rayBody(o, d, p[0], p[1], p[2], p[3]);
        if (h && h.t < far) { far = h.t; hit = { v, head: h.head }; }
      }
      ends.push([r2(o.x + d.x * far), r2(o.y + d.y * far), r2(o.z + d.z * far), hit ? 1 : 0]);
      if (hit) { const q = dmg.get(hit.v) || { n: 0, head: false }; q.n += W.dmg * (hit.head ? 2 : 1); q.head ||= hit.head; dmg.set(hit.v, q); }
    }
    this.emit('shot', { e: e.id, w, o: [r2(o.x), o.y, r2(o.z)], ends, q: quiet });
    if (!quiet) this.reveal(e, 1.2);
    this.scare(e.x, e.z, quiet ? 5 : 16);
    for (const [v, q] of dmg) this.hurt(v, q.n, a, w, q.head);
  }
  bite(a, inp) {
    const e = a.ent;
    let best = null, bd = 1.9;
    for (const v of this.ents) {
      const d = Math.hypot(v.x - e.x, v.z - e.z);
      if (v !== e && v.alive && d < bd && Math.abs(wrap(Math.atan2(v.x - e.x, v.z - e.z) - inp.yaw)) < 0.8 && clear(e.x, e.z, v.x, v.z)) { best = v; bd = d; }
    }
    this.emit('bite', { e: e.id });
    if (best) this.hurt(best, WEAPONS[BITE].dmg, a, BITE, false);
  }
  /** Выстрел пугает стадо: в суматохе бегущий агент не выделяется. */
  scare(x, z, r) {
    for (const v of this.ents) if (v.alive && !v.agent && Math.hypot(v.x - x, v.z - z) < r && this.rng() < 0.75) {
      v.panic = this.time + this.rand(1.5, 4); v.b = { mode: 'go', t: 6, run: true, stuck: 0, ...this.goal(v, x, z) };
    }
  }
  hurt(v, n, a, w, head) {
    if (!v.alive) return;
    const t = v.agent;
    if (t && t.vest > 0) { const s = Math.min(t.vest, n * 0.5); t.vest -= s; n -= s; }
    v.hp -= n;
    if (t) {
      t.sus.set(a.ent.id, 2);
      this.emit('hurt', { x: r2(a.ent.x), z: r2(a.ent.z) }, t.id);
    }
    // Агент и гражданская дают один и тот же отклик, пока живы.
    this.emit('hit', { head, dead: v.hp <= 0 }, a.id);
    if (v.hp > 0) return;
    v.alive = false; v.anim = DEAD; v.drawn = 0; v.v = 0;
    if (t) {
      t.alive = false; t.target = null;
      a.kills++; a.score++;
      this.pay(a, WEAPONS[w].reward);
      this.emit('pay', { sum: WEAPONS[w].reward, why: 'Агент ' + t.name }, a.id);
      this.emit('kill', { by: a.name, who: t.name, w, head, byId: a.id, whoId: t.id });
    } else {
      this.pay(a, -this.R.civilian);
      this.emit('pay', { sum: -this.R.civilian, why: 'Гражданская капибара' }, a.id);
      this.emit('kill', { by: a.name, who: null, w, head, byId: a.id });
      this.reveal(a.ent, 4);
    }
    this.board();
    this.checkEnd();
  }

  // ── повадки стада ─────────────────────────────────────────
  goal(e, awayX, awayZ) {
    let best = null, bs = -1;
    for (let i = 0; i < 10; i++) {
      const g = this.rng() < 0.25 && awayX === undefined && this.snacks.length ? this.snacks[Math.floor(this.rng() * this.snacks.length)] : this.freeSpot(0);
      if (!clear(e.x, e.z, g.x, g.z, 0.3)) continue;
      const d = Math.hypot(g.x - e.x, g.z - e.z);
      const s = awayX === undefined ? this.rng() * 10 - Math.abs(d - 9) * 0.4 + 20 : Math.hypot(g.x - awayX, g.z - awayZ);
      if (s > bs) { bs = s; best = g; }
    }
    return best ? { x: best.x, z: best.z } : { x: e.x + this.rand(-3, 3), z: e.z + this.rand(-3, 3) };
  }
  civilian(e, dt) {
    const b = e.b, inp = e.inp;
    Object.assign(inp, { mx: 0, mz: 0, run: false, act: 0, draw: false, fire: false });
    b.t -= dt;
    if (b.mode === 'go') {
      const dx = b.x - e.x, dz = b.z - e.z, d = Math.hypot(dx, dz);
      b.stuck = e.v < 0.4 ? b.stuck + dt : 0;
      if (d < 0.5 || b.t < 0 || b.stuck > 1) {
        const r = this.rng(), wet = inPool(e.x, e.z);
        e.b = { mode: 'idle', t: wet ? this.rand(4, 14) : this.rand(0.6, 6), act: wet || r < 0.15 ? SIT : r < 0.7 ? GRAZE : 0, stuck: 0 };
      } else { inp.mx = dx / d; inp.mz = dz / d; inp.run = !!b.run; }
    } else {
      inp.act = b.act;
      if (b.t < 0) e.b = { mode: 'go', t: 14, stuck: 0, run: this.rng() < 0.05, ...this.goal(e) };
    }
    return inp;
  }

  // ── агенты-ИИ: живут как стадо, но копят подозрения ───────
  aiAgent(a, dt) {
    const e = a.ent, inp = this.civilian(e, dt);
    a.think = (a.think || 0) - dt;
    if (a.think <= 0) { a.think = 0.2; this.suspect(a, 0.2); }
    const v = a.target;
    if (!v) return inp;
    if (!v.alive || this.phase !== 'live') { a.target = null; return inp; }
    const sees = clear(e.x, e.z, v.x, v.z, MUZZLE), d = Math.hypot(v.x - e.x, v.z - e.z) || 1;
    a.lost = sees ? 0 : (a.lost || 0) + dt;
    if (a.lost > 1.5) { a.target = null; a.sus.set(v.id, 0.4); return inp; }
    const w = WEAPONS[this.current(a)];
    inp.act = 0; inp.draw = true; inp.slot = a.main ? 1 : 2; inp.run = false;
    if (this.time > (a.wob || 0)) { a.wob = this.time + 0.35; a.ex = (this.rng() + this.rng() - 1) * 0.11; a.ey = (this.rng() + this.rng() - 1) * 0.05; }
    inp.yaw = Math.atan2(v.x - e.x, v.z - e.z) + a.ex; inp.pitch = Math.atan2(0.6 - MUZZLE, d) + a.ey;
    inp.mx = inp.mz = 0;
    if (d > (w.pellets ? 5 : 14)) { inp.mx = (v.x - e.x) / d; inp.mz = (v.z - e.z) / d; }
    else { const side = Math.sin(this.time * 1.7 + e.id) > 0 ? 1 : -1; inp.mx = (v.z - e.z) / d * side; inp.mz = -(v.x - e.x) / d * side; }
    inp.fire = sees && this.time > a.react && (w.auto ? (this.time * 1.4 + e.id) % 1 < 0.55 : Math.floor(this.time * 30 + e.id) % 11 === 0);
    return inp;
  }
  suspect(a, dt) {
    const e = a.ent;
    let top = null, ts = 1;
    for (const v of this.ents) {
      if (v === e || !v.alive) continue;
      let s = (a.sus.get(v.id) || 0) - 0.03 * dt;
      const d = Math.hypot(v.x - e.x, v.z - e.z);
      const seen = d < 26 && Math.abs(wrap(Math.atan2(v.x - e.x, v.z - e.z) - e.yaw)) < 1.6 && clear(e.x, e.z, v.x, v.z, MUZZLE);
      if (seen) {
        if (v.drawn) s += 2.5 * dt;
        if (this.reveals.has(v.id)) s += 3 * dt;
        if (v.anim === RUNNING && v.panic < this.time) s += 0.3 * dt;
        // «Чутьё»: вместо разбора походки ИИ понемногу подозревает настоящих агентов рядом.
        if (v.agent && d < 12) s += 0.06 * dt;
      }
      s = Math.max(0, Math.min(3, s)); a.sus.set(v.id, s);
      if (seen && s > ts) { ts = s; top = v; }
    }
    if (top && !a.target) { a.target = top; a.lost = 0; a.react = this.time + this.rand(0.6, 1.2); }
  }

  // ── что видит игрок ───────────────────────────────────────
  snapshot(id) {
    const a = this.agents.get(id), s = {
      t: 's', tm: r2(this.time * 10) / 10, ph: this.phase, left: Math.max(0, Math.ceil(this.until - this.time)), rd: this.round,
      e: this.ents.map((e) => [e.id, r2(e.x), r2(e.z), r2(wrap(e.yaw)), e.anim, e.drawn]),
      n: [...this.agents.values()].filter((x) => x.alive).length, rv: [...this.reveals.keys()], sn: this.snacks.map((p) => [r2(p.x), r2(p.z)]),
    };
    if (a) {
      const w = a.ent ? this.current(a) : 0;
      s.ack = a.inp.s;
      s.me = { e: a.ent ? a.ent.id : -1, alive: a.alive, hp: a.ent ? Math.max(0, Math.ceil(a.ent.hp)) : 0, vest: Math.ceil(a.vest), money: a.money, main: a.main, side: a.side, sil: a.silencer, slot: a.slot, w, ammo: a.ammo[w] || null, rl: a.reload ? 1 : 0 };
      // Погибший видит, кто есть кто: ему это уже не поможет.
      if (!a.alive && this.phase === 'live') s.ag = [...this.agents.values()].filter((x) => x.alive).map((x) => [x.ent.id, x.name]);
    }
    return s;
  }
}
