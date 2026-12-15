import * as T from 'three'
import { updateVfx } from '../fx/vfx.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { TransformControls } from 'three/addons/controls/TransformControls.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { makeGrid } from './grid.js'
import { isNode, rb } from '../core/editor.js'

const AXES = [
  { v: [1, 0, 0], label: 'X', color: '#e8424f' }, { v: [-1, 0, 0], color: '#7d2a31' },
  { v: [0, 0, -1], label: 'Y', color: '#83b828' }, { v: [0, 0, 1], color: '#4a6420' },
  { v: [0, 1, 0], label: 'Z', color: '#3d82e0' }, { v: [0, -1, 0], color: '#26487a' },
]

export class Viewport {
  constructor(editor, container) {
    this.ed = editor
    this.el = container
    this.shading = 'solid' // wire | solid | material | rendered
    this.overlays = true
    this.view = 'persp'
    this.dirty = true
    this.space = 'global'
    this.tool = 'move'
    this.multi = false

    const r = this.renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
    r.setPixelRatio(Math.min(devicePixelRatio, 2))
    r.shadowMap.enabled = true
    r.shadowMap.type = T.PCFSoftShadowMap
    r.toneMapping = T.AgXToneMapping
    r.toneMappingExposure = 1
    container.append(r.domElement)

    const pmrem = new T.PMREMGenerator(r)
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture

    this.persp = new T.PerspectiveCamera(50, 1, 0.05, 2000)
    this.persp.position.set(9, 6.5, 10)
    this.ortho = new T.OrthographicCamera(-5, 5, 5, -5, -1000, 2000)
    this.camera = this.persp

    const sc = editor.scene
    this.overlay = new T.Group(); this.overlay.name = '__overlay'
    sc.add(this.overlay)
    this.grid = makeGrid(); this.overlay.add(this.grid)

    // viewport "studio" lighting used in Solid shading
    this.studio = new T.Group()
    this.studio.add(new T.HemisphereLight(0xffffff, 0x404048, 1.6))
    const key = new T.DirectionalLight(0xffffff, 1.6); key.position.set(-1, 2, 3); this.studio.add(key)
    const rim = new T.DirectionalLight(0xffffff, 0.6); rim.position.set(2, 1, -3); this.studio.add(rim)
    this.persp.add(this.studio)
    sc.add(this.persp)
    this.worldAmbient = new T.AmbientLight(0xffffff, 0.3)
    sc.add(this.worldAmbient)

    this.controls = new OrbitControls(this.camera, r.domElement)
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.12, rotateSpeed: 0.75, zoomSpeed: 0.9, panSpeed: 0.9, screenSpacePanning: true })
    this.controls.target.set(0, 0.8, 0)
    this.controls.touches = { ONE: T.TOUCH.ROTATE, TWO: T.TOUCH.DOLLY_PAN }
    this.controls.mouseButtons = { LEFT: T.MOUSE.ROTATE, MIDDLE: T.MOUSE.ROTATE, RIGHT: T.MOUSE.PAN }
    this.controls.addEventListener('change', () => { this.dirty = true; this.emitView() })

    this.gizmo = new TransformControls(this.camera, r.domElement)
    this.gizmo.size = matchMedia('(pointer: coarse)').matches ? 1.25 : 0.9
    this.gizmoHelper = this.gizmo.getHelper()
    this.overlay.add(this.gizmoHelper)
    this.proxy = new T.Object3D(); sc.add(this.proxy)
    this.gizmo.addEventListener('dragging-changed', e => {
      this.controls.enabled = !e.value
      if (e.value) this.beginDrag(); else this.endDrag()
    })
    this.gizmo.addEventListener('objectChange', () => this.onGizmoChange())
    this.gizmo.addEventListener('change', () => { this.dirty = true })

    this.composer = new EffectComposer(r)
    this.renderPass = new RenderPass(sc, this.camera)
    this.outline = new OutlinePass(new T.Vector2(256, 256), sc, this.camera)
    Object.assign(this.outline, { edgeStrength: 4, edgeGlow: 0, edgeThickness: 1, pulsePeriod: 0 })
    this.outline.visibleEdgeColor.set('#ff9a1f'); this.outline.hiddenEdgeColor.set('#7a3e00')
    this.composer.addPass(this.renderPass)
    this.composer.addPass(this.outline)
    this.composer.addPass(new OutputPass())

    this.raycaster = new T.Raycaster()
    this.setupPointer()
    this.setupNavGizmo()
    new ResizeObserver(() => this.resize()).observe(container)
    this.resize()
    this.setShading('solid')

    editor.on('select', () => { this.attachGizmo(); this.updateOutline(); this.dirty = true })
    for (const ev of ['change', 'frame', 'evaluated', 'restore', 'mode', 'material']) editor.on(ev, () => { this.dirty = true; if (ev !== 'frame' && ev !== 'evaluated') this.attachGizmo() ; if (ev === 'evaluated') this.syncProxy() })
    this.clock = new T.Clock()
    this.loop = this.loop.bind(this)
    requestAnimationFrame(this.loop)
  }

  emitView() { this.ed.emit('view') }

  resize() {
    const w = Math.max(1, this.el.clientWidth), h = Math.max(1, this.el.clientHeight)
    this.renderer.setSize(w, h)
    this.composer.setSize(w, h)
    this.outline.resolution?.set(w, h)
    this.persp.aspect = w / h; this.persp.updateProjectionMatrix()
    this.updateOrtho()
    this.dirty = true
  }
  updateOrtho() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1
    const dist = this.persp.position.distanceTo(this.controls.target)
    const H = dist * Math.tan(T.MathUtils.degToRad(this.persp.fov / 2))
    Object.assign(this.ortho, { left: -H * w / h, right: H * w / h, top: H, bottom: -H })
    this.ortho.updateProjectionMatrix()
  }

  // ---------- render loop ----------
  loop() {
    requestAnimationFrame(this.loop)
    const dt = Math.min(this.clock.getDelta(), 0.1)
    const ed = this.ed
    if (ed.playing) {
      this._acc = (this._acc || 0) + dt * ed.fps
      if (this._acc >= 1) {
        const steps = Math.floor(this._acc); this._acc -= steps
        let f = ed.frame + steps
        if (f > ed.end) f = ed.start + ((f - ed.start) % Math.max(1, ed.end - ed.start + 1))
        ed.setFrame(f)
      }
    }
    if (this.controls.enabled && this.controls.update()) this.dirty = true
    // particle effects: loop live while editing, follow the timeline while playing / rendering
    this._live = (this._live || 0) + dt
    if (updateVfx(ed, { live: ed.playing || this.vfxTimeline ? undefined : this._live })) this.dirty = true
    if (this.ed.editMode?.active) this.ed.editMode.tick?.()
    if (!this.dirty) { this.drawNav(); return }
    this.dirty = false
    this.render()
    this.drawNav()
  }
  activeSceneCamera() {
    const n = this.ed.byId(this.ed.activeCamera) || this.ed.nodes().find(o => rb(o).kind === 'camera')
    return n?.children.find(c => c.isCamera)
  }
  render() {
    const ed = this.ed
    let cam = this.camera
    if (this.view === 'camera') {
      const c = this.activeSceneCamera()
      if (c) { c.aspect = this.persp.aspect; c.updateProjectionMatrix(); cam = c }
    }
    if (this.ortho === this.camera) this.updateOrtho()
    else {
      // adaptive clip range keeps depth precision high on 16-bit depth buffers (common on mobile GPUs)
      const d = this.persp.position.distanceTo(this.controls.target)
      const near = Math.min(0.5, Math.max(0.01, d * 0.01)), far = Math.max(1000, d * 200)
      if (Math.abs(near - this.persp.near) > 1e-4 || far !== this.persp.far) { this.persp.near = near; this.persp.far = far; this.persp.updateProjectionMatrix() }
    }
    this.grid.update(this.camera)
    this.grid.visible = this.overlays && this.view !== 'camera'
    this.gizmoHelper.visible = this.overlays && !!this.gizmo.object
    ed.world.traverse(o => { if (o.userData.helper) o.visible = this.overlays && this.view !== 'camera' })
    this.renderPass.camera = cam
    this.outline.renderCamera = cam
    if (this.shading === 'solid' || this.shading === 'wire') {
      this.studio.parent !== cam && cam.add(this.studio)
    }
    const bg = ed.world.userData.env?.background || '#3a3a3a'
    ed.scene.background = this.shading === 'rendered' || this.shading === 'material' ? (this._bgCol ??= new T.Color()).set(bg) : (this._bgVp ??= new T.Color()).set(this.shading === 'wire' ? '#2b2b2b' : (this.solidBg || '#3d3d3d'))
    this.outline.enabled = this.overlays && this.outline.selectedObjects.length > 0 && this.shading !== 'wire' && ed.mode !== 'edit'
    if (this.outline.enabled) this.composer.render()
    else this.renderer.render(ed.scene, cam) // direct path: full-precision depth & MSAA, no post-processing needed
  }

  setShading(mode) {
    this.shading = mode
    const sc = this.ed.scene
    const lit = mode === 'rendered'
    this.studio.visible = mode === 'solid' || mode === 'wire'
    sc.environment = mode === 'material' || mode === 'rendered' ? this.envMap : null
    sc.environmentIntensity = mode === 'rendered' ? (this.ed.world.userData.env?.envStrength ?? 0.6) : 1
    this.worldAmbient.intensity = lit ? (this.ed.world.userData.env?.ambient ?? 0.3) : 0
    this.renderer.shadowMap.enabled = true
    this.ed.world.traverse(o => { if (o.isLight) o.visible = lit })
    sc.overrideMaterial = mode === 'wire' ? (this._wireMat ??= new T.MeshBasicMaterial({ color: 0xbbbbbb, wireframe: true })) : null
    this._lit = lit
    this.dirty = true
    this.ed.emit('shading', mode)
  }
  refreshLights() { this.ed.world.traverse(o => { if (o.isLight) o.visible = this._lit }); this.dirty = true }

  // ---------- camera navigation ----------
  setView(dir, up) {
    const t = this.controls.target
    const dist = this.camera.position.distanceTo(t)
    const target = new T.Vector3(...dir).normalize().multiplyScalar(dist).add(t)
    this.animateCam(target, t.clone(), () => {
      if (this.autoOrtho) this.setOrtho(true)
    })
  }
  animateCam(pos, target, done) {
    if (this.view === 'camera') this.view = 'persp'
    const sp = this.camera.position.clone(), st = this.controls.target.clone()
    const t0 = performance.now(), dur = 260
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / dur), e = 1 - (1 - k) ** 3
      // spherical interpolation around target to avoid passing through it
      const a = sp.clone().sub(st), b = pos.clone().sub(target)
      const len = a.length() + (b.length() - a.length()) * e
      const dirv = a.normalize().lerp(b.normalize(), e)
      if (dirv.lengthSq() < 1e-6) dirv.set(0, 1, 0.001)
      dirv.normalize()
      this.controls.target.lerpVectors(st, target, e)
      this.camera.position.copy(this.controls.target).addScaledVector(dirv, len)
      if (this.camera !== this.persp) this.persp.position.copy(this.camera.position)
      this.camera.lookAt(this.controls.target)
      this.dirty = true
      this.emitView()
      if (k < 1) requestAnimationFrame(step); else { this.controls.update(); done?.() }
    }
    step()
  }
  setOrtho(on) {
    const want = on ? this.ortho : this.persp
    if (want === this.camera) return
    want.position.copy(this.camera.position); want.quaternion.copy(this.camera.quaternion)
    this.camera = want
    if (on) this.updateOrtho()
    this.ortho.zoom = 1; this.ortho.updateProjectionMatrix()
    this.controls.object = want
    this.gizmo.camera = want
    this.outline.renderCamera = want
    want.add(this.studio)
    if (!want.parent) this.ed.scene.add(want)
    this.view = on ? 'ortho' : 'persp'
    this.dirty = true; this.emitView()
  }
  toggleCameraView() {
    if (this.view === 'camera') { this.view = this.camera === this.ortho ? 'ortho' : 'persp' }
    else if (this.activeSceneCamera()) this.view = 'camera'
    else return false
    this.controls.enabled = this.view !== 'camera'
    this.dirty = true; this.emitView()
    return true
  }
  frameSelected(list) {
    const objs = list || (this.ed.selection.length ? this.ed.selection : this.ed.nodes())
    const box = new T.Box3()
    for (const o of objs) box.expandByObject(o)
    if (box.isEmpty()) { box.setFromCenterAndSize(new T.Vector3(), new T.Vector3(4, 4, 4)) }
    const c = box.getCenter(new T.Vector3()), s = box.getSize(new T.Vector3()).length() || 2
    const dir = this.camera.position.clone().sub(this.controls.target).normalize()
    const dist = s / (2 * Math.tan(T.MathUtils.degToRad(this.persp.fov / 2))) * 1.1 + 0.5
    this.animateCam(c.clone().addScaledVector(dir, dist), c)
  }
  zoomBy(f) {
    const t = this.controls.target
    const v = this.camera.position.clone().sub(t).multiplyScalar(f)
    this.camera.position.copy(t).add(v)
    if (this.camera === this.ortho) { this.persp.position.copy(this.camera.position); this.updateOrtho() }
    this.dirty = true; this.emitView()
  }
  pan(dx, dy) {
    const dist = this.camera.position.distanceTo(this.controls.target)
    const s = dist * 0.0022
    const right = new T.Vector3().setFromMatrixColumn(this.camera.matrix, 0)
    const up = new T.Vector3().setFromMatrixColumn(this.camera.matrix, 1)
    const off = right.multiplyScalar(-dx * s).add(up.multiplyScalar(dy * s))
    this.camera.position.add(off); this.controls.target.add(off)
    this.dirty = true; this.emitView()
  }
  orbit(dx, dy) {
    const t = this.controls.target
    const off = this.camera.position.clone().sub(t)
    const sph = new T.Spherical().setFromVector3(off)
    sph.theta -= dx * 0.008; sph.phi = Math.min(Math.PI - 0.01, Math.max(0.01, sph.phi - dy * 0.008))
    off.setFromSpherical(sph)
    this.camera.position.copy(t).add(off); this.camera.lookAt(t)
    this.dirty = true; this.emitView()
  }

  // ---------- navigation gizmo (top-right) ----------
  setupNavGizmo() {
    const nav = this.nav = document.createElement('canvas')
    nav.className = 'navgizmo'
    this.el.append(nav)
    const size = 96
    nav.width = nav.height = size * 2
    nav.style.width = nav.style.height = size + 'px'
    let drag = null, moved = false
    nav.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; moved = false; nav.setPointerCapture(e.pointerId); e.stopPropagation() })
    nav.addEventListener('pointermove', e => {
      if (!drag) { this._navHover = this.navHit(e); this._navDirty = true; return }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true
      if (moved) { this.orbit(dx, dy); drag = { x: e.clientX, y: e.clientY } }
    })
    nav.addEventListener('pointerleave', () => { this._navHover = null; this._navDirty = true })
    nav.addEventListener('pointerup', e => {
      if (!moved) {
        const hit = this.navHit(e)
        if (hit) this.setView(hit.v)
      }
      drag = null
    })
  }
  navProjected() {
    const q = this.camera.quaternion.clone().invert()
    return AXES.map(a => {
      const v = new T.Vector3(...a.v).applyQuaternion(q)
      return { ...a, x: 96 + v.x * 62, y: 96 - v.y * 62, z: v.z }
    })
  }
  navHit(e) {
    const r = this.nav.getBoundingClientRect()
    const x = (e.clientX - r.left) * 2, y = (e.clientY - r.top) * 2
    const pts = this.navProjected().sort((a, b) => b.z - a.z)
    return pts.find(p => (p.x - x) ** 2 + (p.y - y) ** 2 < 22 ** 2)
  }
  drawNav() {
    const q = this.camera.quaternion
    if (this._navQ?.equals(q) && !this._navDirty) return
    this._navQ = q.clone(); this._navDirty = false
    const c = this.nav.getContext('2d')
    c.clearRect(0, 0, 192, 192)
    if (this._navHover) { c.fillStyle = 'rgba(255,255,255,.12)'; c.beginPath(); c.arc(96, 96, 90, 0, 7); c.fill() }
    const pts = this.navProjected().sort((a, b) => a.z - b.z)
    for (const p of pts) {
      if (p.label) { c.strokeStyle = p.color; c.lineWidth = 5; c.beginPath(); c.moveTo(96, 96); c.lineTo(p.x, p.y); c.stroke() }
    }
    for (const p of pts) {
      c.fillStyle = p.color
      c.beginPath(); c.arc(p.x, p.y, p.label ? 17 : 14, 0, 7); c.fill()
      if (!p.label) { c.strokeStyle = p.color.replace(/..$/, ''); c.lineWidth = 3; c.stroke() }
      if (this._navHover && this._navHover.v.join() === p.v.join()) { c.strokeStyle = '#fff'; c.lineWidth = 3; c.stroke() }
      if (p.label) { c.fillStyle = '#111'; c.font = 'bold 20px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(p.label, p.x, p.y + 1) }
    }
  }

  // ---------- picking ----------
  setupPointer() {
    const el = this.renderer.domElement
    let down = null, lp = null
    el.addEventListener('contextmenu', e => e.preventDefault())
    el.addEventListener('pointerdown', e => {
      if (down && e.isPrimary === false) { down.cancel = true; clearTimeout(lp); return }
      down = { x: e.clientX, y: e.clientY, t: performance.now(), axis: this.gizmo.axis, button: e.button, shift: e.shiftKey || e.ctrlKey || e.metaKey }
      clearTimeout(lp)
      if (e.pointerType !== 'mouse') lp = setTimeout(() => {
        if (down && !down.cancel && !this.gizmo.dragging) { down.cancel = true; this.ed.emit('contextmenu', { x: down.x, y: down.y, hit: this.pick(down.x, down.y) }) }
      }, 550)
    })
    el.addEventListener('pointermove', e => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) { down.cancel = true; clearTimeout(lp) }
    })
    el.addEventListener('pointerup', e => {
      clearTimeout(lp)
      const d = down; down = null
      if (!d || d.cancel || d.axis || this.gizmo.dragging) return
      if (performance.now() - d.t > 600) return
      if (d.button === 2) { this.ed.emit('contextmenu', { x: e.clientX, y: e.clientY, hit: this.pick(e.clientX, e.clientY) }); return }
      if (d.button !== 0) return
      this.tap(e.clientX, e.clientY, d.shift || this.multi)
    })
    el.addEventListener('dblclick', e => { const hit = this.pick(e.clientX, e.clientY); if (hit) this.frameSelected([hit]) })
  }
  ndc(x, y) {
    const r = this.renderer.domElement.getBoundingClientRect()
    return new T.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1)
  }
  raycast(x, y, objects) {
    this.raycaster.setFromCamera(this.ndc(x, y), this.view === 'camera' ? this.activeSceneCamera() || this.camera : this.camera)
    return this.raycaster.intersectObjects(objects, false)
  }
  pickables() {
    const out = []
    this.ed.world.traverseVisible(o => { if (o.isMesh && (!o.userData.helper || o.userData.pick)) out.push(o) })
    return out
  }
  pick(x, y) {
    const hits = this.raycast(x, y, this.pickables())
    for (const h of hits) {
      const n = this.resolve(h.object)
      if (n) return n
    }
    return null
  }
  resolve(o) {
    while (o && !isNode(o)) o = o.parent
    if (!o) return null
    const ed = this.ed
    if (rb(o).kind === 'bone') {
      if (ed.mode === 'pose') return o
      let r = o; while (r && rb(r)?.kind !== 'rig') r = r.parent
      return r || o
    }
    return o
  }
  tap(x, y, additive) {
    if (this.ed.mode === 'edit') { this.ed.editMode.tap(x, y, additive); return }
    const hit = this.pick(x, y)
    if (this.ed.mode === 'pose' && hit && rb(hit).kind !== 'bone') {
      // tapping a different object leaves pose mode
      this.ed.emit('request-mode', 'object')
    }
    if (hit) this.ed.select(hit, { toggle: additive })
    else if (!additive) this.ed.select(null)
  }

  // ---------- gizmo ----------
  setTool(tool) {
    this.tool = tool
    this.attachGizmo()
    this.ed.emit('tool', tool)
  }
  setSpace(space) { this.space = space; this.gizmo.setSpace(space); this.attachGizmo(); this.ed.emit('tool', this.tool) }
  applySnap() {
    const s = this.ed.settings
    this.gizmo.setTranslationSnap(s.snap ? s.snapStep : null)
    this.gizmo.setRotationSnap(s.snap ? T.MathUtils.degToRad(15) : null)
    this.gizmo.setScaleSnap(s.snap ? 0.1 : null)
  }
  gizmoTargets() {
    const ed = this.ed
    if (ed.mode === 'edit') return []
    const sel = ed.topLevel(ed.selection).filter(o => o.visible !== false && !rb(o).locked)
    return sel
  }
  attachGizmo() {
    const ed = this.ed
    this.applySnap()
    if (this.tool === 'select') { this.gizmo.detach(); this.dirty = true; return }
    const mode = this.tool === 'move' ? 'translate' : this.tool === 'rotate' ? 'rotate' : this.tool === 'scale' ? 'scale' : 'translate'
    this.gizmo.setMode(mode)
    this.gizmo.setSpace(this.space)
    if (ed.mode === 'edit') {
      const p = ed.editMode.gizmoProxy()
      if (p) this.gizmo.attach(p); else this.gizmo.detach()
      this.dirty = true
      return
    }
    const t = this.gizmoTargets()
    if (!t.length) this.gizmo.detach()
    else if (t.length === 1) this.gizmo.attach(t[0])
    else { this.syncProxy(); this.gizmo.attach(this.proxy) }
    this.dirty = true
  }
  syncProxy() {
    const t = this.gizmoTargets()
    if (t.length < 2 || this.gizmo.dragging) return
    const c = new T.Vector3(), v = new T.Vector3()
    for (const o of t) c.add(o.getWorldPosition(v))
    c.divideScalar(t.length)
    this.proxy.position.copy(c)
    this.ed.active ? this.ed.active.getWorldQuaternion(this.proxy.quaternion) : this.proxy.quaternion.identity()
    this.proxy.scale.set(1, 1, 1)
    this.proxy.updateMatrixWorld()
  }
  beginDrag() {
    const ed = this.ed
    if (ed.mode === 'edit') { ed.editMode.beginDrag(); return }
    this.dragStart = { proxy: this.proxy.matrixWorld.clone(), items: this.gizmoTargets().map(o => ({ o, m: o.matrixWorld.clone() })) }
  }
  onGizmoChange() {
    const ed = this.ed
    if (ed.mode === 'edit') { ed.editMode.drag(); this.dirty = true; return }
    if (this.gizmo.object === this.proxy && this.dragStart) {
      this.proxy.updateMatrixWorld()
      const delta = this.proxy.matrixWorld.clone().multiply(this.dragStart.proxy.clone().invert())
      for (const { o, m } of this.dragStart.items) {
        const w = delta.clone().multiply(m)
        o.parent.updateWorldMatrix(true, false)
        const local = o.parent.matrixWorld.clone().invert().multiply(w)
        local.decompose(o.position, o.quaternion, o.scale)
      }
    }
    ed.emit('transform')
  }
  endDrag() {
    const ed = this.ed
    if (ed.mode === 'edit') { ed.editMode.endDrag(); return }
    if (ed.autoKey) for (const o of this.gizmoTargets()) ed.keyNode(o)
    ed.commit(this.tool === 'rotate' ? 'Rotate' : this.tool === 'scale' ? 'Resize' : 'Move')
    if (ed.autoKey) ed.emit('keys')
    this.syncProxy()
    ed.emit('transform')
  }

  updateOutline() {
    const ed = this.ed
    const sel = []
    for (const o of ed.selection) o.traverse(n => { if (n.isMesh && !n.userData.helper && n.visible) sel.push(n) })
    this.outline.selectedObjects = sel
    this.outline.visibleEdgeColor.set(ed.mode === 'pose' ? '#3aa0ff' : '#ff9a1f')
  }

  // ---------- capture ----------
  screenshot(maxW = 800, type = 'image/jpeg', q = 0.8) {
    this.render()
    const src = this.renderer.domElement
    const ratio = Math.min(1, maxW / src.width)
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(src.width * ratio)); c.height = Math.max(1, Math.round(src.height * ratio))
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height)
    return c.toDataURL(type, q)
  }
  /** Final render: rendered shading, no overlays, at the given resolution. Returns a canvas. */
  renderImage(width = 1920, height = 1080, { useSceneCamera = true, transparent = false } = {}) {
    const max = this.renderer.capabilities.maxTextureSize || 4096
    const k = Math.min(1, max / Math.max(width, height))
    width = Math.round(width * k); height = Math.round(height * k)
    const prev = { shading: this.shading, overlays: this.overlays, pr: this.renderer.getPixelRatio() }
    this.overlays = false
    this.setShading('rendered')
    const sceneCam = useSceneCamera && this.activeSceneCamera()
    const cam = (sceneCam || this.camera).clone()
    if (cam.isPerspectiveCamera) cam.aspect = width / height
    cam.updateProjectionMatrix()
    if (sceneCam) { sceneCam.updateWorldMatrix(true, false); sceneCam.matrixWorld.decompose(cam.position, cam.quaternion, cam.scale) }
    const sc = this.ed.scene
    const hidden = []
    sc.traverse(o => { if ((o.userData.helper || o.userData.overlay) && o.visible) { o.visible = false; hidden.push(o) } })
    const bg = sc.background
    if (transparent) sc.background = null
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(width, height, false)
    this.renderer.render(sc, cam)
    const c = document.createElement('canvas'); c.width = width; c.height = height
    c.getContext('2d').drawImage(this.renderer.domElement, 0, 0)
    sc.background = bg
    hidden.forEach(o => (o.visible = true))
    this.renderer.setPixelRatio(prev.pr)
    this.overlays = prev.overlays
    this.resize()
    this.setShading(prev.shading)
    return c
  }
}
