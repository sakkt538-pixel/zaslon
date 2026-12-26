// Игра по сети. Каждый считает своего бойца и свои попадания; ведущий считает ботов, раунды и заряд.
// Передача идёт через «присутствие» комнаты: свежий снимок себя + кольцо последних событий, поэтому потерянные пакеты не страшны.
import * as THREE from 'three';
import { WPN, WID } from './weapons.js';
import { Actor } from './actors.js';
import { MK } from './modes.js';
const V = THREE.Vector3, F = Math.round, PI = Math.PI, wrap = a => { a = (a + PI) % (2 * PI); return a < 0 ? a + PI : a - PI; };
const PARTS = ['head', 'chest', 'belly', 'leg', 'arm'], ST = ['buy', 'live', 'post', 'over'], BS = ['ground', 'planted', 'defused', 'boom'], DELAY = 115;
export const WHY = ['Штурм уничтожен', 'Заслон уничтожен', 'Заряд сработал', 'Заряд обезврежен', 'Время вышло'];
const CAUSE = { barrel: 'Бочка', boom: 'Заряд', fall: 'Падение' };
// всё, что пришло от других, - только данные: чистим имена и числа
export const cleanNick = s => String(s ?? '').replace(/[^\p{L}\p{N}\p{P}\p{S} ]/gu, '').replace(/[<>&"']/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
const num = (v, a, b, d = 0) => { v = +v; return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; }, ids = v => typeof v === 'string' ? v.slice(0, 64) : '';
const arr = (s, n) => Array.isArray(s) && s.length >= n && s.slice(0, n).every(Number.isFinite) ? s : null;
const pack = a => [a.team, F(a.pos.x * 100), F(a.pos.y * 100), F(a.pos.z * 100), F(wrap(a.yaw + a.punch.y) * 1000), F((a.pitch + a.punch.x) * 1000), F(a.vel.x * 10), F(a.vel.z * 10),
  (a.alive ? 1 : 0) | (a.crouch > .5 ? 2 : 0) | (a.ground ? 4 : 0) | (a.adsK > .5 || a.scope ? 8 : 0) | (a.inv[5] ? 16 : 0) | (a.use > 0 ? 32 : 0), Math.max(0, WID.indexOf(a.cur)), Math.ceil(a.hp), Math.ceil(a.armor), (a.sc || 0) % 1e6, a.rl < 0 ? -1 : F(a.rl * 100), a.kills, a.deaths, a.assists, a.lvl || 0];

// на своём сайте (вне Claude) сеть своя: см. p2p.js. Для проверки на этом компьютере адреса серверов можно дать в ?site=
const Q = new URLSearchParams(location.search), LOC = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
export const SITE = LOC && Q.get('site') ? { urls: Q.get('site').split(','), ice: [], nortc: Q.has('nortc') } : window.SITE || null;
export class Net {
  constructor() { this.st = 'ask'; this.games = []; this.on = false; this.nick = 'Игрок'; this.now = () => performance.now(); this.onui = () => { }; this.onlost = () => { }; this.rp = new Map(); this.ring = []; this.seq = 0; }
  async init() {
    let r = null; try { r = SITE ? await (await import('./p2p.js')).lobby(SITE) : await window.claude?.use?.('room'); } catch (e) { console.warn('сеть', e); } if (!r) { this.st = 'none'; this.onui(); return; }
    this.lob = r; this.st = 'wait'; this.onui(); const dead = () => { this.st = 'none'; if (this.on) this.lost('Связь с игрой потеряна'); this.onui(); };
    r.onConnection(c => { this.st = c ? 'on' : 'wait'; if (c) this.hello(); this.onui(); }, dead); r.onPeers(c => this.lobby(c.peers), dead);
  }
  hello() { if (!this.lob) return; const G = this.G; this.lob.presence({ L: this.on ? { c: this.code, n: this.nick, h: G.auth ? 1 : 0, m: MK.indexOf(G.md), k: this.humans() } : { c: '', n: this.nick } }).catch(() => { }); }
  humans() { return 1 + [...this.rp.values()].filter(r => !r.gone && r.tick >= 0).length; }
  lobby(peers) { const m = new Map(), cn = this.cnt = {}; this.busyN = 0; for (const p of peers) { if (p.sameTab) { this.id = p.peer; continue; } const l = p.presence?.L; if (!l || typeof l.c !== 'string' || !/^(\d{4}|s\d\d)$/.test(l.c)) continue; this.busyN++; cn[l.c] = (cn[l.c] || 0) + 1; if (l.c[0] === 's') continue; const g = m.get(l.c) || { c: l.c, k: 0, n: '', m: 0 }; g.k++; if (l.h || !g.n) { g.n = cleanNick(l.n) || 'Игрок'; g.m = Math.abs(F(num(l.m, 0, 99))) % MK.length; } m.set(l.c, g); } this.games = [...m.values()].slice(0, 12); this.here = peers.length; this.onui(); }
  freeCode() { let c; do c = String(1000 + Math.floor(Math.random() * 9000)); while (this.games.some(g => g.c === c)); return c; }
  // ---------- вход и выход
  async enter(code, create) {
    for (let i = 0; i < 50 && !this.id; i++) { this.id = this.lob.peers().find(p => p.sameTab)?.peer; if (!this.id) await new Promise(r => setTimeout(r, 100)); } if (!this.id) throw new Error('Нет связи, попробуйте ещё раз');
    this.code = String(code); this.t0 = Date.now(); this.ring = []; this.seq = 0; this.rp = new Map(); this.ep = create ? 1 : 0; this.lastEp = 0; this.hid = create ? this.id : null; this.had = !!create; this.noh = 0; this.play = false; this.snd = 0; this.lrk = ''; this.crn = -1; this.hits = new Map(); this.sent = 0; this.big = 0;
    let room = this.lob; this.fb = true; try { room = await this.lob.join('g' + this.code); this.fb = false; } catch (e) { if (e?.code === 'limit_reached') throw new Error('Слишком много комнат, обновите страницу'); }
    this.room = room; this.on = true; const h = c => this.recv(c); this.un = room.onPeers(h, () => { if (this.on) this.lost('Связь с игрой потеряна'); }); this.recv({ peers: room.peers(), left: [] });
    if (!create) { const t = this.now(); while (!this.host() && this.now() - t < 6000) await new Promise(r => setTimeout(r, 80)); if (!this.host()) { this.leave(); throw new Error('Игры с кодом ' + code + ' сейчас нет'); } } this.hello();
  }
  leave() { if (!this.on) return; this.on = false; this.play = false; this.un?.(); const r = this.room; r?.presence({ G: null }).catch(() => { }); if (!this.fb) setTimeout(() => r?.leave?.().catch(() => { }), 150); this.rp.clear(); this.hello(); }
  lost(m) { this.leave(); this.onlost(m); }
  host() { let b = null; const t = this.now(); for (const r of this.rp.values()) if (r.H && !r.gone && t - r.at < 4500 && (!b || r.ep > b.ep || r.ep === b.ep && r.id < b.id)) b = r; return b; }
  roster() { const o = [[], []]; const h = this.host(); if (h) for (const q of h.H.b || []) { const s = arr(q, 20); if (s) o[s[2] ? 1 : 0].push({ n: this.G.names[Math.abs(s[1]) % this.G.names.length], bot: 1 }); } for (const r of this.rp.values()) if (r.buf.length && !r.gone) o[r.buf[r.buf.length - 1].s[0] ? 1 : 0].unshift({ n: r.n }); return o; }
  // ---------- события: [номер, вид, ...]
  ev(...e) { if (!this.on) return; this.ring.push([++this.seq, ...e]); this.ring[this.ring.length - 1].t = this.now(); if (this.ring.length > 60) this.ring.shift(); }
  hit(a, d, from, w, part, wall) { const k = a.id + '|' + from.id + '|' + w.id, h = this.hits.get(k); if (h) { h.d += d; if (part === 'head') h.p = 'head'; h.w ||= wall; } else this.hits.set(k, { a: a.id, f: from.id, d, i: WID.indexOf(w.id), p: part, w: wall }); }
  flush() { for (const h of this.hits.values()) this.ev('h', h.a, h.f, F(h.d * 10), h.i, PARTS.indexOf(h.p), h.w ? 1 : 0); this.hits.clear(); }
  // ---------- отправка
  tick(dt) {
    if (!this.on) return; const t = this.now(), G = this.G; this.elect(dt, t); for (const r of this.rp.values()) { const a = G.byId(r.id); if (r.gone && t - r.gone > 3000) { this.rp.delete(r.id); if (a) { this.left(a); } } else if (a && t - r.at > 5000 && !a.away) { a.away = true; if (a.alive) { a.alive = false; a.dieT = r.tick; } if (a.obj) a.obj.visible = a.gun.visible = false; if (a.blob) a.blob.visible = false; if (G.auth && G.carrier === a) G.lostBomb(a); } else if (a && a.away && t - r.at < 1000) { a.away = false; if (a.obj) a.obj.visible = true; } }
    if (t - this.sent < 48) return; this.sent = t; this.flush(); while (this.ring.length && t - this.ring[0].t > 2600) this.ring.shift(); const g = { c: this.code, n: this.nick, j: this.t0, t: F(t), e: this.ring.map(e => [...e]) }; if (this.play) g.s = pack(G.me); if (G.auth && this.play) g.H = this.packH();
    let L = JSON.stringify(g).length; while (L > 3700 && g.e.length) { L -= JSON.stringify(g.e.shift()).length + 1; } this.big = Math.max(this.big, L); this.room.presence({ G: g }).catch(() => { }); if ((this.hl = (this.hl || 0) + 1) % 60 === 0) this.hello();
  }
  packH() { const G = this.G, b = G.bomb; return { ep: this.ep, go: G.mid, md: MK.indexOf(G.md), sm: G.sm ? [G.sm.i, F(G.sm.q * 100), G.sm.c] : 0, df: G.dk, z: G.size, st: ST.indexOf(G.state), ck: F(G.clock * 10), rd: G.round, hf: G.half, sc: G.score, gl: G.goal || 0, pl: G.plan || 0, cr: G.cs || 0, lr: G.lr || 0, bm: b ? [BS.indexOf(b.s), F(b.p.x * 100), F(b.p.y * 100), F(b.p.z * 100), F((G.bm.rotation.y || 0) * 100), F((b.t || 0) * 10), b.site || 0] : 0, b: G.actors.filter(a => a.bot).map(a => [a.bno, a.nm, ...pack(a)]) }; }
  // ---------- выбор ведущего
  elect(dt, t) {
    const G = this.G; if (!this.play) return; const h = this.host(); if (G.auth) { if (h && (h.ep > this.ep || h.ep === this.ep && h.id < this.id)) { this.hid = h.id; G.stepDown(); this.applied = null; } else this.hid = this.id; return; }
    if (h) { this.hid = h.id; this.lastEp = Math.max(this.lastEp, h.ep); this.noh = 0; return; } this.noh += dt; if (this.noh < .7) return; const c = [...this.rp.values()].filter(r => !r.gone && t - r.at < 3500 && r.buf.length).map(r => [r.j, r.id]); c.push([this.t0, this.id]); c.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1)); if (c[0][1] === this.id || this.noh > 4) { this.ep = this.lastEp + 1; this.hid = this.id; G.takeOver(); this.G.hud.toast('Теперь игру ведёте вы'); this.hello(); }
  }
  hide() { // ведущий свернул игру: сразу отдаём роль
    if (!this.on || !this.G.auth) return; if (![...this.rp.values()].some(r => !r.gone && r.buf.length)) return; this.lastEp = this.ep; this.G.stepDown(); this.noh = -3; this.t0 += 1e9; const t = this.now(); this.room.presence({ G: { c: this.code, n: this.nick, j: this.t0, t: F(t), e: [], s: pack(this.G.me) } }).catch(() => { }); }
  // ---------- приём
  recv(c) { const t = this.now(); for (const p of c.peers) { if (p.sameTab) { this.id = p.peer; continue; } const g = p.presence?.G; if (g && g.c === this.code) try { this.peer(p.peer, g, t); } catch (e) { console.warn('net', e); } else { const r = this.rp.get(p.peer); if (r && !r.gone) r.gone = t; } } for (const p of c.left || []) { const r = this.rp.get(p.peer); if (r && !r.gone) r.gone = t; } }
  peer(id, g, t) {
    let r = this.rp.get(id); const E = Array.isArray(g.e) ? g.e.filter(e => Array.isArray(e) && Number.isFinite(e[0])) : []; if (!r) { r = { id, buf: [], tick: -1, at: t, off: null, seq: E.reduce((m, e) => Math.max(m, e[0]), -1) }; this.rp.set(id, r); } r.gone = 0; r.n = cleanNick(g.n) || 'Игрок'; r.j = num(g.j, 0, 9e15);
    const tk = num(g.t, 0, 9e12), fresh = tk !== r.tick; if (fresh) { if (r.tick >= 0) r.gap = (r.gap || 50) + (Math.min(400, Math.max(16, t - r.at)) - (r.gap || 50)) * .08; r.tick = tk; r.at = t; const d = t - tk; r.off = r.off === null || Math.abs(d - r.off) > 1500 ? d : d < r.off ? d : r.off + (d - r.off) * .02; const s = arr(g.s, 18); if (s) { r.buf.push({ t: tk, s }); if (r.buf.length > 40) r.buf.shift(); } }
    r.H = g.H && typeof g.H === 'object' && arr(g.H.sc, 2) ? g.H : null; if (r.H) r.ep = num(r.H.ep, 0, 1e6); if (!this.play) return; const G = this.G; if (r.buf.length && !G.byId(id)) { const a = new Actor(G, r.n, r.buf[r.buf.length - 1].s[0] ? 1 : 0); Object.assign(a, { id, remote: true, hum: 1, tr: r }); G.actors.push(a); G.hud.toast(r.n + ' в игре'); this.hello(); } const a = G.byId(id); if (a) a.name = r.n;
    if (fresh && r.H && r === this.host() && !G.auth) this.apply(r, tk); for (const e of E) if (e[0] > r.seq) { r.seq = e[0]; this.event(r, e); }
  }
  left(a) { const G = this.G; G.hud.toast(a.name + ' вышел'); if (G.auth && G.carrier === a) G.lostBomb(a); G.remove(a); this.hello(); if (G.auth) G.check(); }
  apply(r, tk) { // состояние матча от ведущего
    const G = this.G, h = r.H, n = (k, a, b) => F(num(h[k], a, b)); if (!this.had || G.mid !== h.go) { this.had = true; this.lrk = ''; this.crn = -1; G.clientStart({ mid: n('go', 0, 1e12), mode: MK[n('md', 0, MK.length - 1)], dk: n('df', 0, 2), half: n('hf', 0, 1), round: n('rd', 0, 99), st: ST[n('st', 0, 3)], goal: n('gl', 0, 999), plan: n('pl', 0, 1), ck: num(h.ck, -100, 9999) / 10 }); }
    const seen = new Set(); for (const q of Array.isArray(h.b) ? h.b.slice(0, 12) : []) { const s = arr(q, 20); if (!s) continue; const id = 'b' + F(s[0]); seen.add(id); let a = G.byId(id); if (!a) { const nm = Math.abs(F(s[1])) % G.names.length; a = new Actor(G, G.names[nm], s[2] ? 1 : 0); Object.assign(a, { id, remote: true, bot: 1, bno: F(s[0]), nm, tr: { buf: [] } }); G.actors.push(a); } a.tr.off = r.off; a.tr.src = r; a.tr.buf.push({ t: tk, s: s.slice(2) }); if (a.tr.buf.length > 40) a.tr.buf.shift(); } for (const a of [...G.actors]) if (a.bot && !seen.has(a.id)) G.remove(a);
    G.score = [n0(h.sc[0]), n0(h.sc[1])]; G.size = n('z', 1, 6); G.goal = n('gl', 0, 999); G.plan = n('pl', 0, 1); const st = ST[n('st', 0, 3)], rd = n('rd', 0, 99), ck = num(h.ck, -100, 9999) / 10; if (G.mode !== 'dm' && rd !== G.round) { if (n('hf', 0, 1) !== G.half) G.flip(n('hf', 0, 1)); G.round = rd; if (G.mode === 'storm') G.beginStorm(); else G.beginRound(); } const sm = arr(h.sm, 3); if (sm && G.mode === 'storm') G.stormSync(F(num(sm[0], 0, 3)), num(sm[1], 0, 100) / 100, F(num(sm[2], 0, 2)));
    if (Math.abs(G.clock - ck) > .35) G.clock = ck; const cr = h.cr; if (Array.isArray(cr) && cr[0] !== this.crn) { const first = this.crn < 0; this.crn = cr[0]; G.carrier = G.byId(ids(cr[1])); if (cr[1] === this.id && G.me.alive && !G.me.team && !(first && G.bomb)) { G.me.inv[5] = 'charge'; if (G.state !== 'buy') G.hud.msg('Вы взяли заряд', '', 1.6); } if (G.state === 'buy' && G.mode === 'round') G.roundMsg(); }
    const b = arr(h.bm, 7); G.setBomb(b ? { s: BS[F(num(b[0], 0, 3))], p: new V(b[1] / 100, b[2] / 100, b[3] / 100), yaw: b[4] / 100, t: b[5] / 10, site: b[6] ? 1 : 0 } : null);
    const lr = arr(h.lr, 3); if (lr && lr.join() !== this.lrk) { this.lrk = lr.join(); if (lr[0] === G.round && G.state !== 'post' && G.state !== 'over') if (G.mode === 'storm') G.stormPost(lr[2] === 5); else G.endLocal(lr[1] ? 1 : 0, WHY[Math.abs(F(lr[2])) % WHY.length]); }
    if (st !== G.state) { if (st === 'live' && G.state === 'buy') G.goLive(); if (st === 'over') G.matchOver(); else G.state = st; }
  }
  event(r, e) {
    const G = this.G, k = e[1], v = i => num(e[i], -1e5, 1e5), p = i => new V(v(i) / 100, v(i + 1) / 100, v(i + 2) / 100), own = id => id === r.id || r.id === this.hid && /^b\d+$/.test(id);
    if (k === 'h') { const a = G.byId(ids(e[2])), f = G.byId(ids(e[3])), w = WPN[WID[v(5)]]; if (!a || a.remote || !f || !own(f.id) || !w || !a.alive) return; const part = PARTS[v(6)] || 'chest', at = a.me ? a.eye(new V()) : a.sph[part === 'head' ? 0 : 1].p.clone(), d = new V().subVectors(a.pos, f.pos).normalize(); a.damage(num(e[4], 0, 6000) / 10, f, w, part, d, at, w.melee ? .85 : w.ap, !!e[7]); }
    else if (k === 'd') { const a = G.byId(ids(e[2])); if (!a || !a.remote || !own(a.id)) return; const f = e[3] ? G.byId(ids(e[3])) : null, c = ids(e[4]); a.dieT = r.tick; a.remoteDie(f, !!e[5]); G.deathNews(a, f, WPN[c] || { n: CAUSE[c] || '', id: c }, !!e[5], !!e[6], e[7] ? G.byId(ids(e[7])) : null); }
    else if (k === 'n') { const o = G.byId(ids(e[2])); if (o && own(o.id)) G.ghostNade(o, F(v(3)), WID[v(4)], p(5), p(8)); } else if (k === 'x') { const o = ids(e[2]); if (own(o)) G.nadeBoom(o, F(v(3)), p(4)); }
    else if (k === 'b') { const q = G.ph.props[v(2)]; if (q?.ex) G.popBarrel(q, G.byId(ids(e[6])), p(3)); } else if (k === 'w') { const id = WID[v(3)]; if (WPN[id]?.mag) G.addDrop(ids(e[2]), id, p(4), p(7), [F(num(e[10], 0, 200)), F(num(e[11], 0, 400))]); } else if (k === 'k') G.dropGone(ids(e[2]));
    else if (G.auth) { const a = G.byId(r.id); if (!a) return; if (k === 'g') { if (G.carrier === a || !G.bomb) G.groundBomb(p(2)); } else if (k === 'p') { if (!G.bomb && G.state === 'live' && G.inSite(p(2)) >= 0) G.plant(a, p(2), v(5) / 1000); } else if (k === 'f') { if (G.bomb?.s === 'planted' && a.pos.distanceTo(G.bomb.p) < 4) G.defused(a); } else if (k === 't') { if (G.bomb?.s === 'ground' && a.alive && !a.team && a.pos.distanceTo(G.bomb.p) < 3) G.take(a); } }
  }
  // ---------- плавное движение чужих бойцов
  drive(a, dt) {
    const G = this.G, B = a.tr.buf; if (!B.length || a.away) return; const gp = (a.tr.src || a.tr).gap || 50, rt = this.now() - a.tr.off - Math.min(340, Math.max(DELAY, gp * 1.7 + 30)); let i = B.length - 1; while (i > 0 && B[i].t > rt) i--; const p = B[i], q = B[Math.min(i + 1, B.length - 1)], s = p.s, e = q.s, k = q.t > p.t ? Math.min(1, Math.max(0, (rt - p.t) / (q.t - p.t))) : 0, L = (j, m) => (s[j] + (e[j] - s[j]) * k) / m, ex = p === q ? Math.min(.14, Math.max(0, (rt - p.t) / 1000)) : 0; if (i > 8) B.splice(0, i - 8);
    const x = L(1, 100) + s[6] / 10 * ex, y = L(2, 100), z = L(3, 100) + s[7] / 10 * ex, al = !!(s[8] & 1); if (al && !a.alive && p.t > (a.dieT ?? -1)) { a.alive = true; a.spawn(new V(x, y, z), s[4] / 1000); a.lsc = s[12]; } else if (!al && a.alive) { a.dieT = p.t; a.remoteDie(null, false); } a.team !== (s[0] ? 1 : 0) && !(a.tl > G.t) && a.setTeam(s[0] ? 1 : 0); a.kills = s[14]; a.deaths = s[15]; a.assists = s[16]; a.lvl = F(num(s[17], 0, 20)); a.hp = al ? s[10] : 0; a.armor = s[11]; if (!a.alive) return;
    a.pos.set(x, y, z); a.vel.set(L(6, 10), 0, L(7, 10)); a.yaw = s[4] / 1000 + wrap((e[4] - s[4]) / 1000) * k; a.pitch = L(5, 1000); a.ground = !!(s[8] & 4); a.crouch += ((s[8] & 2 ? 1 : 0) - a.crouch) * Math.min(1, dt * 11); a.h = 1.8 - a.crouch * .48; a.inv[5] = s[8] & 16 ? 'charge' : undefined; a.use = s[8] & 32 ? .5 : 0; const id = WID[s[9]] || 'knife'; if (a.cur !== id) { a.cur = id; a.setGun(id); a.inv[WPN[id].slot] ||= id; }
    const rl = s[13] < 0 ? -1 : s[13] / 100; if (rl >= 0 && a.rl < 0) G.snd.play('magout', a.pos, .6, 1, { ref: 1.8, far: 18 }); if (rl >= .6 && a.rl < .6 && a.rl >= 0) G.snd.play('magin', a.pos, .7, 1, { ref: 1.8, far: 18 }); a.rl = rl; if (a.lsc === undefined) a.lsc = s[12]; let n = s[12] - a.lsc; if (n) { a.lsc = s[12]; if (n > 0 && n < 30) for (n = Math.min(n, 3); n--;) G.remoteShot(a); }
    const sp = Math.hypot(a.vel.x, a.vel.z); if (a.ground && sp > .8) { a.stepD += sp * dt; if (a.stepD > (sp > 3.4 ? 2.05 : 1.35)) { a.stepD = 0; G.foot(a, sp > 3.2 ? 1 : .22); } }
  }
}
const n0 = v => F(num(v, 0, 999));
