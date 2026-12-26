// Мир: загрузка карты, материалы, небо, вода, запечённый свет, пост-обработка
import * as THREE from 'three';
import { GLTFLoader } from '../lib/GLTFLoader.js';

export const SUN = new THREE.Vector3(.52, .66, .54).normalize();
const SUN_COLOR = new THREE.Color(1, .885, .72), SUN_POWER = 11;
export const Q = { level: 'high', aa: new URLSearchParams(location.search).has('aa') };

// ---------- общий тон-маппинг (одинаковый с пост-обработкой и без неё)
const TONE = `
vec3 gradeTone(vec3 c){
  c*=EXPO;
  const mat3 A=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777);
  const mat3 B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
  c=A*c; vec3 a=c*(c+.0245786)-.000090537, b=c*(.983729*c+.4329510)+.238081; c=B*(a/b);
  c=clamp(c,0.,1.); float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l),c,1.10); c=mix(c,c*vec3(1.03,1.,.965),smoothstep(.35,1.,l)); c=mix(c,c*vec3(.95,1.0,1.06),1.-smoothstep(0.,.4,l));
  return clamp(c,0.,1.);
}`;
const EXPO = '1.02';
// на низкой графике отражения считаются формулой неба, а не по карте окружения: почти тот же вид, но намного дешевле
const SKYR = `vec3 envR(vec3 v,vec3 n,float r){
  #ifdef LOWENV
  float y=inverseTransformDirection(reflect(-v,n),viewMatrix).y; vec3 s=mix(vec3(.62,.74,.90),vec3(.32,.49,.80),smoothstep(0.,.7,y)); return mix(vec3(.34,.31,.28),s,smoothstep(-.30-r*.35,.22+r*.45,y));
  #elif defined(USE_ENVMAP)
  return getIBLRadiance(v,n,r);
  #else
  return vec3(0.);
  #endif
}`;
const LIFT = 'vec3 liftE(vec3 e){ float l=dot(e,vec3(.333)); return e*vec3(1.78,1.66,1.52)+(e*.7+vec3(.125,.13,.135))*2.1*exp(-l*2.1); }';
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }', TONE.replace(/EXPO/g, EXPO) + '\nvec3 CustomToneMapping( vec3 color ) { return gradeTone(color); }');

export const U = { time: { value: 0 }, lm: { value: null }, sun: { value: null }, macro: { value: null }, EM: { value: 6 }, shC: { value: new THREE.Vector4(0, 0, 0, 0) } };

const loadImg = async (url, max) => {
  const b = await (await fetch(url)).blob();
  let im;
  try { im = await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); }
  catch (e) { im = await new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = URL.createObjectURL(b); }); }
  if (max && im.width > max) { const c = document.createElement('canvas'); c.width = max; c.height = Math.round(max * im.height / im.width); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); im.close?.(); return c; }
  return im;
};
let maxAniso = 4;
export async function tex(url, { srgb = false, max = 0, repeat = true, flip = false, mip = true, aniso = true } = {}) {
  const im = await loadImg(url, max), t = new THREE.Texture(im);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.flipY = flip; t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = aniso ? maxAniso : 1; t.needsUpdate = true;
  return t;
}
// двоичные данные хранятся в json как base64, чтобы открывались и по публичной ссылке
export const bin64 = async u => { const s = atob((await (await fetch(u)).json()).b64), n = s.length, a = new Uint8Array(n); for (let i = 0; i < n; i++) a[i] = s.charCodeAt(i); return a.buffer; };
export const gltf = async u => { const b = await bin64(u); return new Promise((r, j) => new GLTFLoader().parse(b, '', r, j)); };

// ---------- прогресс загрузки
export const progress = { n: 0, t: 1, cb: null };
export const track = p => { progress.t++; return p.then(v => { progress.n++; progress.cb?.(progress.n / progress.t); return v; }); };

// ---------- материал статического мира
const NORMAL_RG = `
  vec3 nTx=texture2D(normalMap,vNormalMapUv).xyz; vec3 mapN=vec3(nTx.xy*2.-1.,0.); mapN.z=sqrt(max(.05,1.-dot(mapN.xy,mapN.xy))); mapN.xy*=normalScale;`;
export function worldMaterial(name, c, n, o = {}) {
  const m = new THREE.MeshStandardMaterial({ map: c, normalMap: n, roughness: 1, metalness: o.metal || 0, ...o.p });
  const ground = o.ground || 0;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uLm: U.lm, uSun: U.sun, uMacro: U.macro, uEM: U.EM, uTime: U.time, uShC: U.shC });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec2 lmuv; attribute vec4 irr; attribute vec4 tint; varying vec2 vL; varying vec4 vI; varying vec4 vT; varying vec3 vW; varying vec3 vNg;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vL=lmuv; vI=irr; vT=vec4(pow(tint.rgb*1.6,vec3(2.2)),tint.a); vW=position; vNg=normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D uLm,uSun,uMacro; uniform float uEM,uTime; uniform vec4 uShC; varying vec2 vL; varying vec4 vI; varying vec4 vT; varying vec3 vW; varying vec3 vNg; float wet=0.; float sunV=1.; vec3 bakedE; float gRough;
      ${LIFT}`)
      .replace('void main() {', SKYR + '\nvoid main() {')
      .replace('#include <map_fragment>', `
      vec4 tx=texture2D(map,vMapUv); ${o.alpha ? 'diffuseColor.a*=tx.a; if(diffuseColor.a<.02) discard;' : ''}
      vec3 an=abs(vNg); vec2 wp=an.y>.6?vW.xz:(an.x>an.z?vW.zy:vW.xy);
      vec3 mac=texture2D(uMacro,wp*.047).rgb; float mac2=texture2D(uMacro,wp*.19+.37).r;
      vec3 al=tx.rgb*vT.rgb;
      ${o.alpha ? '' : `al*=mix(.80,1.17,smoothstep(.25,.75,mac.r))*mix(.92,1.07,mac2);`}
      ${o.wall ? `float gr=1.-smoothstep(.0,1.3,vW.y+(mac2-.5)*1.4); al*=mix(vec3(1.),vec3(.66,.61,.55),gr*.75);` : ''}
      ${ground ? `wet=smoothstep(${o.wet || '.585,.64'},mac.g+(mac2-.5)*.10)*step(.6,vNg.y)*step(vW.y,.05)*step(-1.+vI.a,0.); float damp=smoothstep(.50,.60,mac.g+(mac2-.5)*.10)*step(.6,vNg.y); al*=mix(1.,.66,damp); ` : ''}
      diffuseColor.rgb*=al;
      if(vI.a>.5){ bakedE=vI.rgb*vI.rgb*uEM; sunV=vT.a; } else { vec3 q=texture2D(uLm,vL).rgb; bakedE=q*q*uEM; sunV=smoothstep(.2,.8,texture2D(uSun,vL).r); }
      ${o.alpha ? '' : 'float aoT=1.;'}`)
      .replace('#include <normal_fragment_maps>', `${NORMAL_RG}
      ${ground ? 'mapN.xy*=1.-wet*.96;' : ''} mapN=normalize(mapN);
      vec3 gN=normal; normal=normalize(tbn*mapN);`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=roughness*${o.rough || 'texture2D(normalMap,vNormalMapUv).b'}; ${ground ? 'roughnessFactor=mix(roughnessFactor*mix(1.,.78,damp),.045,wet);' : ''}`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', `getDirectionalLightInfo( directionalLight, directLight );
        { float k=uShC.w<.5?1.:smoothstep(uShC.w-7.,uShC.w-1.,max(abs(vW.x-uShC.x),abs(vW.z-uShC.z))); directLight.color*=mix(1.,sunV,k); }`))
      .replace('#include <lights_fragment_maps>', `
      { vec3 L=normalize((viewMatrix*vec4(.35,.8,.36,0.)).xyz); float bump=(1.+.65*dot(normal,L))/(1.+.65*dot(gN,L)); bakedE=liftE(bakedE); irradiance+=bakedE*bump;
        float occ=clamp(dot(bakedE,vec3(.33))/1.9,0.,1.); occ=mix(occ*occ,occ,.5);
        #if defined(RE_IndirectSpecular)
        radiance+=envR(geometryViewDir,geometryNormal,material.roughness)*occ;
        #endif
      }`);
  };
  if (Q.level === 'low') m.defines = { ...m.defines, LOWENV: '' };
  m.customProgramCacheKey = () => 'w' + JSON.stringify([o, name === 'x']);
  return m;
}
// ---------- материал движущихся предметов: свет из запечённых датчиков
export class Probe { constructor() { this.c = Array.from({ length: 6 }, () => new THREE.Vector3(1, 1, 1)); this.sun = { value: 1 }; this.u = { value: this.c }; } }
export function dynMaterial(probe, p = {}, o = {}) {
  const m = new THREE.MeshStandardMaterial(p);
  m.onBeforeCompile = s => {
    s.uniforms.pc = probe.u; s.uniforms.pSun = probe.sun; s.uniforms.uTint = m.userData.tint = m.userData.tint || { value: new THREE.Color(1, 1, 1) };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec3 pc[6]; uniform float pSun; uniform vec3 uTint;
      ${LIFT}`)
      .replace('void main() {', SKYR + '\nvoid main() {')
      .replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb*=uTint;`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color*=pSun;'))
      .replace('#include <lights_fragment_maps>', `
      { vec3 wn=inverseTransformDirection(normal,viewMatrix); vec3 n2=wn*wn; vec3 e=n2.x*(wn.x>0.?pc[0]:pc[1])+n2.y*(wn.y>0.?pc[2]:pc[3])+n2.z*(wn.z>0.?pc[4]:pc[5]);
        e=liftE(e); irradiance+=e*${o.boost || '1.'}; float occ=clamp(dot(e,vec3(.33))/1.7,0.,1.);
        #if defined(RE_IndirectSpecular)
        radiance+=envR(geometryViewDir,geometryNormal,material.roughness)*occ;
        #endif
      }`);
    if (o.rg) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', NORMAL_RG + 'normal=normalize(tbn*normalize(mapN));').replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness*texture2D(normalMap,vNormalMapUv).b;');
    if (o.vao) { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float ao; varying float vAo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAo=ao;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAo;\n#define VAO clamp(vAo,.02,1.)').replace('diffuseColor.rgb*=uTint;', `diffuseColor.rgb*=uTint*pow(vec3(VAO),${o.vao});`).replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectSpecular*=VAO*VAO; reflectedLight.directSpecular*=VAO;'); }
    if (o.skin) s.fragmentShader = s.fragmentShader.replace('directLight.color*=pSun;', 'directLight.color*=pSun; { float nl=dot(geometryNormal,directLight.direction); float sk=smoothstep(.30,.55,diffuseColor.r)*smoothstep(1.25,1.7,diffuseColor.r/max(diffuseColor.b,.02)); reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*vec3(.085,.020,.010)*sk*smoothstep(-.45,.05,nl)*(1.-smoothstep(.05,.5,nl)); }');
    if (o.trans) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n' + o.trans);
  };
  if (Q.level === 'low') m.defines = { ...m.defines, LOWENV: '' };
  m.customProgramCacheKey = () => 'd' + JSON.stringify(o);
  return m;
}

export class World {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: Q.level === 'med' || Q.level === 'low' && Q.aa, powerPreference: 'high-performance', stencil: false });
    maxAniso = Math.min(Q.level === 'low' ? 2 : Q.level === 'med' ? 4 : 8, r.capabilities.getMaxAnisotropy());
    r.setClearColor(0xb9c8d6); r.autoClear = false; r.info.autoReset = false;
    r.shadowMap.enabled = Q.level === 'high'; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(74, 1, .06, 900); this.cam.rotation.order = 'YXZ';
    this.vm = new THREE.Scene(); this.vmCam = new THREE.PerspectiveCamera(56, 1, .01, 6);
    this.scene.matrixAutoUpdate = false; // иначе каждый кадр пересчитывались бы все неподвижные предметы
    this.scene.fog = new THREE.FogExp2(new THREE.Color(.62, .74, .90), .0023);
    const sun = this.sun = new THREE.DirectionalLight(SUN_COLOR, SUN_POWER); sun.position.copy(SUN).multiplyScalar(60); this.scene.add(sun, sun.target);
    if (r.shadowMap.enabled) { sun.castShadow = true; const c = sun.shadow.camera, R = 27; c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = 130; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.00025; sun.shadow.normalBias = .025; sun.shadow.radius = 1.6; U.shC.value.w = 24; }
    this.vmSun = new THREE.DirectionalLight(SUN_COLOR, SUN_POWER * .92); this.vm.add(this.vmSun, this.vmSun.target);
    this.flash = new THREE.PointLight(0xffc27a, 0, 13, 1.8); if (Q.level !== 'low') this.scene.add(this.flash);
    this.vmFlash = new THREE.PointLight(0xffb45e, 0, 2.2, 1.6); this.vm.add(this.vmFlash);
    this.flashT = 0; this.scale = 1;
    if (Q.level === 'high') this.initPost();
  }
  async load() {
    const mc = Q.level === 'low' ? 512 : 1024, mn = Q.level === 'high' ? 1024 : 512, T = 'tex/';
    const names = ['asphalt', 'concrete', 'setts', 'brick', 'brickp', 'plaster', 'metal', 'steel', 'wood', 'fabric', 'roof'];
    const [map, bin, ...rest] = await Promise.all([
      track(fetch('data/map.json').then(r => r.json())), track(bin64('data/mapdata.json')),
      track(tex(T + 'light.webp', { repeat: false, mip: false, aniso: false })), track(tex(T + 'sun.webp', { repeat: false, mip: false, aniso: false })), track(tex(T + 'macro.jpg', { max: 512 })),
      track(tex(T + 'decals.webp', { srgb: true, repeat: false, max: Q.level === 'low' ? 1024 : 2048 })), track(tex(T + 'sky.jpg', { repeat: true, mip: false })), track(tex(T + 'water_n.jpg', { max: 512 })),
      ...names.flatMap(n => [track(tex(T + n + '_c.jpg', { srgb: true, max: mc })), track(tex(T + n + '_n.jpg', { max: mn }))])]);
    const [lm, sunT, macro, decals, sky, water, ...mats] = rest; U.lm.value = lm; U.sun.value = sunT; U.macro.value = macro; U.EM.value = map.EM;
    this.map = map; this.decalTex = decals; this.tex = {}; names.forEach((n, i) => this.tex[n] = [mats[i * 2], mats[i * 2 + 1]]);
    // probes
    const p = map.probe; this.pg = { ...p, d: new Uint8Array(bin, p.o, p.nx * p.ny * p.nz * 18), EM: map.EM };
    // sky
    const dome = new THREE.Mesh(new THREE.SphereGeometry(700, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: { value: sky } },
      vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform sampler2D t; varying vec3 d; void main(){ vec3 n=normalize(d); float el=asin(clamp(n.y,0.,1.)); float u=atan(n.x,n.z)/6.2831853; vec3 q=textureLod(t,vec2(u,1.-sqrt(el/1.5707963)>0.?1.-sqrt(el/1.5707963):0.),0.).rgb; vec3 c=q*q*4.*.80; c=mix(vec3(.62,.74,.90)*1.0,c,smoothstep(-.01,.07,n.y)); gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); dome.renderOrder = -10; dome.frustumCulled = false; this.dome = dome; this.scene.add(dome);
    // static geometry
    const O = { asphalt: { ground: 1, wet: '.60,.65' }, concrete: { ground: 1, wet: '.63,.68' }, setts: { ground: 1 }, brick: { wall: 1 }, brickp: { wall: 1 }, plaster: { wall: 1 }, metal: { wall: 1, metal: .08 }, steel: { metal: .55 }, wood: {}, fabric: {}, roof: { metal: .3 },
      glass: { metal: 0, rough: '1.', p: { roughness: .07 } }, decal: { alpha: 1, rough: '1.', p: { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: .82 } } };
    this.static = new THREE.Group();
    for (const g of map.groups) {
      const G = new THREE.BufferGeometry(), a = (n, T, o, s, norm) => G.setAttribute(n, new THREE.BufferAttribute(new T(bin, o, g.v * s), s, norm));
      a('position', Float32Array, g.p, 3); a('normal', Int8Array, g.n, 4, true); a('uv', Float32Array, g.u, 2); a('lmuv', Uint16Array, g.l, 2, true); a('irr', Uint8Array, g.r, 4, true); a('tint', Uint8Array, g.c, 4, true);
      G.setIndex(new THREE.BufferAttribute(new (g.big ? Uint32Array : Uint16Array)(bin, g.x, g.i), 1)); G.computeBoundingSphere();
      const t = g.m === 'glass' ? [this.tex.concrete[0], this.tex.plaster[1]] : g.m === 'decal' ? [decals, this.tex.concrete[1]] : this.tex[g.m];
      const m = new THREE.Mesh(G, worldMaterial(g.m, t[0], t[1], O[g.m])); if (g.m === 'glass') { m.material.color.set(0x3d4a50); m.material.normalScale.set(.12, .12); }
      m.name = g.m; m.receiveShadow = true; m.castShadow = g.m !== 'decal'; m.material.shadowSide = THREE.DoubleSide; m.matrixAutoUpdate = false; if (g.m === 'decal') m.renderOrder = 2; this.static.add(m);
    }
    this.sunDir = SUN; this.scene.add(this.static);
    this.makeWater(water); this.makeShafts();
    // environment from the scene itself
    if (Q.level !== 'low') {
    const crt = new THREE.WebGLCubeRenderTarget(Q.level === 'low' ? 128 : 256, { type: THREE.HalfFloatType, generateMipmaps: false }), cc = new THREE.CubeCamera(.1, 900, crt); cc.position.set(-3, 6.5, 26.5);
    const tm = this.r.toneMapping, sh = this.r.shadowMap.enabled; this.r.toneMapping = THREE.NoToneMapping; this.r.shadowMap.enabled = false; const w = U.shC.value.w; U.shC.value.set(0, 0, 0, .6); U.shC.value.w = .6; this.sun.castShadow = false; this.r.autoClear = true;
    this.r.setClearColor(0x000000); cc.update(this.r, this.scene); const pm = new THREE.PMREMGenerator(this.r); this.env = pm.fromCubemap(crt.texture).texture; this.scene.environment = this.vm.environment = this.env; crt.dispose(); this.r.autoClear = false;
    this.r.toneMapping = tm; this.r.shadowMap.enabled = sh; this.sun.castShadow = sh; U.shC.value.w = w; this.static.children.forEach(m => m.material.needsUpdate = true); this.water.visible = true;
    }
    this.r.toneMapping = Q.level === 'high' ? THREE.NoToneMapping : THREE.CustomToneMapping; this.r.toneMappingExposure = 1;
  }
  makeWater(nt) {
    const m = new THREE.MeshStandardMaterial({ color: 0x0d2c33, roughness: .11, metalness: 0, normalMap: nt });
    m.onBeforeCompile = s => { s.uniforms.uTime = U.time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying vec3 vW;')
        .replace('#include <normal_fragment_maps>', `vec2 q=vW.xz; float ds=length(vViewPosition); vec2 a=texture2D(normalMap,q*.085+uTime*vec2(.012,.019)).xy+texture2D(normalMap,q.yx*.21-uTime*vec2(.022,.011)).xy+texture2D(normalMap,q*.019+uTime*.004).xy-1.5; a*=.95/(1.+ds*.012);
        normal=normalize((viewMatrix*vec4(normalize(vec3(a.x,1.,a.y)),0.)).xyz);`)
        .replace('#include <lights_fragment_maps>', `irradiance+=vec3(1.6,2.0,2.3);
        #if defined(RE_IndirectSpecular)
        vec3 rw=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix); rw.y=abs(rw.y)+.02; radiance+=mix(vec3(.62,.74,.90),vec3(.30,.47,.80),smoothstep(0.,.7,rw.y))*.95;
        #endif`); };
    const w = this.water = new THREE.Mesh(new THREE.PlaneGeometry(1300, 1300), m); w.rotation.x = -Math.PI / 2; w.position.set(36.1 + 650, -1.6, 0); w.receiveShadow = false; this.scene.add(w);
  }
  makeShafts() { // лучи света из потолочных окон склада
    const P = [], A = []; const d = SUN.clone().multiplyScalar(-7.6 / SUN.y), H = 7.6;
    for (const x of [-31.5, -25, -18.5, -12]) for (const [a, b] of [[5.2, 10.6], [13.4, 18.8]]) for (let i = 0; i < 5; i++) {
      const X = x + .2 + i * .5, q = [[X, H, a], [X, H, b], [X + d.x, 0, b + d.z], [X + d.x, 0, a + d.z]], al = [1, 1, .12, .12];
      for (const k of [0, 1, 2, 0, 2, 3]) { P.push(...q[k]); A.push(al[k], k === 0 || k === 3 ? 0 : 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('a', new THREE.Float32BufferAttribute(A, 2));
    const m = this.shafts = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: U.time, n: U.macro },
      vertexShader: 'attribute vec2 a; varying vec2 v; varying vec3 w; varying float dd; void main(){ v=a; w=position; vec4 q=modelViewMatrix*vec4(position,1.); dd=-q.z; gl_Position=projectionMatrix*q; }',
      fragmentShader: `uniform float t; uniform sampler2D n; varying vec2 v; varying vec3 w; varying float dd; void main(){ if(w.x<-34.6||w.z<3.4) discard; float e=smoothstep(0.,.15,v.y)*smoothstep(1.,.85,v.y); float s=texture2D(n,w.zy*.07+t*.006).r*texture2D(n,w.xz*.11-t*.004).g*3.2; gl_FragColor=vec4(vec3(1.,.87,.68)*.085*v.x*e*s*smoothstep(.3,3.,dd),1.);
      #include <tonemapping_fragment>
      }` })); m.renderOrder = 5; m.material.toneMapped = false; this.scene.add(m);
  }
  probe(p, x, y, z) { // трилинейный отбор освещённости
    const g = this.pg, fx = Math.min(Math.max((x - g.x0) / g.step, 0), g.nx - 1.001), fz = Math.min(Math.max((z - g.z0) / g.step, 0), g.nz - 1.001);
    const yi = y < g.ys[1] ? 0 : 1, fy = Math.min(Math.max((y - g.ys[yi]) / (g.ys[yi + 1] - g.ys[yi]), 0), 1), ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, d = g.d;
    for (let k = 0; k < 6; k++) { const v = p.c[k]; let r = 0, gg = 0, b = 0;
      for (let q = 0; q < 8; q++) { const X = q & 1, Z = q >> 1 & 1, Y = q >> 2, w = (X ? tx : 1 - tx) * (Z ? tz : 1 - tz) * (Y ? fy : 1 - fy), o = (((yi + Y) * g.nz + iz + Z) * g.nx + ix + X) * 18 + k * 3; r += w * d[o]; gg += w * d[o + 1]; b += w * d[o + 2]; }
      const s = g.EM / 65025; v.set(r * r * s, gg * gg * s, b * b * s); }
  }
  initPost() {
    const F = (f, u) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: u, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: f });
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.bl = []; for (let i = 0; i < 5; i++) this.bl.push(new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.pDown = F('uniform sampler2D t; uniform vec2 px; uniform float th; varying vec2 v; void main(){ vec3 c=vec3(0.); for(int i=-1;i<2;i++)for(int j=-1;j<2;j++){ float w=(i==0?2.:1.)*(j==0?2.:1.); c+=min(texture2D(t,v+px*vec2(i,j)*1.3).rgb,vec3(24.))*w; } c/=16.; if(th>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(th,th*2.2,l); } gl_FragColor=vec4(c,1.); }', { t: { value: null }, px: { value: new THREE.Vector2() }, th: { value: 0 } });
    this.pUp = F('uniform sampler2D t; uniform vec2 px; varying vec2 v; void main(){ vec3 c=vec3(0.); for(int i=-1;i<2;i++)for(int j=-1;j<2;j++){ float w=(i==0?2.:1.)*(j==0?2.:1.); c+=texture2D(t,v+px*vec2(i,j)).rgb*w; } gl_FragColor=vec4(c/16.*.72,1.); }', { t: { value: null }, px: { value: new THREE.Vector2() } }); this.pUp.blending = THREE.AdditiveBlending; this.pUp.transparent = true;
    this.pOut = F(`uniform sampler2D t,b; uniform vec2 px; uniform float time,hurt; varying vec2 v; ${TONE.replace(/EXPO/g, EXPO)}
      void main(){ vec3 c=texture2D(t,v).rgb; vec3 n=texture2D(t,v+px*vec2(1,0)).rgb+texture2D(t,v-px*vec2(1,0)).rgb+texture2D(t,v+px*vec2(0,1)).rgb+texture2D(t,v-px*vec2(0,1)).rgb; vec3 bl=texture2D(b,v).rgb;
      c+=bl*.10; c=gradeTone(c); vec3 nn=gradeTone(n*.25+bl*.10); c=clamp(c+(c-nn)*.35,0.,1.); vec2 q=v-.5; c*=1.-dot(q,q)*.42; c=mix(c,c*vec3(1.1,.72,.70),hurt*dot(q,q)*2.);
      float g=fract(sin(dot(gl_FragCoord.xy+fract(time)*61.,vec2(12.9898,78.233)))*43758.5453); c=mix(pow(c,vec3(1./2.4))*1.055-.055,c*12.92,step(c,vec3(.0031308))); c+=(g-.5)*.014; gl_FragColor=vec4(c,1.); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, time: U.time, hurt: { value: 0 } });
    this.fsq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.pOut); this.fsq.frustumCulled = false; this.fscene = new THREE.Scene(); this.fscene.add(this.fsq); this.fcam = new THREE.Camera();
  }
  pass(mat, rt) { this.fsq.material = mat; this.r.setRenderTarget(rt); this.r.render(this.fscene, this.fcam); }
  resize(w, h, dpr) {
    this.w = w; this.h = h; this.dpr = dpr; const p = dpr * this.scale; this.r.setPixelRatio(p); this.r.setSize(w, h, false); this.cam.aspect = this.vmCam.aspect = w / h; this.cam.updateProjectionMatrix(); this.vmCam.updateProjectionMatrix();
    if (this.rt) { const W = Math.floor(w * p), H = Math.floor(h * p); this.rt.setSize(W, H); this.bl.forEach((b, i) => b.setSize(Math.max(2, W >> i + 1), Math.max(2, H >> i + 1))); }
  }
  setFlash(p, power) { this.flash.position.copy(p); this.flash.intensity = power; }
  render(dt) {
    const r = this.r, s = this.sun; U.time.value += dt; r.info.reset(); this.dome.position.copy(this.cam.position); this.flash.intensity *= Math.exp(-dt * 26); this.vmFlash.intensity *= Math.exp(-dt * 34);
    if (s.castShadow) { // привязка тени к игроку с шагом в тексель
      const R = 27, t = 2 * R / 4096 * 32, x = Math.round(this.cam.position.x / t) * t, z = Math.round(this.cam.position.z / t) * t; s.target.position.set(x, 0, z); s.position.set(x, 0, z).addScaledVector(SUN, 62); U.shC.value.set(x, 0, z, 23); }
    const e = this.cam.matrixWorld; this.cam.updateMatrixWorld(); this.vmSun.position.copy(SUN).applyQuaternion(this.cam.getWorldQuaternion(_q).invert()).multiplyScalar(3); this.vmProbeQ = _q;
    if (this.rt) {
      r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, this.cam); if (this.vm.visible) { r.clearDepth(); const a = s.castShadow; r.shadowMap.autoUpdate = false; r.render(this.vm, this.vmCam); r.shadowMap.autoUpdate = true; }
      let src = this.rt; for (let i = 0; i < 5; i++) { this.pDown.uniforms.t.value = src.texture; this.pDown.uniforms.px.value.set(1 / src.width, 1 / src.height); this.pDown.uniforms.th.value = i ? 0 : 2.4; this.pass(this.pDown, this.bl[i]); src = this.bl[i]; }
      for (let i = 4; i > 0; i--) { this.pUp.uniforms.t.value = this.bl[i].texture; this.pUp.uniforms.px.value.set(1 / this.bl[i].width, 1 / this.bl[i].height); this.pass(this.pUp, this.bl[i - 1]); }
      this.pOut.uniforms.t.value = this.rt.texture; this.pOut.uniforms.b.value = this.bl[0].texture; this.pOut.uniforms.px.value.set(1 / this.rt.width, 1 / this.rt.height); this.pass(this.pOut, null);
    } else { r.setRenderTarget(null); r.clear(); r.render(this.scene, this.cam); if (this.vm.visible) { r.clearDepth(); r.render(this.vm, this.vmCam); } }
  }
}
const _q = new THREE.Quaternion();
