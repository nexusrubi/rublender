import * as T from 'three'
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** Weld to an indexed, position-only geometry (the editable "mesh data"). */
export function weld(geo, tol = 1e-4) {
  const g = new T.BufferGeometry()
  const src = geo.index ? geo.toNonIndexed() : geo
  g.setAttribute('position', src.getAttribute('position').clone())
  const w = mergeVertices(g, tol)
  if (src !== geo) src.dispose()
  g.dispose()
  return w
}

export function finalize(g, { smooth = false } = {}) {
  g.deleteAttribute('normal')
  g.computeVertexNormals()
  g.computeBoundingBox(); g.computeBoundingSphere()
  return g
}

function arrays(g) {
  return { pos: Array.from(g.getAttribute('position').array), idx: g.index ? Array.from(g.index.array) : [...Array(g.getAttribute('position').count).keys()] }
}
export function fromArrays(pos, idx) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  return g
}

/** Loop subdivision (smooth) or simple midpoint subdivision. Input any geometry, output welded indexed geometry. */
export function subdivide(geo, levels = 1, smooth = true) {
  let g = weld(geo)
  for (let l = 0; l < levels; l++) {
    const { pos, idx } = arrays(g)
    const nv = pos.length / 3
    const edges = new Map()
    const key = (a, b) => a < b ? a * 4194304 + b : b * 4194304 + a
    const nb = Array.from({ length: nv }, () => new Set())
    for (let f = 0; f < idx.length; f += 3) {
      for (let k = 0; k < 3; k++) {
        const a = idx[f + k], b = idx[f + (k + 1) % 3], o = idx[f + (k + 2) % 3]
        const kk = key(a, b)
        let e = edges.get(kk)
        if (!e) edges.set(kk, e = { a, b, opp: [], id: -1 })
        e.opp.push(o)
        nb[a].add(b); nb[b].add(a)
      }
    }
    const out = pos.slice()
    // boundary detection
    const boundaryNb = Array.from({ length: nv }, () => [])
    for (const e of edges.values()) if (e.opp.length === 1) { boundaryNb[e.a].push(e.b); boundaryNb[e.b].push(e.a) }
    if (smooth) {
      for (let v = 0; v < nv; v++) {
        const P = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]
        if (boundaryNb[v].length) {
          if (boundaryNb[v].length !== 2) continue
          const [b1, b2] = boundaryNb[v]
          for (let c = 0; c < 3; c++) out[v * 3 + c] = 0.75 * P[c] + 0.125 * (pos[b1 * 3 + c] + pos[b2 * 3 + c])
        } else {
          const n = nb[v].size
          if (!n) continue
          const beta = n === 3 ? 3 / 16 : 3 / (8 * n)
          const s = [0, 0, 0]
          for (const u of nb[v]) for (let c = 0; c < 3; c++) s[c] += pos[u * 3 + c]
          for (let c = 0; c < 3; c++) out[v * 3 + c] = (1 - n * beta) * P[c] + beta * s[c]
        }
      }
    }
    for (const e of edges.values()) {
      e.id = out.length / 3
      for (let c = 0; c < 3; c++) {
        const A = pos[e.a * 3 + c], B = pos[e.b * 3 + c]
        out.push(smooth && e.opp.length === 2 ? 0.375 * (A + B) + 0.125 * (pos[e.opp[0] * 3 + c] + pos[e.opp[1] * 3 + c]) : (A + B) / 2)
      }
    }
    const ni = []
    for (let f = 0; f < idx.length; f += 3) {
      const a = idx[f], b = idx[f + 1], c = idx[f + 2]
      const ab = edges.get(key(a, b)).id, bc = edges.get(key(b, c)).id, ca = edges.get(key(c, a)).id
      ni.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca)
    }
    g.dispose()
    g = fromArrays(out, ni)
  }
  return g
}

export function mirror(geo, axis = 'x', merge = true) {
  const a = 'xyz'.indexOf(axis)
  const base = weld(geo)
  const m = base.clone()
  const p = m.getAttribute('position')
  for (let i = 0; i < p.count; i++) p.setComponent(i, a, -p.getComponent(i, a))
  const idx = m.index.array
  for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t }
  const merged = mergeGeometries([base, m])
  base.dispose(); m.dispose()
  if (!merge) return merged
  const w = weld(merged, 1e-3); merged.dispose(); return w
}

export function array(geo, count = 3, offset = [1, 0, 0], relative = true) {
  geo.computeBoundingBox()
  const size = new T.Vector3(); geo.boundingBox.getSize(size)
  const step = new T.Vector3(...offset)
  if (relative) step.multiply(size)
  const base = weld(geo)
  const parts = []
  for (let i = 0; i < count; i++) parts.push(base.clone().translate(step.x * i, step.y * i, step.z * i))
  const g = mergeGeometries(parts)
  parts.forEach(p => p.dispose()); base.dispose()
  return g
}

export function solidify(geo, thickness = 0.1) {
  const g = weld(geo); g.computeVertexNormals()
  const { pos, idx } = arrays(g)
  const n = g.getAttribute('normal').array
  const nv = pos.length / 3
  const out = pos.slice()
  for (let i = 0; i < nv; i++) for (let c = 0; c < 3; c++) out.push(pos[i * 3 + c] - n[i * 3 + c] * thickness)
  const ni = idx.slice()
  for (let f = 0; f < idx.length; f += 3) ni.push(idx[f] + nv, idx[f + 2] + nv, idx[f + 1] + nv)
  // rim along boundary edges
  const count = new Map(), key = (a, b) => a < b ? a + '_' + b : b + '_' + a
  for (let f = 0; f < idx.length; f += 3) for (let k = 0; k < 3; k++) { const kk = key(idx[f + k], idx[f + (k + 1) % 3]); count.set(kk, (count.get(kk) || 0) + 1) }
  for (let f = 0; f < idx.length; f += 3) for (let k = 0; k < 3; k++) {
    const a = idx[f + k], b = idx[f + (k + 1) % 3]
    if (count.get(key(a, b)) === 1) ni.push(b, a, a + nv, b, a + nv, b + nv)
  }
  g.dispose()
  return fromArrays(out, ni)
}

export function smoothVerts(geo, iterations = 2, factor = 0.5) {
  const g = weld(geo)
  const { pos, idx } = arrays(g)
  const nv = pos.length / 3
  const nb = Array.from({ length: nv }, () => new Set())
  for (let f = 0; f < idx.length; f += 3) for (let k = 0; k < 3; k++) { const a = idx[f + k], b = idx[f + (k + 1) % 3]; nb[a].add(b); nb[b].add(a) }
  let cur = pos
  for (let it = 0; it < iterations; it++) {
    const nx = cur.slice()
    for (let v = 0; v < nv; v++) {
      if (!nb[v].size) continue
      for (let c = 0; c < 3; c++) {
        let s = 0; for (const u of nb[v]) s += cur[u * 3 + c]
        nx[v * 3 + c] = cur[v * 3 + c] + factor * (s / nb[v].size - cur[v * 3 + c])
      }
    }
    cur = nx
  }
  g.dispose()
  return fromArrays(cur, idx)
}

// value-noise for displacement
function hash(x, y, z) { let h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h) }
function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
  const xf = x - xi, yf = y - yi, zf = z - zi
  const s = t => t * t * (3 - 2 * t)
  const u = s(xf), v = s(yf), w = s(zf)
  const L = (a, b, t) => a + (b - a) * t
  const c = (i, j, k) => hash(xi + i, yi + j, zi + k)
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w) * 2 - 1
}
export function displace(geo, strength = 0.2, scale = 2, seed = 1) {
  const g = weld(geo); g.computeVertexNormals()
  const p = g.getAttribute('position'), n = g.getAttribute('normal')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const d = (noise3(x * scale + seed * 13.1, y * scale, z * scale) + 0.5 * noise3(x * scale * 2, y * scale * 2 + seed, z * scale * 2)) * strength
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d)
  }
  return g
}

export function inflate(geo, amount = 0.1) {
  const g = weld(geo); g.computeVertexNormals()
  const p = g.getAttribute('position'), n = g.getAttribute('normal')
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * amount, p.getY(i) + n.getY(i) * amount, p.getZ(i) + n.getZ(i) * amount)
  return g
}

export function twist(geo, angle = 90, axis = 'y') {
  const g = geo.clone(); g.computeBoundingBox()
  const a = 'xyz'.indexOf(axis), lo = g.boundingBox.min.getComponent(a), hi = g.boundingBox.max.getComponent(a)
  const p = g.getAttribute('position'), rad = angle * Math.PI / 180, v = new T.Vector3()
  const ax = new T.Vector3().setComponent(a, 1)
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const t = hi > lo ? (v.getComponent(a) - lo) / (hi - lo) - 0.5 : 0
    v.applyAxisAngle(ax, t * rad)
    p.setXYZ(i, v.x, v.y, v.z)
  }
  return g
}

export function taper(geo, factor = 0.5, axis = 'y') {
  const g = geo.clone(); g.computeBoundingBox()
  const a = 'xyz'.indexOf(axis), lo = g.boundingBox.min.getComponent(a), hi = g.boundingBox.max.getComponent(a)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const t = hi > lo ? (p.getComponent(i, a) - lo) / (hi - lo) : 0
    const s = 1 + (factor - 1) * t
    for (let c = 0; c < 3; c++) if (c !== a) p.setComponent(i, c, p.getComponent(i, c) * s)
  }
  return g
}

export function decimate(geo, ratio = 0.5) {
  // vertex clustering decimation: snap to grid sized by ratio, then weld
  geo.computeBoundingBox()
  const size = new T.Vector3(); geo.boundingBox.getSize(size)
  const cell = Math.max(size.x, size.y, size.z) * (1 - Math.min(0.98, Math.max(0.02, ratio))) * 0.15 + 1e-6
  const g = weld(geo)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) for (let c = 0; c < 3; c++) p.setComponent(i, c, Math.round(p.getComponent(i, c) / cell) * cell)
  const w = weld(g, cell * 0.01)
  g.dispose()
  // remove degenerate triangles
  const idx = Array.from(w.index.array), keep = []
  for (let f = 0; f < idx.length; f += 3) { const [a, b, c] = idx.slice(f, f + 3); if (a !== b && b !== c && a !== c) keep.push(a, b, c) }
  w.setIndex(keep)
  return w
}

export const MODIFIERS = {
  subsurf: { label: 'Subdivision Surface', icon: 'sphere', params: { levels: 1, smooth: true }, apply: (g, p) => subdivide(g, Math.min(4, Math.max(1, p.levels | 0)), p.smooth !== false) },
  mirror: { label: 'Mirror', icon: 'mirror', params: { axis: 'x', merge: true }, apply: (g, p) => mirror(g, p.axis, p.merge) },
  array: { label: 'Array', icon: 'copy', params: { count: 3, offset: [1.1, 0, 0], relative: true }, apply: (g, p) => array(g, Math.min(64, Math.max(1, p.count | 0)), p.offset, p.relative) },
  solidify: { label: 'Solidify', icon: 'layers', params: { thickness: 0.1 }, apply: (g, p) => solidify(g, p.thickness) },
  smooth: { label: 'Smooth', icon: 'sphere', params: { iterations: 2, factor: 0.5 }, apply: (g, p) => smoothVerts(g, Math.min(30, p.iterations | 0), p.factor) },
  displace: { label: 'Displace', icon: 'scene', params: { strength: 0.2, scale: 2, seed: 1 }, apply: (g, p) => displace(g, p.strength, p.scale, p.seed) },
  twist: { label: 'Simple Deform: Twist', icon: 'rotate', params: { angle: 90, axis: 'y' }, apply: (g, p) => twist(g, p.angle, p.axis) },
  taper: { label: 'Simple Deform: Taper', icon: 'cone', params: { factor: 0.5, axis: 'y' }, apply: (g, p) => taper(g, p.factor, p.axis) },
  inflate: { label: 'Cast: Inflate', icon: 'sphere', params: { amount: 0.1 }, apply: (g, p) => inflate(g, p.amount) },
  decimate: { label: 'Decimate', icon: 'mesh', params: { ratio: 0.5 }, apply: (g, p) => decimate(g, p.ratio) },
}

export function applyModifiers(base, mods = []) {
  let g = base
  for (const m of mods) {
    if (m.enabled === false) continue
    const def = MODIFIERS[m.type]
    if (!def) continue
    const ng = def.apply(g, { ...def.params, ...m.params })
    if (g !== base) g.dispose()
    g = ng
  }
  if (g === base) return base
  return finalize(g)
}
