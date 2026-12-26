// Физика: столкновения, движение, лучи с толщиной препятствий, предметы, падение тел
import * as THREE from 'three';
import * as CANNON from '../lib/cannon-es.js';
const V = THREE.Vector3;
export const GRAV = 9.81;
// свойства материалов для пуль: loss - потеря энергии на метр, flat - на поверхность, ric - шанс рикошета
export const MAT = {
  concrete: { flat: .22, loss: 2.6, ric: .55, fx: 0 }, brick: { flat: .2, loss: 2.3, ric: .35, fx: 0 }, metal: { flat: .30, loss: 3.5, ric: .85, fx: 1 }, wood: { flat: .12, loss: .42, ric: .05, fx: 2 },
  fabric: { flat: .3, loss: 2.4, ric: 0, fx: 0 }, invis: { flat: 0, loss: 0, ric: 0, fx: -1 }, prop: { flat: .15, loss: .6, ric: .2, fx: 1 } };

// проверяем столкновения только у того, что сейчас движется
class Awake extends CANNON.Broadphase { collisionPairs(w, p, q) { const B = w.bodies; for (const a of B) if (a.type === 1 && a.sleepState !== 2) for (const b of B) if (b !== a && !(b.type === 1 && b.sleepState !== 2 && b.id < a.id) && this.needBroadphaseCollision(a, b)) this.intersectionTest(a, b, p, q); } }
export class Phys {
  constructor(col) {
    this.b = col.map((c, i) => { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), ex = Math.abs(k) * c.h[0] + Math.abs(s) * c.h[2], ez = Math.abs(s) * c.h[0] + Math.abs(k) * c.h[2];
      return { i, x: c.c[0], y: c.c[1], z: c.c[2], hx: c.h[0], hy: c.h[1], hz: c.h[2], s, k, y0: c.c[1] - c.h[1], y1: c.c[1] + c.h[1], x0: c.c[0] - ex, x1: c.c[0] + ex, z0: c.c[2] - ez, z1: c.c[2] + ez, m: c.m, ramp: c.ramp, st: 0 }; });
    this.C = 4; this.O = 60; this.W = 30; this.cells = Array.from({ length: this.W * this.W }, () => []);
    for (const b of this.b) for (let i = this.ci(b.x0); i <= this.ci(b.x1); i++) for (let j = this.ci(b.z0); j <= this.ci(b.z1); j++) this.cells[j * this.W + i].push(b);
    this.stamp = 1; this.props = []; this.rag = []; this.big = this.b.filter(b => b.i && b.y0 < .4 && b.y1 > 2.2 && !b.ramp && (b.m === 'brick' || b.m === 'concrete' || b.m === 'metal' && Math.min(b.hx, b.hz) > .9));
    const w = this.w = new CANNON.World({ gravity: new CANNON.Vec3(0, -GRAV, 0), allowSleep: true }); w.broadphase = new Awake(); w.collisionMatrix = new CANNON.ObjectCollisionMatrix(); w.collisionMatrixPrevious = new CANNON.ObjectCollisionMatrix(); w.solver.iterations = 8; w.defaultContactMaterial.friction = .5; w.defaultContactMaterial.restitution = .22;
    const st = new CANNON.Body({ mass: 0 }); for (const b of this.b) if (!b.ramp && b.m !== 'invis' && b.y0 < 4 && b.i) st.addShape(new CANNON.Box(new CANNON.Vec3(b.hx, b.hy, b.hz)), new CANNON.Vec3(b.x, b.y, b.z), new CANNON.Quaternion().setFromAxisAngle(new CANNON.Vec3(0, 1, 0), Math.atan2(b.s, b.k)));
    // статичные тела по одному - быстрее отсев
    for (let i = 0; i < st.shapes.length; i++) { const q = new CANNON.Body({ mass: 0 }); q.addShape(st.shapes[i]); q.position.copy(st.shapeOffsets[i]); q.quaternion.copy(st.shapeOrientations[i]); w.addBody(q); }
    const g = new CANNON.Body({ mass: 0 }); g.addShape(new CANNON.Plane()); g.quaternion.setFromEuler(-Math.PI / 2, 0, 0); w.addBody(g);
    const rp = this.b.find(b => b.ramp); if (rp) { const a = Math.atan2(rp.hy * 2, rp.hz * 2), q = new CANNON.Body({ mass: 0 }); q.addShape(new CANNON.Box(new CANNON.Vec3(rp.hx, .3, Math.hypot(rp.hy, rp.hz)))); q.quaternion.setFromEuler(a, 0, 0); q.position.set(rp.x, rp.y - .3 * Math.cos(a), rp.z - .3 * Math.sin(a) * -1); w.addBody(q); }
  }
  ci(v) { return Math.max(0, Math.min(this.W - 1, Math.floor((v + this.O) / this.C))); }
  near(x, z, r, out) { out.length = 0; const st = ++this.stamp; for (let i = this.ci(x - r); i <= this.ci(x + r); i++) for (let j = this.ci(z - r); j <= this.ci(z + r); j++) for (const b of this.cells[j * this.W + i]) if (b.st !== st) { b.st = st; out.push(b); } return out; }
  top(b, x, z) { if (!b.ramp) return b.y1; const lz = z - b.z; return b.y0 + 2 * b.hy * Math.min(1, Math.max(0, (b.hz - lz) / (2 * b.hz))); }
  // расстояние круга до прямоугольника: >0 если пересекает; заполняет _px,_pz выталкиванием
  push(b, x, z, r) {
    const dx = x - b.x, dz = z - b.z, lx = dx * b.k - dz * b.s, lz = dx * b.s + dz * b.k;
    const cx = Math.max(-b.hx, Math.min(b.hx, lx)), cz = Math.max(-b.hz, Math.min(b.hz, lz)); let nx = lx - cx, nz = lz - cz; const d2 = nx * nx + nz * nz;
    if (d2 > r * r) return 0; let d, px, pz;
    if (d2 > 1e-10) { d = Math.sqrt(d2); const q = (r - d) / d; px = nx * q; pz = nz * q; }
    else { const ax = b.hx - Math.abs(lx), az = b.hz - Math.abs(lz); if (ax < az) { px = (ax + r) * Math.sign(lx || 1); pz = 0; } else { px = 0; pz = (az + r) * Math.sign(lz || 1); } }
    this.px = px * b.k + pz * b.s; this.pz = -px * b.s + pz * b.k; return 1;
  }
  // луч: ближайшее препятствие; ответ {t,n,b,exit}
  ray(o, d, max, res = this.res || (this.res = { n: new V() })) {
    let best = max, hb = null, bex = 0, bx = 0, by = 0, bz = 0; const st = ++this.stamp; const C = this.C;
    let i = Math.floor((o.x + this.O) / C), j = Math.floor((o.z + this.O) / C); const si = d.x > 0 ? 1 : -1, sj = d.z > 0 ? 1 : -1;
    const ix = 1 / (Math.abs(d.x) < 1e-9 ? 1e-9 * si : d.x), iz = 1 / (Math.abs(d.z) < 1e-9 ? 1e-9 * sj : d.z);
    let tx = ((i + (si > 0 ? 1 : 0)) * C - this.O - o.x) * ix, tz = ((j + (sj > 0 ? 1 : 0)) * C - this.O - o.z) * iz, t0 = 0;
    for (let guard = 0; guard < 80; guard++) {
      if (i >= 0 && j >= 0 && i < this.W && j < this.W) for (const b of this.cells[j * this.W + i]) {
        if (b.st === st) continue; b.st = st; const ox = o.x - b.x, oy = o.y - b.y, oz = o.z - b.z, lx = ox * b.k - oz * b.s, lz = ox * b.s + oz * b.k, dx = d.x * b.k - d.z * b.s, dz = d.x * b.s + d.z * b.k;
        let a = -1e9, e = 1e9, ax = 0, sg = 0; let q, t1, t2;
        if (Math.abs(dx) < 1e-9) { if (Math.abs(lx) > b.hx) continue; } else { q = 1 / dx; t1 = (-b.hx - lx) * q; t2 = (b.hx - lx) * q; if (t1 > t2) { const w = t1; t1 = t2; t2 = w; } if (t1 > a) { a = t1; ax = 1; sg = -Math.sign(dx); } if (t2 < e) e = t2; }
        if (Math.abs(d.y) < 1e-9) { if (Math.abs(oy) > b.hy) continue; } else { q = 1 / d.y; t1 = (-b.hy - oy) * q; t2 = (b.hy - oy) * q; if (t1 > t2) { const w = t1; t1 = t2; t2 = w; } if (t1 > a) { a = t1; ax = 2; sg = -Math.sign(d.y); } if (t2 < e) e = t2; }
        if (Math.abs(dz) < 1e-9) { if (Math.abs(lz) > b.hz) continue; } else { q = 1 / dz; t1 = (-b.hz - lz) * q; t2 = (b.hz - lz) * q; if (t1 > t2) { const w = t1; t1 = t2; t2 = w; } if (t1 > a) { a = t1; ax = 3; sg = -Math.sign(dz); } if (t2 < e) e = t2; }
        if (a > e || e < 0) continue; let nx = ax === 1 ? sg : 0, ny = ax === 2 ? sg : 0, nz = ax === 3 ? sg : 0;
        if (b.ramp) { const L = Math.hypot(b.hz, b.hy), pn = b.hz / L, pz = b.hy / L, dn = d.y * pn + dz * pz, on = oy * pn + lz * pz; if (Math.abs(dn) < 1e-9) { if (on > 0) continue; } else { const t = -on / dn; if (dn < 0) { if (t > a) { a = t; nx = 0; ny = pn; nz = pz; } } else if (t < e) e = t; } if (a > e || e < 0) continue; }
        if (a < 0) { continue; } if (a < best) { best = a; hb = b; bex = e; bx = nx * b.k + nz * b.s; by = ny; bz = -nx * b.s + nz * b.k; }
      }
      t0 = Math.min(tx, tz); if (t0 > best || t0 > max) break; if (tx < tz) { tx += Math.abs(C * ix); i += si; } else { tz += Math.abs(C * iz); j += sj; }
    }
    if (!hb) return null; res.t = best; res.b = hb; res.exit = bex; res.n.set(bx, by, bz); return res;
  }
  // закрывает ли точку от камеры стена или контейнер (мелочь вроде ящиков и перил не в счёт)
  walled(o, x, y, z) {
    const dx = x - o.x, dy = y - o.y, dz = z - o.z; for (const b of this.big) { const ox = o.x - b.x, oz = o.z - b.z, lx = ox * b.k - oz * b.s, lz = ox * b.s + oz * b.k, ax = dx * b.k - dz * b.s, az = dx * b.s + dz * b.k; let a = 0, e = 1, q, t1, t2;
      if (Math.abs(ax) < 1e-7) { if (Math.abs(lx) > b.hx) continue; } else { q = 1 / ax; t1 = (-b.hx - lx) * q; t2 = (b.hx - lx) * q; if (t1 > t2) { q = t1; t1 = t2; t2 = q; } if (t1 > a) a = t1; if (t2 < e) e = t2; if (a > e) continue; }
      if (Math.abs(az) < 1e-7) { if (Math.abs(lz) > b.hz) continue; } else { q = 1 / az; t1 = (-b.hz - lz) * q; t2 = (b.hz - lz) * q; if (t1 > t2) { q = t1; t1 = t2; t2 = q; } if (t1 > a) a = t1; if (t2 < e) e = t2; if (a > e) continue; }
      const y1 = o.y + dy * a, y2 = o.y + dy * e; if (Math.max(y1, y2) < b.y1 && Math.min(y1, y2) > b.y0) return true; } return false; }
  los(a, b) { _d.subVectors(b, a); const L = _d.length(); if (L < .01) return true; _d.multiplyScalar(1 / L); const h = this.ray(_d2.copy(a), _d, L, _r2); return !h; }
  // движение персонажа: ускорение, трение, ступеньки, прыжок
  move(a, wx, wz, speed, dt) {
    const g = a.ground; let v = a.vel; const wl = Math.hypot(wx, wz); if (wl > 1) { wx /= wl; wz /= wl; }
    if (g) { const s = Math.hypot(v.x, v.z); if (s > 0) { const c = Math.max(s, 1.9), n = Math.max(0, s - c * 5.4 * dt) / s; v.x *= n; v.z *= n; } }
    const ws = Math.min(1, wl) * speed, lx = wl > .01 ? wx / Math.min(1, Math.max(wl, 1e-4)) : 0, lz = wl > .01 ? wz / Math.min(1, Math.max(wl, 1e-4)) : 0;
    if (ws > .01) { const cur = v.x * lx + v.z * lz, cap = g ? ws : Math.min(ws, .75), add = cap - cur; if (add > 0) { const ac = Math.min((g ? 6.2 : 14) * ws * dt, add); v.x += lx * ac; v.z += lz * ac; } }
    if (a.slow > 0) { a.slow -= dt; const k = Math.pow(.05, dt); v.x *= k; v.z *= k; }
    v.y -= GRAV * 1.72 * dt; const L = Math.hypot(v.x, v.y, v.z) * dt, n = Math.max(1, Math.ceil(L / .09)), h = dt / n; for (let i = 0; i < n; i++) this.step(a, h);
  }
  step(a, dt) {
    const p = a.pos, v = a.vel, R = .34, H = a.h; p.x += v.x * dt; p.z += v.z * dt; const st = a.ground ? .46 : .22, L = this.near(p.x, p.z, 1.2, _l);
    for (let it = 0; it < 3; it++) { let any = 0; for (const b of L) { if (b.y0 >= p.y + H || b.y1 <= p.y + st) continue; if (b.ramp && this.top(b, p.x, p.z) <= p.y + st) continue; if (this.push(b, p.x, p.z, R)) { p.x += this.px; p.z += this.pz; const l = Math.hypot(this.px, this.pz); if (l > 1e-6) { const nx = this.px / l, nz = this.pz / l, d = v.x * nx + v.z * nz; if (d < 0) { v.x -= nx * d; v.z -= nz * d; } } any = 1; } } if (!any) break; }
    const oy = p.y; p.y += v.y * dt; let gy = -50, cy = 1e9; for (const b of L) { if (!this.push(b, p.x, p.z, R * .8)) continue; const t = this.top(b, p.x, p.z); if (t <= Math.max(oy, p.y) + st + .01) { if (t > gy) { gy = t; a.surf = b.m; } } else if (b.y0 >= oy + H - .25 && b.y0 < cy) cy = b.y0; }
    if (gy === 0 || gy < .001) a.surf = null;
    if (p.y + H > cy) { p.y = cy - H; if (v.y > 0) v.y = 0; }
    const was = a.ground; if (p.y <= gy + .001) { if (!was) a.land = -v.y; else if (gy - oy > .04) a.stepY = (a.stepY || 0) - (gy - p.y); p.y = gy; v.y = 0; a.ground = true; } else if (was && v.y <= 0 && p.y - gy < .32) { a.stepY = (a.stepY || 0) + (p.y - gy); p.y = gy; v.y = 0; } else a.ground = false;
    if (p.y < -5) { p.y = 1; v.set(0, 0, 0); }
  }
  // ---------- предметы
  addProp(mesh, shape, mass, half, o = {}) { const b = new CANNON.Body({ mass, linearDamping: .08, angularDamping: .22, allowSleep: true, sleepSpeedLimit: .25, sleepTimeLimit: .6 }); b.addShape(shape); if (o.off) b.shapeOffsets[0].copy(o.off); b.position.copy(mesh.position); b.quaternion.copy(mesh.quaternion); this.w.addBody(b); const p = { mesh, b, half, r: half.length(), hp: o.hp || 0, ...o, home: mesh.position.clone(), hq: mesh.quaternion.clone() }; b.sleep(); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; this.props.push(p); return p; }
  propRay(o, d, max) { let best = max, hit = null; for (const p of this.props) { if (p.dead) continue; const b = p.b.position; const dx = b.x - o.x, dy = b.y - o.y, dz = b.z - o.z, t = dx * d.x + dy * d.y + dz * d.z; if (t < -p.r || t > best + p.r) continue; if (dx * dx + dy * dy + dz * dz - t * t > p.r * p.r) continue;
    _q.copy(p.b.quaternion).invert(); _d.set(-dx, -dy, -dz).applyQuaternion(_q); _d2.copy(d).applyQuaternion(_q); let a = -1e9, e = 1e9, ax = 0; for (let i = 0; i < 3; i++) { const q = 1 / (_d2.getComponent(i) || 1e-9), h = p.half.getComponent(i), l = _d.getComponent(i); let t1 = (-h - l) * q, t2 = (h - l) * q; if (t1 > t2) [t1, t2] = [t2, t1]; if (t1 > a) { a = t1; ax = i; } if (t2 < e) e = t2; } if (a > e || a < 0 || a > best) continue; best = a; hit = p; _n.set(0, 0, 0).setComponent(ax, -Math.sign(_d2.getComponent(ax))); _n.applyQuaternion(_q.invert()); hit.hn = _n.clone(); hit.ht = a; hit.he = e; } return hit; }
  kick(p, at, imp) { p.b.wakeUp(); p.b.applyImpulse(new CANNON.Vec3(imp.x, imp.y, imp.z), new CANNON.Vec3(at.x - p.b.position.x, at.y - p.b.position.y, at.z - p.b.position.z)); }
  blast(at, R, power) { for (const p of this.props) { if (p.dead) continue; _d.set(p.b.position.x - at.x, p.b.position.y - at.y + .25, p.b.position.z - at.z); const L = _d.length(); if (L > R) continue; const k = power * (1 - L / R); _d.multiplyScalar(k / Math.max(L, .3)); this.kick(p, { x: p.b.position.x + (Math.random() - .5) * .3, y: p.b.position.y - .1, z: p.b.position.z + (Math.random() - .5) * .3 }, _d); }
    for (const r of this.rag) for (const q of r.p) { _d.subVectors(q.p, at); const L = _d.length(); if (L < R) { _d.y += .4; q.o.addScaledVector(_d, -.055 * (1 - L / R) / Math.max(L, .3)); r.sleep = 0; } } }
  update(dt, actors) {
    for (const p of this.props) if (!p.dead && p.b.sleepState !== 2 || p.touch) { p.touch = 0; }
    for (const a of actors) if (a.alive) for (const p of this.props) { if (p.dead) continue; const b = p.b, dx = b.position.x - a.pos.x, dz = b.position.z - a.pos.z, R = .34 + Math.max(p.half.x, p.half.z) * .95, d = Math.hypot(dx, dz); if (d < R && b.position.y < a.pos.y + a.h && b.position.y + p.half.y > a.pos.y + .1) { const nx = dx / (d || 1), nz = dz / (d || 1), vn = Math.max(0, a.vel.x * nx + a.vel.z * nz), ov = R - d; b.wakeUp(); const t = Math.max(vn * Math.min(1, 14 / b.mass), .4); const cur = b.velocity.x * nx + b.velocity.z * nz; if (cur < t) { b.velocity.x += nx * (t - cur); b.velocity.z += nz * (t - cur); } a.pos.x -= nx * ov * Math.min(.9, b.mass / 40); a.pos.z -= nz * ov * Math.min(.9, b.mass / 40); } }
    // если всё лежит неподвижно, считать нечего
    this.acc = Math.min(.06, (this.acc || 0) + dt); const h = dt > .024 ? 1 / 40 : 1 / 60, go = this.props.some(p => !p.dead && p.b.sleepState !== 2); while (this.acc >= h) { this.acc -= h; if (go) this.w.step(h); }
    for (const p of this.props) if (!p.dead && p.b.sleepState !== 2) { p.mesh.position.copy(p.b.position); p.mesh.quaternion.copy(p.b.quaternion); p.mesh.updateMatrix(); p.moved = true; if (p.b.position.y < -3) { p.b.velocity.setZero(); p.b.position.copy(p.home); } }
    for (const r of this.rag) r.update(dt, this);
  }
  resetProps() { for (const p of this.props) { p.dead = false; p.mesh.visible = true; p.hp = p.hp0 || 0; p.b.collisionResponse = true; p.b.position.copy(p.home); p.b.quaternion.copy(p.hq); p.b.velocity.setZero(); p.b.angularVelocity.setZero(); p.mesh.position.copy(p.home); p.mesh.quaternion.copy(p.hq); p.mesh.updateMatrix(); p.b.sleep(); p.moved = true; } this.rag = []; }
  // точка-сфера против мира: для гранат, гильз и тел
  sphere(p, r) { let hit = 0; _sn.set(0, 0, 0); if (p.y < r) { p.y = r; _sn.y = 1; hit = 1; } for (const b of this.near(p.x, p.z, r, _l2)) { if (b.i === 0 || p.y - r >= b.y1 || p.y + r <= b.y0 || b.m === 'invis' && p.y > 3) continue; if (b.ramp) { const t = this.top(b, p.x, p.z); if (this.push(b, p.x, p.z, 0) && p.y - r < t) { p.y = t + r; _sn.set(0, .95, .3); hit = 1; } continue; } if (!this.push(b, p.x, p.z, r)) continue; const l = Math.hypot(this.px, this.pz), up = b.y1 - (p.y - r), dn = p.y + r - b.y0; if (up < l && up <= dn) { p.y += up; _sn.set(0, 1, 0); } else if (dn < l) { p.y -= dn; _sn.set(0, -1, 0); } else { p.x += this.px; p.z += this.pz; _sn.set(this.px / (l || 1), 0, this.pz / (l || 1)); } hit = 1; } return hit ? _sn : null; }
}
const _d = new V(), _d2 = new V(), _n = new V(), _sn = new V(), _q = new THREE.Quaternion(), _l = [], _l2 = [], _r2 = { n: new V() };

// ---------- тело на связях (верле), управляет костями
const B = n => 'mixamorig' + n;
export class Ragdoll {
  constructor(bones, root, vel, hit) {
    this.root = root; root.updateMatrixWorld(true); const W = n => bones[B(n)].getWorldPosition(new V());
    const names = ['Hips', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
    const R = [.13, .10, .11, .09, .06, .05, .09, .06, .05, .10, .08, .07, .10, .08, .07]; this.ix = {}; this.p = names.map((n, i) => { this.ix[n] = i; const p = W(n); return { p, o: p.clone(), r: R[i] }; });
    if (vel) for (const q of this.p) q.o.addScaledVector(vel, -1 / 60); const I = this.ix;
    if (hit) { let b = null, bd = 9; for (const q of this.p) { const d = q.p.distanceTo(hit.at); if (d < bd) { bd = d; b = q; } } for (const q of this.p) { const f = Math.exp(-q.p.distanceTo(hit.at) * 3); q.o.addScaledVector(hit.dir, -hit.f * f); } }
    const L = [['Hips', 'Neck'], ['Neck', 'Head'], ['Neck', 'LeftArm'], ['Neck', 'RightArm'], ['LeftArm', 'RightArm'], ['Hips', 'LeftArm'], ['Hips', 'RightArm'], ['Hips', 'LeftUpLeg'], ['Hips', 'RightUpLeg'], ['LeftUpLeg', 'RightUpLeg'], ['LeftUpLeg', 'Neck'], ['RightUpLeg', 'Neck'], ['LeftUpLeg', 'LeftArm'], ['RightUpLeg', 'RightArm'], ['LeftUpLeg', 'RightArm'], ['RightUpLeg', 'LeftArm'],
      ['LeftArm', 'LeftForeArm'], ['LeftForeArm', 'LeftHand'], ['RightArm', 'RightForeArm'], ['RightForeArm', 'RightHand'], ['LeftUpLeg', 'LeftLeg'], ['LeftLeg', 'LeftFoot'], ['RightUpLeg', 'RightLeg'], ['RightLeg', 'RightFoot']];
    this.c = L.map(([a, b]) => ({ a: I[a], b: I[b], l: this.p[I[a]].p.distanceTo(this.p[I[b]].p), k: 1 }));
    const mn = (a, b, f) => { this.c.push({ a: I[a], b: I[b], l: this.p[I[a]].p.distanceTo(this.p[I[b]].p) * f, min: 1 }); }; mn('Head', 'LeftArm', .85); mn('Head', 'RightArm', .85); mn('Head', 'Hips', .8); mn('LeftUpLeg', 'LeftFoot', .45); mn('RightUpLeg', 'RightFoot', .45); mn('LeftLeg', 'RightLeg', .8); mn('LeftFoot', 'RightFoot', .7); mn('LeftHand', 'LeftArm', .4); mn('RightHand', 'RightArm', .4); mn('LeftLeg', 'Neck', .55); mn('RightLeg', 'Neck', .55);
    this.t = 0; this.sleep = 0; this.bones = bones; const Q = n => bones[B(n)].getWorldQuaternion(new THREE.Quaternion());
    this.tb = this.basis(new THREE.Quaternion()).clone().invert(); this.hq = Q('Hips'); this.hoff = this.p[0].p.clone();
    this.limbs = [['Neck', 'Head', 'Neck'], ['LeftArm', 'LeftForeArm'], ['LeftForeArm', 'LeftHand'], ['RightArm', 'RightForeArm'], ['RightForeArm', 'RightHand'], ['LeftUpLeg', 'LeftLeg'], ['LeftLeg', 'LeftFoot'], ['RightUpLeg', 'RightLeg'], ['RightLeg', 'RightFoot']].map(([a, b]) => ({ b: bones[B(a)], a: I[a], c: I[b], q: Q(a), d: this.p[I[b]].p.clone().sub(this.p[I[a]].p).normalize() }));
  }
  basis(q) { const P = this.p, I = this.ix; _x.subVectors(P[I.RightArm].p, P[I.LeftArm].p).add(_t.subVectors(P[I.RightUpLeg].p, P[I.LeftUpLeg].p)).normalize(); _y.subVectors(P[I.Neck].p, P[I.Hips].p).normalize(); _z.crossVectors(_x, _y).normalize(); _x.crossVectors(_y, _z); return q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); }
  update(dt, ph) {
    this.t += dt; if (this.sleep > 30 || this.t > 14) return; const n = Math.min(3, Math.max(1, Math.round(dt * 60))), g = GRAV * 1.25 / 3600; let mv = 0;
    for (let s = 0; s < n; s++) {
      for (const q of this.p) { _t.subVectors(q.p, q.o); const l = _t.length(); if (l > .22) _t.multiplyScalar(.22 / l); q.o.copy(q.p); q.p.addScaledVector(_t, .985); q.p.y -= g; mv = Math.max(mv, l); }
      for (let it = 0; it < 7; it++) { for (const c of this.c) { const a = this.p[c.a].p, b = this.p[c.b].p; _t.subVectors(b, a); const l = _t.length() || 1e-4; if (c.min && l > c.l) continue; _t.multiplyScalar((l - c.l) / l * .5); a.add(_t); b.sub(_t); } if (it % 3 === 2) for (const q of this.p) { const h = ph.sphere(q.p, q.r); if (h) { _t.subVectors(q.p, q.o); const vn = _t.dot(h); _x.copy(_t).addScaledVector(h, -vn).multiplyScalar(.55); q.o.copy(q.p).sub(_x); } } }
    }
    this.sleep = mv < .0022 && this.t > 1.2 ? this.sleep + 1 : 0; this.apply();
  }
  apply() {
    const b = this.basis(_qa).multiply(this.tb), hip = this.bones[B('Hips')]; hip.parent.updateWorldMatrix(true, false); hip.position.copy(hip.parent.worldToLocal(_t.copy(this.p[0].p))); setW(hip, _qb.copy(b).multiply(this.hq)); this.root.updateMatrixWorld(true);
    for (const l of this.limbs) { _t.subVectors(this.p[l.c].p, this.p[l.a].p).normalize(); _x.copy(l.d).applyQuaternion(b); _qc.setFromUnitVectors(_x, _t).multiply(b).multiply(l.q); setW(l.b, _qc); l.b.updateMatrixWorld(true); }
  }
}
const _x = new V(), _y = new V(), _z = new V(), _t = new V(), _m = new THREE.Matrix4(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _qp = new THREE.Quaternion();
const _mr = new THREE.Matrix4(); export const wq = (b, q) => q.setFromRotationMatrix(_mr.extractRotation(b.matrixWorld)); // матрицы к этому моменту уже посчитаны
export function setW(bone, q) { wq(bone.parent, _qp).invert(); bone.quaternion.copy(_qp.multiply(q)); }

// ---------- сетка проходимости и поиск пути
export class Nav {
  constructor(ph) {
    this.r = .5; this.x0 = -35.5; this.z0 = -31.5; this.w = 144; this.h = 130; const N = this.w * this.h; this.y = new Float32Array(N).fill(-9); this.c = new Float32Array(N); this.g = new Float32Array(N); this.from = new Int32Array(N); this.mark = new Int32Array(N); this.done = new Int32Array(N); this.id = 0;
    const L = []; for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) { const x = this.X(i), z = this.Z(j); if (x > 35.2 || z > 33 || z < -31) continue; ph.near(x, z, .8, L); const T = [0]; for (const b of L) if (b.i && ph.push(b, x, z, .01)) { const t = ph.top(b, x, z); if (t < 1.7 && t > 0) T.push(t); } T.sort((a, b) => a - b);
      for (const y of T) { let ok = 1; for (const b of L) { if (!b.i) continue; const t = ph.top(b, x, z); if (b.y1 <= y + .44 || (b.ramp && t <= y + .44) || b.y0 >= y + 1.78) continue; if (ph.push(b, x, z, .40)) { ok = 0; break; } } if (ok) { this.y[j * this.w + i] = y; break; } } }
    for (let j = 1; j < this.h - 1; j++) for (let i = 1; i < this.w - 1; i++) { const k = j * this.w + i; if (this.y[k] < -5) continue; let n = 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (this.y[k + a * this.w + b] < -5) n++; this.c[k] = n ? .9 : 0; }
    // связная область от точки старта
    const s = this.cell(-1, 28), q = [s], seen = new Uint8Array(N); seen[s] = 1; while (q.length) { const k = q.pop(); this.nb(k, m => { if (!seen[m]) { seen[m] = 1; q.push(m); } }); } let n = 0; for (let k = 0; k < N; k++) if (!seen[k]) this.y[k] = -9; else n++; this.count = n;
  }
  X(i) { return this.x0 + i * this.r; } Z(j) { return this.z0 + j * this.r; }
  raw(x, z) { const i = Math.round((x - this.x0) / this.r), j = Math.round((z - this.z0) / this.r); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i; }
  cell(x, z) { let k = this.raw(x, z); if (k >= 0 && this.y[k] > -5) return k; for (let r = 1; r < 9; r++) { let b = -1, bd = 1e9; for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) { if (Math.max(Math.abs(a), Math.abs(c)) !== r) continue; const m = this.raw(x + c * this.r, z + a * this.r); if (m >= 0 && this.y[m] > -5) { const d = a * a + c * c; if (d < bd) { bd = d; b = m; } } } if (b >= 0) return b; } return -1; }
  nb(k, f) { const w = this.w, Y = this.y, y = Y[k], ok = m => m >= 0 && m < Y.length && Y[m] > -5 && Math.abs(Y[m] - y) < .43; const E = ok(k + 1), W = ok(k - 1), S = ok(k + w), N = ok(k - w); if (E) f(k + 1, 1); if (W) f(k - 1, 1); if (S) f(k + w, 1); if (N) f(k - w, 1); if (E && S && ok(k + w + 1)) f(k + w + 1, 1.414); if (W && S && ok(k + w - 1)) f(k + w - 1, 1.414); if (E && N && ok(k - w + 1)) f(k - w + 1, 1.414); if (W && N && ok(k - w - 1)) f(k - w - 1, 1.414); }
  pos(k) { return new V(this.X(k % this.w), this.y[k], this.Z(k / this.w | 0)); }
  path(a, b, heat) {
    const s = this.cell(a.x, a.z), e = this.cell(b.x, b.z); if (s < 0 || e < 0) return null; const id = ++this.id, H = [], F = [], w = this.w, ex = e % w, ez = e / w | 0; const h = k => { const x = Math.abs(k % w - ex), z = Math.abs((k / w | 0) - ez); return x + z - .586 * Math.min(x, z); };
    const up = (k, f) => { let i = H.length; H.push(k); F.push(f); while (i) { const p = i - 1 >> 1; if (F[p] <= f) break; H[i] = H[p]; F[i] = F[p]; i = p; } H[i] = k; F[i] = f; }; const pop = () => { const r = H[0], k = H.pop(), f = F.pop(), n = H.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && F[c + 1] < F[c]) c++; if (F[c] >= f) break; H[i] = H[c]; F[i] = F[c]; i = c; } H[i] = k; F[i] = f; } return r; };
    this.g[s] = 0; this.mark[s] = id; this.from[s] = -1; up(s, h(s)); let it = 0; while (H.length && it++ < 16000) { const k = pop(); if (this.done[k] === id) continue; this.done[k] = id; if (k === e) break; this.nb(k, (m, c) => { const g = this.g[k] + c + this.c[m] + (heat ? heat(m) : 0); if (this.mark[m] !== id || g < this.g[m] - 1e-4) { this.mark[m] = id; this.g[m] = g; this.from[m] = k; up(m, g + h(m)); } }); }
    if (this.done[e] !== id) return null; const P = []; for (let k = e; k >= 0; k = this.from[k]) P.push(k); P.reverse(); const out = [this.pos(P[0])]; let i = 0; while (i < P.length - 1) { let j = Math.min(P.length - 1, i + 26); while (j > i + 1 && !this.line(P[i], P[j])) j--; out.push(this.pos(P[j])); i = j; } return out;
  }
  line(a, b) { const w = this.w; let x0 = a % w, z0 = a / w | 0; const x1 = b % w, z1 = b / w | 0, n = Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)) * 2; let y = this.y[a]; for (let i = 1; i <= n; i++) { const X = x0 + (x1 - x0) * i / n, Z = z0 + (z1 - z0) * i / n; for (const k of [Math.floor(Z) * w + Math.floor(X), Math.ceil(Z) * w + Math.ceil(X)]) if (this.y[k] < -5 || Math.abs(this.y[k] - y) > .45) return false; y = this.y[Math.round(Z) * w + Math.round(X)]; } return true; }
  rnd(x, z, r) { for (let i = 0; i < 40; i++) { const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * r, k = this.raw(x + Math.cos(a) * d, z + Math.sin(a) * d); if (k >= 0 && this.y[k] > -5) return this.pos(k); } const k = this.cell(x, z); return this.pos(k); }
}
