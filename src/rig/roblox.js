import * as T from 'three'
import { weld } from '../core/meshops.js'
import { R6, R6_PARTS, rigBones, boneDelta, boneToRoblox, robloxToBone, setBoneFromDelta } from './r6.js'
import { rb, sampleKeys } from '../core/editor.js'
import { Inst, P, toRbxmx, toRbxm, rigid, part } from './rbx.js'

// ======================= IMPORT =======================

const BODY_CLASSES = ['Part', 'MeshPart', 'UnionOperation', 'WedgePart']
const color3 = n => '#' + (n & 0xffffff).toString(16).padStart(6, '0')
const BRICK = { 1: '#f2f3f3', 5: '#d7c59a', 9: '#e8bac8', 21: '#c4281c', 23: '#0d69ac', 24: '#f5cd30', 26: '#1b2a35', 28: '#287f47', 37: '#4b974b', 38: '#a05f35', 45: '#b4d2e4', 102: '#6e99ca', 106: '#da8541', 119: '#a4bd47', 125: '#eac4b8', 141: '#27462d', 192: '#694028', 194: '#a3a2a5', 199: '#635f62', 208: '#e5e4df', 217: '#7c5c46', 226: '#fdea8d', 1001: '#f8f8f8', 1003: '#111111', 1004: '#ff0000', 1010: '#0000ff', 1011: '#002060' }

/** Parse a Roblox XML model (.rbxmx). Returns { parts?: {name:{size,color}}, animation?: {...} } */
export function parseRbxmx(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.querySelector('parsererror')) throw Error('Not a valid .rbxmx XML file')
  const out = {}
  const items = [...doc.getElementsByTagName('Item')]
  const prop = (item, names) => {
    const props = [...item.children].find(c => c.tagName === 'Properties')
    if (!props) return null
    return [...props.children].find(c => names.includes(c.getAttribute('name')))
  }
  // body parts
  const parts = {}
  for (const item of items) {
    if (!BODY_CLASSES.includes(item.getAttribute('class'))) continue
    const name = prop(item, ['Name'])?.textContent
    if (!R6_PARTS.includes(name) || parts[name]) continue
    const sz = prop(item, ['size', 'Size'])
    const size = sz ? ['X', 'Y', 'Z'].map(a => parseFloat(sz.getElementsByTagName(a)[0]?.textContent)) : null
    let color
    const c3 = prop(item, ['Color3uint8'])
    if (c3) color = color3(parseInt(c3.textContent))
    else { const bc = prop(item, ['BrickColor']); if (bc) color = BRICK[parseInt(bc.textContent)] }
    parts[name] = { size: size?.every(v => Number.isFinite(v) && v > 0 && v < 100) ? size : undefined, color }
  }
  if (Object.keys(parts).length) out.parts = parts
  // keyframe sequence
  const seq = items.find(i => i.getAttribute('class') === 'KeyframeSequence')
  if (seq) {
    const anim = { name: prop(seq, ['Name'])?.textContent || 'Animation', loop: prop(seq, ['Loop'])?.textContent === 'true', keyframes: [] }
    for (const kf of [...seq.children].filter(c => c.tagName === 'Item' && c.getAttribute('class') === 'Keyframe')) {
      const time = parseFloat(prop(kf, ['Time'])?.textContent || '0')
      const poses = {}
      const walk = item => {
        for (const p of [...item.children].filter(c => c.tagName === 'Item' && c.getAttribute('class') === 'Pose')) {
          const name = prop(p, ['Name'])?.textContent
          const c = prop(p, ['CFrame'])
          if (name && c) {
            const g = t => parseFloat(c.getElementsByTagName(t)[0]?.textContent || '0')
            const m = new T.Matrix4().set(g('R00'), g('R01'), g('R02'), g('X'), g('R10'), g('R11'), g('R12'), g('Y'), g('R20'), g('R21'), g('R22'), g('Z'), 0, 0, 0, 1)
            poses[name] = { m, style: parseInt(prop(p, ['EasingStyle'])?.textContent || '0'), dir: parseInt(prop(p, ['EasingDirection'])?.textContent || '0') }
          }
          walk(p)
        }
      }
      walk(kf)
      anim.keyframes.push({ time, poses })
    }
    anim.keyframes.sort((a, b) => a.time - b.time)
    out.animation = anim
  }
  return out
}

/** Binary .rbxm (uncompressed / LZ4 chunks): reads R6 part names, sizes and colors. */
export function parseRbxm(buffer) {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer), dec = new TextDecoder()
  if (bytes.length < 32 || dec.decode(bytes.slice(0, 8)) !== '<roblox!') throw Error('Invalid binary RBXM header')
  if (bytes.length > 64 * 1024 * 1024) throw Error('Model exceeds 64 MB')
  const lz4 = (src, n) => {
    const out = new Uint8Array(n); let i = 0, j = 0
    const len = x => { if (x === 15) { let b; do { if (i >= src.length) throw Error('Truncated LZ4'); b = src[i++]; x += b } while (b === 255) } return x }
    while (i < src.length) {
      const tok = src[i++], lit = len(tok >> 4)
      if (i + lit > src.length || j + lit > n) throw Error('Invalid LZ4 literals')
      out.set(src.subarray(i, i + lit), j); i += lit; j += lit
      if (i === src.length) break
      const off = src[i] | src[i + 1] << 8; i += 2
      const cnt = len(tok & 15) + 4
      if (!off || off > j || j + cnt > n) throw Error('Invalid LZ4 match')
      for (let k = 0; k < cnt; k++, j++) out[j] = out[j - off]
    }
    return out
  }
  const chunks = []
  for (let p = 32; p + 16 <= bytes.length;) {
    const tag = dec.decode(bytes.subarray(p, p + 4)), c = view.getUint32(p + 4, true), u = view.getUint32(p + 8, true)
    p += 16
    if (tag.startsWith('END')) break
    const n = c || u
    if (p + n > bytes.length) throw Error('Invalid chunk size')
    const raw = bytes.subarray(p, p + n); p += n
    if (c && raw[0] === 0x28 && raw[1] === 0xb5 && raw[2] === 0x2f && raw[3] === 0xfd) throw Error('This .rbxm uses Zstandard compression. In Roblox Studio use "Save to File…" as .rbxmx (XML) instead.')
    if (tag === 'INST' || tag === 'PROP') chunks.push([tag, c ? lz4(raw, u) : raw])
  }
  const reader = b => {
    let p = 0; const d = new DataView(b.buffer, b.byteOffset, b.byteLength)
    return {
      u32() { const x = d.getUint32(p, true); p += 4; return x },
      byte() { if (p >= b.length) throw Error('Truncated'); return b[p++] },
      str() { const n = this.u32(); if (n > b.length - p) throw Error('Invalid string'); const x = dec.decode(b.subarray(p, p + n)); p += n; return x },
      floats(n) {
        if (p + 4 * n > b.length) throw Error('Truncated vector')
        const a = [], tmp = new DataView(new ArrayBuffer(4))
        for (let i = 0; i < n; i++) { let x = 0; for (let k = 0; k < 4; k++) x = (x << 8) | b[p + k * n + i]; tmp.setUint32(0, (x >>> 1) | (x << 31)); a.push(tmp.getFloat32(0)) }
        p += 4 * n; return a
      },
      bytes(n) { const a = b.subarray(p, p + n); p += n; return a },
    }
  }
  const classes = new Map()
  for (const [tag, b] of chunks) if (tag === 'INST') { const r = reader(b), id = r.u32(), name = r.str(); r.byte(); const n = r.u32(); classes.set(id, { name, n }) }
  for (const [tag, b] of chunks) if (tag === 'PROP') {
    const r = reader(b), c = classes.get(r.u32()), name = r.str(), type = r.byte()
    if (!c || !BODY_CLASSES.includes(c.name)) continue
    try {
      if (name === 'Name' && type === 1) c.names = Array.from({ length: c.n }, () => r.str())
      else if (name.toLowerCase() === 'size' && type === 14) { const x = r.floats(c.n), y = r.floats(c.n), z = r.floats(c.n); c.sizes = x.map((v, i) => [v, y[i], z[i]]) }
      else if (name === 'Color3uint8' && type === 26) { const R = r.bytes(c.n), G = r.bytes(c.n), B = r.bytes(c.n); c.colors = [...R].map((v, i) => '#' + [v, G[i], B[i]].map(x => x.toString(16).padStart(2, '0')).join('')) }
    } catch { /* ignore malformed property */ }
  }
  const parts = {}
  for (const c of classes.values()) for (let i = 0; i < (c.names?.length || 0); i++) {
    const name = c.names[i]
    if (!R6_PARTS.includes(name) || parts[name]) continue
    const size = c.sizes?.[i]
    parts[name] = { size: size?.every(v => Number.isFinite(v) && v > 0 && v < 100) ? size : undefined, color: c.colors?.[i] }
  }
  return { parts }
}

const STYLE_TO_EASE = (style, dir) => ({ 0: 'linear', 1: 'step', 2: 'elastic', 3: dir === 0 ? 'in' : dir === 1 ? 'out' : 'smooth', 4: 'bounce', 5: 'smooth' }[style] || 'smooth')
/** Apply a parsed KeyframeSequence to an R6 rig. */
export function applyAnimation(ed, rig, anim, startFrame = ed.start) {
  const bones = rigBones(rig)
  for (const b of Object.values(bones)) rb(b).keys = {}
  let last = startFrame
  for (const kf of anim.keyframes) {
    const f = startFrame + Math.round(kf.time * ed.fps)
    last = Math.max(last, f)
    for (const [name, pose] of Object.entries(kf.poses)) {
      const bone = bones[name]
      if (!bone) continue
      setBoneFromDelta(bone, robloxToBone(name, pose.m))
      rb(bone).keys[f] = { p: bone.position.toArray(), q: bone.quaternion.toArray(), s: [1, 1, 1], e: STYLE_TO_EASE(pose.style, pose.dir) }
    }
  }
  ed.end = Math.max(ed.end, last)
  return { frames: anim.keyframes.length, last }
}

// ======================= EXPORT =======================

const EASE_TO_STYLE = { linear: [0, 0], step: [1, 0], elastic: [2, 1], smooth: [3, 2], in: [3, 0], out: [3, 1], bounce: [4, 1], back: [3, 1] }
const n = v => (Math.abs(v) < 1e-9 ? 0 : +v.toFixed(6))

/** Collect per-frame Roblox joint transforms for every keyed frame of the rig. */
export function collectRigFrames(ed, rig) {
  const bones = rigBones(rig)
  const frames = [...new Set(Object.values(bones).flatMap(b => Object.keys(rb(b).keys).map(Number)))].sort((a, b) => a - b)
  if (!frames.length) throw Error('This rig has no keyframes yet. Pose it and press Insert Keyframe (I).')
  const tmp = new T.Object3D()
  return frames.map(f => {
    const poses = {}
    for (const part of R6_PARTS) {
      const b = bones[part]
      if (!b) continue
      const k = sampleKeys(rb(b).keys, f)
      tmp.position.fromArray(k ? k.p : R6[part].pivot); tmp.quaternion.fromArray(k ? k.q : [0, 0, 0, 1])
      const D = boneDelta({ userData: b.userData, position: tmp.position, quaternion: tmp.quaternion })
      const own = rb(b).keys[f]
      poses[part] = { m: boneToRoblox(part, D), ease: own?.e || 'smooth', keyed: !!own }
    }
    return { frame: f, time: (f - frames[0]) / ed.fps, poses }
  })
}

/** KeyframeSequence instance for the rig's animation. */
export function keyframeSequenceInst(ed, rig, { name = 'RuBlenderAnimation', loop = true, priority = 2 } = {}) {
  const frames = collectRigFrames(ed, rig)
  const pose = (pname, m, ease, kids = []) => {
    const [style, dir] = EASE_TO_STYLE[ease] || EASE_TO_STYLE.smooth
    return new Inst('Pose', { Name: P.string(pname), CFrame: P.cframe(m), EasingDirection: P.token(dir), EasingStyle: P.token(style), Weight: P.float(1) }, kids)
  }
  return new Inst('KeyframeSequence', { Name: P.string(name), Loop: P.bool(loop), Priority: P.token(priority) }, frames.map(fr => {
    const limbs = R6_PARTS.filter(p => p !== 'Torso').map(p => pose(p, fr.poses[p].m, fr.poses[p].ease))
    const torso = pose('Torso', fr.poses.Torso.m, fr.poses.Torso.ease, limbs)
    return new Inst('Keyframe', { Name: P.string('Keyframe'), Time: P.float(fr.time) }, [pose('HumanoidRootPart', new T.Matrix4(), 'linear', [torso])])
  }))
}

/** Roblox Studio KeyframeSequence (.rbxmx) — import with Animation Editor ▸ Import ▸ From File. */
export function exportKeyframeSequence(ed, rig, opts = {}) { return toRbxmx([keyframeSequenceInst(ed, rig, opts)]) }

/** Lua for the Studio command bar that builds the same KeyframeSequence in ServerStorage. */
export function exportLuaScript(ed, rig, { name = 'RuBlenderAnimation', loop = true } = {}) {
  const frames = collectRigFrames(ed, rig)
  const cfl = m => { const e = m.elements; return `CFrame.new(${[e[12], e[13], e[14], e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]].map(n).join(', ')})` }
  const L = [
    '-- Generated by RuBlender. Paste into the Roblox Studio command bar and press Enter.',
    `local seq = Instance.new("KeyframeSequence")`, `seq.Name = ${JSON.stringify(name)}`, `seq.Loop = ${loop}`, `seq.Priority = Enum.AnimationPriority.Action`,
    'local function pose(parent, name, cf, style, dir) local p = Instance.new("Pose") p.Name = name p.CFrame = cf p.EasingStyle = style p.EasingDirection = dir p.Weight = 1 p.Parent = parent return p end',
  ]
  const styles = ['Linear', 'Constant', 'Elastic', 'Cubic', 'Bounce'], dirs = ['In', 'Out', 'InOut']
  for (const fr of frames) {
    L.push(`do local k = Instance.new("Keyframe") k.Time = ${n(fr.time)} k.Parent = seq`)
    L.push(`  local root = pose(k, "HumanoidRootPart", CFrame.new(), Enum.PoseEasingStyle.Linear, Enum.PoseEasingDirection.In)`)
    const [ts, td] = EASE_TO_STYLE[fr.poses.Torso.ease] || EASE_TO_STYLE.smooth
    L.push(`  local torso = pose(root, "Torso", ${cfl(fr.poses.Torso.m)}, Enum.PoseEasingStyle.${styles[ts]}, Enum.PoseEasingDirection.${dirs[td]})`)
    for (const p of R6_PARTS.filter(p => p !== 'Torso')) {
      const [s, d] = EASE_TO_STYLE[fr.poses[p].ease] || EASE_TO_STYLE.smooth
      L.push(`  pose(torso, ${JSON.stringify(p)}, ${cfl(fr.poses[p].m)}, Enum.PoseEasingStyle.${styles[s]}, Enum.PoseEasingDirection.${dirs[d]})`)
    }
    L.push('end')
  }
  L.push('seq.Parent = game:GetService("ServerStorage")', `print("RuBlender: KeyframeSequence '" .. seq.Name .. "' added to ServerStorage. Right-click it ▸ Save to Roblox to publish.")`)
  return L.join('\n')
}

/** R6 rig model (6 parts + Motor6Ds + Humanoid), placed where the rig stands, optionally with its animation in AnimSaves. */
export function rigModelInst(ed, rig, { animation = true, worldSpace = true } = {}) {
  const bones = rigBones(rig)
  rig.updateWorldMatrix(true, false)
  const place = worldSpace ? rigid(rig.matrixWorld) : new T.Matrix4()
  const local = {}
  local.HumanoidRootPart = new T.Matrix4().makeTranslation(0, 3, 0)
  for (const p of R6_PARTS) { const d = R6[p]; const piv = new T.Vector3(...d.pivot); if (d.parent) piv.add(new T.Vector3(...R6[d.parent].pivot)); const off = new T.Vector3(...d.offset); local[p] = new T.Matrix4().makeTranslation(piv.x + off.x, piv.y + off.y, piv.z + off.z) }
  const sizeOf = p => bones[p]?.userData.rb.bone.size || R6[p].size
  const colorOf = p => '#' + (bones[p]?.children.find(c => c.isMesh)?.material.color.getHexString() || '999999')
  const parts = {}
  parts.HumanoidRootPart = part('Part', { name: 'HumanoidRootPart', cframe: place.clone().multiply(local.HumanoidRootPart), size: [2, 2, 1], transparency: 1, anchored: true, canCollide: false })
  for (const p of R6_PARTS) parts[p] = part('Part', { name: p, cframe: place.clone().multiply(local[p]), size: sizeOf(p), color: colorOf(p), material: 'SmoothPlastic', anchored: false, canCollide: p === 'Torso' || p === 'Head' })
  const motor = (name, p0, p1, c0) => {
    const c1 = local[p0].clone().multiply(c0).premultiply(local[p1].clone().invert())
    return new Inst('Motor6D', { Name: P.string(name), C0: P.cframe(c0), C1: P.cframe(c1), Part0: P.ref(parts[p0]), Part1: P.ref(parts[p1]) })
  }
  parts.HumanoidRootPart.add(motor('RootJoint', 'HumanoidRootPart', 'Torso', R6.Torso.c0))
  for (const p of R6_PARTS) if (p !== 'Torso') parts.Torso.add(motor(R6[p].joint, 'Torso', p, R6[p].c0))
  parts.Head.add(new Inst('SpecialMesh', { Name: P.string('Mesh'), MeshType: P.token(0), Scale: P.vector3([1.25, 1.25, 1.25]) }))
  parts.Head.add(new Inst('Decal', { Name: P.string('face'), Texture: P.content('rbxasset://textures/face.png'), Face: P.token(5) }))
  const model = new Inst('Model', { Name: P.string(rig.name) }, [
    parts.HumanoidRootPart, ...R6_PARTS.map(p => parts[p]),
    new Inst('Humanoid', { Name: P.string('Humanoid'), RigType: P.token(0) }, [new Inst('Animator', { Name: P.string('Animator') })]),
  ])
  model.props.PrimaryPart = P.ref(parts.HumanoidRootPart)
  if (animation && Object.values(bones).some(b => Object.keys(rb(b).keys).length)) {
    model.add(new Inst('ObjectValue', { Name: P.string('AnimSaves'), Value: P.ref(null) }, [keyframeSequenceInst(ed, rig, { name: rig.name + ' Animation', loop: true })]))
  }
  return model
}

/** R6 rig model as .rbxmx so a rig made here can be opened in Studio. */
export function exportRigModel(rig, ed) { return toRbxmx([rigModelInst(ed, rig, { animation: !!ed, worldSpace: false })]) }

const SHAPE_OF = { Cube: 'Block', 'Rounded Cube': 'Block', Plane: 'Block', Grid: 'Block', 'UV Sphere': 'Ball', 'Ico Sphere': 'Ball', Cylinder: 'Cylinder', Wedge: 'Wedge' }
function robloxMaterial(mat) {
  if (mat?.userData?.rbxMaterial) return mat.userData.rbxMaterial
  if (!mat) return 'Plastic'
  if (mat.emissive && mat.emissiveIntensity > 0.5 && mat.emissive.getHex()) return 'Neon'
  if (mat.transparent && mat.opacity < 0.9) return 'Glass'
  if (mat.metalness > 0.6) return 'Metal'
  return mat.roughness < 0.3 ? 'SmoothPlastic' : 'Plastic'
}
const PARTICLE_TEX = { circle: 'rbxasset://textures/particles/sparkles_main.dds', star: 'rbxasset://textures/particles/sparkles_main.dds', spark: 'rbxasset://textures/particles/fire_sparks_main.dds', flame: 'rbxasset://textures/particles/fire_main.dds', smoke: 'rbxasset://textures/particles/smoke_main.dds' }

/** Roblox instances for one scene mesh (approximated by a Part / WedgePart). */
const EXACT = { Cube: 1, 'UV Sphere': 1, 'Ico Sphere': 1, Cylinder: 1, Wedge: 1, Plane: 1 }
const MAX_TRIS = 10000

// Round solids can use Roblox's own curved surfaces without a hosted MeshId.
function roundModel(m, look, scale) {
  const { type, params: p = {} } = rb(m).prim
  const unit = Math.abs(scale.x)
  if (!unit || Math.abs(unit - scale.y) > 1e-5 || Math.abs(unit - scale.z) > 1e-5) return
  const pieces = [], vec = (x, y, z) => new T.Vector3(x, y, z)
  const add = (shape, center, dims, axis) => {
    const cf = rigid(m.matrixWorld, center)
    if (axis) cf.multiply(new T.Matrix4().makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(vec(1, 0, 0), axis)))
    pieces.push(part('Part', { name: m.name, cframe: cf, size: dims.map(v => unit * v), shape, ...look }))
  }
  const ball = (v, d) => add(0, v, [d, d, d])
  const tube = (a, b, d) => {
    const dir = b.clone().sub(a)
    if (dir.length() > 1e-6) add(2, a.clone().lerp(b, 0.5), [dir.length(), d, d], dir.normalize())
  }
  if (type === 'Circle') {
    const d = 2 * (p.radius ?? 1)
    add(2, vec(0, 0, 0), [0.001 / unit, d, d], vec(0, 1, 0))
    return pieces[0]
  }
  // Overlapping solids would show through transparent materials.
  if (look.transparency > 0) return
  if (type === 'Capsule') {
    const h = (p.length ?? 1) / 2, d = 2 * (p.radius ?? 0.5)
    const a = vec(0, -h, 0), b = vec(0, h, 0)
    tube(a, b, d)
    ball(a, d)
    if (h) ball(b, d)
  } else if (type === 'Torus') {
    const r = p.major ?? 1, d = 2 * (p.minor ?? 0.25)
    const steps = Math.min(96, Math.max(48, p.segments ?? 48))
    const at = t => vec(r * Math.cos(t), 0, r * Math.sin(t))
    for (let i = 0; i < steps; i++) {
      const a = at(2 * Math.PI * i / steps)
      tube(a, at(2 * Math.PI * (i + 1) / steps), d)
      ball(a, d)
    }
  } else if (type === 'Rounded Cube') {
    const side = p.size ?? 2, d = Math.min(side, 2 * (p.radius ?? 0.25)), h = (side - d) / 2
    if (h <= 0) ball(vec(0, 0, 0), side)
    else if (d <= 0) add(1, vec(0, 0, 0), [side, side, side])
    else {
      for (const axis of ['x', 'y', 'z']) {
        const size = vec(2*h, 2*h, 2*h)
        size[axis] = side
        add(1, vec(0, 0, 0), size.toArray())
      }
      for (const x of [-h, h]) for (const y of [-h, h]) for (const z of [-h, h]) {
        const corner = vec(x, y, z)
        ball(corner, d)
        for (const axis of ['x', 'y', 'z']) if (corner[axis] < 0) {
          const end = corner.clone()
          end[axis] = h
          tube(corner, end, d)
        }
      }
    }
  } else return
  return new Inst('Model', { Name: P.string(m.name) }, pieces)
}

// Bend the midpoint of a shared edge toward the surface implied by its
// endpoint tangents. Keep open borders and sharp creases in place.
function refineSurface(g) {
  if (triCount(g) * 4 > MAX_TRIS) return g
  const mesh = weld(g, 1e-5)
  mesh.computeVertexNormals()
  const { position, normal } = mesh.attributes, ids = mesh.index.array
  const vertices = Array.from({ length: position.count }, (_, i) => new T.Vector3().fromBufferAttribute(position, i))
  const edges = new Map(), faces = []
  const key = (a, b) => Math.min(a, b) * position.count + Math.max(a, b)
  for (let i = 0; i < ids.length; i += 3) {
    const a = ids[i], b = ids[i + 1], c = ids[i + 2]
    const n = T.Triangle.getNormal(vertices[a], vertices[b], vertices[c], new T.Vector3())
    if (!n.lengthSq()) continue
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const k = key(u, v)
      if (!edges.has(k)) edges.set(k, { u, v, normals: [] })
      edges.get(k).normals.push(n)
    }
    faces.push([a, b, c])
  }
  let bent = false
  for (const edge of edges.values()) {
    const { u, v, normals } = edge
    const mid = vertices[u].clone().lerp(vertices[v], 0.5)
    if (normals.length === 2 && normals[0].dot(normals[1]) > 0.5) {
      const a = new T.Vector3().fromBufferAttribute(normal, u)
      const b = new T.Vector3().fromBufferAttribute(normal, v)
      const delta = vertices[v].clone().sub(vertices[u])
      if (a.dot(b) > 0.5 && a.dot(b) < 0.99999 && normals.every(n => n.dot(a) > 0.8 && n.dot(b) > 0.8)) {
        mid.addScaledVector(a, -delta.dot(a) / 8).addScaledVector(b, delta.dot(b) / 8)
        bent = true
      }
    }
    edge.id = vertices.push(mid) - 1
  }
  if (!bent) return g
  const out = []
  for (const [a, b, c] of faces) {
    const x = edges.get(key(a, b)).id, y = edges.get(key(b, c)).id, z = edges.get(key(c, a)).id
    out.push(a, x, z, x, b, y, z, y, c, x, y, z)
  }
  return new T.BufferGeometry().setFromPoints(vertices).setIndex(out)
}

function meshPart(m, smooth) {
  m.updateWorldMatrix(true, false)
  const d = rb(m), mat = Array.isArray(m.material) ? m.material[0] : m.material
  const look = { color: '#' + (mat?.color?.getHexString() || 'a3a2a5'), material: robloxMaterial(mat), transparency: mat?.transparent ? 1 - mat.opacity : 0, reflectance: mat?.metalness > 0.8 ? 0.2 : 0 }
  const s = new T.Vector3(); m.matrixWorld.decompose(new T.Vector3(), new T.Quaternion(), s)
  if (smooth && d.prim && !d.mods?.length) {
    const rounded = roundModel(m, look, s)
    if (rounded) return rounded
  }
  const exact = d.prim && EXACT[d.prim.type] && !d.mods?.length &&
    (d.prim.type !== 'Cylinder' || Math.abs(s.x - s.z) < 1e-3)
  if (!exact && triCount(m.geometry) > 0) return triangleModel(m, look, smooth)
  // simple shapes become one part
  const g = m.geometry; g.computeBoundingBox()
  const bb = g.boundingBox, center = bb.getCenter(new T.Vector3()), size = bb.getSize(new T.Vector3())
  size.multiply(new T.Vector3(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z)))
  const type = SHAPE_OF[d.prim?.type] || 'Block'
  let cf = rigid(m.matrixWorld, center), dims = size.toArray(), cls = 'Part', shape = 1
  if (type === 'Ball') {
    // Ball Parts force equal dimensions. A sphere SpecialMesh follows its parent's size.
    const diameter = 2 * (d.prim.params?.radius ?? g.boundingSphere?.radius ?? 1)
    dims = s.toArray().map(axis => Math.abs(axis) * diameter)
    if (Math.max(...dims) - Math.min(...dims) > 1e-5) {
      const sphere = new Inst('SpecialMesh', { Name: P.string('Mesh'), MeshType: P.token(3), Scale: P.vector3([1, 1, 1]) })
      return part('Part', { name: m.name, cframe: cf, size: dims, ...look }, [sphere])
    }
    shape = 0
  }
  else if (type === 'Cylinder') { const dd = Math.max(size.x, size.z); dims = [size.y, dd, dd]; shape = 2; cf = cf.multiply(new T.Matrix4().makeRotationZ(Math.PI / 2)) }
  else if (type === 'Wedge') cls = 'WedgePart'
  return part(cls, { name: m.name, cframe: cf, size: dims, shape, ...look })
}

function triCount(g) { return (g.index ? g.index.count : g.getAttribute('position')?.count || 0) / 3 }

// Keep dense meshes within the wedge budget by merging nearby vertices.
// Average each cell's original positions so the surface stays off the grid.
function reduceForRoblox(g) {
  const pos = g.getAttribute('position'), bounds = new T.Box3().setFromBufferAttribute(pos)
  const size = bounds.getSize(new T.Vector3()), p = new T.Vector3()
  for (let steps = 64; steps >= 1; steps = Math.floor(steps * 0.8)) {
    const cells = new Map(), ids = new Uint32Array(pos.count), vertices = []
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i)
      const x = Math.round(steps * (p.x - bounds.min.x) / (size.x || 1))
      const y = Math.round(steps * (p.y - bounds.min.y) / (size.y || 1))
      const z = Math.round(steps * (p.z - bounds.min.z) / (size.z || 1))
      const key = (x * (steps + 1) + y) * (steps + 1) + z
      if (!cells.has(key)) cells.set(key, vertices.push({ sum: new T.Vector3(), count: 0 }) - 1)
      const id = cells.get(key)
      ids[i] = id
      vertices[id].sum.add(p)
      vertices[id].count++
    }
    const faces = [], seen = new Set()
    const at = i => ids[g.index ? g.index.getX(i) : i]
    for (let i = 0; i < (g.index?.count ?? pos.count); i += 3) {
      const a = at(i), b = at(i + 1), c = at(i + 2)
      if (a === b || b === c || a === c) continue
      const key = [a, b, c].sort().join(',')
      if (seen.has(key)) continue
      seen.add(key)
      faces.push(a, b, c)
      if (seen.size > MAX_TRIS) break
    }
    if (seen.size && seen.size <= MAX_TRIS)
      return new T.BufferGeometry().setFromPoints(vertices.map(v => v.sum.divideScalar(v.count))).setIndex(faces)
  }
  throw Error('Could not simplify this mesh for Roblox. Reduce its triangle count and try again.')
}

/** Rebuild an arbitrary mesh in Roblox: every triangle = 2 thin WedgeParts, grouped in a Model. */
function triangleModel(m, look, smooth) {
  const g = triCount(m.geometry) > MAX_TRIS ? reduceForRoblox(m.geometry) : smooth ? refineSurface(m.geometry) : m.geometry
  const pos = g.getAttribute('position'), idx = g.index
  const A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3()
  const parts = []
  const n = triCount(g)
  for (let t = 0; t < n; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2
    A.fromBufferAttribute(pos, i0).applyMatrix4(m.matrixWorld)
    B.fromBufferAttribute(pos, i1).applyMatrix4(m.matrixWorld)
    C.fromBufferAttribute(pos, i2).applyMatrix4(m.matrixWorld)
    for (const w of triangleWedges(A.clone(), B.clone(), C.clone())) parts.push(part('WedgePart', { name: 'Tri', cframe: w.cf, size: w.size, ...look }))
  }
  return new Inst('Model', { Name: P.string(m.name) }, parts)
}

const THICK = 0.001
/** Classic two-wedge triangle (longest edge split by the foot of the opposite corner). */
function triangleWedges(a, b, c) {
  let ab = b.clone().sub(a), ac = c.clone().sub(a), bc = c.clone().sub(b)
  const abd = ab.dot(ab), acd = ac.dot(ac), bcd = bc.dot(bc)
  if (abd >= acd && abd > bcd) [c, a] = [a, c]
  else if (acd > bcd && acd > abd) [a, b] = [b, a]
  ab = b.clone().sub(a); ac = c.clone().sub(a); bc = c.clone().sub(b)
  const right = ac.clone().cross(ab)
  if (right.lengthSq() < 1e-12) return [] // degenerate
  right.normalize()
  const up = bc.clone().cross(right).normalize(), back = bc.clone().normalize()
  const height = Math.abs(ab.dot(up))
  if (height < 1e-5) return []
  const mk = (p, x, y, z) => new T.Matrix4().makeBasis(x, y, z).setPosition(p)
  const out = []
  const l0 = Math.abs(ab.dot(back)), l1 = Math.abs(ac.dot(back))
  if (l0 > 1e-5) out.push({ cf: mk(a.clone().add(b).multiplyScalar(0.5), right, up, back), size: [THICK, height, l0] })
  if (l1 > 1e-5) out.push({ cf: mk(a.clone().add(c).multiplyScalar(0.5), right.clone().negate(), up, back.clone().negate()), size: [THICK, height, l1] })
  return out
}

function vfxPart(o) {
  const v = rb(o).vfx
  o.updateWorldMatrix(true, false)
  const emitter = new Inst('ParticleEmitter', {
    Name: P.string(o.name), Enabled: P.bool(v.enabled !== false), Rate: P.float(v.rate), Lifetime: P.numberRange(...v.lifetime), Speed: P.numberRange(...v.speed),
    SpreadAngle: P.vector2(v.spread, v.spread), Acceleration: P.vector3([0, v.gravity, 0]), Drag: P.float(v.drag || 0),
    Size: P.numberSeq([[0, v.size[0]], [1, v.size[1]]]), Transparency: P.numberSeq([[0, 1 - v.opacity[0]], [1, 1 - v.opacity[1]]]),
    Color: P.colorSeq([[0, v.colors[0]], [1, v.colors[1]]]), LightEmission: P.float(v.additive ? 1 : 0), Texture: P.content(PARTICLE_TEX[v.shape] || PARTICLE_TEX.circle),
    EmissionDirection: P.token(1), Rotation: P.numberRange(0, 360), RotSpeed: P.numberRange(-v.spin || 0, v.spin || 0), LockedToPart: P.bool(false), ZOffset: P.float(0),
  })
  const kids = [emitter]
  if (v.light) kids.push(new Inst('PointLight', { Name: P.string('Glow'), Color: P.color3(v.colors[0]), Brightness: P.float(1.5), Range: P.float(8), Shadows: P.bool(false) }))
  return part('Part', { name: o.name, cframe: rigid(o.matrixWorld), size: [0.4, 0.4, 0.4], transparency: 1, canCollide: false }, kids)
}

function lightPart(o) {
  const L = rb(o).light
  if (L.type === 'sun') return null
  o.updateWorldMatrix(true, false)
  const light = L.type === 'spot'
    ? new Inst('SpotLight', { Name: P.string('Light'), Color: P.color3(L.color), Brightness: P.float(Math.min(10, L.intensity / 20)), Range: P.float(L.distance || 16), Angle: P.float(L.angle * 2), Face: P.token(5), Shadows: P.bool(!!L.shadow) })
    : new Inst('PointLight', { Name: P.string('Light'), Color: P.color3(L.color), Brightness: P.float(Math.min(10, L.intensity / 20)), Range: P.float(L.distance || 16), Shadows: P.bool(!!L.shadow) })
  return part('Part', { name: o.name, cframe: rigid(o.matrixWorld), size: [0.5, 0.5, 0.5], transparency: 1, canCollide: false }, [light])
}

/**
 * Whole scene (or the given rigs) as Roblox instances: rigs with animation, meshes as Parts,
 * lights, VFX as ParticleEmitters and sounds as Sound objects.
 */
export function sceneInst(ed, { only, smooth = false } = {}) {
  const out = []
  const visit = o => {
    if (!o.visible) return
    const d = rb(o)
    if (d?.kind === 'rig') { out.push(rigModelInst(ed, o)); return }
    if (d?.kind === 'mesh' && o.isMesh) out.push(meshPart(o, smooth))
    else if (d?.kind === 'vfx') out.push(vfxPart(o))
    else if (d?.kind === 'light') { const l = lightPart(o); if (l) out.push(l) }
    else if (d?.kind === 'sound') out.push(new Inst('Sound', { Name: P.string(o.name), SoundId: P.content(''), Volume: P.float(d.sfx.volume ?? 0.5), PlaybackSpeed: P.float(d.sfx.pitch ?? 1), Looped: P.bool(!!d.sfx.loop) }))
    for (const c of o.children) if (c.userData?.rb) visit(c)
  }
  for (const o of only || ed.world.children) if (o.userData?.rb) visit(o)
  return out
}

/** Place files have a Workspace service above the scene model. */
export function exportRoblox(ed, { rig, format = 'rbxm', name, smooth = false } = {}) {
  let roots
  if (rig) roots = [rigModelInst(ed, rig)]
  else {
    const items = sceneInst(ed, { smooth })
    if (!items.length) throw Error('Nothing to export: the scene is empty.')
    roots = [new Inst('Model', { Name: P.string(name || ed.projectName || 'RuBlender') }, items)]
  }
  if (format === 'rbxl' || format === 'rbxlx') roots = [new Inst('Workspace', { Name: P.string('Workspace') }, roots)]
  return format === 'rbxmx' || format === 'rbxlx' ? toRbxmx(roots) : toRbxm(roots)
}
