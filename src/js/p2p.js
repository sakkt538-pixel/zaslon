// Сеть для сайта: игроки находят друг друга через открытые серверы сообщений (MQTT), а играют напрямую (WebRTC).
// Пока прямой связи нет или сеть её не пускает, снимки идут через те же серверы, только реже. Снаружи всё выглядит как «комната» из net.js.
const APP = 'zaslon-r7m2/1', BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://mqtt.eclipseprojects.io:443/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }];
const enc = new TextEncoder(), dec = new TextDecoder(), now = () => performance.now(), PID = /^w[a-z0-9]{15}$/;
const rnd = n => { let s = ''; for (const x of crypto.getRandomValues(new Uint8Array(n))) s += (x % 36).toString(36); return s; }, b64 = u => btoa(String.fromCharCode(...u)), ub64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
const pkt = (h, body) => { const L = []; let x = body.length; do { let d = x % 128; x = Math.floor(x / 128); if (x) d |= 128; L.push(d); } while (x); const o = new Uint8Array(1 + L.length + body.length); o[0] = h; o.set(L, 1); o.set(body, 1 + L.length); return o; };

class Mq { // маленький клиент MQTT 3.1.1 поверх WebSocket, доставка без подтверждений
  constructor(url, bit, hub) { this.url = url; this.bit = bit; this.hub = hub; this.up = false; this.rtt = 999; this.subs = new Set(); this.n = 0; this.id = 0; this.open(); }
  open() {
    let ws; try { ws = this.ws = new WebSocket(this.url, 'mqtt'); } catch (e) { return; } ws.binaryType = 'arraybuffer'; this.buf = new Uint8Array(0); const slow = setTimeout(() => { if (!this.up) try { ws.close(); } catch (e) { } }, 9000);
    ws.onopen = () => ws.send(pkt(0x10, [...str('MQTT'), 4, 2, 0, 45, ...str('zs' + rnd(18))])); ws.onmessage = e => { if (ws === this.ws) this.feed(new Uint8Array(e.data)); }; ws.onerror = () => { };
    ws.onclose = () => { clearTimeout(slow); if (ws !== this.ws) return; clearInterval(this.pi); const was = this.up; this.up = false; if (was) this.hub.state(); setTimeout(() => this.open(), Math.min(this.ever ? 30000 : 180000, 1500 * 2 ** this.n++)); };
  }
  feed(d) { // пакеты могут прийти склеенными или по частям
    const b = new Uint8Array(this.buf.length + d.length); b.set(this.buf); b.set(d, this.buf.length); let i = 0;
    while (b.length - i >= 2) { let n = 0, m = 1, k = i + 1, x = 128; while (x & 128) { if (k >= b.length || k - i > 4) { n = -1; break; } x = b[k++]; n += (x & 127) * m; m *= 128; } if (n < 0 || k + n > b.length) break; this.packet(b[i], b.subarray(k, k + n)); i = k + n; } this.buf = b.slice(i); if (this.buf.length > 262144) this.ws.close();
  }
  packet(h, p) {
    const t = h >> 4; if (t === 2) { if (p[1]) { this.ws.close(); return; } this.up = this.ever = true; this.n = 0; setTimeout(() => this.ping(), 300); clearInterval(this.pi); this.pi = setInterval(() => { this.raw(pkt(0xC0, [])); this.ping(); }, 20000); for (const s of this.subs) this.sub1(s); this.hub.state(); }
    else if (t === 3) { const n = p[0] << 8 | p[1]; this.hub.msg(dec.decode(p.subarray(2, 2 + n)), p.subarray(2 + n + (h & 6 ? 2 : 0)), this); }
  }
  ping() { this.pub(APP + '/u/' + this.hub.me, JSON.stringify({ i: this.hub.me, z: Math.round(now()) })); } // по своему же письму узнаём, какой сервер быстрее
  raw(b) { if (this.ws?.readyState === 1) this.ws.send(b); }
  pid() { this.id = this.id % 60000 + 1; return [this.id >> 8, this.id & 255]; }
  sub1(t) { this.raw(pkt(0x82, [...this.pid(), ...str(t), 0])); }
  sub(t) { this.subs.add(t); if (this.up) this.sub1(t); }
  unsub(t) { if (this.subs.delete(t) && this.up) this.raw(pkt(0xA2, [...this.pid(), ...str(t)])); }
  pub(t, s) { if (!this.up || this.ws.bufferedAmount > 60000) return; const a = str(t), b = enc.encode(s), o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); this.raw(pkt(0x30, o)); }
}

class Hub { // все серверы сообщений сразу: если один не работает, остальные выручат
  constructor(urls) { this.me = 'w' + rnd(15); this.T = new Map(); this.L = new Set(); this.rooms = new Map(); this.seen = new Set(); this.mq = urls.map((u, i) => new Mq(u, i, this)); }
  async keys() { this.kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']); this.pk = b64(new Uint8Array(await crypto.subtle.exportKey('raw', this.kp.publicKey))); this.sub(APP + '/u/' + this.me, o => this.direct(o)); }
  async shared(k) { return crypto.subtle.deriveKey({ name: 'ECDH', public: await crypto.subtle.importKey('raw', ub64(k), { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, this.kp.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }
  up() { return this.mq.some(m => m.up); }
  mask() { return this.mq.reduce((a, m) => a | (m.up ? 1 << m.bit : 0), 0); }
  best(k) { let b = null; for (const m of this.mq) if (m.up && k >> m.bit & 1 && (!b || m.rtt < b.rtt)) b = m; return b ? 1 << b.bit : 0; }
  state() { for (const f of this.L) f(this.up()); }
  sub(t, f) { this.T.set(t, f); for (const m of this.mq) m.sub(t); }
  unsub(t) { this.T.delete(t); for (const m of this.mq) m.unsub(t); }
  pub(t, o, mask = -1) { const s = JSON.stringify(o); for (const m of this.mq) if (mask >> m.bit & 1) m.pub(t, s); }
  msg(t, d, m) { const f = this.T.get(t); if (!f || d.length > 12000) return; let o; try { o = JSON.parse(dec.decode(d)); } catch (e) { return; } if (o?.i === this.me) { if (o.z) m.rtt = now() - o.z; return; } if (o && typeof o === 'object' && typeof o.i === 'string' && o.i !== this.me && PID.test(o.i)) f(o); }
  direct(o) { if (typeof o.n !== 'string' || typeof o.d !== 'string' || typeof o.k !== 'string' || this.seen.has(o.n)) return; this.seen.add(o.n); if (this.seen.size > 600) this.seen.delete(this.seen.values().next().value); this.rooms.get(o.r)?.secret(o); }
}

class Room {
  constructor(hub, name) { this.hub = hub; this.name = name; this.tp = APP + '/r/' + name; this.C = new Map(); this.F = new Set(); this.pres = {}; this.seq = 0; this.j = new Set(); this.l = new Map(); this.u = new Set(); this.rt = 0; this.ht = -1e9; hub.rooms.set(name, this); hub.sub(this.tp, o => this.on(o)); this.build(); this.hi(); setTimeout(() => this.hi(), 500); this.iv = setInterval(() => this.beat(), 500); }
  hi() { const t = now(), w = this.ht + 220 - t; if (this.dead) return; if (w > 0) { this.hw ||= setTimeout(() => { this.hw = 0; this.hi(); }, w); return; } this.ht = t; this.hub.pub(this.tp, { i: this.hub.me, k: this.hub.pk, m: this.hub.mask() }); }
  conn(id, k) { let c = this.C.get(id); if (c) return c; if (this.C.size > 14) return null; c = { id, key: this.hub.shared(k), at: now(), pc: null, ch: null, open: false, seq: -1, mask: 0, e: 0, tries: 0, t0: 0, box: new Map(), q: Promise.resolve(), P: { peer: id, by: null, isMe: false, sameTab: false, presence: {} } }; c.key.catch(() => { this.C.delete(id); }); this.C.set(id, c); this.j.add(id); this.fire(); return c; }
  on(o) {
    if (this.dead) return; if (o.x) { this.drop(o.i); return; } if (typeof o.k === 'string') { const fresh = !this.C.has(o.i), c = this.conn(o.i, o.k); if (!c) return; c.mask = o.m | 0; c.at = now(); if (fresh) this.hi(); if (!c.pc && !c.open && this.hub.me < c.id) this.offer(c); return; }
    const c = this.C.get(o.i); if (c && o.p && Number.isFinite(o.s)) { c.at = now(); this.take(c, o.s, o.p); }
  }
  take(c, s, p) { if (!(s > c.seq) || !p || typeof p !== 'object') return; c.seq = s; c.P = { ...c.P, presence: p }; this.u.add(c.id); this.fire(); }
  // ---------- знакомство: предложение делает тот, у кого номер меньше; адреса шифруются для получателя
  async tell(c, o) { try { const n = crypto.getRandomValues(new Uint8Array(12)), d = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: n }, await c.key, enc.encode(JSON.stringify(o))); this.hub.pub(APP + '/u/' + c.id, { i: this.hub.me, k: this.hub.pk, r: this.name, n: b64(n), d: b64(new Uint8Array(d)) }); } catch (e) { } }
  secret(o) { const c = !this.dead && this.conn(o.i, o.k); if (!c) return; c.at = now(); c.q = c.q.then(async () => { const m = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(o.n) }, await c.key, ub64(o.d)))); await this.signal(c, m); }).catch(() => { }); }
  async signal(c, m) {
    const e = m.e | 0; if (this.dead) return; if (m.t === 'o' && typeof m.s === 'string') { if (this.hub.me < c.id || e <= c.e) return; c.e = e; this.shut(c); const pc = this.pc(c, e); await pc.setRemoteDescription({ type: 'offer', sdp: m.s }); await this.ice(c, e); await pc.setLocalDescription(await pc.createAnswer()); this.tell(c, { t: 'a', e, s: pc.localDescription.sdp }); }
    else if (m.t === 'a' && typeof m.s === 'string') { if (e !== c.e || !c.pc || c.pc.signalingState !== 'have-local-offer') return; await c.pc.setRemoteDescription({ type: 'answer', sdp: m.s }); await this.ice(c, e); }
    else if (m.t === 'c' && Array.isArray(m.c)) { const L = c.box.get(e) || []; L.push(...m.c.slice(0, 30)); c.box.set(e, L); if (e === c.e && c.pc?.remoteDescription) await this.ice(c, e); }
  }
  async ice(c, e) { const L = c.box.get(e) || []; c.box.clear(); for (const k of L) try { await c.pc.addIceCandidate(k); } catch (er) { } }
  async offer(c) { if (this.dead || typeof RTCPeerConnection === 'undefined' || this.hub.nortc) return; const e = ++c.e; this.shut(c); const pc = this.pc(c, e); this.chan(c, pc.createDataChannel('z', { ordered: false, maxRetransmits: 0 }), e); try { await pc.setLocalDescription(await pc.createOffer()); if (c.e === e) this.tell(c, { t: 'o', e, s: pc.localDescription.sdp }); } catch (er) { } }
  pc(c, e) { const pc = c.pc = new RTCPeerConnection({ iceServers: this.hub.ice }); c.t0 = now(); let L = [], tm = 0; pc.onicecandidate = v => { if (!v.candidate?.candidate || c.pc !== pc) return; L.push(v.candidate.toJSON()); tm ||= setTimeout(() => { tm = 0; this.tell(c, { t: 'c', e, c: L }); L = []; }, 80); }; pc.onconnectionstatechange = () => { if (c.pc === pc && (pc.connectionState === 'failed' || pc.connectionState === 'closed')) this.broke(c); }; pc.ondatachannel = v => this.chan(c, v.channel, e); return pc; }
  chan(c, ch, e) {
    ch.onopen = () => { if (c.e !== e) return; c.ch = ch; c.open = true; c.tries = 0; this.push(); this.stat(); }; ch.onclose = () => { if (c.ch === ch) this.broke(c); };
    ch.onmessage = v => { const s = v.data; if (typeof s !== 'string' || s.length > 12000) return; c.at = now(); if (s === 'x') { this.drop(c.id); return; } const i = s.indexOf('{'); if (i < 1) return; try { this.take(c, +s.slice(0, i), JSON.parse(s.slice(i))); } catch (er) { } };
  }
  shut(c) { const p = c.pc; c.pc = c.ch = null; c.open = false; if (p) { p.onconnectionstatechange = p.onicecandidate = p.ondatachannel = null; try { p.close(); } catch (e) { } } }
  broke(c) { this.shut(c); this.stat(); if (this.hub.me < c.id) setTimeout(() => { if (this.C.get(c.id) === c && !c.pc) this.offer(c); }, 700); }
  stat() { this.direct = [...this.C.values()].filter(c => c.open).length; }
  // ---------- отправка своего состояния
  push() {
    if (this.dead) return; const s = JSON.stringify(this.pres); this.seq++; let far = 0; for (const c of this.C.values()) if (c.open) { if (c.ch.readyState === 'open' && c.ch.bufferedAmount < 40000) try { c.ch.send(this.seq + s); } catch (e) { } } else { far |= this.hub.best(c.mask) || this.hub.mask(); }
    this.late = far; if (far && now() - this.rt > 90) { this.rt = now(); this.late = 0; this.hub.pub(this.tp, { i: this.hub.me, s: this.seq, p: this.pres }, far); }
  }
  beat() { const t = now(); if (t - this.ht > 3800) this.hi(); if (this.late) this.push(); for (const c of [...this.C.values()]) { if (t - c.at > 9500) this.drop(c.id); else if (!c.open && c.pc && this.hub.me < c.id && t - c.t0 > (c.tries < 3 ? 9000 : 45000)) { c.tries++; this.offer(c); } } }
  drop(id) { const c = this.C.get(id); if (!c) return; this.shut(c); this.C.delete(id); this.j.delete(id); this.u.delete(id); this.l.set(id, c.P); this.stat(); this.fire(); }
  // ---------- то же, что умеет комната в Claude
  build() { this.snap = [{ peer: this.hub.me, by: null, isMe: true, sameTab: true, presence: this.pres }, ...[...this.C.values()].map(c => c.P)]; }
  fire() { if (this.ft) return; this.ft = setTimeout(() => { this.ft = 0; if (this.dead) return; this.build(); const g = S => [...S].map(k => this.C.get(k)?.P).filter(Boolean), c = { peers: this.snap, joined: g(this.j), left: [...this.l.values()], updated: g(this.u) }; this.j = new Set(); this.l = new Map(); this.u = new Set(); for (const f of this.F) f(c); }, 8); }
  peers() { return this.snap; }
  onPeers(f) { this.F.add(f); for (const k of this.C.keys()) this.j.add(k); this.fire(); return () => this.F.delete(f); }
  async presence(o) { const p = { ...this.pres }; for (const k in o) if (o[k] === null) delete p[k]; else p[k] = o[k]; this.pres = p; this.push(); }
  async leave() { if (this.dead) return; for (const c of this.C.values()) if (c.open) try { c.ch.send('x'); } catch (e) { } this.hub.pub(this.tp, { i: this.hub.me, x: 1 }); this.dead = true; clearInterval(this.iv); this.hub.unsub(this.tp); if (this.hub.rooms.get(this.name) === this) this.hub.rooms.delete(this.name); setTimeout(() => { for (const c of this.C.values()) this.shut(c); this.C.clear(); }, 250); }
}

class Lobby { // кто на каком сервере играет: каждый играющий раз в несколько секунд сообщает о себе
  constructor(hub) { this.hub = hub; this.tp = APP + '/l'; this.M = new Map(); this.F = new Set(); this.L = null; this.at = -1e9; this.k = ''; this.C = new Set(); hub.sub(this.tp, o => this.on(o)); hub.L.add(up => { if (up) { hub.pub(this.tp, { i: hub.me, q: 1 }); this.say(true); } for (const f of this.C) f(up); }); setInterval(() => this.beat(), 1000); this.build(); }
  on(o) { if (o.q) { if (this.L?.c) setTimeout(() => this.say(true), Math.random() * 250); return; } if (o.x) { if (this.M.delete(o.i)) this.fire(); return; } if (!o.L || typeof o.L !== 'object' || typeof o.L.c !== 'string' || this.M.size > 500 && !this.M.has(o.i)) return; this.M.set(o.i, { t: now(), P: { peer: o.i, sameTab: false, presence: { L: o.L } } }); this.fire(); }
  say(force) { const L = this.L, on = !!L?.c, k = JSON.stringify(L), t = now(); if (!on) { if (this.was) { this.was = false; this.hub.pub(this.tp, { i: this.hub.me, x: 1 }); } this.k = k; return; } if (!force && k === this.k && t - this.at < 4500) return; if (force && t - this.at < 200) return; this.was = true; this.k = k; this.at = t; this.hub.pub(this.tp, { i: this.hub.me, L }); }
  beat() { this.say(false); const t = now(); let d = 0; for (const [k, v] of this.M) if (t - v.t > 14000) { this.M.delete(k); d = 1; } if (d) this.fire(); }
  build() { this.snap = [{ peer: this.hub.me, sameTab: true, presence: { L: this.L } }, ...[...this.M.values()].map(v => v.P)]; }
  fire() { if (this.ft) return; this.ft = setTimeout(() => { this.ft = 0; this.build(); for (const f of this.F) f({ peers: this.snap, joined: [], left: [], updated: [] }); }, 60); }
  peers() { return this.snap; }
  onPeers(f) { this.F.add(f); this.fire(); return () => this.F.delete(f); }
  onConnection(f, dead) { this.C.add(f); if (this.hub.up()) f(true); setTimeout(() => { if (!this.hub.up()) dead?.(); }, 12000); return () => this.C.delete(f); }
  async presence(o) { if ('L' in o) this.L = o.L; this.say(false); }
  async join(n) { return new Room(this.hub, n); }
  async leave() { }
}

export async function lobby(o = {}) { if (typeof WebSocket === 'undefined' || !crypto?.subtle) return null; const h = new Hub(o.urls || BROKERS); h.ice = o.ice || ICE; h.nortc = !!o.nortc; await h.keys(); const l = new Lobby(h); addEventListener('pagehide', () => { l.L = null; l.say(false); }); return l; }
