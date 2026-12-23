// Turns a plant description into a 3D model, in the browser, without any server.
// describe text -> parseprompt() -> spec -> buildPlant() -> THREE.Group (1 unit = 1 metre)
import * as T from '../vendor/three.js';

const COLORS = [
  [/보라|자주|purple|violet/i, '#8a5cc7'], [/분홍|핑크|벚꽃|pink/i, '#ec9ab4'],
  [/빨강|빨간|붉은|crimson|red/i, '#b8343c'], [/주황|오렌지|orange/i, '#e88a3c'],
  [/노랑|노란|yellow/i, '#eccb45'], [/딥틸|청록|teal/i, '#1f8b8a'],
  [/파랑|파란|푸른|하늘|blue/i, '#4d8fd6'], [/은빛|은색|silver/i, '#b9c4c4'],
  [/하얀|흰|white/i, '#f3f1e6'], [/검은|검정|black/i, '#33363a'],
  [/라임|연두|lime/i, '#a6d43b'], [/초록|녹색|이끼|green|moss/i, '#4f8f3a'],
];
const LEAVES = [
  [/고사리|fern/i, 'fern'], [/용|뾰족|가시|선인장|다육|spik|succulent|dragon/i, 'spike'],
  [/하트|몬스테라|몬스텔라|monstera|heart/i, 'heart'], [/긴 잎|난초|풀|sword|grass/i, 'sword'],
  [/동글|둥근 잎|구슬|round lea/i, 'round'],
];
export const DEFAULT_SPEC = { leaf: 'heart', color: '#7cb342', tip: '', stem: '#7a9a3f', pot: '#c2a27c', flower: null, glow: 0, size: 1, count: 6, seed: 7 };

const hash = s => { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// Colour words are matched to the noun that follows them ("보라색 잎", "흰 꽃", "파란 화분").
function colorNear(text, noun) {
  let best = '';
  for (const part of text.split(/[,.\n]|하고|이고|그리고| and | with /)) {
    if (!noun.test(part)) continue;
    for (const [re, c] of COLORS) if (re.test(part)) { best = c; break; }
    if (best) break;
  }
  return best;
}

export function parsePrompt(text, name = '') {
  const seed = hash(text + '|' + name), r = rng(seed), s = { ...DEFAULT_SPEC, seed };
  const found = [];
  const flower = colorNear(text, /꽃|flower|petal|bloom/i), pot = colorNear(text, /화분|(?<!in a round matte )pot\b/i);
  const rest = text.split(/[,.\n]/).filter(p => !/화분|pot\b/i.test(p) && !(/꽃|flower|petal/i.test(p) && !/잎|leaf|leaves/i.test(p))).join(',');
  let leaf = colorNear(rest, /잎|leaf|leaves|식물|plant/i);
  if (!leaf) for (const [re, c] of COLORS) if (re.test(rest)) { leaf = c; break; }
  if (leaf) { s.color = leaf; found.push('잎 색'); }
  else s.color = ['#7cb342', '#5d9a3c', '#8fbf4d', '#3f8f5f'][Math.floor(r() * 4)];
  if (pot) { s.pot = pot; found.push('화분 색'); }
  let shape = false;
  for (const [re, l] of LEAVES) if (re.test(text)) { s.leaf = l; shape = true; found.push('잎 모양'); break; }
  if (!shape) s.leaf = ['heart', 'sword', 'round', 'fern'][Math.floor(r() * 4)];
  if (/꽃|flower|bloom|blossom|petal/i.test(text)) {
    s.flower = { type: /별|star/i.test(text) ? 'star' : /백합|스파티|lily|달빛|moon/i.test(text) ? 'lily' : 'blossom', color: flower || '#fff6ec' };
    found.push('꽃');
  }
  if (/금빛|금색|황금|gold/i.test(text)) { s.tip = '#e2b13c'; found.push('금빛'); }
  if (/은빛 (끝|잎)|silver-tip/i.test(text)) s.tip = '#dfe6e6';
  if (/야광|빛나|glow|lumin/i.test(text)) { s.glow = 1; found.push('빛'); }
  else if (/달빛|신비|moon|aura|아우라/i.test(text)) { s.glow = .55; found.push('은은한 빛'); }
  if (/달빛|moon/i.test(text) && !leaf) s.color = '#a9c4b4';
  if (/거대|커다란|큰|huge|giant|big/i.test(text)) { s.size = 1.55; s.count = 9; found.push('크기'); }
  if (/작은|아기|귀여운|미니|cute|tiny|small|baby/i.test(text)) { s.size = .72; s.count = 4; found.push('크기'); }
  if (/풍성|무성|lush/i.test(text)) { s.count += 5; found.push('잎 수'); }
  s.found = [...new Set(found)];
  return s;
}

// --- geometry -------------------------------------------------------------
const WIDTH = {
  heart: t => t < .16 ? .74 + t * 2.0 : 1.06 * Math.pow(Math.max(0, 1 - (t - .16) / .84), .72),
  round: t => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) * .95,
  sword: t => .30 * Math.pow(Math.sin(Math.PI * Math.min(1, t * .9 + .08)), .8) * (1 - t * .25),
  spike: t => .27 * (1 - t) * (t < .15 ? .6 + t * 2.7 : 1),
  petal: t => .62 * Math.pow(Math.sin(Math.PI * Math.min(1, t * .86 + .1)), .9),
};
function leafGeometry(kind, len, droop, tipColor, base) {
  const nu = 16, nv = 8, pos = [], col = [], idx = [], w = WIDTH[kind];
  const c1 = new T.Color(base), c0 = c1.clone().multiplyScalar(.72), c2 = tipColor ? new T.Color(tipColor) : c1.clone().lerp(new T.Color('#fff'), .16), c = new T.Color();
  for (let i = 0; i <= nu; i++) {
    const t = i / nu, half = w(t) * len * .5;
    for (let j = 0; j <= nv; j++) {
      const v = j / nv * 2 - 1, notch = kind === 'heart' ? -.13 * Math.max(0, 1 - t / .12) * Math.sin(Math.abs(v) * Math.PI) : 0;
      pos.push(v * half, -droop * t * t * len + Math.abs(v) * half * .28 - (kind === 'spike' ? 0 : .02 * len * (1 - Math.abs(v))), (t + notch) * len);
      if (tipColor && (Math.abs(v) > .74 || t > .86)) c.copy(c2); else c.copy(c0).lerp(t > .5 ? c2 : c1, .35 + .65 * Math.abs(v) * .6 + t * .25);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
const clay = o => new T.MeshPhysicalMaterial({ roughness: .5, clearcoat: .35, clearcoatRoughness: .45, side: T.DoubleSide, ...o });

function addLeaf(group, mat, kind, at, yaw, pitch, len, droop, spec) {
  const m = new T.Mesh(leafGeometry(kind, len, droop, spec.tip, spec.color), mat);
  m.position.copy(at); m.rotation.order = 'YXZ'; m.rotation.set(-pitch, yaw, 0); m.castShadow = true; group.add(m); return m;
}
function addStem(group, mat, a, b, bow, r) {
  const mid = a.clone().lerp(b, .55); mid.y += bow; mid.x = a.x + (b.x - a.x) * .3; mid.z = a.z + (b.z - a.z) * .3;
  const m = new T.Mesh(new T.TubeGeometry(new T.QuadraticBezierCurve3(a, mid, b), 14, r, 7), mat); m.castShadow = true; group.add(m);
}
function addFlower(group, f, at, size, yaw, glow) {
  const g = new T.Group(), c = new T.Color(f.color), mat = clay({ vertexColors: true, emissive: c, emissiveIntensity: .08 + glow * .5 });
  const n = f.type === 'lily' ? 1 : 5, kind = 'petal';
  for (let i = 0; i < n; i++) {
    const geo = leafGeometry(kind, size, f.type === 'star' ? .05 : -.25, '', f.color), m = new T.Mesh(geo, mat);
    m.rotation.order = 'YXZ'; m.rotation.set(f.type === 'lily' ? -1.15 : -.45, i / n * Math.PI * 2, 0); if (f.type === 'lily') m.scale.set(1.35, 1, 1); g.add(m);
  }
  const core = new T.Mesh(new T.SphereGeometry(size * .13, 12, 10), clay({ color: '#f0c84a', emissive: '#f0c84a', emissiveIntensity: .1 }));
  if (f.type === 'lily') { core.scale.set(.8, 4.2, .8); core.position.set(0, size * .48, size * .16); } else core.position.y = size * .1;
  g.add(core); g.position.copy(at); g.rotation.y = yaw; if (f.type !== 'lily') g.rotation.x = .5; group.add(g);
}

export function buildPlant(spec, level = 3) {
  const s = { ...DEFAULT_SPEC, ...spec }, r = rng(s.seed), root = new T.Group();
  const grow = .62 + Math.min(level, 5) * .1, size = s.size * grow;
  // pot
  const p = [[0, 0], [.052, 0], [.062, .004], [.078, .03], [.084, .06], [.081, .09], [.074, .108], [.071, .112], [.066, .109], [.065, .098]].map(([x, y]) => new T.Vector2(x, y));
  const curve = []; for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]; for (let k = 0; k < 5; k++) { const t = k / 5, h = (w, x, y, z) => .5 * (2 * x + (y - w) * t + (2 * w - 5 * x + 4 * y - z) * t * t + (3 * x - w - 3 * y + z) * t ** 3); curve.push(new T.Vector2(Math.max(0, h(a.x, b.x, c.x, d.x)), Math.max(0, h(a.y, b.y, c.y, d.y)))); } } curve.push(new T.Vector2(.065, .098), new T.Vector2(0, .098));
  const pot = new T.Mesh(new T.LatheGeometry(curve, 56), clay({ color: s.pot, roughness: .72, clearcoat: .12 })); pot.castShadow = pot.receiveShadow = true; root.add(pot);
  const soil = new T.Mesh(new T.CircleGeometry(.0655, 32), new T.MeshStandardMaterial({ color: '#3a2c22', roughness: 1 })); soil.rotation.x = -Math.PI / 2; soil.position.y = .1; soil.receiveShadow = true; root.add(soil);
  const crumb = new T.SphereGeometry(.0045, 6, 5), cm = new T.MeshStandardMaterial({ color: '#2b2019', roughness: 1 });
  for (let i = 0; i < 46; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * .06, m = new T.Mesh(crumb, cm); m.position.set(Math.cos(a) * d, .1, Math.sin(a) * d); m.scale.setScalar(.5 + r()); root.add(m); }
  const glow = new T.Color(s.tip || s.color).lerp(new T.Color('#ffffff'), .25);
  const leafM = clay({ vertexColors: true, emissive: glow, emissiveIntensity: s.glow * .32 }), stemM = clay({ color: s.stem });
  const n = Math.max(2, Math.round(s.count * (.55 + Math.min(level, 5) * .13))), base = new T.Vector3(0, .1, 0), tops = [];
  for (let i = 0; i < n; i++) {
    const yaw = i * 2.39996 + r() * .5, k = (i + .5) / n, dir = new T.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const a = base.clone().addScaledVector(dir, .012 + r() * .018);
    if (s.leaf === 'heart' || s.leaf === 'round') {
      const h = (.07 + (1 - k) * .13 + r() * .02) * size, out = (.035 + k * .075) * size, b = new T.Vector3(dir.x * out, .1 + h, dir.z * out);
      addStem(root, stemM, a, b, .02 * size, .0032 * Math.sqrt(size));
      addLeaf(root, leafM, s.leaf, b.clone().addScaledVector(dir, -.004), yaw, .35 - k * .35 + r() * .15, (.085 + r() * .025) * size, .28, s); tops.push(b);
    } else if (s.leaf === 'sword') {
      addLeaf(root, leafM, 'sword', a, yaw, 1.28 - k * .75, (.2 + r() * .07) * size, .32 + k * .35, s); tops.push(new T.Vector3(dir.x * .04, .1 + .2 * size, dir.z * .04));
    } else if (s.leaf === 'spike') {
      const len = (.09 + (1 - k) * .07) * size;
      for (let q = 0; q < 2; q++) addLeaf(root, leafM, 'spike', base.clone().addScaledVector(dir, .006), yaw + q * 1.2, 1.35 - k * 1.05 - q * .12, len, -.12, s);
      tops.push(new T.Vector3(dir.x * .02, .1 + .14 * size, dir.z * .02));
    } else { // fern frond: a curved stem with paired leaflets
      const L = (.17 + r() * .05) * size, tilt = 1.2 - k * .65, side = new T.Vector3(dir.z, 0, -dir.x);
      const P = t => a.clone().addScaledVector(dir, Math.cos(tilt) * L * t + .05 * t * t * size).add(new T.Vector3(0, Math.sin(tilt) * L * t - .055 * t * t * size, 0));
      addStem(root, stemM, a, P(1), .02 * size, .0017);
      for (let q = 2; q <= 9; q++) { const t = q / 9.5, at = P(t), len = .045 * size * Math.sin(Math.PI * (t * .82 + .12)); for (const d of [1, -1]) addLeaf(root, leafM, 'petal', at, yaw + d * 1.25, .25, len, .2, s); }
      tops.push(P(.95));
    }
  }
  if (s.flower && level >= 2) {
    const m = Math.min(5, 1 + Math.floor(level / 2) + (s.count > 7 ? 1 : 0));
    for (let i = 0; i < m; i++) {
      const yaw = i * 2.1 + 1 + r() * .4, d = (.018 + i * .013) * size, b = new T.Vector3(Math.sin(yaw) * d, .1 + (.24 - i * .022) * size, Math.cos(yaw) * d);
      addStem(root, stemM, base.clone(), b, .01, .0028); addFlower(root, s.flower, b, (s.flower.type === 'lily' ? .06 : .034) * size, yaw, s.glow);
    }
  }
  if (s.glow) {
    const pts = []; for (let i = 0; i < 34; i++) { const a = r() * 6.283, d = .03 + r() * .1 * size; pts.push(Math.cos(a) * d, .12 + r() * .24 * size, Math.sin(a) * d); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pts, 3));
    const sp = new T.Points(g, new T.PointsMaterial({ color: glow, size: .0055, transparent: true, opacity: .55 + s.glow * .35, depthWrite: false })); sp.name = 'sparkle'; root.add(sp);
  }
  root.userData.height = new T.Box3().setFromObject(root).max.y;
  return root;
}
export function dispose(o) { o.traverse(m => { m.geometry?.dispose(); m.material?.dispose?.(); }); }

export function lights(scene, strength = 1) {
  scene.add(new T.HemisphereLight('#ffffff', '#cfc4ae', 1.7 * strength));
  const k = new T.DirectionalLight('#fff6e6', 2.3 * strength); k.position.set(.6, 1.2, .8); k.castShadow = true;
  Object.assign(k.shadow.camera, { left: -.5, right: .5, top: .6, bottom: -.3, near: .1, far: 4 }); k.shadow.mapSize.set(1024, 1024); k.shadow.radius = 5; k.shadow.bias = -.0006; k.shadow.normalBias = .004; scene.add(k);
  const f = new T.DirectionalLight('#dfeaff', .7 * strength); f.position.set(-1, .5, -.4); scene.add(f);
}
export function makeRenderer(canvas, opt = {}) {
  const r = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true, ...opt });
  r.outputColorSpace = T.SRGBColorSpace; r.shadowMap.enabled = true; r.setClearColor(0, 0); return r;
}
function frame(cam, plant, pitch = .16) {
  const box = new T.Box3().setFromObject(plant), c = box.getCenter(new T.Vector3()), s = box.getSize(new T.Vector3());
  const half = Math.max(s.y, Math.hypot(s.x, s.z) / cam.aspect) * .56, d = half / Math.tan(cam.fov * Math.PI / 360);
  cam.position.set(0, c.y + Math.sin(pitch) * d, Math.cos(pitch) * d); cam.lookAt(0, c.y, 0);
}
let shot; // one shared offscreen renderer for thumbnails
export function snapshot(spec, level = 3, size = 560) {
  shot ||= makeRenderer(document.createElement('canvas')); shot.setPixelRatio(1); shot.setSize(size, size, false);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, .05, 10), p = buildPlant(spec, level);
  lights(scene); p.rotation.y = .5; scene.add(p); frame(cam, p); shot.render(scene, cam);
  const src = shot.domElement, out = document.createElement('canvas'), x = src.getContext('webgl2');
  const buf = new Uint8Array(size * size * 4); x.readPixels(0, 0, size, size, x.RGBA, x.UNSIGNED_BYTE, buf);
  let a = size, b = size, c = 0, d = 0; for (let i = 3, n = 0; i < buf.length; i += 4, n++) if (buf[i] > 12) { const px = n % size, py = size - 1 - (n / size | 0); a = Math.min(a, px); c = Math.max(c, px); b = Math.min(b, py); d = Math.max(d, py); }
  dispose(p); if (c <= a) return src.toDataURL();
  out.width = c - a + 3; out.height = d - b + 3; out.getContext('2d').drawImage(src, a - 1, b - 1, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL('image/webp', .9);
}

export class Viewer {
  constructor(canvas) {
    this.c = canvas; this.r = makeRenderer(canvas); this.r.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(28, 1, .05, 10); lights(this.scene);
    const g = new T.Mesh(new T.CircleGeometry(.6, 40), new T.ShadowMaterial({ opacity: .16 })); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; this.scene.add(g);
    this.yaw = .5; this.pitch = .16; this.idle = 0;
    let last = null;
    canvas.addEventListener('pointerdown', e => { last = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (!last) return; this.yaw += (e.clientX - last[0]) * .011; this.pitch = Math.max(-.05, Math.min(1.1, this.pitch + (e.clientY - last[1]) * .006)); last = [e.clientX, e.clientY]; this.idle = 90; });
    const up = () => last = null; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  }
  show(spec, level) { if (this.p) { this.scene.remove(this.p); dispose(this.p); } this.p = buildPlant(spec, level); this.scene.add(this.p); this.start(); }
  start() {
    cancelAnimationFrame(this.raf);
    const tick = t => {
      if (!this.c.isConnected || !this.c.clientWidth) return; // stops by itself when the screen closes
      const w = this.c.clientWidth, h = this.c.clientHeight; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
      if (this.idle > 0) this.idle--; else this.yaw += .004;
      this.p.rotation.y = this.yaw; const sp = this.p.getObjectByName('sparkle'); if (sp) sp.position.y = Math.sin(t / 900) * .008;
      frame(this.cam, this.p, this.pitch); this.r.render(this.scene, this.cam); this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
  destroy() { cancelAnimationFrame(this.raf); if (this.p) dispose(this.p); this.r.dispose(); }
}
