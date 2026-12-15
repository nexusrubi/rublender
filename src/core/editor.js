import * as T from 'three'
import { ensureUV } from './textures.js'
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js'
import { buildPrimitive, primLift, PRIM_ALIASES } from './primitives.js'
import { applyModifiers } from './meshops.js'
import { createEmitter, vfxParams } from '../fx/vfx.js'
import { SFX_PRESETS, sfxDuration } from '../fx/sfx.js'

/** Node kinds whose viewport helpers / runtime children are rebuilt by decorate(). */
export const DECOR_KINDS = ['light', 'camera', 'empty', 'rig', 'vfx', 'sound']

export const uid = () => Math.random().toString(36).slice(2, 10)
export const isNode = o => !!o?.userData?.rb
export const rb = o => o.userData.rb

const helperMat = {
  line: new T.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.85, depthTest: true }),
  lineSel: new T.LineBasicMaterial({ color: 0xff9a1f }),
  lineActive: new T.LineBasicMaterial({ color: 0xffd27a }),
  bulb: new T.MeshBasicMaterial({ color: 0x202020 }),
  bulbSel: new T.MeshBasicMaterial({ color: 0xff9a1f }),
}

export class Editor {
  constructor() {
    this.listeners = {}
    this.scene = new T.Scene()
    this.world = new T.Group(); this.world.name = '__world'
    this.scene.add(this.world)
    this.selection = []
    this.active = null
    this.mode = 'object' // object | edit | pose
    this.frame = 1; this.start = 1; this.end = 120; this.fps = 24
    this.playing = false; this.autoKey = false
    this.undoStack = []; this.redoStack = []
    this.projectName = 'Untitled'
    this.dirty = false
    this.settings = { snap: false, snapStep: 0.25, xray: false }
    this.world.userData.env = { background: '#3a3a3a', ambient: 0.6 }
    this.assets = {} // id -> dataURL (imported audio / images), saved with the project
  }

  // ---------- events ----------
  on(type, fn) { (this.listeners[type] ??= new Set()).add(fn); return () => this.listeners[type].delete(fn) }
  emit(type, data) { this.listeners[type]?.forEach(fn => { try { fn(data) } catch (e) { console.error(e) } }) }

  // ---------- node queries ----------
  nodes(root = this.world) { const out = []; root.traverse(o => { if (o !== root && isNode(o)) out.push(o) }); return out }
  byId(id) { return this.nodes().find(o => rb(o).id === id) }
  byName(name) { return this.nodes().find(o => o.name === name) }
  findAll(name) { return this.nodes().filter(o => o.name === name) }
  uniqueName(base) {
    base = String(base || 'Object').replace(/\.\d{3}$/, '').slice(0, 80)
    const names = new Set(this.nodes().map(o => o.name))
    if (!names.has(base)) return base
    for (let i = 1; ; i++) { const n = base + '.' + String(i).padStart(3, '0'); if (!names.has(n)) return n }
  }
  topLevel(list) { return list.filter(o => !list.some(p => p !== o && isAncestor(p, o))) }

  // ---------- creation ----------
  register(o, kind, extra = {}) {
    o.userData.rb = { id: uid(), kind, keys: {}, ...extra }
    o.name = this.uniqueName(o.name || kind)
    return o
  }
  material(color = 0xcccccc) {
    return new T.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0, side: T.FrontSide })
  }
  addPrimitive(type, opts = {}) {
    type = PRIM_ALIASES[type] || type
    const params = opts.params || {}
    const m = new T.Mesh(buildPrimitive(type, params), this.material(opts.color ?? 0xcccccc))
    m.name = opts.name || (type === 'UV Sphere' || type === 'Ico Sphere' ? 'Sphere' : type)
    this.register(m, 'mesh', { prim: { type, params }, mods: [] })
    m.castShadow = m.receiveShadow = true
    m.position.copy(opts.position ? new T.Vector3(...opts.position) : this.cursor?.clone() ?? new T.Vector3())
    if (!opts.position && opts.lift !== false) m.position.y += primLift(type, params)
    this.attach(m, opts.parent)
    return m
  }
  addMeshFromGeometry(geo, name = 'Mesh', opts = {}) {
    const m = new T.Mesh(geo, opts.material || this.material(opts.color ?? 0xcccccc))
    m.name = name
    this.register(m, 'mesh', { mods: [] })
    m.castShadow = m.receiveShadow = true
    this.attach(m, opts.parent)
    return m
  }
  addLight(type = 'point', opts = {}) {
    const g = new T.Group()
    g.name = opts.name || { point: 'Point', sun: 'Sun', spot: 'Spot', area: 'Area' }[type] || 'Light'
    this.register(g, 'light', { light: { type, color: '#ffffff', intensity: type === 'sun' ? 3 : 40, distance: 0, angle: 35, shadow: true } })
    g.position.set(...(opts.position || (type === 'sun' ? [4, 8, 3] : [3, 4, 2])))
    if (type === 'sun' || type === 'spot') g.quaternion.setFromRotationMatrix(new T.Matrix4().lookAt(g.position, new T.Vector3(), new T.Vector3(0, 1, 0)))
    this.decorate(g)
    this.attach(g, opts.parent)
    return g
  }
  addCamera(opts = {}) {
    const g = new T.Group(); g.name = opts.name || 'Camera'
    this.register(g, 'camera', { cam: { fov: 50, near: 0.1, far: 1000 } })
    g.position.set(...(opts.position || [7, 5, 7]))
    lookAtNeg(g, opts.target || [0, 1, 0])
    this.decorate(g)
    this.attach(g, opts.parent)
    if (!this.activeCamera) this.activeCamera = rb(g).id
    return g
  }
  addEmpty(opts = {}) {
    const g = new T.Group(); g.name = opts.name || 'Empty'
    this.register(g, 'empty', { size: 1 })
    if (opts.position) g.position.set(...opts.position)
    this.decorate(g)
    this.attach(g, opts.parent)
    return g
  }
  /** Particle effect (fire, smoke, sparkles…). params override the preset. */
  addVfx(preset = 'Fire', opts = {}) {
    const g = new T.Group(); g.name = opts.name || preset
    this.register(g, 'vfx', { vfx: vfxParams(preset, opts.params || {}) })
    g.position.copy(opts.position ? new T.Vector3(...opts.position) : this.cursor?.clone() ?? new T.Vector3())
    this.decorate(g)
    this.attach(g, opts.parent)
    return g
  }
  /** Sound effect clip placed on the timeline. sfx: { preset | recipe | asset, frame, volume, pitch, loop } */
  addSound(preset = 'Coin', opts = {}) {
    const g = new T.Group(); g.name = opts.name || (preset + ' Sound')
    const sfx = { preset, frame: this.frame, volume: 1, pitch: 1, loop: false, ...(opts.sfx || {}) }
    if (!sfx.asset) sfx.duration = sfxDuration(sfx.recipe?.layers ? sfx.recipe : SFX_PRESETS[sfx.preset] || { layers: [] })
    this.register(g, 'sound', { sfx })
    g.position.copy(opts.position ? new T.Vector3(...opts.position) : this.cursor?.clone() ?? new T.Vector3())
    g.position.y += opts.position ? 0 : 1
    this.decorate(g)
    this.attach(g, opts.parent)
    return g
  }
  attach(o, parent) {
    (parent && isNode(parent) ? parent : this.world).add(o)
    return o
  }

  /** (Re)build viewport-only helper children for lights / cameras / empties and link runtime objects. */
  decorate(g) {
    const d = rb(g)
    for (const c of [...g.children]) if (c.userData.helper || c.userData.runtime) { g.remove(c); if (c.userData.helper && c.geometry && !c.userData.sharedGeo) c.geometry.dispose() }
    if (d.kind === 'light') {
      const L = d.light
      let light
      if (L.type === 'sun') light = new T.DirectionalLight(L.color, L.intensity)
      else if (L.type === 'spot') { light = new T.SpotLight(L.color, L.intensity, L.distance, T.MathUtils.degToRad(L.angle), 0.3, 2) }
      else light = new T.PointLight(L.color, L.intensity, L.distance, 2)
      light.userData.runtime = true
      light.castShadow = !!L.shadow
      if (light.shadow) { light.shadow.mapSize.set(1024, 1024); light.shadow.bias = -0.0005; light.shadow.normalBias = 0.02 }
      if (L.type === 'sun') Object.assign(light.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, far: 60 })
      g.add(light)
      if (light.target) { light.target.userData.runtime = true; light.target.position.set(0, 0, -1); g.add(light.target) }
      const bulb = new T.Mesh(new T.SphereGeometry(0.14, 12, 8), helperMat.bulb)
      bulb.userData.helper = true; bulb.userData.pick = true
      g.add(bulb)
      const pts = []
      if (L.type === 'sun') { pts.push(0, 0, 0, 0, 0, -2.5); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; pts.push(Math.cos(a) * 0.22, Math.sin(a) * 0.22, 0, Math.cos(a) * 0.38, Math.sin(a) * 0.38, 0) } }
      else if (L.type === 'spot') { const r = Math.tan(T.MathUtils.degToRad(L.angle)) * 1.6; for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2; pts.push(0, 0, 0, Math.cos(a) * r, Math.sin(a) * r, -1.6) } for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, b = (i + 1) / 24 * Math.PI * 2; pts.push(Math.cos(a) * r, Math.sin(a) * r, -1.6, Math.cos(b) * r, Math.sin(b) * r, -1.6) } }
      else { for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; pts.push(Math.cos(a) * 0.22, Math.sin(a) * 0.22, 0, Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0) } pts.push(0, 0, 0, 0, -g.position.y, 0) }
      const lines = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pts, 3)), helperMat.line)
      lines.userData.helper = true; lines.userData.billboard = L.type === 'point'
      g.add(lines)
    } else if (d.kind === 'camera') {
      const C = d.cam
      const cam = new T.PerspectiveCamera(C.fov, 16 / 9, C.near, C.far)
      cam.userData.runtime = true
      g.add(cam)
      const h = Math.tan(T.MathUtils.degToRad(C.fov / 2)) * 1.2, w = h * 16 / 9, z = -1.2
      const pts = [0, 0, 0, -w, -h, z, 0, 0, 0, w, -h, z, 0, 0, 0, w, h, z, 0, 0, 0, -w, h, z, -w, -h, z, w, -h, z, w, -h, z, w, h, z, w, h, z, -w, h, z, -w, h, z, -w, -h, z, -w * 0.5, h * 1.1, z, w * 0.5, h * 1.1, z, w * 0.5, h * 1.1, z, 0, h * 1.6, z, 0, h * 1.6, z, -w * 0.5, h * 1.1, z]
      const lines = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pts, 3)), helperMat.line)
      lines.userData.helper = true
      g.add(lines)
      const pick = new T.Mesh(new T.ConeGeometry(w * 1.2, 1.2, 4).rotateX(-Math.PI / 2).translate(0, 0, -0.6), new T.MeshBasicMaterial({ visible: false }))
      pick.userData.helper = true; pick.userData.pick = true
      g.add(pick)
    } else if (d.kind === 'vfx') {
      const em = createEmitter(d.vfx)
      g.add(em)
      if (d.vfx.light) {
        const pl = new T.PointLight(d.vfx.colors?.[0] || '#ffaa44', d.vfx.lightIntensity ?? 6, 8, 2)
        pl.userData.runtime = true; pl.userData.vfxLight = true; pl.position.y = 0.4
        g.add(pl)
      }
      const r = Math.max(0.15, (d.vfx.area || 0.2))
      const pts = []
      for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, b = (i + 1) / 24 * Math.PI * 2; pts.push(Math.cos(a) * r, 0, Math.sin(a) * r, Math.cos(b) * r, 0, Math.sin(b) * r) }
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; pts.push(0, 0, 0, Math.cos(a) * 0.25, 0.35, Math.sin(a) * 0.25) }
      const lines = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pts, 3)), helperMat.line)
      lines.userData.helper = true
      g.add(lines)
      const pick = new T.Mesh(new T.SphereGeometry(Math.max(0.3, r), 8, 6), new T.MeshBasicMaterial({ visible: false }))
      pick.userData.helper = true; pick.userData.pick = true
      g.add(pick)
    } else if (d.kind === 'sound') {
      // speaker icon: box + cone + sound waves
      const pts = [-0.12, -0.1, 0, -0.12, 0.1, 0, -0.12, 0.1, 0, 0, 0.1, 0, 0, 0.1, 0, 0.16, 0.24, 0, 0.16, 0.24, 0, 0.16, -0.24, 0, 0.16, -0.24, 0, 0, -0.1, 0, 0, -0.1, 0, -0.12, -0.1, 0]
      for (const R of [0.3, 0.42]) for (let i = 0; i < 8; i++) { const a = -0.8 + i / 8 * 1.6, b = -0.8 + (i + 1) / 8 * 1.6; pts.push(0.1 + Math.cos(a) * R, Math.sin(a) * R, 0, 0.1 + Math.cos(b) * R, Math.sin(b) * R, 0) }
      const lines = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pts, 3)), helperMat.line)
      lines.userData.helper = true; lines.userData.billboard = true
      g.add(lines)
      const pick = new T.Mesh(new T.SphereGeometry(0.3, 8, 6), new T.MeshBasicMaterial({ visible: false }))
      pick.userData.helper = true; pick.userData.pick = true
      g.add(pick)
    } else if (d.kind === 'empty' || d.kind === 'rig') {
      const s = d.kind === 'rig' ? 0.6 : d.size || 1
      const pts = [-s, 0, 0, s, 0, 0, 0, -s, 0, 0, s, 0, 0, 0, -s, 0, 0, s]
      const lines = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(pts, 3)), helperMat.line)
      lines.userData.helper = true
      g.add(lines)
      if (d.kind === 'empty') {
        const pick = new T.Mesh(new T.OctahedronGeometry(s * 0.35), new T.MeshBasicMaterial({ visible: false }))
        pick.userData.helper = true; pick.userData.pick = true
        g.add(pick)
      }
    }
    this.refreshHelperColors()
  }
  refreshHelperColors() {
    const sel = new Set(this.selection)
    this.world.traverse(o => {
      if (!o.userData.helper) return
      const owner = o.parent
      const s = sel.has(owner), a = owner === this.active
      if (o.isLineSegments) o.material = a ? helperMat.lineActive : s ? helperMat.lineSel : helperMat.line
      if (o.isMesh && (o.material === helperMat.bulb || o.material === helperMat.bulbSel)) o.material = s ? helperMat.bulbSel : helperMat.bulb
    })
  }

  // ---------- selection ----------
  select(o, { add = false, toggle = false } = {}) {
    if (!o) { if (!add) this.selection = []; this.active = null }
    else if (toggle && this.selection.includes(o)) {
      this.selection = this.selection.filter(x => x !== o)
      this.active = this.selection.at(-1) || null
    } else {
      if (!add && !toggle) this.selection = []
      if (!this.selection.includes(o)) this.selection.push(o)
      this.active = o
    }
    this.refreshHelperColors()
    this.emit('select')
  }
  selectAll() {
    const all = this.mode === 'pose' && this.active ? this.poseBones(this.poseRig()) : this.nodes().filter(o => rb(o).kind !== 'bone' && o.visible)
    this.selection = all; this.active = all.at(-1) || null
    this.refreshHelperColors(); this.emit('select')
  }
  poseRig() { let o = this.active; while (o && rb(o)?.kind !== 'rig') o = o.parent; return o && isNode(o) ? o : null }
  poseBones(rig) { return rig ? this.nodes(rig).filter(o => rb(o).kind === 'bone') : [] }

  // ---------- mutation helpers ----------
  remove(list = this.selection) {
    const top = this.topLevel(list.filter(o => rb(o).kind !== 'bone'))
    for (const o of top) { o.removeFromParent(); disposeTree(o) }
    this.selection = []; this.active = null
    this.emit('change'); this.emit('select')
    return top.length
  }
  duplicate(list = this.selection) {
    const top = this.topLevel(list.filter(o => rb(o).kind !== 'bone'))
    const copies = top.map(o => {
      const c = cloneNode(o)
      c.traverse(n => { if (isNode(n)) { rb(n).id = uid(); n.name = this.uniqueName(n.name) } })
      o.parent.add(c)
      return c
    })
    copies.forEach(c => c.traverse(n => isNode(n) && DECOR_KINDS.includes(rb(n).kind) && this.decorate(n)))
    this.selection = copies; this.active = copies.at(-1) || null
    this.emit('change'); this.emit('select')
    return copies
  }
  setParent(child, parent, keepTransform = true) {
    if (!parent || parent === child || isAncestor(child, parent)) parent = this.world
    keepTransform ? parent.attach(child) : parent.add(child)
    this.emit('change')
  }
  rebuildMesh(m) {
    const d = rb(m)
    if (!m.isMesh) return
    const base = m.__base || m.geometry
    if (!m.__base) m.__base = base
    const prev = m.geometry
    const next = d.mods?.length ? applyModifiers(base, d.mods) : base
    m.geometry = next
    if (prev !== next && prev !== base) prev.dispose()
    ensureUV(m)
  }
  setBaseGeometry(m, geo) {
    if (m.__base && m.__base !== m.geometry) m.__base.dispose()
    m.__base = geo
    this.rebuildMesh(m)
  }
  baseGeometry(m) { return m.__base || m.geometry }
  applyModifiers(m) {
    const g = m.geometry
    m.__base = g
    rb(m).mods = []
    rb(m).prim = null
  }

  // ---------- animation ----------
  keyNode(o, frame = this.frame, ease) {
    const d = rb(o)
    const prev = d.keys[frame]
    d.keys[frame] = { p: o.position.toArray(), q: o.quaternion.toArray(), s: o.scale.toArray(), e: ease || prev?.e || this.defaultEase || 'smooth' }
  }
  hasKeys(o) { return Object.keys(rb(o).keys || {}).length > 0 }
  animatedNodes() { return this.nodes().filter(o => this.hasKeys(o)) }
  evaluate(frame = this.frame) {
    for (const o of this.animatedNodes()) applyKeys(o, frame)
    this.emit('evaluated')
  }
  setFrame(f, { evaluate = true } = {}) {
    this.frame = Math.round(Math.max(0, f))
    if (evaluate) this.evaluate()
    this.emit('frame')
  }
  lastKeyFrame() { let m = 0; for (const o of this.animatedNodes()) for (const k of Object.keys(rb(o).keys)) m = Math.max(m, +k); return m }

  // ---------- history ----------
  snapshot() {
    const clone = cloneTree(this.world)
    return {
      world: clone,
      sel: this.selection.map(o => rb(o).id), active: this.active && rb(this.active).id,
      frame: this.frame, start: this.start, end: this.end, fps: this.fps, activeCamera: this.activeCamera,
    }
  }
  restore(s) {
    const w = cloneTree(s.world)
    this.scene.remove(this.world)
    disposeTree(this.world, true)
    this.world = w
    this.scene.add(w)
    w.traverse(o => { if (isNode(o) && DECOR_KINDS.includes(rb(o).kind)) this.decorate(o) })
    Object.assign(this, { frame: s.frame, start: s.start, end: s.end, fps: s.fps, activeCamera: s.activeCamera })
    this.selection = s.sel.map(id => this.byId(id)).filter(Boolean)
    this.active = s.active ? this.byId(s.active) : null
    this.refreshHelperColors()
    this.emit('restore'); this.emit('change'); this.emit('select'); this.emit('frame')
  }
  /** Call after a completed user action. */
  commit(label = 'Edit') {
    this.undoStack.push({ label, s: this.snapshot() })
    if (this.undoStack.length > 64) this.undoStack.shift()
    this.redoStack = []
    this.dirty = true
    this.emit('history', label)
  }
  undo() {
    if (this.undoStack.length < 2) return false
    const cur = this.undoStack.pop()
    this.redoStack.push(cur)
    this.restore(this.undoStack.at(-1).s)
    this.emit('history', 'Undo ' + cur.label)
    return cur.label
  }
  redo() {
    const n = this.redoStack.pop()
    if (!n) return false
    this.undoStack.push(n)
    this.restore(n.s)
    this.emit('history', 'Redo ' + n.label)
    return n.label
  }
  resetHistory() { this.undoStack = []; this.redoStack = []; this.commit('Initial') ; this.dirty = false }

  clear() {
    for (const c of [...this.world.children]) { c.removeFromParent(); disposeTree(c) }
    this.selection = []; this.active = null; this.activeCamera = null
    this.emit('change'); this.emit('select')
  }
}

/** Orient an object so that its local -Z axis points at target (camera / light convention). */
export function lookAtNeg(o, target) {
  o.updateWorldMatrix(true, false)
  const wp = new T.Vector3().setFromMatrixPosition(o.matrixWorld)
  const m = new T.Matrix4().lookAt(wp, new T.Vector3(...target), new T.Vector3(0, 1, 0))
  const q = new T.Quaternion().setFromRotationMatrix(m)
  if (o.parent) { const pq = new T.Quaternion(); o.parent.getWorldQuaternion(pq); q.premultiply(pq.invert()) }
  o.quaternion.copy(q)
}

export function isAncestor(a, b) { for (let p = b.parent; p; p = p.parent) if (p === a) return true; return false }

function parallel(a, b, fn) { fn(a, b); for (let i = 0; i < a.children.length; i++) if (b.children[i]) parallel(a.children[i], b.children[i], fn) }

export function cloneTree(root) {
  const c = SkeletonUtils.clone(root)
  parallel(root, c, (src, dst) => {
    if (src.__base) dst.__base = src.__base
    if (dst.isMesh && !dst.userData.helper && dst.material) dst.material = Array.isArray(dst.material) ? dst.material.map(m => m.clone()) : dst.material.clone()
  })
  return c
}
export function cloneNode(o) { return cloneTree(o) }

export function disposeTree(o, keepGeometry = true) {
  // geometries can be shared with undo snapshots; only dispose materials (cheap & always cloned)
  o.traverse(n => { if (n.isMesh && !n.userData.helper && n.material) (Array.isArray(n.material) ? n.material : [n.material]).forEach(m => m.dispose()) })
}

// ---------- interpolation ----------
const EASE = {
  linear: t => t,
  smooth: t => t * t * (3 - 2 * t),
  in: t => t * t * t,
  out: t => 1 - (1 - t) ** 3,
  step: () => 0,
  bounce: t => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375 },
  elastic: t => t === 0 || t === 1 ? t : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1,
  back: t => { const c = 1.70158; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2 },
}
export const EASINGS = Object.keys(EASE)
const _qa = new T.Quaternion(), _qb = new T.Quaternion()
export function sampleKeys(keys, frame) {
  const frames = Object.keys(keys).map(Number).sort((a, b) => a - b)
  if (!frames.length) return null
  if (frame <= frames[0]) return keys[frames[0]]
  if (frame >= frames.at(-1)) return keys[frames.at(-1)]
  let i = 0; while (frames[i + 1] < frame) i++
  const f0 = frames[i], f1 = frames[i + 1], a = keys[f0], b = keys[f1]
  const t = (EASE[a.e] || EASE.smooth)((frame - f0) / (f1 - f0))
  const L = (x, y) => x.map((v, k) => v + (y[k] - v) * t)
  _qa.fromArray(a.q); _qb.fromArray(b.q)
  return { p: L(a.p, b.p), q: _qa.slerp(_qb, t).toArray(), s: L(a.s, b.s) }
}
export function applyKeys(o, frame) {
  const k = sampleKeys(rb(o).keys, frame)
  if (!k) return
  o.position.fromArray(k.p); o.quaternion.fromArray(k.q); o.scale.fromArray(k.s)
}
