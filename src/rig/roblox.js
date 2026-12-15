import * as T from 'three'
import { R6, R6_PARTS, rigBones, boneDelta, boneToRoblox, robloxToBone, setBoneFromDelta } from './r6.js'
import { rb, sampleKeys } from '../core/editor.js'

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
const esc = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c])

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

function cframeXml(m) {
  const e = m.elements
  return `<CoordinateFrame name="CFrame"><X>${n(e[12])}</X><Y>${n(e[13])}</Y><Z>${n(e[14])}</Z><R00>${n(e[0])}</R00><R01>${n(e[4])}</R01><R02>${n(e[8])}</R02><R10>${n(e[1])}</R10><R11>${n(e[5])}</R11><R12>${n(e[9])}</R12><R20>${n(e[2])}</R20><R21>${n(e[6])}</R21><R22>${n(e[10])}</R22></CoordinateFrame>`
}

/** Roblox Studio KeyframeSequence (.rbxmx) — import with Animation Editor ▸ Import ▸ From File. */
export function exportKeyframeSequence(ed, rig, { name = 'RuBlenderAnimation', loop = true, priority = 2 } = {}) {
  const frames = collectRigFrames(ed, rig)
  let ref = 0
  const R = () => 'RBX' + (ref++).toString(16).toUpperCase().padStart(8, '0')
  const pose = (pname, m, ease, kids = '') => {
    const [style, dir] = EASE_TO_STYLE[ease] || EASE_TO_STYLE.smooth
    return `<Item class="Pose" referent="${R()}"><Properties>${cframeXml(m)}<token name="EasingDirection">${dir}</token><token name="EasingStyle">${style}</token><string name="Name">${esc(pname)}</string><float name="Weight">1</float></Properties>${kids}</Item>`
  }
  const kfs = frames.map(fr => {
    const limbs = R6_PARTS.filter(p => p !== 'Torso').map(p => pose(p, fr.poses[p].m, fr.poses[p].ease)).join('')
    const torso = pose('Torso', fr.poses.Torso.m, fr.poses.Torso.ease, limbs)
    const root = pose('HumanoidRootPart', new T.Matrix4(), 'linear', torso)
    return `<Item class="Keyframe" referent="${R()}"><Properties><string name="Name">Keyframe</string><float name="Time">${n(fr.time)}</float></Properties>${root}</Item>`
  }).join('\n')
  return `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<External>null</External><External>nil</External>
<Item class="KeyframeSequence" referent="${R()}"><Properties><bool name="Loop">${loop}</bool><token name="Priority">${priority}</token><string name="Name">${esc(name)}</string></Properties>
${kfs}
</Item>
</roblox>`
}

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

/** R6 rig model as .rbxmx (6 parts + Motor6D joints + Humanoid) so a rig made here can be opened in Studio. */
export function exportRigModel(rig) {
  const bones = rigBones(rig)
  let ref = 0
  const R = () => 'RBX' + (ref++).toString(16).toUpperCase().padStart(8, '0')
  const refs = { HumanoidRootPart: R() }
  for (const p of R6_PARTS) refs[p] = R()
  const world = {}
  // rest-pose world CFrames (rig space)
  world.HumanoidRootPart = new T.Matrix4().makeTranslation(0, 3, 0)
  for (const p of R6_PARTS) { const d = R6[p]; let piv = new T.Vector3(...d.pivot); if (d.parent) piv.add(new T.Vector3(...R6[d.parent].pivot)); const off = new T.Vector3(...d.offset); world[p] = new T.Matrix4().makeTranslation(piv.x + off.x, piv.y + off.y, piv.z + off.z) }
  const cfx = (nm, m) => { const e = m.elements; return `<CoordinateFrame name="${nm}"><X>${n(e[12])}</X><Y>${n(e[13])}</Y><Z>${n(e[14])}</Z><R00>${n(e[0])}</R00><R01>${n(e[4])}</R01><R02>${n(e[8])}</R02><R10>${n(e[1])}</R10><R11>${n(e[5])}</R11><R12>${n(e[9])}</R12><R20>${n(e[2])}</R20><R21>${n(e[6])}</R21><R22>${n(e[10])}</R22></CoordinateFrame>` }
  const col = hex => (0xff000000 | new T.Color(hex).getHex()) >>> 0
  const part = (name, size, color, transparency = 0, kids = '') => `<Item class="Part" referent="${refs[name]}"><Properties><bool name="Anchored">${name === 'HumanoidRootPart'}</bool><bool name="CanCollide">${name === 'HumanoidRootPart' || name === 'Torso'}</bool>${cfx('CFrame', world[name])}<Color3uint8 name="Color3uint8">${col(color)}</Color3uint8><string name="Name">${name}</string><float name="Transparency">${transparency}</float><Vector3 name="size"><X>${size[0]}</X><Y>${size[1]}</Y><Z>${size[2]}</Z></Vector3></Properties>${kids}</Item>`
  const motor = (name, p0, p1, c0) => {
    const c1 = new T.Matrix4().copy(world[p0]).multiply(c0).premultiply(new T.Matrix4().copy(world[p1]).invert())
    return `<Item class="Motor6D" referent="${R()}"><Properties>${cfx('C0', c0)}${cfx('C1', c1)}<string name="Name">${name}</string><Ref name="Part0">${refs[p0]}</Ref><Ref name="Part1">${refs[p1]}</Ref></Properties></Item>`
  }
  const sizeOf = p => bones[p]?.userData.rb.bone.size || R6[p].size
  const colorOf = p => '#' + (bones[p]?.children.find(c => c.isMesh)?.material.color.getHexString() || '999999')
  const torsoJoints = R6_PARTS.filter(p => p !== 'Torso').map(p => motor(R6[p].joint, 'Torso', p, R6[p].c0)).join('')
  const headMesh = `<Item class="SpecialMesh" referent="${R()}"><Properties><token name="MeshType">0</token><string name="Name">Mesh</string><Vector3 name="Scale"><X>1.25</X><Y>1.25</Y><Z>1.25</Z></Vector3></Properties></Item>`
  const body = [
    part('HumanoidRootPart', [2, 2, 1], '#a3a2a5', 1, motor('RootJoint', 'HumanoidRootPart', 'Torso', R6.Torso.c0)),
    part('Torso', sizeOf('Torso'), colorOf('Torso'), 0, torsoJoints),
    part('Head', sizeOf('Head'), colorOf('Head'), 0, headMesh),
    ...R6_PARTS.filter(p => p !== 'Torso' && p !== 'Head').map(p => part(p, sizeOf(p), colorOf(p))),
  ].join('\n')
  return `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<Item class="Model" referent="${R()}"><Properties><string name="Name">${esc(rig.name)}</string><Ref name="PrimaryPart">${refs.HumanoidRootPart}</Ref></Properties>
${body}
<Item class="Humanoid" referent="${R()}"><Properties><string name="Name">Humanoid</string><token name="RigType">0</token></Properties><Item class="Animator" referent="${R()}"><Properties><string name="Name">Animator</string></Properties></Item></Item>
</Item>
</roblox>`
}
