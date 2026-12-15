import * as T from 'three'

/**
 * Particle VFX. Every particle is a pure function of (time, index, seed), so effects scrub on the
 * timeline, render identically to video and export 1:1 to Roblox ParticleEmitters.
 */

const base = { enabled: true, rate: 30, lifetime: [1, 1.6], speed: [2, 3], spread: 20, gravity: 0, drag: 0, size: [0.5, 0.1], colors: ['#ffffff', '#ffffff'], opacity: [1, 0], shape: 'circle', additive: true, spin: 0, swirl: 0, area: 0, burst: 0, colorMode: 'life', light: false, preroll: true, seed: 1 }
export const VFX_PRESETS = {
  Fire: { rate: 60, lifetime: [0.6, 1.1], speed: [1.6, 2.6], spread: 14, gravity: 1.5, size: [0.9, 0.15], colors: ['#ffb43a', '#ff2a00'], opacity: [0.95, 0], shape: 'flame', additive: true, area: 0.25, light: true, spin: 40 },
  Smoke: { rate: 14, lifetime: [2.5, 3.5], speed: [0.8, 1.4], spread: 18, gravity: 0.25, drag: 0.4, size: [0.8, 3], colors: ['#8a8a8a', '#3a3a3a'], opacity: [0.55, 0], shape: 'smoke', additive: false, area: 0.2, spin: 20 },
  Sparkles: { rate: 25, lifetime: [0.8, 1.4], speed: [0.6, 1.4], spread: 180, gravity: -0.6, size: [0.35, 0], colors: ['#fff6a8', '#ffd23a'], opacity: [1, 0], shape: 'star', additive: true, area: 0.6, spin: 180 },
  Magic: { rate: 45, lifetime: [1, 1.8], speed: [0.4, 0.9], spread: 180, gravity: 0.4, size: [0.3, 0.05], colors: ['#c18bff', '#3ad4ff'], opacity: [1, 0], shape: 'circle', additive: true, area: 0.7, swirl: 2.5, light: true },
  Explosion: { rate: 0, burst: 140, lifetime: [0.6, 1.3], speed: [5, 10], spread: 180, gravity: -6, drag: 2.2, size: [1.2, 0.2], colors: ['#ffe066', '#ff3b00'], opacity: [1, 0], shape: 'flame', additive: true, light: true, preroll: false, spin: 90 },
  Rain: { rate: 220, lifetime: [0.9, 1.1], speed: [-13, -11], spread: 2, gravity: 0, size: [0.12, 0.12], colors: ['#a9d4ff', '#a9d4ff'], opacity: [0.7, 0.7], shape: 'spark', additive: false, area: 8 },
  Snow: { rate: 90, lifetime: [5, 7], speed: [-1.2, -0.7], spread: 25, gravity: 0, size: [0.18, 0.18], colors: ['#ffffff', '#e8f4ff'], opacity: [1, 0.8], shape: 'circle', additive: false, area: 8, swirl: 0.3 },
  Confetti: { rate: 0, burst: 160, lifetime: [2.5, 3.5], speed: [5, 9], spread: 35, gravity: -6, drag: 1.2, size: [0.28, 0.28], colors: ['#ff3d6e', '#3ad4ff'], colorMode: 'random', opacity: [1, 1], shape: 'square', additive: false, spin: 540, preroll: false },
  Fountain: { rate: 120, lifetime: [1.2, 1.6], speed: [6, 7], spread: 10, gravity: -9.8, size: [0.22, 0.12], colors: ['#bfe7ff', '#3d9bff'], opacity: [0.85, 0.2], shape: 'circle', additive: false },
  Fireflies: { rate: 6, lifetime: [3, 5], speed: [0.2, 0.5], spread: 180, size: [0.16, 0.16], colors: ['#d9ff5a', '#9dff3a'], opacity: [1, 0], shape: 'circle', additive: true, area: 3, swirl: 0.6 },
  Bubbles: { rate: 10, lifetime: [2.5, 3.5], speed: [0.8, 1.3], spread: 15, gravity: 0.2, size: [0.25, 0.45], colors: ['#cdeeff', '#ffffff'], opacity: [0.8, 0], shape: 'ring', additive: false, area: 0.4 },
  Portal: { rate: 80, lifetime: [1, 1.4], speed: [0.1, 0.3], spread: 180, size: [0.25, 0.02], colors: ['#7a5cff', '#00e5ff'], opacity: [1, 0], shape: 'circle', additive: true, area: 1.4, swirl: 5, light: true },
  Heal: { rate: 18, lifetime: [1.2, 1.8], speed: [0.9, 1.6], spread: 8, size: [0.35, 0.2], colors: ['#7dff9a', '#2fd66b'], opacity: [1, 0], shape: 'plus', additive: true, area: 0.8, light: true },
  Dust: { rate: 30, lifetime: [1, 1.6], speed: [1, 2.5], spread: 70, gravity: -0.8, drag: 1.5, size: [0.5, 1.6], colors: ['#c8b08a', '#8a7a62'], opacity: [0.5, 0], shape: 'smoke', additive: false, area: 0.5 },
  Lightning: { rate: 18, lifetime: [0.08, 0.16], speed: [0, 0.2], spread: 180, size: [1.4, 1.2], colors: ['#ffffff', '#7ac8ff'], opacity: [1, 0], shape: 'bolt', additive: true, area: 0.4, light: true, spin: 0 },
}
export const VFX_SHAPES = ['circle', 'spark', 'star', 'smoke', 'flame', 'ring', 'square', 'plus', 'bolt']
export function vfxParams(preset = 'Sparkles', over = {}) { return structuredClone({ ...base, ...(VFX_PRESETS[preset] || {}), ...over, preset }) }

// ---------- sprite textures ----------
const sprites = {}
export function sprite(shape) {
  if (sprites[shape]) return sprites[shape]
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S
  const g = c.getContext('2d'), m = S / 2
  const radial = (stops) => { const gr = g.createRadialGradient(m, m, 0, m, m, m); stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, S, S) }
  g.fillStyle = '#fff'; g.strokeStyle = '#fff'
  if (shape === 'circle') radial([[0, '#fff'], [0.35, '#ffffffcc'], [1, '#fff0']])
  else if (shape === 'smoke') { for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, gr = g.createRadialGradient(m + Math.cos(a) * 9, m + Math.sin(a) * 9, 0, m + Math.cos(a) * 9, m + Math.sin(a) * 9, 22); gr.addColorStop(0, '#ffffff55'); gr.addColorStop(1, '#fff0'); g.fillStyle = gr; g.fillRect(0, 0, S, S) } }
  else if (shape === 'flame') { const gr = g.createRadialGradient(m, m * 1.2, 0, m, m * 1.1, m); gr.addColorStop(0, '#fff'); gr.addColorStop(0.4, '#ffffffb0'); gr.addColorStop(1, '#fff0'); g.fillStyle = gr; g.beginPath(); g.moveTo(m, 2); g.bezierCurveTo(m + 26, 26, m + 22, S - 4, m, S - 4); g.bezierCurveTo(m - 22, S - 4, m - 26, 26, m, 2); g.fill() }
  else if (shape === 'star') { radial([[0, '#fff'], [0.15, '#ffffffaa'], [0.4, '#fff0']]); g.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? 6 : 30, a = i / 8 * Math.PI * 2 - Math.PI / 2; g.lineTo(m + Math.cos(a) * r, m + Math.sin(a) * r) } g.fill() }
  else if (shape === 'spark') { const gr = g.createLinearGradient(m, 0, m, S); gr.addColorStop(0, '#fff0'); gr.addColorStop(0.5, '#fff'); gr.addColorStop(1, '#fff0'); g.fillStyle = gr; g.fillRect(m - 3, 0, 6, S) }
  else if (shape === 'ring') { g.lineWidth = 5; g.beginPath(); g.arc(m, m, m - 6, 0, 7); g.stroke(); g.fillStyle = '#ffffff22'; g.fill(); g.fillStyle = '#fffc'; g.beginPath(); g.arc(m - 10, m - 10, 5, 0, 7); g.fill() }
  else if (shape === 'square') g.fillRect(12, 18, S - 24, S - 36)
  else if (shape === 'plus') { g.fillRect(m - 7, 10, 14, S - 20); g.fillRect(10, m - 7, S - 20, 14) }
  else if (shape === 'bolt') { g.lineWidth = 4; g.lineJoin = 'round'; g.shadowColor = '#fff'; g.shadowBlur = 8; g.beginPath(); g.moveTo(m + 4, 2); g.lineTo(m - 8, m - 2); g.lineTo(m + 6, m + 2); g.lineTo(m - 6, S - 2); g.stroke() }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace
  return (sprites[shape] = t)
}

// ---------- deterministic hashing ----------
function hash(i, k, seed) { let x = Math.imul(i | 0, 374761393) ^ Math.imul(k + 1, 668265263) ^ Math.imul(seed | 0, 2246822519); x = Math.imul(x ^ (x >>> 13), 1274126177); x ^= x >>> 16; return (x >>> 0) / 4294967296 }
const lerp = (a, b, t) => a + (b - a) * t

const VERT = `
attribute float aSize; attribute vec4 aColor; attribute float aRot;
uniform float uScale; uniform float uOrtho;
varying vec4 vColor; varying float vRot;
void main() {
  vColor = aColor; vRot = aRot;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uOrtho > 0.5 ? aSize * uScale : aSize * uScale / max(0.05, -mv.z);
}`
const FRAG = `
uniform sampler2D uMap;
varying vec4 vColor; varying float vRot;
void main() {
  vec2 p = gl_PointCoord - 0.5; float c = cos(vRot), s = sin(vRot);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y) + 0.5;
  vec4 t = texture2D(uMap, p);
  gl_FragColor = vec4(vColor.rgb * t.rgb, vColor.a * t.a);
  if (gl_FragColor.a < 0.004) discard;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const MAX = 3000
/** Runtime particle object for a VFX node (rebuilt by Editor.decorate). */
export function createEmitter(params) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array(MAX * 3), 3).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('aSize', new T.BufferAttribute(new Float32Array(MAX), 1).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('aColor', new T.BufferAttribute(new Float32Array(MAX * 4), 4).setUsage(T.DynamicDrawUsage))
  geo.setAttribute('aRot', new T.BufferAttribute(new Float32Array(MAX), 1).setUsage(T.DynamicDrawUsage))
  geo.setDrawRange(0, 0)
  const mat = new T.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
    blending: params.additive ? T.AdditiveBlending : T.NormalBlending,
    uniforms: { uMap: { value: sprite(params.shape) }, uScale: { value: 400 }, uOrtho: { value: 0 } },
  })
  const pts = new T.Points(geo, mat)
  pts.frustumCulled = false
  pts.renderOrder = 10
  pts.userData.runtime = true
  pts.userData.vfx = true
  pts.onBeforeRender = (renderer, scene, camera) => {
    const h = renderer.getDrawingBufferSize(_v2).y
    if (camera.isOrthographicCamera) { mat.uniforms.uOrtho.value = 1; mat.uniforms.uScale.value = h / ((camera.top - camera.bottom) / camera.zoom) }
    else { mat.uniforms.uOrtho.value = 0; mat.uniforms.uScale.value = h / (2 * Math.tan(T.MathUtils.degToRad(camera.fov) / 2)) }
  }
  return pts
}
const _v2 = new T.Vector2(), _g = new T.Vector3(), _q = new T.Quaternion(), _c0 = new T.Color(), _c1 = new T.Color(), _c = new T.Color()

/** Fill the emitter buffers for time t (seconds since the effect started). Particles live in emitter space. */
export function simulate(pts, p, t, owner, loop = false) {
  const geo = pts.geometry, pos = geo.attributes.position.array, size = geo.attributes.aSize.array, col = geo.attributes.aColor.array, rot = geo.attributes.aRot.array
  let n = 0
  if (p.enabled !== false && t >= 0) {
    // gravity is world-space: bring it into emitter space
    owner.updateWorldMatrix(true, false); owner.matrixWorld.decompose(_g, _q, _v3s)
    const grav = _g.set(0, p.gravity || 0, 0).applyQuaternion(_q.invert()).divide(_v3s)
    _c0.set(p.colors[0]); _c1.set(p.colors[1])
    const lifeMax = Math.max(p.lifetime[0], p.lifetime[1], 0.01), spread = T.MathUtils.degToRad(Math.min(180, p.spread)), cosS = Math.cos(spread)
    const emit = (i, age) => {
      const life = lerp(p.lifetime[0], p.lifetime[1], hash(i, 1, p.seed))
      if (age < 0 || age > life || n >= MAX) return
      const k = age / life
      const phi = hash(i, 2, p.seed) * Math.PI * 2, ct = 1 - hash(i, 3, p.seed) * (1 - cosS), st = Math.sqrt(Math.max(0, 1 - ct * ct))
      const sp = lerp(p.speed[0], p.speed[1], hash(i, 4, p.seed))
      const dx = st * Math.cos(phi) * sp, dy = ct * sp, dz = st * Math.sin(phi) * sp
      const ar = Math.sqrt(hash(i, 5, p.seed)) * (p.area || 0), aa = hash(i, 6, p.seed) * Math.PI * 2
      const dr = p.drag > 0 ? (1 - Math.exp(-p.drag * age)) / p.drag : age
      let x = Math.cos(aa) * ar + dx * dr + 0.5 * grav.x * age * age
      let y = dy * dr + 0.5 * grav.y * age * age
      let z = Math.sin(aa) * ar + dz * dr + 0.5 * grav.z * age * age
      if (p.swirl) { const a = p.swirl * age, c = Math.cos(a), s = Math.sin(a); [x, z] = [x * c - z * s, x * s + z * c] }
      pos[n * 3] = x; pos[n * 3 + 1] = y; pos[n * 3 + 2] = z
      size[n] = lerp(p.size[0], p.size[1], k) * (0.75 + 0.5 * hash(i, 7, p.seed))
      if (p.colorMode === 'random') _c.copy(_c0).lerpHSL(_c1, hash(i, 8, p.seed)).offsetHSL(hash(i, 9, p.seed) * 0.5, 0, 0)
      else _c.copy(_c0).lerp(_c1, k)
      const fadeIn = Math.min(1, age / Math.min(0.12, life * 0.2))
      col[n * 4] = _c.r; col[n * 4 + 1] = _c.g; col[n * 4 + 2] = _c.b; col[n * 4 + 3] = lerp(p.opacity[0], p.opacity[1], k) * fadeIn
      rot[n] = hash(i, 10, p.seed) * Math.PI * 2 + T.MathUtils.degToRad(p.spin || 0) * age * (hash(i, 11, p.seed) < 0.5 ? -1 : 1)
      n++
    }
    if (p.burst > 0) { const cycle = loop ? lifeMax + 0.6 : Infinity, bt = loop ? t % cycle : t; for (let i = 0; i < Math.min(p.burst, MAX); i++) emit(i + (loop ? Math.floor(t / cycle) * 977 : 0), bt) }
    if (p.rate > 0) {
      const t0 = p.preroll ? -lifeMax : 0
      const iEnd = Math.floor((t - t0) * p.rate), iStart = Math.max(0, Math.floor((t - t0 - lifeMax) * p.rate))
      for (let i = Math.max(iStart, iEnd - MAX); i <= iEnd; i++) emit(i + 100000, t - (t0 + i / p.rate))
    }
  }
  geo.setDrawRange(0, n)
  for (const k of ['position', 'aSize', 'aColor', 'aRot']) geo.attributes[k].needsUpdate = true
  return n
}
const _v3s = new T.Vector3()

/** Update every VFX node in the scene. live = seconds of wall-clock time (preview), else timeline time. */
export function updateVfx(ed, { live } = {}) {
  let any = false
  ed.world.traverse(o => {
    const d = o.userData?.rb
    if (d?.kind !== 'vfx') return
    const pts = o.children.find(c => c.userData.vfx)
    if (!pts) return
    any = true
    const p = d.vfx
    const startFrame = p.startFrame ?? ed.start
    const t = live != null ? live : (ed.frame - startFrame) / ed.fps
    simulate(pts, p, t, o, live != null)
    const light = o.children.find(c => c.userData.vfxLight)
    if (light) light.intensity = p.enabled === false ? 0 : (p.lightIntensity ?? 6) * (0.8 + 0.2 * Math.sin((live ?? t) * 23) * Math.sin((live ?? t) * 7.3))
  })
  return any
}
