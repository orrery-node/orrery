// The planet machine of /dark: an orrery in brass and stone, one planet for each computer that answers, drawn live in the browser.
// A picture of it is the mean of many, each with its own point on the lamp, on the lens and in the shutter. While something
// moves, a frame gets as many of them as this device has time for; once nothing does, they add up until the picture is as
// good as a photograph, and then drawing stops. Nobody's battery pays for a machine that stands still.
// It is started by DarkRoom.tsx after the page has been painted. The films use the same machine (media/x/film/machine).
import * as THREE from 'three';
import { makeRoom, nearest } from '@/lib/darkroom';

export const ARMS = [
  { r: 0.66, size: 0.105, kind: 'copper', bump: 1.2, coat: 0 },
  { r: 0.98, size: 0.17, kind: 'moon', bump: 5, coat: 0 },
  { r: 1.34, size: 0.215, kind: 'bands', bump: 1.2, coat: 0.5 },
  { r: 1.74, size: 0.15, kind: 'jade', bump: 1.2, coat: 1 },
  { r: 2.12, size: 0.25, kind: 'lapis', bump: 0.6, coat: 1 },
] as const;
/** The arm of the largest planet hangs lowest, so that it stays under it. */
const HEIGHTS = [4, 2, 1, 3, 0].map((k) => 0.53 + k * 0.062);
const TOP = 1.02, TAU = Math.PI * 2, GREEN = '#3ddc97';
const WHEELS: [r: number, teeth: number, y: number][] = [[0.84, 112, 0.2], [0.68, 90, 0.265], [0.52, 70, 0.33], [0.4, 54, 0.395], [0.3, 40, 0.46]];
const POSTS: [wheel: number, angle: number][] = [[0, 0.7], [1, 2.85], [2, 4.9]];
/** As many pictures as go into one that stands still. */
const ENOUGH = 72;

export type Phase = 'idle' | 'asking' | 'inside' | 'answered';
type V3 = [number, number, number];
type Wish = { eye: V3; look: V3; fov: number; lens: number; at: [number, number] };
export type Machine = {
  /** What is going on with the question, and on which arm the computer that has it sits. */
  go(phase: Phase, arm?: number): void;
  /** Somebody presses the switch: a workshop in daylight, or only the lamp on the pillar. */
  light(day: boolean): void;
  /** One letter typed: the clockwork goes on by a tooth. */
  tick(): void;
  /** Turned by hand, in radians. */
  turn(by: number): void;
  resize(): void;
  /** Called with the place of each planet on the canvas whenever a frame was drawn. */
  onFrame(f: (spots: { x: number; y: number; r: number; shown: boolean }[]) => void): void;
  stop(): void;
};

const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
/** The numbers of one picture: shutter, lens, edge of the pixel, lamp, sky. The first is the middle of everything. */
const DICE = Array.from({ length: ENOUGH }, (_, i) => (i === 0 ? [0.5, 0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5] : [2, 3, 5, 7, 11, 13, 17, 19].map((b) => halton(i + 1, b))));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const at = (a: number, r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];

function gear(R: number, teeth: number, spokes = 5) {
  const s = new THREE.Shape(), d = Math.min(0.034, (TAU * R) / teeth * 0.3), pitch = TAU / teeth;
  const edge: [number, number][] = [[-0.5, R - d], [-0.3, R - d], [-0.215, R], [-0.105, R + d * 0.92], [0.105, R + d * 0.92], [0.215, R], [0.3, R - d]];
  for (let i = 0; i < teeth; i++) for (const [f, q] of edge) { const t = (i + f) * pitch, x = Math.cos(t) * q, y = Math.sin(t) * q; if (!i && f === -0.5) s.moveTo(x, y); else s.lineTo(x, y); }
  s.closePath();
  const inner = 0.17, outer = R - 0.115;
  if (outer - inner > 0.1) for (let k = 0; k < spokes; k++) {
    const g = TAU / spokes, a0 = k * g + 0.099 / outer, a1 = (k + 1) * g - 0.099 / outer, b0 = k * g + 0.045 / inner, b1 = (k + 1) * g - 0.045 / inner, h = new THREE.Path();
    h.absarc(0, 0, outer, a0, a1, false); h.absarc(0, 0, inner, Math.max(b0, b1), Math.min(b0, b1), true); h.closePath(); s.holes.push(h);
  }
  return new THREE.ExtrudeGeometry(s, { depth: 0.026, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1, curveSegments: 24 }).rotateX(-Math.PI / 2);
}
const lathe = (points: [number, number][], seg = 96) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), seg);

/** The fine rings a lathe leaves. */
function turned() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d')!; let seed = 5;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  x.fillStyle = '#808080'; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 700; i++) { const v = 128 + (rand() - 0.5) * 70; x.strokeStyle = `rgba(${v},${v},${v},.5)`; x.lineWidth = 0.5 + rand() * 0.8; x.beginPath(); x.arc(256, 256, rand() * 362, 0, TAU); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

/** Puts the machine on a canvas. Throws where a browser can't draw it, and the page keeps its photograph. */
export async function planetMachine(canvas: HTMLCanvasElement, calm: boolean): Promise<Machine> {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  if (!gl.extensions.has('EXT_color_buffer_float') && !gl.extensions.has('EXT_color_buffer_half_float')) { gl.dispose(); throw new Error('no float pictures'); }
  gl.setPixelRatio(1); gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap;
  const loader = new THREE.TextureLoader(), load = async (name: string, color: boolean, flip = false) => {
    const t = await loader.loadAsync(`/machine/${name}.webp`); t.flipY = flip; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8; if (color) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
  };
  const [dialInk, dialCut, ...skins] = await Promise.all([load('dial', true, true), load('dial-s', false, true), ...ARMS.flatMap((a) => [load(a.kind, true), load(`${a.kind}-s`, false)])]);

  const scene = new THREE.Scene(), fog = new THREE.Fog('#050506', 6.5, 13), DARK = new THREE.Color('#050506'), BRIGHT = new THREE.Color('#e6dfd2').multiplyScalar(1.55); scene.fog = fog;
  // The studio the metal sees: two long soft lamps and a low strip, in a dark room or in a bright one under a pale ceiling.
  const pm = new THREE.PMREMGenerator(gl), studio = (day: boolean) => {
    const room = new THREE.Scene(); room.background = day ? new THREE.Color('#8f8a80') : DARK;
    const lamp = (w: number, h: number, p: V3, power: number, tint: string) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(power), side: THREE.DoubleSide })); m.position.set(...p); m.lookAt(0, 0.4, 0); room.add(m); };
    lamp(5, 2.4, [-4.5, 5.2, 3.4], day ? 9 : 10, '#fffaf2'); lamp(1.1, 6, [6, 2.6, 1.2], day ? 7 : 8, '#eaf1ff'); lamp(7, 0.7, [0, 1.4, -6.5], day ? 6 : 9, '#ffffff'); lamp(0.6, 4, [-6.5, 1.8, -2.2], 5, '#ffe2bd'); if (day) lamp(14, 14, [0, 9, 0], 1.6, '#ffffff');
    const t = pm.fromScene(room, 0.012, 0.1, 40).texture; room.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); return t;
  }, night = studio(false), noon = studio(true); pm.dispose();

  const rings = turned(), metal = (color: string, roughness: number, extra: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness, envMapIntensity: 1.15, ...extra });
  const brass = metal('#dcbc86', 0.23, { bumpMap: rings, bumpScale: 0.25 }), soft = metal('#d2b07a', 0.34), steel = metal('#c9ccd2', 0.2), iron = metal('#3b3c42', 0.38);
  const lacquer = new THREE.MeshPhysicalMaterial({ color: '#0d0d10', roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.09 });
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D = scene, y = 0) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = m.receiveShadow = true; parent.add(m); return m; };
  const bench = new THREE.MeshPhysicalMaterial({ color: '#09090b', roughness: 0.5, envMapIntensity: 0.16 }), well = new THREE.MeshStandardMaterial({ color: '#0b0b0d', roughness: 0.82, envMapIntensity: 0.35 });
  put(new THREE.CircleGeometry(40, 64).rotateX(-Math.PI / 2), bench).castShadow = false;
  put(lathe([[0, 0], [1.62, 0], [1.66, 0.03], [1.66, 0.1], [1.6, 0.135], [1.52, 0.14], [1.52, 0.165], [1.02, 0.165]]), lacquer);
  put(new THREE.CircleGeometry(1.03, 96).rotateX(-Math.PI / 2), well, scene, 0.166);
  put(lathe([[1.6, 0.128], [1.655, 0.112], [1.682, 0.085], [1.682, 0.055], [1.655, 0.03]]), brass);
  const dial = new THREE.RingGeometry(1.04, 1.47, 192, 1), uv = dial.attributes.uv!, pos = dial.attributes.position!;
  for (let i = 0; i < uv.count; i++) { const a = Math.atan2(pos.getY(i), pos.getX(i)); uv.setXY(i, (a / TAU + 1) % 1, 1 - (Math.hypot(pos.getX(i), pos.getY(i)) - 1.04) / 0.43); }
  for (let row = 0; row <= 1; row++) uv.setX(row * 193 + 192, 1);
  put(dial.rotateX(-Math.PI / 2), metal('#ffffff', 0.34, { map: dialInk, bumpMap: dialCut, bumpScale: 1.4 }), scene, 0.172);
  put(lathe([[1.47, 0.164], [1.475, 0.186], [1.5, 0.19], [1.515, 0.166]]), brass); put(lathe([[1, 0.166], [1.01, 0.19], [1.035, 0.186], [1.04, 0.164]]), brass);

  const wheels = WHEELS.map(([r, n, y]) => put(gear(r, n), soft, scene, y));
  const posts = POSTS.map(([w, a]) => {
    const [R, N, y] = WHEELS[w]!, n = 22, r = (R / N) * n, g = new THREE.Group(); g.position.set(...at(a, R + r + 0.004, 0)); scene.add(g);
    put(new THREE.CylinderGeometry(0.018, 0.018, y - 0.06, 20), steel, g, (y - 0.06) / 2 + 0.14); put(new THREE.SphereGeometry(0.026, 20, 14), brass, g, y + 0.085);
    return { ratio: N / n, n, a, w, mesh: put(gear(r, n, 3), brass, g, y) };
  });

  // The pillar and the lamp on it: that is whoever asks.
  put(lathe([[0.15, 0.16], [0.15, 0.2], [0.1, 0.22], [0.075, 0.26], [0.075, 0.86], [0.1, 0.875], [0.1, 0.89], [0.045, 0.9], [0.045, 0.93]], 64), brass);
  const opal = new THREE.MeshPhysicalMaterial({ color: '#fff6e8', roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.12, emissive: '#ffe3b8' });
  put(new THREE.SphereGeometry(0.19, 64, 48), opal, scene, 1.09).castShadow = false; put(lathe([[0.05, 0.925], [0.085, 0.93], [0.1, 0.945], [0.092, 0.956], [0.05, 0.95]], 64), brass);
  const glow = new THREE.PointLight('#ffd9a0', 2.6, 6, 1.9); glow.position.set(0, 1.09, 0); scene.add(glow);

  const arms = ARMS.map((a, i) => {
    const g = new THREE.Group(), h = HEIGHTS[i]!, rod = i % 2 ? steel : brass; scene.add(g);
    put(lathe([[0.076, h - 0.022], [0.115, h - 0.022], [0.122, h - 0.012], [0.122, h + 0.012], [0.115, h + 0.022], [0.076, h + 0.022]], 64), rod, g);
    const path = new THREE.CatmullRomCurve3(([[0.1, h], [a.r * 0.5, h], [a.r * 0.82, h + 0.012], [a.r * 0.96, h + 0.1], [a.r, TOP - a.size - 0.1], [a.r, TOP - a.size + 0.01]] as const).map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
    put(new THREE.TubeGeometry(path, 110, 0.0165, 14), rod, g); put(new THREE.CylinderGeometry(0.0165, 0.0165, 0.34, 14).rotateZ(Math.PI / 2).translate(-0.26, h, 0), rod, g);
    put(new THREE.SphereGeometry(0.045, 28, 20).translate(-0.44, h, 0), i % 2 ? iron : soft, g); put(lathe([[0.016, 0], [0.04, 0.004], [0.052, 0.018], [0.046, 0.03], [0.016, 0.03]], 32).translate(a.r, TOP - a.size - 0.012, 0), brass, g);
    const skin = skins[i * 2]!, sheet = skins[i * 2 + 1]!;
    const mat = new THREE.MeshPhysicalMaterial({ map: skin, bumpMap: sheet, roughnessMap: sheet, metalnessMap: sheet, roughness: 1, metalness: 1, bumpScale: a.bump, clearcoat: a.coat, clearcoatRoughness: 0.08, envMapIntensity: a.kind === 'jade' ? 1.1 : 0.9, emissive: GREEN, emissiveIntensity: 0 });
    const ball = put(new THREE.SphereGeometry(a.size, 96, 64), mat, g); ball.position.set(a.r, TOP, 0); ball.rotation.z = 0.2 + i * 0.07;
    return { g, path, ball, mat };
  });
  // The bead: a question, shut.
  const bead = put(new THREE.SphereGeometry(0.053, 40, 28), new THREE.MeshPhysicalMaterial({ color: '#2fd08c', roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.04, emissive: '#1fbf7a', emissiveIntensity: 0.55 })), beadLight = new THREE.PointLight(GREEN, 0, 1.6, 1.8); bead.add(beadLight);

  const shade = (l: THREE.DirectionalLight, size: number, r: number) => { l.castShadow = true; l.shadow.mapSize.set(size, size); const c = l.shadow.camera; c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = 22; l.shadow.bias = -0.0005; l.shadow.normalBias = 0.008; l.target.position.set(0, 0.5, 0); scene.add(l, l.target); return l; };
  const key = shade(new THREE.DirectionalLight('#fff8ee', 1.43), 2048, 2.9), sky = shade(new THREE.DirectionalLight('#e6ecff', 0.34), 1024, 3.2);

  // --- the picture
  let W = 2, H = 2, scale = 1;
  const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 60), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), sheetOf = new THREE.Scene(); sheetOf.add(quad);
  const target = (samples = 0) => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples }), one = target(4), sum = target(), down = [4, 8, 16].map((k) => ({ k, a: target(), b: target() }));
  const V = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', plain = { vertexShader: V, depthTest: false, depthWrite: false } as const;
  const add = new THREE.ShaderMaterial({ ...plain, uniforms: { t: { value: one.texture }, w: { value: 1 } }, transparent: true, fragmentShader: 'uniform sampler2D t;uniform float w;varying vec2 v;void main(){gl_FragColor=vec4(min(texture2D(t,v).rgb,vec3(14.)),w);}' });
  const blur = new THREE.ShaderMaterial({ ...plain, uniforms: { t: { value: null as THREE.Texture | null }, d: { value: new THREE.Vector2() }, cut: { value: 0 } }, fragmentShader: 'uniform sampler2D t;uniform vec2 d;uniform float cut;varying vec2 v;void main(){vec3 s=vec3(0.);float w=0.;for(int i=-6;i<=6;i++){float g=exp(-float(i*i)/18.);s+=max(texture2D(t,v+d*float(i)).rgb-cut,0.)*g;w+=g;}gl_FragColor=vec4(s/w,1.);}' });
  const film = new THREE.ShaderMaterial({ ...plain, uniforms: { t: { value: sum.texture }, a: { value: down[0]!.a.texture }, b: { value: down[1]!.a.texture }, c: { value: down[2]!.a.texture }, day: { value: 1 } }, fragmentShader: `uniform sampler2D t,a,b,c;uniform float day;varying vec2 v;
    float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    vec3 f(vec3 x){x*=.62;return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
    void main(){vec3 s=texture2D(t,v).rgb+(texture2D(a,v).rgb*.05+texture2D(b,v).rgb*.045+texture2D(c,v).rgb*.04)*(1.-day*.6);s=pow(f(s*1.06),vec3(1./2.2));vec2 q=v-.5;s*=1.-dot(q,q)*mix(.42,.16,day);s+=(h(gl_FragCoord.xy)-.5)*.009;gl_FragColor=vec4(s,1.);}` });
  const pass = (mat: THREE.Material, to: THREE.WebGLRenderTarget | null) => { quad.material = mat; gl.setRenderTarget(to); gl.render(sheetOf, flat); };

  // --- what the machine is doing. Everything that moves is one list of numbers, so that a frame can lie between two of them.
  // 0-4 arms, 5 wheels, 6 spin, 7-9 eye, 10-12 look, 13 fov, 14 lens, 15-16 place on the picture, 17-19 bead, 20 its size, 21 its glow, 22-26 planets lit, 27 lamp
  const now = new Float64Array(28), was = new Float64Array(28), q = new Float64Array(28);
  const IDLE = [0.52, 4.15, 2.2, 5.34, 0.92];
  let day = true, phase: Phase = 'idle', arm = 4, since = 0, roll = 0, hand = 0, teeth = 0, teethNow = 0, goal = [...IDLE], flash = 0, clock = 0;
  const wide = () => W / H > 1.05;
  const wish = (): Wish => {
    if (phase === 'asking' || phase === 'inside') { const [x, , z] = at(goal[arm]!, mix(0.5, 1, ease(roll)) * ARMS[arm]!.r, 0), far = wide() ? 2.9 : 3.3; return { eye: [x - 0.35, 1.16, z + far], look: [x, 0.84, z], fov: 34, lens: 0.02, at: wide() ? [0.42, -0.02] : [0, 0.02] }; }
    if (phase === 'answered') { const [x, , z] = at(goal[arm]!, ARMS[arm]!.r, 0), far = ARMS[arm]!.size * (wide() ? 6.1 : 8); return { eye: [x - 0.3 * far, TOP + 0.12 * far, z + far], look: [x, TOP - ARMS[arm]!.size * 0.1, z], fov: 32, lens: 0.014, at: wide() ? [0.5, 0] : [0, 0.04] }; }
    // Far enough away that all of it stands beside the words, whatever the shape of the window.
    return wide() ? { eye: [0.5, 1.9, Math.min(9.4, Math.max(6.2, 13.2 / (W / H)))], look: [0, 0.68, 0], fov: 30, lens: 0.03, at: [0.43, 0.05] } : { eye: [0.4, 1.9, 7.6], look: [0, 0.62, 0], fov: 33, lens: 0.03, at: [0, 0] };
  };
  const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2);
  const onRod = (f: number): V3 => { const p = arms[arm]!.path.getPointAt(Math.min(1, Math.max(0, f))); return at(now[arm]!, p.x, p.y + 0.066); };
  /** A spring that does not swing past: it starts softly, and what it was doing when the wish changed goes on into the new one. */
  const speed = new Float64Array(28);
  const settle = (i: number, to: number, rate: number, dt: number) => {
    const d = now[i]! - to, e = Math.exp(-rate * dt), v = speed[i]!, t = (v + rate * d) * dt; now[i] = to + (d + t) * e; speed[i] = (v - rate * t) * e;
    if (Math.abs(now[i]! - to) < 3e-5 && Math.abs(speed[i]!) < 3e-4) { now[i] = to; speed[i] = 0; }
  };

  const step = (dt: number) => {
    clock += dt; const go = phase !== 'idle', rate = go ? 3.4 : 3;
    for (let i = 0; i < 5; i++) settle(i, goal[i]! + (go ? 0 : hand), rate, dt);
    teethNow += (teeth - teethNow) * (1 - Math.exp(-16 * dt)); if (Math.abs(teeth - teethNow) < 1e-4) teethNow = teeth;
    now[5] = teethNow * 0.055 + now[4]! * 0.8; now[6] = now[4]! * 1.4 + teethNow * 0.02;
    const w = wish(), cr = phase === 'answered' ? 4.2 : 3.6; [...w.eye, ...w.look, w.fov, w.lens, ...w.at].forEach((x, k) => settle(7 + k, x, cr, dt));
    // The bead waits on the pillar until the arm of the computer that gets it has come round, rolls, and goes in once that computer has opened it.
    const there = Math.abs(now[arm]! - goal[arm]!) < 0.5, has = phase === 'asking' || (phase !== 'idle' && roll < 1.12);
    if (has && there) roll += dt * (phase === 'asking' ? (roll < 0.9 ? 0.52 : 0) : 1.5);
    if (has) { const p = onRod(mix(0.07, 1, ease(Math.min(1, roll)))), fall = Math.min(1, (clock - since) / 0.55), into = Math.min(1, Math.max(0, (roll - 1) / 0.12)); now[17] = p[0]; now[18] = p[1] + (1 - fall * fall) * 0.9; now[19] = p[2]; now[20] = 1 - into; now[21] = 1; } else now[20] = 0;
    flash *= Math.exp(-2.4 * dt); if (flash < 0.002) flash = 0;
    const beat = phase === 'inside' && roll >= 1.1 ? 0.05 + 0.04 * Math.sin((clock - since) * 3.4) : 0;
    for (let i = 0; i < 5; i++) now[22 + i] = i === arm ? beat + flash * 0.3 : 0;
    settle(27, 1, 3.2, dt);
  };
  const place = (u: number) => {
    for (let i = 0; i < 28; i++) q[i] = mix(was[i]!, now[i]!, u);
    arms.forEach((a, i) => { a.g.rotation.y = -q[i]!; a.ball.rotation.y = q[6]! * (1.6 - i * 0.2) + i; a.mat.emissiveIntensity = q[22 + i]!; });
    wheels.forEach((w, i) => { w.rotation.y = -q[5]! * (0.5 + i * 0.22); });
    posts.forEach((p) => { p.mesh.rotation.y = -(wheels[p.w]!.rotation.y + p.a) * p.ratio - p.a + Math.PI / p.n; });
    bead.visible = q[20]! > 0.02; bead.position.set(q[17]!, q[18]!, q[19]!); bead.scale.setScalar(Math.max(0.02, q[20]!)); beadLight.intensity = 0.14 * q[21]!;
    opal.emissiveIntensity = day ? 0.32 : 0.06 + 1.19 * q[27]!; glow.intensity = day ? 0.25 : 0.1 + 2.5 * q[27]!; scene.environmentIntensity = day ? 1 : 0.06 + 0.66 * q[27]!;
  };
  const eye = new THREE.Vector3(), look = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3();
  const aim = (n: number, lens: boolean) => {
    const d = DICE[n]!; eye.set(q[7]!, q[8]!, q[9]!); look.set(q[10]!, q[11]!, q[12]!); cam.fov = q[13]!; cam.position.copy(eye); cam.lookAt(look); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    cam.matrixWorld.extractBasis(right, up, back); const dist = eye.distanceTo(look); fog.near = dist + 1.6; fog.far = dist + 8; const R = lens ? Math.sqrt(d[1]!) * q[14]! : 0, lx = Math.cos(d[2]! * TAU) * R, ly = Math.sin(d[2]! * TAU) * R; cam.position.addScaledVector(right, lx).addScaledVector(up, ly); cam.updateMatrixWorld();
    const hh = Math.tan((q[13]! * Math.PI) / 360) * dist, p = cam.projectionMatrix.elements; p[8]! += -lx / ((hh * W) / H) + ((d[3]! - 0.5) * 2) / W - q[15]!; p[9]! += -ly / hh + ((d[4]! - 0.5) * 2) / H - q[16]!; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  };
  /** Adds the pictures `from` to `to` to the one on the canvas. */
  const shoot = (from: number, to: number, moving: boolean) => {
    for (let i = from; i < to; i++) {
      const d = DICE[i]!; place(moving ? 1 - (to - i - 1) / (to - from) / 2 : 1); aim(i, !moving || to - from > 4);
      key.position.set(-4.2 + (d[5]! - 0.5) * 2.6, 7.2 + (d[6]! - 0.5) * 1.2, 4.2 + (d[7]! - 0.5) * 2.6);
      const z = Math.sqrt(1 - d[5]! * 0.96), a = d[6]! * TAU, s = Math.sqrt(1 - z * z); sky.position.set(Math.cos(a) * s * 11, z * 11 + 0.5, Math.sin(a) * s * 11);
      const on = q[27]!; key.intensity = day ? 2.5 : 1.43 * on; sky.intensity = day ? 1.9 : 0.08 + 0.26 * on;
      gl.setRenderTarget(one); gl.render(scene, cam); add.uniforms.w!.value = 1 / (i - (moving ? from : 0) + 1); gl.autoClear = i === 0 || (moving && i === from); pass(add, sum); gl.autoClear = true;
    }
    let src = sum.texture, cut = day ? 2.4 : 1.1;
    for (const l of down) { blur.uniforms.t!.value = src; blur.uniforms.cut!.value = cut; blur.uniforms.d!.value.set(1 / l.a.width, 0); pass(blur, l.b); blur.uniforms.t!.value = l.b.texture; blur.uniforms.cut!.value = 0; blur.uniforms.d!.value.set(0, 1 / l.a.height); pass(blur, l.a); src = l.a.texture; cut = 0; }
    pass(film, null);
  };

  const dress = () => {
    const c = day ? BRIGHT : DARK; scene.background = c; fog.color.copy(c); scene.environment = day ? noon : night; film.uniforms.day!.value = day ? 1 : 0;
    for (const m of [brass, soft, steel, iron]) m.envMapIntensity = day ? 1 : 1.15;
    lacquer.color.set(day ? '#20211f' : '#0d0d10'); lacquer.envMapIntensity = day ? 0.8 : 1; well.color.set(day ? '#1b1b1a' : '#0b0b0d');
    bench.color.set(day ? '#d9d3c7' : '#09090b'); bench.roughness = day ? 0.9 : 0.5; bench.envMapIntensity = day ? 0.35 : 0.16;
  };

  // --- the clock
  let told: Parameters<Machine['onFrame']>[0] = () => undefined, raf = 0, last = 0, done = 0, per = 2, mean = 16, steady = 0, over = false;
  const tell = () => {
    place(1); aim(0, false); const c = new THREE.Vector3(), e = new THREE.Vector3();
    told(arms.map((a, i) => { a.ball.getWorldPosition(c); e.copy(c).addScaledVector(up, ARMS[i]!.size).project(cam); c.project(cam); const x = ((c.x + 1) / 2) * canvas.clientWidth, y = ((1 - c.y) / 2) * canvas.clientHeight; return { x, y, r: Math.abs(y - ((1 - e.y) / 2) * canvas.clientHeight), shown: c.z < 1 && Math.abs(c.x) < 1.05 && Math.abs(c.y) < 1.05 }; }));
  };
  const frame = (t: number) => {
    raf = 0; if (over) return;
    const gap = last ? t - last : 16, dt = Math.min(0.05, gap / 1000); last = t;
    was.set(now); step(dt); if (calm) { for (let i = 0; i < 60; i++) step(0.05); was.set(now); }
    const moving = now.some((x, i) => Math.abs(x - was[i]!) > 1e-5);
    if (moving || !done) {
      if (moving) { mean = mix(mean, Math.min(80, gap), 0.12); if (++steady > 20) { if (mean > 21 && per > 1) { per--; steady = 0; } else if (mean > 28 && scale > 0.55) { scale *= 0.82; steady = 0; size(); } else if (mean < 17.6 && per < 6) { per++; steady = 0; } } }
      shoot(0, per, moving); done = moving ? 0 : per; tell();
    } else { const to = Math.min(ENOUGH, done + Math.max(2, per)); shoot(done, to, false); done = to; }
    if (moving || done < ENOUGH || phase === 'asking' || phase === 'inside') wake(); else last = 0;
  };
  const wake = () => { if (!raf && !over) raf = requestAnimationFrame(frame); };
  const size = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
    const k = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2.3e6 / (w * h))) * scale; W = Math.max(2, Math.round(w * k)); H = Math.max(2, Math.round(h * k));
    gl.setSize(W, H, false); cam.aspect = W / H; one.setSize(W, H); sum.setSize(W, H); for (const l of down) { l.a.setSize(Math.ceil(W / l.k), Math.ceil(H / l.k)); l.b.setSize(Math.ceil(W / l.k), Math.ceil(H / l.k)); } done = 0;
  };
  const rest = () => { if (!document.hidden) { last = 0; wake(); } };
  document.addEventListener('visibilitychange', rest);

  size(); const first = wish(); IDLE.forEach((a, i) => { now[i] = a; }); [...first.eye, ...first.look, first.fov, first.lens, ...first.at].forEach((x, k) => { now[7 + k] = x; }); was.set(now);
  now[27] = was[27] = 1; dress(); place(1); aim(0, false); await gl.compileAsync(scene, cam);

  return {
    go(next, on) {
      if (next === phase && (on === undefined || on === arm)) return;
      if (next === 'idle') { goal = IDLE.map((a, i) => nearest(now[i]!, a)); hand = 0; roll = 0; }
      else if (phase === 'idle' || phase === 'answered' || (on !== undefined && on !== arm)) {
        // The arm of the computer that answers comes to the front on the right, the others make room behind it.
        arm = on ?? arm; roll = 0; since = clock; goal = makeRoom([...now.slice(0, 5)], arm);
      }
      if (next === 'inside') since = Math.min(since, clock - 0.6);
      if (next === 'answered') flash = 1;
      phase = next; done = 0; wake();
    },
    light(on) { if (on === day) return; day = on; if (!day) { now[27] = was[27] = 0; speed[27] = 0; } dress(); done = 0; wake(); },
    tick() { teeth += 1; done = 0; wake(); },
    turn(by) { if (phase === 'idle') { hand += by; done = 0; wake(); } },
    resize() { size(); wake(); },
    onFrame(f) { told = f; wake(); },
    stop() {
      over = true; cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', rest);
      scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
      for (const t of [dialInk, dialCut, ...skins, rings, night, noon]) t.dispose(); for (const t of [one, sum, ...down.flatMap((l) => [l.a, l.b])]) t.dispose(); gl.dispose();
    },
  };
}
