// Руки от первого лица: скелет кисти, хваты под каждое оружие, рукав тянется к локтю
import * as THREE from 'three';
import { track, tex, dynMaterial, Q } from './world.js';
const V = THREE.Vector3, QT = THREE.Quaternion, M4 = THREE.Matrix4, H = {};
export const dec = (b, T) => { const s = atob(b), n = s.length, a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = s.charCodeAt(i); return new T(a.buffer); };
export function mesh64(p) { // компактная сетка -> геометрия
  const g = new THREE.BufferGeometry(), i = dec(p.pos, Int16Array), f = new Float32Array(i.length); for (let k = 0; k < i.length; k++) f[k] = i[k] * p.q;
  g.setAttribute('position', new THREE.BufferAttribute(f, 3)); const n4 = dec(p.nrm, Int8Array); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(n4, 4), 3, 0, true)); g.setAttribute('uv', new THREE.BufferAttribute(dec(p.uv, Uint16Array), 2, true)); g.setIndex(new THREE.BufferAttribute(dec(p.tri, p.nv < 65536 ? Uint16Array : Uint32Array), 1)); return g;
}
export async function loadHands() {
  const mx = Q.level === 'low' ? 512 : 1536, J = u => track(fetch(u).then(r => r.json())), T = (n, srgb) => track(tex('models/' + n + '.jpg', { srgb, max: Math.min(mx, /sleeve/.test(n) ? 1024 : 1536), flip: false, repeat: false }));
  const [h, s, c, n, sc, sn] = await Promise.all([J('models/hand.json'), J('models/sleeve.json'), T('hand_c', true), T('hand_n'), T('sleeve_c', true), T('sleeve_n')]); h.q = 1 / 2e5; s.q = 1 / 3.2e4;
  const g = mesh64(h); g.setAttribute('skinIndex', new THREE.BufferAttribute(dec(h.si, Uint8Array), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(dec(h.sw, Uint8Array), 4, true));
  const sg = mesh64(s); sg.setAttribute('ao', new THREE.BufferAttribute(dec(s.ao, Uint8Array), 1, true)); const P = {}; for (const k in h.poses) { const p = h.poses[k]; P[k] = { p: new V(...p.p), q: new QT(...p.q), b: p.b, ao: dec(p.ao, Uint8Array) }; }
  Object.assign(H, { g, sg, c, n, sc, sn, J: h.J, par: h.par, src: dec(h.src, Uint16Array), P, bones: h.bones, ax: h.ax });
}
export const hasPose = k => !!H.P[k];
const SLEEVE = [[.40, .222, .098], [.150, .205, .290]].map(c => new THREE.Color(...c).multiplyScalar(1.5)); // цвет формы: нападение, защита
const FLIP = new M4().makeScale(-1, 1, 1), I4 = new M4(), Y = new V(0, 1, 0), a_ = new V(), b_ = new V(), qa = new QT(), qb = new QT(), qc = new QT(), m1 = new M4(), m2 = new M4(), s_ = new V();
export class Hand {
  constructor(probe, left) {
    this.left = left; this.root = new THREE.Group(); this.root.matrixAutoUpdate = false; const J = H.J, at = i => a_.set(J[i * 3], J[i * 3 + 1], J[i * 3 + 2]); this.b = H.par.map(() => new THREE.Bone()); H.par.forEach((p, i) => { if (p >= 0) { this.b[p].add(this.b[i]); this.b[i].position.copy(at(i)).sub(b_.set(J[p * 3], J[p * 3 + 1], J[p * 3 + 2])); } });
    const g = new THREE.BufferGeometry(); for (const k in H.g.attributes) g.setAttribute(k, H.g.attributes[k]); g.setIndex(H.g.index); this.ao = new THREE.BufferAttribute(new Uint8Array(H.src.length).fill(255), 1, true); this.ao.setUsage(THREE.DynamicDrawUsage); g.setAttribute('ao', this.ao);
    this.mat = dynMaterial(probe, { map: H.c, normalMap: H.n, roughness: 1, metalness: 0, envMapIntensity: .75 }, { rg: 1, vao: 'vec3(.90,1.03,1.07)', skin: 1 }); this.mat.userData.tint = { value: new THREE.Color(1, 1, 1) }; this.mesh = new THREE.SkinnedMesh(g, this.mat); this.mesh.frustumCulled = false; this.root.add(this.mesh, this.b[0]); this.mesh.bind(new THREE.Skeleton(this.b, this.b.map((_, i) => new M4().makeTranslation(at(i).negate()))), I4);
    this.smat = dynMaterial(probe, { map: H.sc, normalMap: H.sn, roughness: 1, metalness: 0, envMapIntensity: .5, side: THREE.DoubleSide }, { rg: 1, vao: 'vec3(1.)' }); this.smat.userData.tint = { value: SLEEVE[0].clone() }; const sl = this.sleeve = new THREE.Mesh(H.sg, this.smat); sl.frustumCulled = false; sl.position.set(-.0011, .0008, .0011); this.b[25].add(sl); this.key = ''; this.p = new V(); this.q = new QT();
  }
  team(t) { if (this.tm === t) return; this.tm = t; this.smat.userData.tint.value.copy(SLEEVE[t] || SLEEVE[0]); }
  // gm: матрица опоры (оружие), A и B: [поза, матрица детали | null], k: доля B, off: сдвиг, bend: согнуть указательный, el: локоть в осях камеры
  pose(gm, A, B, k, el, off, bend = 0, arc = 0) {
    const pa = H.P[A[0]], pb = B && k > 0 ? H.P[B[0]] : null, b = this.b; if (!pb) k = 0; a_.copy(pa.p); qa.copy(pa.q); if (A[1]) this.carry(A[1], a_, qa);
    if (pb) { b_.copy(pb.p); qb.copy(pb.q); if (B[1]) this.carry(B[1], b_, qb); a_.lerp(b_, k); qa.slerp(qb, k); if (arc) { const h = Math.sin(k * Math.PI) * arc; a_.y -= h; a_.x += h * .8; } }
    if (off) { a_.x += this.left ? -off.x : off.x; a_.y += off.y; a_.z += off.z; } b[0].position.copy(a_); b[0].quaternion.copy(qa);
    for (let i = 0, n = H.bones.length; i < n; i++) { const o = i * 4, B0 = b[H.bones[i]].quaternion.fromArray(pa.b, o); if (pb) B0.slerp(qb.fromArray(pb.b, o), k); }
    if (bend) for (const [j, w] of [[1, .35], [2, 1], [3, .6]]) { const x = H.ax[j]; b[H.bones[j]].quaternion.multiply(qb.setFromAxisAngle(b_.set(x[0], x[1], x[2]), -bend * w)); }
    this.root.matrix.copy(gm); if (this.left) this.root.matrix.multiply(FLIP); this.root.matrixWorldNeedsUpdate = true;
    // предплечье смотрит на локоть, но запястье не ломается
    m1.compose(a_, qa, s_.set(1, 1, 1)).premultiply(this.root.matrix); m2.copy(m1).invert(); b_.copy(el).applyMatrix4(m2).normalize(); qc.setFromUnitVectors(Y, b_); const an = 2 * Math.acos(Math.min(1, Math.abs(qc.w))), mx = .92; if (an > mx) qb.identity().slerp(qc, mx / an), qc.copy(qb); b[25].quaternion.copy(qc);
    const key = A[0] + (pb ? B[0] + (k * 24 | 0) : ''); if (key !== this.key) { this.key = key; const o = this.ao.array, s = H.src, x = pa.ao, y = pb?.ao; if (y) { const f = (k * 24 | 0) / 24; for (let i = 0; i < o.length; i++) o[i] = x[s[i]] + (y[s[i]] - x[s[i]]) * f; } else for (let i = 0; i < o.length; i++) o[i] = x[s[i]]; this.ao.needsUpdate = true; }
  }
  carry(m, p, q) { if (this.left) { m1.copy(FLIP).multiply(m).multiply(FLIP); m = m1; } p.applyMatrix4(m); q.premultiply(qc.setFromRotationMatrix(m)); }
}
