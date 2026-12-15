import * as T from 'three'
import { rb } from '../core/editor.js'

/**
 * Classic R6 body. All coordinates are Roblox rig space (studs, Y up, character faces -Z).
 * Joint data mirrors the standard Motor6D C0/C1 values so poses export 1:1 to Roblox.
 */
const cf = (x, y, z, r00, r01, r02, r10, r11, r12, r20, r21, r22) => new T.Matrix4().set(r00, r01, r02, x, r10, r11, r12, y, r20, r21, r22, z, 0, 0, 0, 1)
export const R6 = {
  Torso: { parent: null, joint: 'RootJoint', size: [2, 2, 1], pivot: [0, 3, 0], offset: [0, 0, 0], color: '#0d69ac', c0: cf(0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 1, 0) },
  Head: { parent: 'Torso', joint: 'Neck', size: [2, 1, 1], pivot: [0, 1, 0], offset: [0, 0.5, 0], color: '#f5cd30', c0: cf(0, 1, 0, -1, 0, 0, 0, 0, 1, 0, 1, 0) },
  'Right Arm': { parent: 'Torso', joint: 'Right Shoulder', size: [1, 2, 1], pivot: [1, 0.5, 0], offset: [0.5, -0.5, 0], color: '#f5cd30', c0: cf(1, 0.5, 0, 0, 0, 1, 0, 1, 0, -1, 0, 0) },
  'Left Arm': { parent: 'Torso', joint: 'Left Shoulder', size: [1, 2, 1], pivot: [-1, 0.5, 0], offset: [-0.5, -0.5, 0], color: '#f5cd30', c0: cf(-1, 0.5, 0, 0, 0, -1, 0, 1, 0, 1, 0, 0) },
  'Right Leg': { parent: 'Torso', joint: 'Right Hip', size: [1, 2, 1], pivot: [1, -1, 0], offset: [-0.5, -1, 0], color: '#a4bd47', c0: cf(1, -1, 0, 0, 0, 1, 0, 1, 0, -1, 0, 0) },
  'Left Leg': { parent: 'Torso', joint: 'Left Hip', size: [1, 2, 1], pivot: [-1, -1, 0], offset: [0.5, -1, 0], color: '#a4bd47', c0: cf(-1, -1, 0, 0, 0, -1, 0, 1, 0, 1, 0, 0) },
}
export const R6_PARTS = Object.keys(R6)

function faceTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256
  const g = c.getContext('2d')
  g.fillStyle = '#111'
  g.beginPath(); g.ellipse(92, 100, 13, 24, 0, 0, 7); g.fill()
  g.beginPath(); g.ellipse(164, 100, 13, 24, 0, 0, 7); g.fill()
  g.lineWidth = 12; g.lineCap = 'round'; g.strokeStyle = '#111'
  g.beginPath(); g.arc(128, 128, 62, 0.25 * Math.PI, 0.75 * Math.PI); g.stroke()
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace
  return t
}
function headGeometry(size) {
  // Rounded cylinder like the default head mesh (≈1.25 × part height)
  const r = 0.625 * size[0] / 2, h = 1.25 * size[1], e = Math.min(r, h) * 0.32
  const pts = [new T.Vector2(0, -h / 2)]
  for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + i / 6 * Math.PI / 2; pts.push(new T.Vector2(r - e + Math.cos(a) * e, -h / 2 + e + Math.sin(a) * e)) }
  for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2; pts.push(new T.Vector2(r - e + Math.cos(a) * e, h / 2 - e + Math.sin(a) * e)) }
  pts.push(new T.Vector2(0, h / 2))
  const g = new T.LatheGeometry(pts, 32)
  return g
}

/** Build an R6 rig. opts.parts: { [part]: {size, color} } from an imported model. */
export function buildR6(ed, opts = {}) {
  const rig = new T.Group()
  rig.name = opts.name || 'R6 Rig'
  ed.register(rig, 'rig', { rig: { type: 'R6' } })
  rig.position.set(...(opts.position || [0, 0, 0]))
  rig.rotation.y = opts.facing ?? Math.PI // face the default camera
  const bones = {}
  for (const name of R6_PARTS) {
    const def = R6[name], spec = opts.parts?.[name] || {}
    const size = spec.size || def.size
    const bone = new T.Group()
    bone.name = name
    ed.register(bone, 'bone', { bone: { part: name } })
    bone.name = name // keep exact Roblox part name (may duplicate across rigs; rigs are scoped)
    bone.position.set(...def.pivot)
    // limbs are inset 1% on X/Z so their faces never sit coplanar with the torso (no z-fighting while posing)
    const geo = name === 'Head' ? headGeometry(size) : name === 'Torso' ? new T.BoxGeometry(...size) : new T.BoxGeometry(size[0] * 0.99, size[1], size[2] * 0.99)
    const mat = new T.MeshStandardMaterial({ color: spec.color || def.color, roughness: 0.55, metalness: 0 })
    const mesh = new T.Mesh(geo, mat)
    mesh.name = name + ' Mesh'
    // scale-aware offset so custom sizes still hang from the joint
    const off = def.offset.map((v, i) => def.size[i] ? v * size[i] / def.size[i] : v)
    mesh.position.set(...off)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.userData.rigPart = name
    bone.add(mesh)
    if (name === 'Head' && opts.face !== false) {
      const r = 0.625 * size[0] / 2 + 0.004, hh = 1.25 * size[1] * 0.72
      const face = new T.Mesh(new T.CylinderGeometry(r, r, hh, 24, 1, true, Math.PI - 0.95, 1.9), new T.MeshStandardMaterial({ map: faceTexture(), transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }))
      face.userData.rigPart = name
      mesh.add(face)
    }
    rb(bone).rest = { p: [...def.pivot] }
    rb(bone).bone.size = [...size]
    bones[name] = bone
  }
  rig.add(bones.Torso)
  for (const name of R6_PARTS) if (R6[name].parent) bones[R6[name].parent].add(bones[name])
  ed.decorate(rig)
  ed.attach(rig, opts.parent)
  return rig
}

export function rigBones(rig) {
  const out = {}
  rig.traverse(o => { if (o.userData.rb?.kind === 'bone') out[o.userData.rb.bone.part] = o })
  return out
}
export function findRig(o) { while (o && o.userData?.rb?.kind !== 'rig') o = o.parent; return o || null }

/** Bone pose delta in parent-joint space: D = Tr(d) · R  (d = offset from rest pivot). */
export function boneDelta(bone) {
  const part = rb(bone).bone.part, rest = R6[part].pivot
  const d = bone.position.clone().sub(new T.Vector3(...rest))
  return new T.Matrix4().compose(d, bone.quaternion, new T.Vector3(1, 1, 1))
}
/** Roblox Motor6D.Transform for this bone:  T = Rc0⁻¹ · D · Rc0 */
export function boneToRoblox(part, D) {
  const rc0 = new T.Matrix4().extractRotation(R6[part].c0)
  return rc0.clone().invert().multiply(D).multiply(rc0)
}
export function robloxToBone(part, Tm) {
  const rc0 = new T.Matrix4().extractRotation(R6[part].c0)
  return rc0.clone().multiply(Tm).multiply(rc0.clone().invert())
}
export function setBoneFromDelta(bone, D) {
  const part = rb(bone).bone.part
  const p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3()
  D.decompose(p, q, s)
  bone.position.set(...R6[part].pivot).add(p)
  bone.quaternion.copy(q)
}

// ---------------- Pose presets ----------------
const deg = Math.PI / 180
const E = (x = 0, y = 0, z = 0) => new T.Quaternion().setFromEuler(new T.Euler(x * deg, y * deg, z * deg)).toArray()
function key(bones, frame, part, rot = [0, 0, 0], dpos = [0, 0, 0], ease = 'smooth') {
  const b = bones[part]; if (!b) return
  const rest = R6[part].pivot
  rb(b).keys[frame] = { p: rest.map((v, i) => v + dpos[i]), q: E(...rot), s: [1, 1, 1], e: ease }
}

export const PRESETS = {
  'T-Pose': { length: 1, build(k) { for (const p of R6_PARTS) k(1, p); k(1, 'Right Arm', [0, 0, 90]); k(1, 'Left Arm', [0, 0, -90]) } },
  Idle: {
    length: 80, loop: true, build(k) {
      for (const f of [1, 41, 81]) {
        const up = f === 41
        k(f, 'Torso', [0, 0, 0], [0, up ? -0.04 : 0, 0])
        k(f, 'Head', [up ? 4 : 0, up ? -3 : 3, 0])
        k(f, 'Right Arm', [up ? 3 : -2, 0, up ? 5 : 3])
        k(f, 'Left Arm', [up ? 3 : -2, 0, up ? -5 : -3])
        k(f, 'Right Leg', [0, 0, 0]); k(f, 'Left Leg', [0, 0, 0])
      }
    },
  },
  Walk: {
    length: 32, loop: true, build(k) {
      const A = 35
      const frames = [[1, 1], [9, 0], [17, -1], [25, 0], [33, 1]]
      for (const [f, s] of frames) {
        k(f, 'Right Arm', [A * s, 0, 0], undefined, 'smooth'); k(f, 'Left Arm', [-A * s, 0, 0])
        k(f, 'Right Leg', [-A * s, 0, 0]); k(f, 'Left Leg', [A * s, 0, 0])
        k(f, 'Torso', [0, 4 * s, 0], [0, s === 0 ? 0.08 : 0, 0])
        k(f, 'Head', [0, -3 * s, 0])
      }
    },
  },
  Run: {
    length: 20, loop: true, build(k) {
      const A = 70
      for (const [f, s] of [[1, 1], [6, 0], [11, -1], [16, 0], [21, 1]]) {
        k(f, 'Right Arm', [A * s, 0, 0]); k(f, 'Left Arm', [-A * s, 0, 0])
        k(f, 'Right Leg', [-A * 0.9 * s, 0, 0]); k(f, 'Left Leg', [A * 0.9 * s, 0, 0])
        k(f, 'Torso', [-12, 8 * s, 0], [0, s === 0 ? 0.18 : -0.05, 0])
        k(f, 'Head', [8, -6 * s, 0])
      }
    },
  },
  Jump: {
    length: 40, build(k) {
      const P = (f, t, ra, la, rl, ll, h, ease) => { k(f, 'Torso', [t[0], 0, 0], [0, t[1], 0], ease); k(f, 'Right Arm', ra, undefined, ease); k(f, 'Left Arm', la, undefined, ease); k(f, 'Right Leg', rl, undefined, ease); k(f, 'Left Leg', ll, undefined, ease); k(f, 'Head', h, undefined, ease) }
      P(1, [0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], 'out')
      P(8, [-15, -0.5], [-30, 0, 10], [-30, 0, -10], [40, 0, 0], [40, 0, 0], [10, 0, 0], 'out')
      P(16, [5, 2.2], [170, 0, 10], [170, 0, -10], [-10, 0, 0], [20, 0, 0], [-10, 0, 0], 'in')
      P(28, [0, 0.6], [120, 0, 25], [120, 0, -25], [30, 0, 0], [10, 0, 0], [0, 0, 0], 'in')
      P(34, [-10, -0.3], [-10, 0, 15], [-10, 0, -15], [25, 0, 0], [25, 0, 0], [8, 0, 0], 'smooth')
      P(41, [0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0])
    },
  },
  Wave: {
    length: 48, loop: true, build(k) {
      for (const p of ['Torso', 'Left Arm', 'Right Leg', 'Left Leg']) { k(1, p); k(49, p) }
      k(1, 'Head', [0, 0, 0]); k(25, 'Head', [0, -15, 5]); k(49, 'Head', [0, 0, 0])
      k(1, 'Right Arm', [0, 0, 150]); k(13, 'Right Arm', [0, 0, 125]); k(25, 'Right Arm', [0, 0, 160]); k(37, 'Right Arm', [0, 0, 125]); k(49, 'Right Arm', [0, 0, 150])
    },
  },
  Dance: {
    length: 48, loop: true, build(k) {
      for (const [f, s] of [[1, 1], [13, -1], [25, 1], [37, -1], [49, 1]]) {
        k(f, 'Torso', [0, 20 * s, 6 * s], [0, Math.abs(s) * -0.15 * (f % 24 === 13 ? 1 : 0), 0])
        k(f, 'Right Arm', [s > 0 ? 160 : 20, 0, s > 0 ? 20 : 60])
        k(f, 'Left Arm', [s > 0 ? 20 : 160, 0, s > 0 ? -60 : -20])
        k(f, 'Right Leg', [0, 0, s > 0 ? 15 : 0]); k(f, 'Left Leg', [0, 0, s > 0 ? 0 : -15])
        k(f, 'Head', [0, -15 * s, 0])
      }
    },
  },
  Sit: { length: 1, build(k) { k(1, 'Torso', [0, 0, 0], [0, -1, 0]); k(1, 'Right Leg', [90, 0, 0]); k(1, 'Left Leg', [90, 0, 0]); k(1, 'Right Arm', [40, 0, 0]); k(1, 'Left Arm', [40, 0, 0]); k(1, 'Head') } },
  Punch: {
    length: 24, build(k) {
      for (const p of ['Head', 'Left Leg', 'Right Leg']) { k(1, p); k(25, p) }
      k(1, 'Torso'); k(6, 'Torso', [0, 25, 0]); k(10, 'Torso', [0, -35, 0], undefined, 'out'); k(25, 'Torso')
      k(1, 'Right Arm'); k(6, 'Right Arm', [60, 0, 0]); k(10, 'Right Arm', [90, -10, 0], undefined, 'out'); k(18, 'Right Arm', [90, -10, 0]); k(25, 'Right Arm')
      k(1, 'Left Arm'); k(6, 'Left Arm', [70, 0, -10]); k(25, 'Left Arm')
    },
  },
}

export function applyPreset(ed, rig, name, startFrame = 1) {
  const preset = PRESETS[name]
  if (!preset) throw Error('Unknown preset ' + name)
  const bones = rigBones(rig)
  for (const b of Object.values(bones)) {
    const keys = rb(b).keys
    for (const f of Object.keys(keys)) if (+f >= startFrame && +f <= startFrame + preset.length) delete keys[f]
  }
  preset.build((f, part, rot, dpos, ease) => key(bones, f + startFrame - 1, part, rot, dpos, ease))
  const last = startFrame + preset.length
  if (last > ed.end) ed.end = last
  return preset
}

export function resetPose(rig) {
  for (const [part, b] of Object.entries(rigBones(rig))) { b.position.set(...R6[part].pivot); b.quaternion.identity(); b.scale.set(1, 1, 1) }
}

const MIRROR = { 'Right Arm': 'Left Arm', 'Left Arm': 'Right Arm', 'Right Leg': 'Left Leg', 'Left Leg': 'Right Leg' }
/** Copy the pose of the selected side(s) onto the opposite side. */
export function mirrorPose(rig, fromParts) {
  const bones = rigBones(rig)
  for (const part of fromParts) {
    const to = MIRROR[part]
    if (!to) continue
    const a = bones[part], b = bones[to]
    const q = a.quaternion
    b.quaternion.set(q.x, -q.y, -q.z, q.w)
    const d = a.position.clone().sub(new T.Vector3(...R6[part].pivot))
    b.position.set(...R6[to].pivot).add(new T.Vector3(-d.x, d.y, d.z))
  }
}
