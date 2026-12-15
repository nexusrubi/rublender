import * as T from 'three'

/**
 * Textures: procedural patterns drawn on a canvas, uploaded images, Roblox-style material presets
 * and box-projected UVs so any mesh (even edited / modified ones) can be textured.
 */

const SIZE = 256
function rng(seed = 1) { let a = seed >>> 0 || 1; return () => { a |= 0; a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }
/** Tileable fractal value noise, returns Float32Array SIZE×SIZE in 0..1 */
function fbm(seed = 1, base = 8, octaves = 4) {
  const r = rng(seed), out = new Float32Array(SIZE * SIZE)
  let amp = 1, total = 0
  for (let o = 0, cells = base; o < octaves; o++, cells *= 2, amp *= 0.5) {
    const g = Float32Array.from({ length: cells * cells }, r)
    const at = (x, y) => g[((y % cells) + cells) % cells * cells + ((x % cells) + cells) % cells]
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const fx = x / SIZE * cells, fy = y / SIZE * cells, ix = Math.floor(fx), iy = Math.floor(fy)
      let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty)
      const v = (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty
      out[y * SIZE + x] += v * amp
    }
    total += amp
  }
  for (let i = 0; i < out.length; i++) out[i] /= total
  return out
}
function paintField(g, field, map) {
  const img = g.createImageData(SIZE, SIZE)
  for (let i = 0; i < field.length; i++) { const [r, gg, b] = map(field[i], i % SIZE, (i / SIZE) | 0); img.data[i * 4] = r; img.data[i * 4 + 1] = gg; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255 }
  g.putImageData(img, 0, 0)
}
const gray = v => { v = Math.max(0, Math.min(255, v)); return [v, v, v] }
const mix = (a, b, t) => { const A = new T.Color(a), B = new T.Color(b); return [A.r + (B.r - A.r) * t, A.g + (B.g - A.g) * t, A.b + (B.b - A.b) * t].map(v => Math.round(v * 255)) }

/** Pattern painters. a/b are colors (defaults: light/dark gray so the material color tints them). */
export const PATTERNS = {
  Checker: (g, { a, b }) => { const n = 8, s = SIZE / n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = (x + y) % 2 ? b : a; g.fillRect(x * s, y * s, s, s) } },
  Grid: (g, { a, b }) => { g.fillStyle = a; g.fillRect(0, 0, SIZE, SIZE); g.strokeStyle = b; g.lineWidth = 3; for (let i = 0; i <= 8; i++) { const p = i * SIZE / 8; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, SIZE); g.moveTo(0, p); g.lineTo(SIZE, p); g.stroke() } },
  Stripes: (g, { a, b }) => { g.fillStyle = a; g.fillRect(0, 0, SIZE, SIZE); g.fillStyle = b; for (let i = 0; i < 8; i += 2) g.fillRect(0, i * SIZE / 8, SIZE, SIZE / 8) },
  Dots: (g, { a, b }) => { g.fillStyle = a; g.fillRect(0, 0, SIZE, SIZE); g.fillStyle = b; const s = SIZE / 6; for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) { g.beginPath(); g.arc(x * s + s / 2 + (y % 2) * s / 2, y * s + s / 2, s * 0.28, 0, 7); g.fill() } },
  Bricks: (g, { a, b, seed }) => {
    const r = rng(seed); g.fillStyle = b; g.fillRect(0, 0, SIZE, SIZE)
    const rows = 8, h = SIZE / rows, w = SIZE / 4
    for (let y = 0; y < rows; y++) for (let x = -1; x < 5; x++) { const v = 0.82 + r() * 0.18; g.fillStyle = `rgb(${mix(b, a, v).join(',')})`; g.fillRect(x * w + (y % 2) * w / 2 + 3, y * h + 3, w - 6, h - 6) }
  },
  Tiles: (g, { a, b, seed }) => { const r = rng(seed); g.fillStyle = b; g.fillRect(0, 0, SIZE, SIZE); const n = 4, s = SIZE / n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = `rgb(${mix(b, a, 0.85 + r() * 0.15).join(',')})`; g.fillRect(x * s + 3, y * s + 3, s - 6, s - 6) } },
  Planks: (g, { seed }) => {
    const r = rng(seed), n = fbm(seed, 4, 3), rows = 6, h = SIZE / rows
    paintField(g, n, (v, x, y) => { const row = Math.floor(y / h), grain = Math.sin((x / SIZE * 3 + v * 2.5 + row * 1.7) * Math.PI * 6) * 0.5 + 0.5; return gray(165 + grain * 45 + v * 30 - (y % h < 3 ? 90 : 0)) })
    g.fillStyle = '#0003'; for (let i = 0; i < rows; i++) g.fillRect(r() * SIZE, i * h, 3, h)
  },
  Wood: (g, { seed }) => { const n = fbm(seed, 4, 4); paintField(g, n, (v, x, y) => { const ring = Math.sin(((x - SIZE / 2) ** 2 * 0.0004 + y / SIZE * 1.2 + v * 3) * Math.PI * 5) * 0.5 + 0.5; return gray(150 + ring * 70 + v * 30) }) },
  Noise: (g, { seed }) => { const n = fbm(seed, 8, 5); paintField(g, n, v => gray(110 + v * 145)) },
  Concrete: (g, { seed }) => { const n = fbm(seed, 16, 5), r = rng(seed + 9); paintField(g, n, v => gray(175 + v * 70 - (r() < 0.015 ? 70 : 0))) },
  Sand: (g, { seed }) => { const r = rng(seed); const n = fbm(seed, 6, 3); paintField(g, n, v => gray(205 + v * 35 + (r() - 0.5) * 50)) },
  Grass: (g, { seed }) => {
    const r = rng(seed), n = fbm(seed, 6, 4); paintField(g, n, v => gray(150 + v * 60))
    for (let i = 0; i < 1400; i++) { const x = r() * SIZE, y = r() * SIZE, l = 4 + r() * 9; g.strokeStyle = `rgba(${r() < 0.5 ? '255,255,255' : '30,30,30'},${0.18 + r() * 0.25})`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 4, y - l); g.stroke() }
  },
  Cobblestone: (g, { seed }) => {
    const r = rng(seed), pts = Array.from({ length: 28 }, () => [r() * SIZE, r() * SIZE, 0.75 + r() * 0.25])
    const img = g.createImageData(SIZE, SIZE)
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      let d1 = 1e9, d2 = 1e9, s = 1
      for (const [px, py, sh] of pts) for (const ox of [-SIZE, 0, SIZE]) for (const oy of [-SIZE, 0, SIZE]) { const d = (x - px - ox) ** 2 + (y - py - oy) ** 2; if (d < d1) { d2 = d1; d1 = d; s = sh } else if (d < d2) d2 = d }
      const edge = Math.sqrt(d2) - Math.sqrt(d1), v = edge < 4 ? 70 : 140 + s * 90 - Math.sqrt(d1) * 0.6
      const i = (y * SIZE + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255
    }
    g.putImageData(img, 0, 0)
  },
  Marble: (g, { seed }) => { const n = fbm(seed, 4, 5); paintField(g, n, (v, x, y) => { const vein = Math.abs(Math.sin((x + y) / SIZE * Math.PI * 3 + v * 9)); return gray(255 - Math.pow(1 - vein, 8) * 120 - v * 25) }) },
  Metal: (g, { seed }) => { const r = rng(seed); g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, SIZE, SIZE); for (let i = 0; i < 900; i++) { const y = r() * SIZE; g.strokeStyle = `rgba(${r() < 0.5 ? 255 : 90},${r() < 0.5 ? 255 : 90},${r() < 0.5 ? 255 : 90},0.12)`; g.beginPath(); g.moveTo(0, y); g.lineTo(SIZE, y + (r() - 0.5) * 3); g.stroke() } },
  DiamondPlate: (g) => { g.fillStyle = '#b4b4b4'; g.fillRect(0, 0, SIZE, SIZE); const s = SIZE / 8; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.save(); g.translate(x * s + s / 2, y * s + s / 2); g.rotate((x + y) % 2 ? Math.PI / 4 : -Math.PI / 4); g.fillStyle = '#e6e6e6'; g.fillRect(-s * 0.32, -s * 0.07, s * 0.64, s * 0.14); g.fillStyle = '#6e6e6e'; g.fillRect(-s * 0.32, s * 0.05, s * 0.64, s * 0.04); g.restore() } },
  Rust: (g, { seed }) => { const n = fbm(seed, 8, 5); paintField(g, n, v => v > 0.55 ? mix('#c5c5c5', '#8a4b26', Math.min(1, (v - 0.55) * 4)) : gray(170 + v * 60)) },
  Fabric: (g) => { g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, SIZE, SIZE); for (let i = 0; i < SIZE; i += 4) { g.fillStyle = i % 8 ? '#0000001a' : '#ffffff22'; g.fillRect(i, 0, 2, SIZE); g.fillRect(0, i, SIZE, 2) } },
  Ice: (g, { seed }) => { const n = fbm(seed, 4, 5); paintField(g, n, (v, x, y) => { const crack = Math.abs(Math.sin((x * 0.7 - y) / SIZE * Math.PI * 4 + v * 8)) < 0.03; return crack ? [255, 255, 255] : mix('#c9ecff', '#ffffff', v) }) },
  Lava: (g, { seed }) => { const n = fbm(seed, 6, 5); paintField(g, n, v => v > 0.52 ? mix('#ff3c00', '#ffe066', Math.min(1, (v - 0.52) * 5)) : mix('#1a0d08', '#4a2010', v * 1.8)) },
  Camo: (g, { seed }) => { const n = fbm(seed, 4, 4), m = fbm(seed + 3, 5, 3); paintField(g, n, (v, x, y) => { const w = m[y * SIZE + x]; return v > 0.58 ? [52, 64, 36] : w > 0.55 ? [110, 96, 60] : v < 0.4 ? [30, 34, 26] : [86, 106, 58] }) },
  Hexagons: (g, { a, b }) => {
    g.fillStyle = b; g.fillRect(0, 0, SIZE, SIZE); g.fillStyle = a
    const r = SIZE / 8, w = Math.sqrt(3) * r
    for (let row = -1; row < 7; row++) for (let col = -1; col < 6; col++) { const cx = col * w + (row % 2 ? w / 2 : 0), cy = row * r * 1.5; g.beginPath(); for (let k = 0; k < 6; k++) { const ang = Math.PI / 6 + k * Math.PI / 3; g.lineTo(cx + Math.cos(ang) * r * 0.9, cy + Math.sin(ang) * r * 0.9) } g.fill() }
  },
}
export const PATTERN_NAMES = Object.keys(PATTERNS)

/** Roblox-style materials: surface settings + a detail pattern tinted by the base color. */
export const MATERIALS = {
  Plastic: { roughness: 0.55, metalness: 0, color: '#a3a2a5' },
  SmoothPlastic: { roughness: 0.3, metalness: 0, color: '#a3a2a5' },
  Neon: { roughness: 0.4, metalness: 0, color: '#00a2ff', emissive: true },
  Wood: { roughness: 0.7, pattern: 'Wood', bump: 0.6, color: '#a0643b' },
  WoodPlanks: { roughness: 0.75, pattern: 'Planks', bump: 0.8, color: '#a0643b' },
  Brick: { roughness: 0.85, pattern: 'Bricks', bump: 1.2, color: '#b34c35' },
  Cobblestone: { roughness: 0.9, pattern: 'Cobblestone', bump: 1.4, color: '#8a8a8a' },
  Concrete: { roughness: 0.9, pattern: 'Concrete', bump: 0.5, color: '#9a9a9a' },
  Marble: { roughness: 0.2, pattern: 'Marble', bump: 0.1, color: '#e8e6e1' },
  Slate: { roughness: 0.85, pattern: 'Noise', bump: 1, color: '#55585c' },
  Granite: { roughness: 0.7, pattern: 'Sand', bump: 0.6, color: '#8f8578' },
  Metal: { roughness: 0.3, metalness: 1, pattern: 'Metal', bump: 0.2, color: '#c8c8cc' },
  DiamondPlate: { roughness: 0.35, metalness: 1, pattern: 'DiamondPlate', bump: 1.2, color: '#b4b4b8' },
  CorrodedMetal: { roughness: 0.75, metalness: 0.6, pattern: 'Rust', bump: 0.8, color: '#9a9590' },
  Grass: { roughness: 0.95, pattern: 'Grass', bump: 0.6, color: '#4b974b' },
  Sand: { roughness: 1, pattern: 'Sand', bump: 0.4, color: '#d7c59a' },
  Fabric: { roughness: 1, pattern: 'Fabric', bump: 0.5, color: '#8c5c9e' },
  Ice: { roughness: 0.1, pattern: 'Ice', bump: 0.2, color: '#bfe3ff', opacity: 0.85 },
  Glass: { roughness: 0.03, metalness: 0, color: '#bfe3ff', opacity: 0.35 },
  ForceField: { roughness: 0.2, color: '#7ac8ff', opacity: 0.4, emissive: true, pattern: 'Hexagons' },
  Lava: { roughness: 0.8, pattern: 'Lava', color: '#ffffff', emissiveMap: true, rbx: 'Neon' },
  Camo: { roughness: 0.9, pattern: 'Camo', color: '#ffffff', rbx: 'Fabric' },
}

const texCache = new Map()
/** Build a texture from a spec: { pattern, a, b, seed } or { image: dataURL }. Shared for identical specs. */
export function makeTexture(spec) {
  const key = JSON.stringify({ ...spec, scale: undefined })
  if (texCache.has(key)) return texCache.get(key)
  let tex
  if (spec.image) {
    const img = new Image(); img.src = spec.image
    tex = new T.Texture(img); img.onload = () => { tex.needsUpdate = true; spec.onload?.() }
    if (img.complete) tex.needsUpdate = true
  } else {
    const c = document.createElement('canvas'); c.width = c.height = SIZE
    const g = c.getContext('2d')
    ;(PATTERNS[spec.pattern] || PATTERNS.Checker)(g, { a: spec.a || '#ffffff', b: spec.b || '#9a9a9a', seed: spec.seed || 7 })
    tex = new T.CanvasTexture(c)
  }
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  tex.name = spec.image ? 'Image' : spec.pattern
  texCache.set(key, tex)
  return tex
}

/** Box-projected UVs in object units (1 tile = 4 units / scale) so patterns keep their size on every face. */
export function boxUV(geo, tile = 4) {
  const pos = geo.getAttribute('position'); if (!pos) return
  if (!geo.getAttribute('normal')) geo.computeVertexNormals()
  const nrm = geo.getAttribute('normal'), uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i)), az = Math.abs(nrm.getZ(i))
    let u, v
    if (ax >= ay && ax >= az) { u = z * Math.sign(nrm.getX(i) || 1); v = y } else if (ay >= az) { u = x; v = z * -Math.sign(nrm.getY(i) || 1) } else { u = x * -Math.sign(nrm.getZ(i) || 1); v = y }
    uv[i * 2] = u / tile + 0.5; uv[i * 2 + 1] = v / tile + 0.5
  }
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2))
}

const matsOf = m => (Array.isArray(m.material) ? m.material : [m.material]).filter(Boolean)
/** Make sure textured meshes have UVs (called after every geometry rebuild). */
export function ensureUV(mesh) {
  if (!mesh?.isMesh) return
  const tex = matsOf(mesh).map(m => m.userData?.tex).find(Boolean)
  if (!tex) return
  if (tex.uv === 'box' || !mesh.geometry.getAttribute('uv')) boxUV(mesh.geometry)
}

/** Apply a texture spec to a material (null clears it). Options: { scale, uv:'box'|'model', bump } */
export function setTexture(mesh, mat, spec) {
  if (!spec) {
    for (const k of ['map', 'bumpMap', 'emissiveMap']) mat[k] = null
    delete mat.userData.tex
  } else {
    const t = makeTexture(spec).clone() // clone shares the image but keeps its own repeat
    const scale = spec.scale || 1
    t.repeat.set(scale, scale); t.needsUpdate = true
    mat.map = t
    mat.bumpMap = spec.bump ? t : null; mat.bumpScale = spec.bump || 0
    mat.emissiveMap = spec.emissiveMap ? t : null
    mat.userData.tex = { pattern: spec.pattern, image: spec.image ? true : undefined, scale, uv: spec.uv || (spec.image ? 'model' : 'box'), bump: spec.bump || 0, seed: spec.seed, a: spec.a, b: spec.b }
  }
  mat.needsUpdate = true
  ensureUV(mesh)
}

/** Apply a Roblox-style material preset (surface + detail texture). */
export function applyMaterial(mesh, mat, name, { keepColor = false } = {}) {
  const p = MATERIALS[name]; if (!p) throw Error('Materials: ' + Object.keys(MATERIALS).join(', '))
  if (!keepColor && p.color) mat.color.set(p.color)
  mat.roughness = p.roughness ?? 0.5; mat.metalness = p.metalness ?? 0
  mat.opacity = p.opacity ?? 1; mat.transparent = mat.opacity < 1
  if (mat.emissive) { mat.emissive.set(p.emissive ? mat.color : p.emissiveMap ? '#ffffff' : '#000000'); mat.emissiveIntensity = p.emissive ? 2.5 : p.emissiveMap ? 1.6 : 1 }
  setTexture(mesh, mat, p.pattern ? { pattern: p.pattern, bump: p.bump || 0, emissiveMap: !!p.emissiveMap, scale: 1 } : null)
  mat.userData.rbxMaterial = p.rbx || name
  mat.needsUpdate = true
}
