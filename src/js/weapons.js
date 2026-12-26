// Оружие: характеристики, полёт пуль с пробитием и рикошетом, вид от первого лица
import * as THREE from 'three';
import { tex, track, dynMaterial, Q } from './world.js';
import { loadHands, mesh64 } from './hands.js';
import { MAT, GRAV } from './phys.js';
const V = THREE.Vector3, R = Math.random;
export const PARTN = { head: 4, chest: 1, belly: 1.25, leg: .75, arm: .9 };
export const WPN = {
  knife: { n: 'Нож', slot: 3, price: 0, melee: 1, dmg: 38, rpm: 140, run: 6.3 },
  pistol: { n: 'ПМ', slot: 2, price: 0, dmg: 36, rpm: 400, mag: 8, res: 48, rl: 1.6, v0: 315, pen: .6, ap: .58, sp: .5, mv: 2.2, rv: 1.15, rh: .35, run: 6.0, snd: 'pistol', sv: .8, kill: 300 },
  hpistol: { n: 'M1911', slot: 2, price: 600, dmg: 57, rpm: 300, mag: 7, res: 35, rl: 1.8, v0: 260, pen: .9, ap: .74, sp: .48, mv: 2.9, rv: 2.25, rh: .5, run: 5.9, snd: 'hpistol', sv: .95, kill: 300 },
  smg: { n: 'ППШ-41', slot: 1, price: 1400, auto: 1, dmg: 26, rpm: 920, mag: 71, res: 71, rl: 3.1, v0: 488, pen: .75, ap: .58, sp: .95, mv: 1.6, rv: .62, rh: .6, run: 5.8, snd: 'smg', sv: .78, kill: 500 },
  shotgun: { n: 'Дробовик', slot: 1, price: 1200, pump: 1, pel: 9, dmg: 18, rpm: 66, mag: 6, res: 24, rl: 3.1, v0: 400, pen: .35, ap: .55, sp: 2.5, mv: .8, rv: 4.4, rh: .6, run: 5.8, fall: .05, snd: 'shotgun', sv: 1.1, kill: 700 },
  rifle: { n: 'АК-47', slot: 1, price: 2600, auto: 1, dmg: 36, rpm: 600, mag: 30, res: 90, rl: 2.45, v0: 715, pen: 1.9, ap: .78, sp: .28, mv: 4.7, rv: 1.4, rh: .92, run: 5.4, snd: 'rifle', sv: 1, kill: 300 },
  carbine: { n: 'M4', slot: 1, price: 2900, auto: 1, dmg: 31, rpm: 740, mag: 30, res: 90, rl: 2.6, v0: 880, pen: 1.6, ap: .73, sp: .2, mv: 4.3, rv: 1.0, rh: .6, run: 5.6, snd: 'carbine', sv: .95, kill: 300 },
  dmr: { n: 'СВД', slot: 1, price: 3400, dmg: 72, rpm: 230, mag: 10, res: 40, rl: 2.9, v0: 830, pen: 2.4, ap: .86, sp: 3.6, mv: 5, asp: .06, rv: 2.5, rh: .8, run: 5.1, zoom: [19], snd: 'dmr', sv: 1.1, kill: 300 },
  sniper: { n: 'Мосин', slot: 1, price: 1900, bolt: 1, dmg: 88, rpm: 50, mag: 5, res: 40, rl: 3.3, v0: 860, pen: 2.4, ap: .90, sp: 4.6, mv: 4.5, asp: .04, rv: 3.4, rh: .4, run: 5.6, zoom: [22], snd: 'mosin', sv: 1.1, kill: 300 },
  awp: { n: 'АВП', slot: 1, price: 4750, bolt: 1, dmg: 118, rpm: 41, mag: 5, res: 30, rl: 3.7, v0: 936, pen: 3.2, ap: .975, sp: 6, mv: 6.5, asp: .02, rv: 4.6, rh: .5, run: 4.9, zoom: [40, 10], snd: 'sniper', sv: 1.25, kill: 100 },
  lmg: { n: 'РПК', slot: 1, price: 3600, auto: 1, dmg: 34, rpm: 620, mag: 75, res: 75, rl: 4.1, v0: 745, pen: 2, ap: .78, sp: .42, mv: 6, rv: 1.15, rh: 1.0, run: 4.9, snd: 'lmg', sv: 1.05, kill: 300 },
  he: { n: 'Граната', slot: 4, price: 300, gr: 1, run: 6.0 }, smoke: { n: 'Дым', slot: 4, price: 300, gr: 1, run: 6.0 }, flash: { n: 'Вспышка', slot: 4, price: 200, gr: 1, run: 6.0 }, charge: { n: 'Заряд', slot: 5, price: 0, run: 6.0 } };
export const WID = Object.keys(WPN); for (const k of WID) WPN[k].id = k;
export const GUNMODEL = { knife: 'knife', pistol: 'pistol', hpistol: 'hpistol', smg: 'smg', shotgun: 'shotgun', rifle: 'rifle', carbine: 'carbine', sniper: 'sniper', dmr: 'dmr', awp: 'awp', lmg: 'lmg', he: 'nade', smoke: 'can', flash: 'can', charge: 'charge' };
export const M = {}; // модели
export const META = {};
const b2t = p => new V(0, p[1], -p[0]); // Blender (вперёд, вверх) -> three
export async function loadGuns(meta) {
  const L = [...new Set(Object.values(GUNMODEL))], mx = Q.level === 'low' ? 512 : 1024;
  await Promise.all([loadHands(), ...L.map(async n => { const [g, c, o] = await Promise.all([track(fetch('models/' + n + '.json').then(r => r.json())), track(tex('models/' + n + '_c.jpg', { srgb: true, max: mx, flip: false, repeat: false })), track(tex('models/' + n + '_o.jpg', { max: Math.min(mx, 1024), flip: false, repeat: false }))]); const parts = {}; for (const k in g.parts) parts[k] = mesh64(g.parts[k]); M[n] = { parts, c, o }; const m = META[n] = {}; for (const k in meta[n]) m[k] = k === 'iron' ? 1 : b2t(meta[n][k]); })]);
}
export const gunMat = (n, probe, tint) => { const m = dynMaterial(probe, { map: M[n].c, roughnessMap: M[n].o, metalnessMap: M[n].o, aoMap: null, roughness: 1, metalness: 1, envMapIntensity: 1.25 }); const k = 1.25; if (n === 'knife') { m.envMapIntensity = .8; tint = [1.10, 1, .90]; } m.userData.tint = { value: new THREE.Color(...(tint || [1, 1, 1])).multiplyScalar(k) }; return m; };
export const TINT = { smoke: [.75, .95, 1.1], flash: [1.5, 1.45, 1.4] };
export function worldGun(id, probe) { const n = GUNMODEL[id], m = new THREE.Mesh(M[n].parts.lo || M[n].parts.p0, gunMat(n, probe, TINT[id])); m.castShadow = true; m.userData.id = id; return m; }

// ---------- пули: настоящий полёт
export class Bullets {
  constructor(G) { this.G = G; this.l = []; }
  fire(owner, o, d, w, muzzle, ghost) { this.l.push({ ghost, ow: owner, w, p: o.clone(), v: d.clone().multiplyScalar(w.v0), e: 1, d0: 0, hit: new Set([owner]), n: 0, vis: muzzle.clone(), start: o.clone() }); }
  update(dt) {
    const G = this.G, ph = G.ph; let n = 0;
    for (const b of this.l) {
      let left = dt; let alive = true;
      for (let guard = 0; guard < 14 && left > 1e-6 && alive; guard++) {
        const s = b.v.length(); _d.copy(b.v).multiplyScalar(1 / s); const L = Math.min(s * left, 40); let t = L, kind = 0, act = null, part = null, pr = null; const h = ph.ray(b.p, _d, L, _r); if (h) { t = h.t; kind = 1; } const q = ph.propRay(b.p, _d, t); if (q) { t = q.ht; kind = 2; pr = q; }
        for (const a of G.actors) { if (!a.alive || b.hit.has(a)) continue; const z = a.hitTest(b.p, _d, t); if (z) { t = z.t; act = a; part = z.part; kind = 3; } }
        if (b.ow !== G.me && !b.wz && G.me.alive) { const e = G.me.eye(_e), k = Math.max(0, Math.min(t, _o.subVectors(e, b.p).dot(_d))); if (_o.copy(b.p).addScaledVector(_d, k).distanceTo(e) < 1.4) { b.wz = 1; G.snd.play('whiz', _o, .8, 1, { ref: 1.5 }); } }
        b.d0 += t; left -= t / s; const drag = Math.exp(-t * .0011 * (400 / Math.max(300, b.w.v0)) * 1.6); b.v.multiplyScalar(drag); b.e *= drag * drag * (b.w.fall ? Math.exp(-t * b.w.fall) : 1); b.v.y -= GRAV * t / s;
        if (!kind) { b.p.addScaledVector(_d, t); if (b.d0 > 190 || b.p.y < -4) alive = false; continue; } _at.copy(b.p).addScaledVector(_d, t);
        if (kind === 3) { G.fx.hitPuff(_at, _d); if (b.ghost) { alive = false; this.trace(b, _at); continue; } act.damage(b.w.dmg * b.e * PARTN[part], b.ow, b.wid || b.w, part, _d, _at, b.w.ap, b.n > 0); b.hit.add(act); b.e *= .55; if (b.w.pen < 1.5 || b.e < .2) alive = false; b.p.copy(_at).addScaledVector(_d, .02); this.trace(b, _at); continue; }
        const nrm = kind === 1 ? h.n : pr.hn, mt = kind === 1 ? MAT[h.b.m] : MAT.prop, thick = (kind === 1 ? h.exit : pr.he) - t; if (kind === 1 && h.b.m === 'invis') { b.p.copy(_at).addScaledVector(_d, thick + .01); continue; }
        G.fx.impact(_at, nrm, kind === 2 ? pr.fx ?? 1 : mt.fx, Math.min(1, b.e + .2)); if (kind === 2) G.hitProp(pr, _at, _d, b, b.ghost); this.trace(b, _at); const cs = -_d.dot(nrm);
        if (cs < .24 && b.n < 3 && R() < mt.ric) { _n.copy(nrm); b.v.addScaledVector(_n, 2 * cs * s).multiplyScalar(.5); b.v.x += (R() - .5) * s * .04; b.v.y += (R() - .5) * s * .04; b.v.z += (R() - .5) * s * .04; b.e *= .3; b.n++; b.p.copy(_at).addScaledVector(_n, .01); b.vis = _at.clone(); G.snd.play('ric', _at, .5, 1, { ref: 2, far: 40 }); if (b.e < .06) alive = false; continue; }
        const cost = (mt.flat + mt.loss * thick) / b.w.pen; if (b.e > cost + .08 && thick < 2.2 && !(kind === 1 && h.b.i === 0)) { b.e -= cost; b.n++; b.v.multiplyScalar(.82); b.v.x += (R() - .5) * s * .03; b.v.y += (R() - .5) * s * .03; b.p.copy(_at).addScaledVector(_d, thick + .005); if (kind === 1) { _n.copy(_d); _o.copy(_at).addScaledVector(_d, thick); _r3.set(-_d.x, -_d.y, -_d.z); const bk = ph.ray(_e.copy(_o).addScaledVector(_d, .02), _r3, .1, _r2); if (bk) G.fx.impact(_o.clone(), bk.n.clone(), mt.fx, .7); } b.vis = b.p.clone(); } else alive = false;
      }
      if (alive) { if (b.p.distanceTo(b.vis) > 26) this.trace(b, b.p); this.l[n++] = b; }
    } this.l.length = n;
  }
  trace(b, to) { if (!b.w.melee && (b.ow !== this.G.me || R() < .55)) this.G.fx.tracer(b.vis, to, b.w.v0); b.vis = to.clone(); }
}
const _d = new V(), _o = new V(), _at = new V(), _n = new V(), _e = new V(), _r3 = new V(), _r = { n: new V() }, _r2 = { n: new V() };

