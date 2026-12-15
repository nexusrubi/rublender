import * as T from 'three'
import { h, $, ibtn, popupMenu, closeMenus, modal, prompt, confirmBox, toast, pickFile, select, panel, numField } from './dom.js'
import { icon } from './icons.js'
import { Editor, rb, isNode } from '../core/editor.js'
import { PRIMS } from '../core/primitives.js'
import { Viewport } from '../viewport/viewport.js'
import { EditMode } from '../edit/editmode.js'
import { Outliner } from './outliner.js'
import { Properties } from './properties.js'
import { Timeline } from './timeline.js'
import { buildR6, PRESETS, applyPreset, resetPose, mirrorPose, rigBones, findRig, R6_PARTS } from '../rig/r6.js'
import { parseRbxmx, parseRbxm, applyAnimation, exportKeyframeSequence, exportLuaScript, exportRigModel, exportRoblox } from '../rig/roblox.js'
import { IMPORT_ACCEPT, importModelFiles } from '../io/importers.js'
import { EXPORT_FORMATS, exportScene } from '../io/exporters.js'
import { serializeProject, loadProject } from '../io/project.js'
import { deliver, deliverText, projects } from '../io/files.js'
import { createExecutor } from '../mcp/commands.js'
import { Bridge } from '../mcp/bridge.js'
import { openAIPanel, attachApproval } from './ai.js'
import { showSplash } from './splash.js'
import { applyTheme, openThemes, THEMES, setTheme, currentTheme } from './themes.js'
import { openLessons, startLesson, LESSONS, hintFor, setupTooltips, stopLesson } from './learn.js'
import { VFX_PRESETS, updateVfx } from '../fx/vfx.js'
import { PREFABS, buildPrefab } from '../core/prefabs.js'
const VFX_ICON = { Fire: 'fire', Explosion: 'fire', Sparkles: 'sparkles', Magic: 'star', Heal: 'plus', Lightning: 'bolt' }
import { SFX_NAMES, sfxTimelineTick, stopAllSfx, audioCtx, sfxWav, playSfx } from '../fx/sfx.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import { VERSION, VERSION_NAME, APP_NAME } from '../version.js'
export { VERSION }
import { MOBILE_MQ, LANDSCAPE_MQ } from './mq.js'
export const LOGO = '<img class="applogo" src="./icon-192.png" alt="">'

const WORKSPACES = {
  Layout: { side: true, tl: 150, shading: 'solid', tab: 'object' },
  Modeling: { side: true, tl: 0, shading: 'solid', tab: 'modifiers' },
  Shading: { side: true, tl: 0, shading: 'material', tab: 'material' },
  Animation: { side: true, tl: 260, shading: 'solid', tab: 'object', expand: true },
  Rigging: { side: true, tl: 230, shading: 'solid', tab: 'data', expand: true },
  Rendering: { side: true, tl: 0, shading: 'rendered', tab: 'world' },
}

export class App {
  constructor(root) {
    this.root = root
    const ed = this.ed = new Editor()
    this.renderSettings = { width: 1920, height: 1080, transparent: false }
    this.workspace = 'Layout'
    this.projectId = null
    this.buildLayout()
    const vp = this.vp = new Viewport(ed, this.vpEl)
    applyTheme(currentTheme(), this)
    ed.editMode = this.editMode = new EditMode(ed, vp)
    ed.cursor = new T.Vector3()
    this.outliner = new Outliner(this)
    this.props = new Properties(this)
    this.timeline = new Timeline(this)
    this.sidebar.append(this.outliner.el, h('div.hsplit'), this.props.el)
    this.tlSlot.replaceWith(this.timeline.el)
    this.setupSplitters()

    // MCP / AI
    this.execute = createExecutor(ed, vp, this)
    this.bridge = new Bridge(a => this.execute(a))
    attachApproval(this)
    this.bridge.on(() => this.updateAIPill())
    this.updateAIPill()

    ed.on('request-mode', m => this.setMode(m))
    ed.on('contextmenu', e => this.contextMenu(e))
    ed.on('select', () => { this.updateInfo(); this.updateToolbar() })
    ed.on('change', () => { this.updateInfo(); this.scheduleAutosave() })
    ed.on('history', () => { this.updateUndo(); this.scheduleAutosave() })
    ed.on('frame', () => {
      this.updateInfo()
      if (ed.playing || this._rendering) sfxTimelineTick(ed, this._sfxPrev ?? ed.frame - 1, ed.frame, this._audioDest)
      this._sfxPrev = ed.frame
    })
    ed.on('view', () => this.updateInfo())
    ed.on('tool', () => this.updateToolbar())
    ed.on('editsel', () => this.updateInfo())
    ed.on('shading', () => this.updateHeader())
    this.setupKeys()
    this.setupDrop()
    setupTooltips()
    this.newScene('general', false)
    this.setWorkspace('Layout')
    this.updateHeader(); this.updateToolbar(); this.updateInfo(); this.updateUndo()
    showSplash(this)
  }

  // ======================= layout =======================
  buildLayout() {
    const menus = ['File', 'Edit', 'Add', 'Object', 'View', 'Render', 'Help']
    this.menubar = h('nav.menubar', menus.map(m => h('button.mbtn', { onclick: e => this.openMenu(m, e.currentTarget), onpointerenter: e => { if (document.querySelector('.menu') && this._menuOpen && this._menuOpen !== m) this.openMenu(m, e.currentTarget) } }, m)))
    this.wsBar = h('div.workspaces', Object.keys(WORKSPACES).map(w => h('button.ws', { dataset: { ws: w }, onclick: () => this.setWorkspace(w) }, w)))
    this.aiPill = h('button.aipill', { onclick: () => openAIPanel(this), title: 'Connect an AI assistant (MCP)' }, h('span.dot'), h('span', { html: icon('ai') }), h('span.ailabel', 'AI'))
    this.undoBtn = ibtn('undo', 'Undo (Ctrl+Z)', () => this.undo())
    this.redoBtn = ibtn('redo', 'Redo (Ctrl+Shift+Z)', () => this.redo())
    const top = h('header.topbar',
      h('button.ibtn.mobmenu', { title: 'Menu', html: icon('menu'), onclick: e => this.mobileMenu(e.currentTarget) }),
      h('div.logo', { onclick: () => showSplash(this), title: 'Projects & splash', html: LOGO + '<b>Ru</b><span>Blender</span><i class="rmst">RMST</i>' }),
      this.menubar, this.wsBar, h('span.spacer'),
      h('button.learnbtn', { title: 'Interactive lessons — learn RuBlender step by step', onclick: () => openLessons(this) }, h('span', { html: icon('learn') }), h('span.ll', 'Learn')),
      ibtn('palette', 'Themes — change the look of RuBlender', () => openThemes(this)),
      this.undoBtn, this.redoBtn,
      ibtn('save', 'Save (Ctrl+S)', () => this.save()),
      this.aiPill)

    // viewport area
    this.modeBtn = h('button.dd', { onclick: e => this.modeMenu(e.currentTarget) })
    this.selModeSeg = h('div.seg', ['vert', 'face'].map(m => h('button', { dataset: { sm: m }, title: m === 'vert' ? 'Vertex select (1)' : 'Face select (3)', html: icon(m === 'vert' ? 'vertex' : 'face'), onclick: () => { this.editMode.setSelectMode(m); this.updateHeader() } })))
    this.shadeSeg = h('div.seg', [['wire', 'wire', 'Wireframe'], ['solid', 'solid', 'Solid'], ['material', 'matPrev', 'Material Preview'], ['rendered', 'rendered', 'Rendered']].map(([m, ic, t]) => h('button', { dataset: { sh: m }, title: t, html: icon(ic), onclick: () => this.vp.setShading(m) })))
    this.vpHeader = h('div.ahdr',
      h('button.ibtn.only-land', { title: 'Menu', html: icon('menu'), onclick: e => this.mobileMenu(e.currentTarget) }),
      h('button.ibtn.only-land', { title: 'Undo', html: icon('undo'), onclick: () => this.undo() }),
      h('button.ibtn.only-land', { title: 'Redo', html: icon('redo'), onclick: () => this.redo() }),
      h('span.hsep.only-land'),
      this.modeBtn,
      this.selModeSeg,
      h('button.dd.hide-land', { onclick: e => this.openMenu('View', e.currentTarget) }, 'View'),
      h('button.dd.hide-land', { dataset: { tour: 'add' }, onclick: e => this.openMenu('Add', e.currentTarget) }, h('span', { html: icon('plus') }), 'Add'),
      this.objMenuBtn = h('button.dd.hide-land', { onclick: e => this.openMenu(this.ed.mode === 'edit' ? 'Mesh' : this.ed.mode === 'pose' ? 'Pose' : 'Object', e.currentTarget) }, 'Object'),
      h('span.spacer'),
      this.spaceBtn = h('button.dd', { title: 'Transform orientation', onclick: e => popupMenu([{ heading: 'Orientation' }, { label: 'Global', checked: this.vp.space === 'world', action: () => this.vp.setSpace('world') }, { label: 'Local', checked: this.vp.space === 'local', action: () => this.vp.setSpace('local') }], e.currentTarget) }),
      this.snapBtn = ibtn('magnet', 'Snapping', () => { this.ed.settings.snap = !this.ed.settings.snap; this.vp.applySnap(); this.updateHeader() }),
      this.xrayBtn = ibtn('layers', 'X-Ray (Alt+Z)', () => this.toggleXray()),
      this.ovBtn = ibtn('grid', 'Overlays', () => { this.vp.overlays = !this.vp.overlays; this.vp.dirty = true; this.updateHeader() }),
      h('span.hsep'),
      this.shadeSeg,
      ibtn('sliders', 'Toggle sidebar (N)', () => this.toggleSidebar()))
    this.vpEl = h('div.vp')
    this.info = h('div.vp-info')
    this.toolbar = h('div.toolbar')
    this.quickbar = h('div.quickbar')
    const dragBtn = (ic, title, fn) => {
      const b = ibtn(ic, title, () => {})
      let last
      b.addEventListener('pointerdown', e => { last = { x: e.clientX, y: e.clientY }; b.setPointerCapture(e.pointerId); e.stopPropagation() })
      b.addEventListener('pointermove', e => { if (!last) return; fn(e.clientX - last.x, e.clientY - last.y); last = { x: e.clientX, y: e.clientY } })
      b.addEventListener('pointerup', () => (last = null))
      return b
    }
    this.navBtns = h('div.navbtns',
      dragBtn('zoom', 'Drag to zoom', (dx, dy) => this.vp.zoomBy(Math.exp(dy * 0.01))),
      dragBtn('hand', 'Drag to pan', (dx, dy) => this.vp.pan(dx, dy)),
      this.camBtn = ibtn('camera', 'Camera view (Numpad 0)', () => { if (!this.vp.toggleCameraView()) toast('Add a camera first (Add ▸ Camera)', 'warn'); this.updateHeader() }),
      this.orthoBtn = ibtn('persp', 'Perspective / Orthographic (Numpad 5)', () => { this.vp.setOrtho(this.vp.camera !== this.vp.ortho); this.updateHeader() }),
      ibtn('frame', 'Frame selected (Numpad .)', () => this.vp.frameSelected()))
    this.vpArea = h('section.area.vp-area', this.vpHeader, this.vpEl)
    this.hint = h('div.hintbar', h('span', { html: icon('bulb') }), this.hintText = h('span.ht'), h('button', { title: 'Hide hints (Preferences can bring them back)', html: icon('x'), onclick: () => { localStorage.setItem('rb.hints', 'off'); this.updateHint() } }))
    this.vpEl.append(this.info, this.toolbar, this.navBtns, this.quickbar, this.hint)

    this.sidebar = h('aside.sidebar', { dataset: { tab: 'props' } })
    this.workarea = h('main.workarea', this.vpArea, h('div.vsplit'), this.sidebar)
    this.tlSlot = h('div')
    this.status = h('footer.statusbar', this.statusMsg = h('span.msg', ''), this.statusStats = h('span'), h('span.stats-wide', APP_NAME + ' ' + VERSION))
    this.mobilebar = h('nav.mobilebar',
      ...[['outliner', 'list', 'Outliner'], ['props', 'sliders', 'Properties'], ['add', 'plus', 'Add'], ['tools', 'wrench', 'Tools'], ['ai', 'ai', 'AI']].map(([id, ic, label]) =>
        h('button', { dataset: { mb: id }, onclick: e => this.mobileTab(id, e.currentTarget) }, h('span', { html: icon(ic) }), label)))
    this.backdrop = h('div.sheet-backdrop', { onclick: () => this.closeSheet() })
    this.root.append(top, this.workarea, this.tlSlot, this.status, this.mobilebar, this.backdrop)
    // grid rows: top, work, timeline, status/mobilebar
    this.root.style.gridTemplateRows = 'auto 1fr auto auto auto'
  }
  setupSplitters() {
    const vs = this.workarea.querySelector('.vsplit')
    drag(vs, (dx, st) => { const w = Math.max(220, Math.min(innerWidth * 0.6, st - dx)); this.workarea.style.setProperty('--side', w + 'px') }, () => this.sidebar.getBoundingClientRect().width)
    const hs = this.sidebar.querySelector('.hsplit')
    drag(hs, (dx, st, dy) => { const H = this.sidebar.clientHeight; const v = Math.max(80, Math.min(H - 120, st + dy)); this.sidebar.style.setProperty('--outh', v + 'px') }, () => this.outliner.el.getBoundingClientRect().height)
    this.tlSplit = h('div.split-tl')
    this.timeline.el.before(this.tlSplit)
    drag(this.tlSplit, (dx, st, dy) => this.setTimelineHeight(st - dy), () => this.timeline.el.getBoundingClientRect().height)
    function drag(el, fn, start) {
      el.addEventListener('pointerdown', e => {
        el.setPointerCapture(e.pointerId)
        const sx = e.clientX, sy = e.clientY, st = start()
        const mv = ev => fn(ev.clientX - sx, st, ev.clientY - sy)
        const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up) }
        el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up)
      })
    }
  }
  setTimelineHeight(px) {
    px = Math.max(70, Math.min(innerHeight * 0.6, px))
    this.timeline.el.style.setProperty('--tlh', px + 'px')
    this.timeline.el.style.height = px + 'px'
    this.timeline.el.classList.remove('compact')
    this.timeline.draw()
  }
  toggleSidebar() {
    if (matchMedia(MOBILE_MQ).matches) { this.sidebar.classList.contains('show') ? this.closeSheet() : this.openSheet('props'); return }
    this.workarea.classList.toggle('noside')
  }
  isMobile() { return matchMedia(MOBILE_MQ).matches }
  openSheet(tab) {
    this.sidebar.dataset.tab = tab
    this.sidebar.classList.add('show'); this.backdrop.classList.add('show')
    this.mobilebar.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.mb === tab))
  }
  closeSheet() {
    this.sidebar.classList.remove('show'); this.backdrop.classList.remove('show')
    this.mobilebar.querySelectorAll('button').forEach(b => b.classList.remove('on'))
  }
  mobileTab(id, btn) {
    if (id === 'outliner' || id === 'props') { if (this.sidebar.classList.contains('show') && this.sidebar.dataset.tab === id) this.closeSheet(); else this.openSheet(id); return }
    this.closeSheet()
    if (id === 'add') this.addGallery()
    if (id === 'tools') this.openMenu(this.ed.mode === 'edit' ? 'Mesh' : this.ed.mode === 'pose' ? 'Pose' : 'Object', btn, { above: true })
    if (id === 'ai') openAIPanel(this)
  }
  mobileMenu(anchor) {
    popupMenu([
      ...['File', 'Edit', 'Add', 'Object', 'View', 'Render', 'Help'].map(m => ({ label: m, sub: this.menuItems(m) })),
      '-', { heading: 'Workspace' },
      ...Object.keys(WORKSPACES).map(w => ({ label: w, checked: this.workspace === w, action: () => this.setWorkspace(w) })),
    ], anchor)
  }

  setWorkspace(name) {
    const w = WORKSPACES[name]
    this.workspace = name
    this.wsBar.querySelectorAll('.ws').forEach(b => b.classList.toggle('on', b.dataset.ws === name))
    if (!this.isMobile()) {
      this.workarea.classList.toggle('noside', !w.side)
      if (w.tl) { this.timeline.el.style.display = ''; this.tlSplit.style.display = ''; this.setTimelineHeight(w.tl) }
      else { this.timeline.el.style.display = 'none'; this.tlSplit.style.display = 'none' }
    } else {
      this.timeline.el.style.display = ''
      const want = !!w.expand && !matchMedia(LANDSCAPE_MQ).matches // landscape phones keep the slim transport row
      if (want !== this.timeline.expanded) this.timeline.toggleExpanded()
    }
    if (this.timeline.expanded !== !!w.expand && !this.isMobile()) { this.timeline.expanded = !!w.expand; this.timeline.el.classList.toggle('expanded', this.timeline.expanded) }
    this.vp.setShading(w.shading)
    if (name === 'Rigging' && !this.ed.nodes().some(o => rb(o).kind === 'rig')) toast('Tip: Add ▸ R6 Rig, or File ▸ Import ▸ Roblox R6', 'info', 3500)
    this.props.setTab(w.tab)
    requestAnimationFrame(() => { this.vp.resize(); this.timeline.draw() })
  }

  // ======================= header / info =======================
  updateHeader() {
    const ed = this.ed, vp = this.vp
    const modeNames = { object: ['object', 'Object Mode'], edit: ['edit', 'Edit Mode'], pose: ['pose', 'Pose Mode'] }
    const [ic, label] = modeNames[ed.mode]
    this.modeBtn.innerHTML = icon(ic) + `<span>${label}</span>` + icon('chevronDown')
    this.selModeSeg.style.display = ed.mode === 'edit' ? '' : 'none'
    this.selModeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.sm === this.editMode.selectMode))
    this.objMenuBtn.textContent = ed.mode === 'edit' ? 'Mesh' : ed.mode === 'pose' ? 'Pose' : 'Object'
    this.shadeSeg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.sh === vp.shading))
    this.spaceBtn.innerHTML = icon('transform') + `<span>${vp.space === 'local' ? 'Local' : 'Global'}</span>`
    this.snapBtn.classList.toggle('on', ed.settings.snap)
    this.xrayBtn.classList.toggle('on', ed.settings.xray)
    this.ovBtn.classList.toggle('on', vp.overlays)
    this.camBtn.classList.toggle('on', vp.view === 'camera')
    this.orthoBtn.innerHTML = icon(vp.camera === vp.ortho ? 'ortho' : 'persp')
  }
  updateToolbar() {
    const vp = this.vp, ed = this.ed
    const tools = [['select', 'select', 'Select (W)'], ['move', 'move', 'Move (G)'], ['rotate', 'rotate', 'Rotate (R)'], ['scale', 'scale', 'Scale (S)']]
    const btns = tools.map(([t, ic, title]) => ibtn(ic, title, () => vp.setTool(t), vp.tool === t ? 'on' : ''))
    const multi = ibtn('multi', 'Multi-select: tap adds to selection (or hold Shift)', () => { vp.multi = !vp.multi; this.updateToolbar() }, vp.multi ? 'on' : '')
    this.toolbar.replaceChildren(...[...btns, h('div.tsep'), multi,
      ed.mode === 'object' ? ibtn('copy', 'Duplicate (Shift+D)', () => this.duplicate()) : null,
      ed.mode === 'object' ? ibtn('trash', 'Delete (X)', () => this.deleteSel()) : null,
      ed.mode === 'edit' ? ibtn('extrude', 'Extrude (E)', () => this.meshOp('extrude')) : null,
      ed.mode === 'edit' ? ibtn('trash', 'Delete (X)', () => this.meshOp('remove')) : null,
      ed.mode === 'pose' ? ibtn('key', 'Insert key (I)', () => this.insertKey()) : null].filter(Boolean))
    this.updateQuickbar()
  }
  updateQuickbar() {
    const ed = this.ed, q = []
    const b = (label, ic, fn, cls = '') => h('button.btn' + cls, { onclick: fn }, ic ? h('span', { html: icon(ic) }) : null, label)
    if (ed.mode === 'edit') {
      q.push(b('All', null, () => this.editMode.selectAll(!(this.editMode.selV.size))), b('Extrude', 'extrude', () => this.meshOp('extrude')), b('Inset', null, () => this.meshOp('inset')), b('Merge', null, () => this.meshOp('merge')), b('Fill', null, () => this.meshOp('fill')), b('Subdivide', null, () => this.editMode.subdivideAll(false)), b('Delete', 'trash', () => this.meshOp('remove')), b('Done', 'check', () => this.setMode('object'), '.primary'))
    } else if (ed.mode === 'pose') {
      q.push(b('Key', 'key', () => this.insertKey()), b('Mirror', 'mirror', () => this.poseMirror()), b('Reset', null, () => this.poseReset()), b('Presets', 'pose', e => this.presetMenu(e.currentTarget)), b('Done', 'check', () => this.setMode('object'), '.primary'))
    }
    this.quickbar.replaceChildren(...q)
    if (this.hint) this.updateHint()
  }
  updateInfo() {
    const ed = this.ed, vp = this.vp
    const view = vp.view === 'camera' ? 'Camera Perspective' : (vp.camera === vp.ortho ? 'User Orthographic' : 'User Perspective')
    const a = ed.active
    const sub = `(${ed.frame}) Scene${a ? ' | ' + a.name : ''}`
    this.info.innerHTML = `<div>${view}</div><div class="sub">${esc(sub)}</div>` + (ed.autoKey ? '<div class="rec">● Auto Keying</div>' : '') + (ed.mode === 'edit' ? `<div class="sub">${this.editMode.stats()}</div>` : '')
    // stats
    let verts = 0, tris = 0, objs = 0
    for (const o of ed.nodes()) { if (rb(o).kind === 'bone') continue; objs++; if (o.isMesh) { const g = o.geometry; verts += g.getAttribute('position')?.count || 0; tris += (g.index ? g.index.count : g.getAttribute('position')?.count || 0) / 3 } }
    this.statusStats.innerHTML = `Objects <b>${ed.selection.length}/${objs}</b> · Verts <b>${verts.toLocaleString()}</b> · Tris <b>${Math.round(tris).toLocaleString()}</b>`
    this.updateHeader()
  }
  updateHint() {
    const on = localStorage.getItem('rb.hints') !== 'off' && !this.quickbar.childElementCount
    this.hint.style.display = on ? '' : 'none'
    if (on) this.hintText.textContent = hintFor(this)
  }
  status_(msg) { this.statusMsg.textContent = msg }
  updateUndo() { this.undoBtn.disabled = this.ed.undoStack.length < 2; this.redoBtn.disabled = !this.ed.redoStack.length }
  updateAIPill() {
    const b = this.bridge
    this.aiPill.className = 'aipill ' + (b.pairing ? b.status : '')
    this.aiPill.title = b.pairing ? `AI link: ${b.status}${b.error ? ' — ' + b.error : ''}` : 'Connect an AI assistant (MCP)'
    this.aiPill.querySelector('.ailabel').textContent = b.pairing ? (b.status === 'busy' ? 'AI working…' : b.status === 'error' ? 'AI offline' : 'AI linked') : 'Connect AI'
  }
  toggleXray() {
    this.ed.settings.xray = !this.ed.settings.xray
    if (this.ed.mode === 'edit') this.editMode.rebuild()
    this.ed.world.traverse(o => { if (o.isMesh && !o.userData.helper) for (const m of [o.material].flat()) { m.userData.xo ??= { t: m.transparent, o: m.opacity }; if (this.ed.settings.xray) { m.transparent = true; m.opacity = Math.min(m.userData.xo.o, 0.45) } else { m.transparent = m.userData.xo.t; m.opacity = m.userData.xo.o; delete m.userData.xo } m.needsUpdate = true } })
    this.vp.dirty = true; this.updateHeader()
  }

  // ======================= modes =======================
  modeMenu(anchor) {
    const ed = this.ed, a = ed.active
    popupMenu([
      { label: 'Object Mode', icon: 'object', action: () => this.setMode('object') },
      { label: 'Edit Mode', icon: 'edit', shortcut: 'Tab', disabled: !(a?.isMesh && !a.isSkinnedMesh), action: () => this.setMode('edit') },
      { label: 'Pose Mode', icon: 'pose', shortcut: 'Ctrl+Tab', disabled: !findRig(a), action: () => this.setMode('pose') },
    ], anchor)
  }
  setMode(mode) {
    const ed = this.ed
    if (mode === ed.mode) return
    if (ed.mode === 'edit') { this.editMode.exit(); ed.commit('Exit edit mode') }
    if (mode === 'edit') {
      const a = ed.active
      if (!a?.isMesh || a.isSkinnedMesh) { toast('Select a mesh to edit', 'warn'); mode = 'object' }
      else { ed.select(a); if (!this.editMode.enter(a)) mode = 'object'; else { if (this.vp.tool === 'select') this.vp.setTool('move'); toast('Edit Mode — tap vertices/faces, then move them. Press Done to finish.', 'info', 3200) } }
    }
    if (mode === 'pose') {
      const rig = findRig(ed.active)
      if (!rig) { toast('Select an R6 rig to pose', 'warn'); mode = 'object' }
      else {
        const bone = rb(ed.active).kind === 'bone' ? ed.active : rigBones(rig)['Right Arm']
        ed.mode = 'pose'
        ed.select(bone)
        this.vp.setSpace('local')
        if (this.vp.tool !== 'rotate') this.vp.setTool('rotate')
      }
    }
    if (mode === 'object' && ed.mode === 'pose') {
      const rig = findRig(ed.active)
      ed.mode = 'object'
      ed.select(rig || null)
    }
    ed.mode = mode
    ed.emit('mode', mode)
    this.vp.updateOutline(); this.vp.attachGizmo()
    this.updateHeader(); this.updateToolbar(); this.updateInfo()
  }

  // ======================= menus =======================
  openMenu(name, anchor, opts) { this._menuOpen = name; popupMenu(this.menuItems(name), anchor, opts) }
  menuItems(name) {
    const ed = this.ed, vp = this.vp, a = ed.active
    const has = ed.selection.length > 0
    switch (name) {
      case 'File': return [
        { label: 'New', icon: 'plus', sub: [{ label: 'General', action: () => this.confirmNew('general') }, { label: 'R6 Animation', icon: 'rig', action: () => this.confirmNew('r6') }, { label: 'Empty Scene', action: () => this.confirmNew('empty') }] },
        { label: 'Open Project…', icon: 'folder', shortcut: 'Ctrl+O', action: () => this.openFile() },
        { label: 'Projects & Recent…', icon: 'home', action: () => showSplash(this) },
        '-',
        { label: 'Save', icon: 'save', shortcut: 'Ctrl+S', action: () => this.save() },
        { label: 'Save As…', action: () => this.save(true) },
        { label: 'Download Project File (.rublender)', icon: 'export', action: () => this.downloadProject() },
        '-',
        { label: 'Import', icon: 'import', sub: [
          { label: '3D Model (glTF, FBX, OBJ, STL, PLY, DAE)…', action: () => this.importModels() },
          { label: 'Roblox R6 Rig (.rbxm / .rbxmx)…', icon: 'rig', action: () => this.importRoblox() },
          { label: 'Roblox Animation (.rbxmx)…', icon: 'clock', action: () => this.importRoblox(true) },
          { label: 'RuBlender Project…', action: () => this.openFile() },
        ] },
        { label: 'Export', icon: 'export', sub: [
          ...EXPORT_FORMATS.map(f => ({ label: f.label, action: () => this.exportAs(f.id) })),
          '-',
          { label: 'Selection only (.glb)', disabled: !has, action: () => this.exportAs('glb', { selectedOnly: true }) },
          '-',
          { heading: 'Roblox' },
          { label: 'RuStudio · Smooth Model (.rbxm)', icon: 'sphere', action: () => this.exportRoblox('smooth') },
          { label: 'RuStudio · Place (.rbxl)', action: () => this.exportRoblox('rbxl') },
          { label: 'RuStudio · XML Place (.rbxlx)', action: () => this.exportRoblox('rbxlx') },
          { label: 'R6 Rig + Animation (.rbxm)', icon: 'rig', action: () => this.exportRoblox('rbxm') },
          { label: 'Smooth Meshes (.glb)', icon: 'sphere', action: () => this.exportAs('glb', { robloxSmooth: true, lights: false }) },
          { label: 'Whole Scene as Parts (.rbxm)', icon: 'cube', action: () => this.exportRoblox('scene') },
          { label: 'Whole Scene as Parts (.rbxmx XML)', action: () => this.exportRoblox('scene-xml') },
          { label: 'R6 Animation only (.rbxmx KeyframeSequence)', action: () => this.exportRoblox('anim') },
          { label: 'R6 Animation (Lua command bar script)', action: () => this.exportRoblox('lua') },
          { label: 'R6 Rig Model (.rbxmx)', action: () => this.exportRoblox('model') },
        ] },
        '-',
        { label: 'Render Image', icon: 'render', shortcut: 'F12', action: () => this.renderImage() },
      ]
      case 'Edit': return [
        { label: 'Undo', icon: 'undo', shortcut: 'Ctrl+Z', disabled: ed.undoStack.length < 2, action: () => this.undo() },
        { label: 'Redo', icon: 'redo', shortcut: 'Ctrl+Shift+Z', disabled: !ed.redoStack.length, action: () => this.redo() },
        { label: 'Undo History', sub: ed.undoStack.slice(-15).reverse().map((u, i) => ({ label: u.label, checked: i === 0, action: () => { for (let k = 0; k < i; k++) ed.undo() } })) },
        '-',
        { label: 'Select All', shortcut: 'A', action: () => this.selectAll(true) },
        { label: 'Select None', shortcut: 'Alt+A', action: () => this.selectAll(false) },
        ...(ed.mode === 'edit' ? [{ label: 'Invert Selection', shortcut: 'Ctrl+I', action: () => this.editMode.invert() }, { label: 'Select Linked', shortcut: 'L', action: () => this.editMode.selectLinked() }] : []),
        '-',
        { label: 'Duplicate', icon: 'copy', shortcut: 'Shift+D', disabled: !has, action: () => this.duplicate() },
        { label: 'Delete', icon: 'trash', shortcut: 'X', disabled: !has, action: () => this.deleteSel() },
        { label: 'Rename Active', shortcut: 'F2', disabled: !a, action: () => this.rename(a) },
        '-',
        { label: 'Snapping', checked: ed.settings.snap, action: () => { ed.settings.snap = !ed.settings.snap; vp.applySnap(); this.updateHeader() } },
        { label: 'Theme', icon: 'palette', sub: [...Object.entries(THEMES).map(([id, t]) => ({ label: t.name, checked: currentTheme() === id, action: () => setTheme(id, this) })), '-', { label: 'Theme Gallery…', action: () => openThemes(this) }] },
        { label: 'Preferences…', icon: 'settings', action: () => this.preferences() },
      ]
      case 'Add': return [
        { label: 'Gallery (big tiles)…', icon: 'box3', action: () => this.addGallery() },
        '-',
        { heading: 'Mesh' },
        ...Object.entries(PRIMS).map(([n, p]) => ({ label: n, icon: p.icon, action: () => this.add(n) })),
        '-',
        { label: 'Light', icon: 'light', sub: [{ label: 'Point', icon: 'light', action: () => this.addLight('point') }, { label: 'Sun', icon: 'sun', action: () => this.addLight('sun') }, { label: 'Spot', icon: 'spot', action: () => this.addLight('spot') }] },
        { label: 'Camera', icon: 'camera', action: () => this.addCamera() },
        { label: 'Empty', icon: 'empty', action: () => this.addObj(ed.addEmpty({ position: ed.cursor.toArray() }), 'Add empty') },
        '-',
        { label: 'R6 Rig (Roblox)', icon: 'rig', action: () => this.addRig() },
        { label: 'Prefab (ready-made)', icon: 'box3', sub: this.prefabItems() },
        '-',
        { label: 'VFX (particles)', icon: 'sparkles', sub: Object.keys(VFX_PRESETS).map(n => ({ label: n, icon: VFX_ICON[n] || 'sparkles', action: () => this.addVfx(n) })) },
        { label: 'SFX (sound)', icon: 'sound', sub: [
          ...SFX_NAMES.map(n => ({ label: n, icon: 'music', action: () => this.addSound(n) })),
          '-',
          { label: 'Import Audio File…', icon: 'import', action: () => this.importAudio() },
        ] },
      ]
      case 'Object': return [
        { label: 'Transform', sub: [
          { label: 'Clear Location', shortcut: 'Alt+G', action: () => this.clearT('position') },
          { label: 'Clear Rotation', shortcut: 'Alt+R', action: () => this.clearT('rotation') },
          { label: 'Clear Scale', shortcut: 'Alt+S', action: () => this.clearT('scale') },
          { label: 'Apply Scale & Rotation to Mesh', action: () => this.applyTransform() },
          { label: 'Snap to Ground', action: () => this.dropToGround() },
        ] },
        { label: 'Parent', sub: [{ label: 'Set Parent to Active', shortcut: 'Ctrl+P', disabled: ed.selection.length < 2, action: () => this.parentToActive() }, { label: 'Clear Parent', shortcut: 'Alt+P', disabled: !has, action: () => this.clearParent() }] },
        '-',
        { label: 'Shade Smooth', disabled: !a?.isMesh, action: () => this.shade(true) },
        { label: 'Shade Flat', disabled: !a?.isMesh, action: () => this.shade(false) },
        { label: 'Join Meshes', shortcut: 'Ctrl+J', disabled: ed.selection.filter(o => o.isMesh).length < 2, action: () => this.join() },
        { label: 'Apply Modifiers', disabled: !rb(a || { userData: { rb: {} } })?.mods?.length, action: () => { ed.applyModifiers(a); ed.commit('Apply modifiers'); ed.emit('change') } },
        '-',
        { label: 'Insert Keyframe', icon: 'key', shortcut: 'I', disabled: !has, action: () => this.insertKey() },
        { label: 'Clear Keyframes', disabled: !has, action: () => { ed.selection.forEach(o => (rb(o).keys = {})); ed.commit('Clear keyframes'); ed.emit('keys') } },
        '-',
        { label: 'Hide Selected', icon: 'eyeOff', shortcut: 'H', disabled: !has, action: () => this.hide(true) },
        { label: 'Reveal Hidden', icon: 'eye', shortcut: 'Alt+H', action: () => this.hide(false) },
        '-',
        { label: 'Duplicate', icon: 'copy', shortcut: 'Shift+D', disabled: !has, action: () => this.duplicate() },
        { label: 'Delete', icon: 'trash', shortcut: 'X', disabled: !has, action: () => this.deleteSel() },
      ]
      case 'Mesh': return [
        { label: 'Extrude Faces', icon: 'extrude', shortcut: 'E', action: () => this.meshOp('extrude') },
        { label: 'Inset Faces', shortcut: 'I', action: () => this.meshOp('inset') },
        { label: 'Duplicate', shortcut: 'Shift+D', action: () => this.meshOp('duplicateSel') },
        { label: 'Fill (make face)', shortcut: 'F', action: () => this.meshOp('fill') },
        { label: 'Merge at Center', shortcut: 'M', action: () => this.meshOp('merge') },
        { label: 'Subdivide', action: () => this.editMode.subdivideAll(false) },
        { label: 'Subdivide Smooth', action: () => this.editMode.subdivideAll(true) },
        { label: 'Flip Normals', action: () => this.editMode.flip() },
        '-',
        { label: 'Select All', shortcut: 'A', action: () => this.editMode.selectAll(true) },
        { label: 'Select Linked', shortcut: 'L', action: () => this.editMode.selectLinked() },
        { label: 'Invert Selection', shortcut: 'Ctrl+I', action: () => this.editMode.invert() },
        '-',
        { label: 'Delete', icon: 'trash', shortcut: 'X', action: () => this.meshOp('remove') },
        { label: 'Exit Edit Mode', shortcut: 'Tab', action: () => this.setMode('object') },
      ]
      case 'Pose': return [
        { label: 'Insert Keyframe (whole rig)', icon: 'key', shortcut: 'I', action: () => this.insertKey() },
        { label: 'Apply Preset', icon: 'pose', sub: Object.keys(PRESETS).map(p => ({ label: p, action: () => this.applyRigPreset(p) })) },
        { label: 'Mirror Pose (selected → other side)', icon: 'mirror', action: () => this.poseMirror() },
        { label: 'Reset Pose', shortcut: 'Alt+R', action: () => this.poseReset() },
        '-',
        { label: 'Select Bone', sub: R6_PARTS.map(p => ({ label: p, icon: 'bone', action: () => { const r = findRig(ed.active); if (r) ed.select(rigBones(r)[p]) } })) },
        { label: 'Exit Pose Mode', action: () => this.setMode('object') },
      ]
      case 'View': return [
        { label: 'Frame Selected', icon: 'frame', shortcut: 'Numpad .', action: () => vp.frameSelected() },
        { label: 'Frame All', shortcut: 'Home', action: () => vp.frameSelected(ed.nodes()) },
        '-',
        { label: 'Viewpoint', sub: [
          { label: 'Front', shortcut: 'Numpad 1', action: () => vp.setView([0, 0, 1]) }, { label: 'Back', shortcut: 'Ctrl+1', action: () => vp.setView([0, 0, -1]) },
          { label: 'Right', shortcut: 'Numpad 3', action: () => vp.setView([1, 0, 0]) }, { label: 'Left', shortcut: 'Ctrl+3', action: () => vp.setView([-1, 0, 0]) },
          { label: 'Top', shortcut: 'Numpad 7', action: () => vp.setView([0, 1, 0.0001]) }, { label: 'Bottom', shortcut: 'Ctrl+7', action: () => vp.setView([0, -1, 0.0001]) },
        ] },
        { label: 'Camera', icon: 'camera', shortcut: 'Numpad 0', action: () => { if (!vp.toggleCameraView()) toast('No camera in the scene', 'warn'); this.updateHeader() } },
        { label: 'Perspective / Orthographic', shortcut: 'Numpad 5', action: () => { vp.setOrtho(vp.camera !== vp.ortho); this.updateHeader() } },
        { label: 'Align Active Camera to View', disabled: !ed.nodes().some(o => rb(o).kind === 'camera'), action: () => this.alignCameraToView() },
        '-',
        { label: 'Shading', sub: [['wire', 'Wireframe'], ['solid', 'Solid'], ['material', 'Material Preview'], ['rendered', 'Rendered']].map(([m, l]) => ({ label: l, checked: vp.shading === m, action: () => vp.setShading(m) })) },
        { label: 'Overlays', checked: vp.overlays, action: () => { vp.overlays = !vp.overlays; vp.dirty = true; this.updateHeader() } },
        { label: 'X-Ray', checked: ed.settings.xray, shortcut: 'Alt+Z', action: () => this.toggleXray() },
        '-',
        { label: 'Sidebar', checked: !this.workarea.classList.contains('noside'), shortcut: 'N', action: () => this.toggleSidebar() },
        { label: 'Timeline', checked: this.timeline.el.style.display !== 'none', action: () => { const hid = this.timeline.el.style.display === 'none'; this.timeline.el.style.display = hid ? '' : 'none'; this.tlSplit.style.display = hid ? '' : 'none'; this.vp.resize() } },
        { label: 'Workspace', sub: Object.keys(WORKSPACES).map(w => ({ label: w, checked: this.workspace === w, action: () => this.setWorkspace(w) })) },
        { label: 'Fullscreen', action: () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}) },
      ]
      case 'Render': return [
        { label: 'Render Image', icon: 'render', shortcut: 'F12', action: () => this.renderImage() },
        { label: 'Render Animation (video)', icon: 'clock', shortcut: 'Ctrl+F12', action: () => this.renderAnimation() },
        { label: 'Viewport Screenshot', icon: 'snapshot', action: () => this.screenshot() },
        '-',
        { label: 'Render Settings…', icon: 'settings', action: () => { this.props.setTab('world'); if (this.isMobile()) this.openSheet('props') } },
      ]
      case 'Help': return [
        { label: 'Learn — Interactive Lessons', icon: 'learn', action: () => openLessons(this) },
        { label: 'Lessons', sub: LESSONS.map(L => ({ label: L.title, icon: L.icon, action: () => startLesson(this, L) })) },
        { label: 'Show Hints', checked: localStorage.getItem('rb.hints') !== 'off', action: () => { localStorage.setItem('rb.hints', localStorage.getItem('rb.hints') === 'off' ? 'on' : 'off'); this.updateHint() } },
        '-',
        { label: 'Quick Start Guide', icon: 'help', action: () => this.guide() },
        { label: 'Keyboard Shortcuts', action: () => this.shortcuts() },
        { label: 'Connect an AI (MCP)…', icon: 'ai', action: () => openAIPanel(this) },
        { label: 'Roblox R6 Workflow', icon: 'rig', action: () => this.r6Help() },
        '-',
        { label: 'Splash Screen', icon: 'home', action: () => showSplash(this) },
        { label: 'About ' + APP_NAME, action: () => this.about() },
      ]
    }
    return []
  }
  contextMenu({ x, y, hit }) {
    const ed = this.ed
    if (ed.mode === 'edit') return popupMenu(this.menuItems('Mesh'), { x, y })
    if (ed.mode === 'pose') return popupMenu(this.menuItems('Pose'), { x, y })
    if (hit && !ed.selection.includes(hit)) ed.select(hit)
    const a = ed.active
    if (!a) return popupMenu([{ heading: 'Add' }, ...this.menuItems('Add').slice(1)], { x, y })
    popupMenu([
      { heading: a.name },
      { label: 'Rename', shortcut: 'F2', action: () => this.rename(a) },
      { label: 'Duplicate', icon: 'copy', action: () => this.duplicate() },
      { label: 'Delete', icon: 'trash', action: () => this.deleteSel() },
      '-',
      a.isMesh ? { label: 'Edit Mesh', icon: 'edit', action: () => this.setMode('edit') } : null,
      findRig(a) ? { label: 'Pose Rig', icon: 'pose', action: () => this.setMode('pose') } : null,
      { label: 'Insert Keyframe', icon: 'key', action: () => this.insertKey() },
      { label: 'Frame Selected', icon: 'frame', action: () => this.vp.frameSelected() },
      a.isMesh ? { label: 'Shade Smooth', action: () => this.shade(true) } : null,
      a.isMesh ? { label: 'Shade Flat', action: () => this.shade(false) } : null,
      { label: 'Properties', icon: 'sliders', action: () => this.isMobile() ? this.openSheet('props') : null },
    ], { x, y })
  }
  presetMenu(anchor) { popupMenu(Object.keys(PRESETS).map(p => ({ label: p, icon: 'pose', action: () => this.applyRigPreset(p) })), anchor, { above: true }) }

  // ======================= actions =======================
  addObj(o, label) {
    this.ed.select(o)
    this.ed.commit(label); this.ed.emit('change')
    if (this.ed.mode !== 'object') this.setMode('object')
    return o
  }
  add(type) {
    if (this.ed.mode === 'edit') this.setMode('object')
    const o = this.ed.addPrimitive(type)
    this.addObj(o, 'Add ' + type)
    this.status_('Added ' + o.name)
  }
  addLight(t) {
    const o = this.addObj(this.ed.addLight(t), 'Add light')
    this.vp.refreshLights()
    if (this.vp.shading !== 'rendered') toast('Lights show in Rendered shading', 'info')
    return o
  }
  /** Visual add gallery: big tiles grouped by category (used on phones and from Add ▸ Gallery). */
  addGallery(tab = this._galTab || 'Shapes') {
    let dlg
    const tile = (label, ic, fn, style) => h('button.gtile', { onclick: () => { dlg.close(); fn() } }, h('span.gi', { html: icon(ic), style }), h('span.gl', label))
    const grad = (a, b) => ({ background: `radial-gradient(circle at 35% 30%, ${a}, ${b})`, color: '#fff' })
    const tabs = {
      Shapes: () => Object.entries(PRIMS).map(([n, p]) => tile(n, p.icon, () => this.add(n))),
      Prefabs: () => Object.entries(PREFABS).map(([n, p]) => tile(n, p.icon, () => this.addPrefab(n), grad('#4ea0ff', '#2a4fae'))),
      Effects: () => Object.entries(VFX_PRESETS).map(([n, p]) => tile(n, VFX_ICON[n] || 'sparkles', () => this.addVfx(n), grad(p.colors?.[0] || '#fff', p.colors?.[1] || '#555'))),
      Sounds: () => [...SFX_NAMES.map(n => tile(n, 'music', () => this.addSound(n), grad('#3fe0b5', '#11775c'))), tile('Import audio…', 'import', () => this.importAudio())],
      More: () => [tile('R6 Rig', 'rig', () => this.addRig(), grad('#ffd27a', '#c77a12')), tile('Point Light', 'light', () => this.addLight('point')), tile('Sun', 'sun', () => this.addLight('sun')), tile('Spot Light', 'spot', () => this.addLight('spot')), tile('Camera', 'camera', () => this.addCamera()), tile('Empty', 'empty', () => this.addObj(this.ed.addEmpty({ position: this.ed.cursor.toArray() }), 'Add empty'))],
    }
    const grid = h('div.ggrid'), bar = h('div.gtabs')
    const show = t => { this._galTab = t; bar.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.textContent === t)); grid.replaceChildren(...tabs[t]()); grid.scrollTop = 0 }
    bar.append(...Object.keys(tabs).map(t => h('button', { onclick: () => show(t) }, t)))
    dlg = modal('Add', [bar, grid], { cls: 'addgal' })
    show(tab)
    return dlg
  }
  prefabItems() { return Object.entries(PREFABS).map(([n, p]) => ({ label: n, icon: p.icon, action: () => this.addPrefab(n) })) }
  addPrefab(name) {
    if (this.ed.mode !== 'object') this.setMode('object')
    const o = this.addObj(buildPrefab(this.ed, name), 'Add ' + name)
    this.vp.refreshLights()
    this.status_(name + ' added — it is a group: tap a part in the Outliner to edit it')
    return o
  }
  addVfx(preset) {
    if (this.ed.mode !== 'object') this.setMode('object')
    const o = this.addObj(this.ed.addVfx(preset, { position: this.ed.cursor.toArray() }), 'Add VFX')
    this.vp.refreshLights()
    this.status_(preset + ' effect added — tweak it in Properties ▸ Effect')
    return o
  }
  addSound(preset, opts = {}) {
    if (this.ed.mode !== 'object') this.setMode('object')
    const o = this.addObj(this.ed.addSound(preset, opts), 'Add sound')
    playSfx(rb(o).sfx, this.ed)
    this.status_(`${o.name} placed at frame ${rb(o).sfx.frame} — drag its green bar in the timeline to move it`)
    if (!this.timeline.el.offsetHeight || this.timeline.el.classList.contains('collapsed')) this.timeline.expand?.(true)
    return o
  }
  async importAudio() {
    const [f] = await pickFile('audio/*,.mp3,.wav,.ogg,.m4a')
    if (!f) return
    if (f.size > 15e6) return toast('Audio file is too big (max 15 MB)', 'error')
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f) })
    const id = 'a' + Math.random().toString(36).slice(2, 9)
    this.ed.assets[id] = url
    let duration = 1
    try { const c = audioCtx(); duration = (await c.decodeAudioData(await (await fetch(url)).arrayBuffer())).duration } catch { return toast('Could not decode that audio file', 'error') }
    this.addSound(null, { name: f.name.replace(/\.\w+$/, ''), sfx: { asset: id, preset: f.name.replace(/\.\w+$/, ''), duration } })
  }
  async exportSound(o = this.ed.active) {
    if (rb(o || { userData: { rb: {} } }).kind !== 'sound') return toast('Select a sound first', 'warn')
    const r = await deliver(await sfxWav(rb(o).sfx, this.ed), o.name.replace(/\W+/g, '_') + '.wav')
    toast('Saved ' + r.where, 'ok')
  }
  addCamera() {
    const o = this.ed.addCamera({ position: this.vp.camera.position.toArray(), target: this.vp.controls.target.toArray() })
    this.addObj(o, 'Add camera')
    if (!this.ed.activeCamera) this.ed.activeCamera = rb(o).id
  }
  addRig() {
    if (this.ed.mode !== 'object') this.setMode('object')
    const r = buildR6(this.ed, { position: this.ed.cursor.toArray() })
    this.addObj(r, 'Add R6 rig')
    this.vp.frameSelected([r])
    toast('R6 rig added — open Pose Mode to animate it', 'ok')
    return r
  }
  duplicate() {
    if (this.ed.mode === 'edit') return this.meshOp('duplicateSel')
    const c = this.ed.duplicate()
    if (!c.length) return
    c.forEach(o => o.position.x += 0.5)
    this.ed.commit('Duplicate'); this.ed.emit('change')
    this.vp.setTool('move')
    this.status_(`Duplicated ${c.length} object(s) — move them with the gizmo`)
  }
  deleteSel() {
    if (this.ed.mode === 'edit') return this.meshOp('remove')
    if (this.ed.mode === 'pose') return
    const n = this.ed.remove()
    if (n) { this.ed.commit('Delete'); this.status_(`Deleted ${n} object(s)`) }
  }
  async rename(o) {
    if (!o) return
    const n = await prompt('Rename', o.name)
    if (n?.trim()) { o.name = rb(o).kind === 'bone' ? o.name : this.ed.uniqueName(n.trim()); this.ed.commit('Rename'); this.ed.emit('change') }
  }
  selectAll(on) {
    if (this.ed.mode === 'edit') return this.editMode.selectAll(on)
    on ? this.ed.selectAll() : this.ed.select(null)
  }
  hide(h_) {
    const ed = this.ed
    if (h_) { ed.selection.forEach(o => (o.visible = false)); ed.select(null) }
    else ed.nodes().forEach(o => (o.visible = true))
    ed.commit(h_ ? 'Hide' : 'Reveal'); ed.emit('change')
  }
  clearT(k) {
    for (const o of this.ed.selection) k === 'scale' ? o.scale.set(1, 1, 1) : o[k].set(0, 0, 0)
    this.ed.commit('Clear ' + k); this.ed.emit('transform'); this.ed.emit('change')
  }
  shade(smooth) {
    for (const o of this.ed.selection) if (o.isMesh) for (const m of [o.material].flat()) { m.flatShading = !smooth; m.needsUpdate = true }
    this.ed.commit(smooth ? 'Shade smooth' : 'Shade flat'); this.ed.emit('material'); this.props.render()
  }
  applyTransform() {
    const ed = this.ed
    for (const o of ed.selection) {
      if (!o.isMesh) continue
      const g = ed.baseGeometry(o).clone()
      g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(), o.quaternion, o.scale))
      o.quaternion.identity(); o.scale.set(1, 1, 1)
      rb(o).prim = null
      ed.setBaseGeometry(o, g)
    }
    ed.commit('Apply transform'); ed.emit('change'); ed.emit('transform')
  }
  dropToGround() {
    for (const o of this.ed.selection) { const b = new T.Box3().setFromObject(o); if (Number.isFinite(b.min.y)) o.position.y -= b.min.y }
    this.ed.commit('Snap to ground'); this.ed.emit('transform')
  }
  parentToActive() {
    const ed = this.ed, p = ed.active
    for (const o of ed.selection) if (o !== p) ed.setParent(o, p, true)
    ed.commit('Parent')
  }
  clearParent() { for (const o of this.ed.selection) this.ed.setParent(o, null, true); this.ed.commit('Clear parent') }
  join() {
    const ed = this.ed
    const meshes = ed.selection.filter(o => o.isMesh && !o.isSkinnedMesh)
    const target = ed.active?.isMesh ? ed.active : meshes[0]
    const inv = target.matrixWorld.clone().invert()
    const geos = meshes.map(m => {
      m.updateWorldMatrix(true, false)
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
      if (!g.attributes.normal) g.computeVertexNormals()
      return g.applyMatrix4(inv.clone().multiply(m.matrixWorld))
    })
    const merged = mergeGeometries(geos)
    if (!merged) return toast('Could not join these meshes', 'error')
    rb(target).prim = null; rb(target).mods = []
    ed.setBaseGeometry(target, merged)
    ed.remove(meshes.filter(m => m !== target))
    ed.select(target)
    ed.commit('Join'); ed.emit('change')
  }
  meshOp(op) {
    if (this.ed.mode !== 'edit') return
    const err = this.editMode[op]()
    if (err) toast(err, 'warn')
    this.updateInfo()
  }
  insertKey() {
    const ed = this.ed
    let targets = ed.selection
    if (ed.mode === 'pose') { const r = findRig(ed.active); targets = r ? Object.values(rigBones(r)) : [] }
    else targets = targets.flatMap(o => rb(o).kind === 'rig' ? Object.values(rigBones(o)) : [o])
    if (!targets.length) return toast('Select something to keyframe', 'warn')
    targets.forEach(o => ed.keyNode(o))
    if (ed.frame > ed.end) ed.end = ed.frame
    ed.commit('Insert keyframe'); ed.emit('keys')
    this.status_(`Keyframe inserted at frame ${ed.frame} (${targets.length} channel${targets.length > 1 ? 's' : ''})`)
  }
  deleteKey() {
    const ed = this.ed
    let targets = ed.mode === 'pose' && findRig(ed.active) ? Object.values(rigBones(findRig(ed.active))) : ed.selection.flatMap(o => rb(o).kind === 'rig' ? Object.values(rigBones(o)) : [o])
    let n = 0
    for (const o of targets) if (rb(o).keys[ed.frame]) { delete rb(o).keys[ed.frame]; n++ }
    if (n) { ed.commit('Delete keyframe'); ed.emit('keys') } else toast('No keyframe on this frame', 'warn')
  }
  togglePlay() {
    const ed = this.ed
    ed.playing = !ed.playing
    if (ed.playing) audioCtx()
    else stopAllSfx()
    if (ed.playing && ed.frame >= ed.end) ed.setFrame(ed.start)
    this._sfxPrev = ed.frame - 1
    this.timeline.sync()
    if (!ed.playing) ed.emit('frame')
  }
  undo() {
    if (this.ed.mode === 'pose' || this.ed.mode === 'edit') { /* stay in mode; restore handles it */ }
    const l = this.ed.undo(); if (l) this.status_('Undo: ' + l)
    this.updateUndo()
  }
  redo() { const l = this.ed.redo(); if (l) this.status_('Redo: ' + l); this.updateUndo() }
  alignCameraToView(cam) {
    const ed = this.ed
    cam ||= ed.byId(ed.activeCamera) || ed.nodes().find(o => rb(o).kind === 'camera')
    if (!cam) return toast('No camera', 'warn')
    cam.position.copy(this.vp.camera.position); cam.quaternion.copy(this.vp.camera.quaternion)
    ed.activeCamera = rb(cam).id
    ed.commit('Align camera'); ed.emit('transform')
    toast('Camera aligned to view', 'ok')
  }

  // ---------- rig ----------
  activeRig() { return findRig(this.ed.active) || this.ed.nodes().find(o => rb(o).kind === 'rig') }
  applyRigPreset(name, rig = this.activeRig()) {
    if (!rig) return toast('Add or import an R6 rig first', 'warn')
    applyPreset(this.ed, rig, name, this.ed.start)
    this.ed.setFrame(this.ed.start)
    this.ed.commit('Preset ' + name); this.ed.emit('keys'); this.ed.emit('frame')
    toast(`${name} animation applied — press Play`, 'ok')
  }
  poseMirror() {
    const ed = this.ed, rig = this.activeRig()
    if (!rig) return
    const sel = ed.selection.filter(o => rb(o).kind === 'bone').map(o => rb(o).bone.part)
    mirrorPose(rig, sel.length && !sel.includes('Torso') ? sel : ['Right Arm', 'Right Leg'])
    if (ed.autoKey) Object.values(rigBones(rig)).forEach(b => ed.keyNode(b))
    ed.commit('Mirror pose'); ed.emit('transform')
  }
  poseReset() {
    const rig = this.activeRig(); if (!rig) return
    resetPose(rig)
    if (this.ed.autoKey) Object.values(rigBones(rig)).forEach(b => this.ed.keyNode(b))
    this.ed.commit('Reset pose'); this.ed.emit('transform')
  }
  rigPanel(rig) {
    const ed = this.ed
    if (!rig) return [h('p.hint', 'No rig')]
    const bones = rigBones(rig)
    const presetSel = select(Object.keys(PRESETS), 'Walk', () => {})
    const animated = Object.values(bones).some(b => ed.hasKeys(b))
    return [
      h('div.ptitle', h('span', { html: icon('rig') }), h('span', rig.name)),
      panel('Pose', [
        h('button.btn.full' + (ed.mode === 'pose' ? '.primary' : ''), { onclick: () => this.setMode(ed.mode === 'pose' ? 'object' : 'pose') }, h('span', { html: icon('pose') }), ed.mode === 'pose' ? 'Exit Pose Mode' : 'Enter Pose Mode'),
        h('div.bgrid', R6_PARTS.map(p => h('button.btn' + (ed.active === bones[p] ? '.primary' : ''), { onclick: () => { if (ed.mode !== 'pose') this.setMode('pose'); ed.select(bones[p]) } }, p))),
        h('div.brow', h('button.btn', { onclick: () => this.insertKey() }, h('span', { html: icon('key') }), 'Key Pose'), h('button.btn', { onclick: () => this.poseMirror() }, 'Mirror'), h('button.btn', { onclick: () => this.poseReset() }, 'Reset')),
        h('p.hint', 'Tap a body part in Pose Mode and rotate it with the gizmo. Turn on ', h('b', '● Auto Keying'), ' in the timeline to key every change automatically.'),
      ]),
      panel('Animation Presets', [
        h('div.prow', h('span.plab', 'Preset'), presetSel),
        h('button.btn.full', { onclick: () => this.applyRigPreset(presetSel.value, rig) }, 'Apply at Start Frame'),
        animated ? h('button.btn.full', { style: { marginTop: '4px' }, onclick: () => { Object.values(bones).forEach(b => (rb(b).keys = {})); resetPose(rig); ed.commit('Clear rig animation'); ed.emit('keys') } }, 'Clear Rig Animation') : null,
      ]),
      panel('Body Colors', R6_PARTS.map(p => {
        const m = bones[p]?.children.find(c => c.isMesh)
        if (!m) return null
        const inp = h('input.color', { type: 'color', value: '#' + m.material.color.getHexString() })
        inp.addEventListener('input', () => { m.material.color.set(inp.value); this.vp.dirty = true })
        inp.addEventListener('change', () => ed.commit('Body color'))
        return h('div.prow', h('span.plab', p), inp)
      }), { open: false }),
      panel('Roblox Import / Export', [
        h('button.btn.full', { onclick: () => this.importRoblox(true) }, h('span', { html: icon('import') }), 'Import Animation (.rbxmx)'),
        h('div', { style: { height: '4px' } }),
        h('button.btn.full.primary', { onclick: () => this.exportRoblox('rbxm', rig) }, h('span', { html: icon('export') }), 'Export Rig + Animation (.rbxm)'),
        h('div.brow', h('button.btn', { onclick: () => this.exportRoblox('anim', rig) }, 'Animation .rbxmx'), h('button.btn', { onclick: () => this.exportRoblox('lua', rig) }, 'Lua Script')),
        h('button.btn.full', { onclick: () => this.exportRoblox('smooth') }, 'RuStudio · Smooth Model (.rbxm)'),
        h('button.btn.full', { onclick: () => this.exportAs('glb', { robloxSmooth: true, lights: false }) }, 'Smooth Meshes (.glb)'),
        h('button.btn.full', { onclick: () => this.exportRoblox('scene') }, 'Whole Scene as Parts (.rbxm)'),
        h('p.hint', 'In Roblox Studio: Animation Editor ▸ ⋯ ▸ Import ▸ From File, then pick the .rbxmx. ', h('a', { href: '#', onclick: e => { e.preventDefault(); this.r6Help() } }, 'Full guide')),
      ]),
    ]
  }

  // ======================= files =======================
  newScene(kind, commit = true) {
    const ed = this.ed
    if (ed.mode !== 'object') this.setMode('object')
    ed.clear()
    ed.world.userData.env = { background: '#3a3a3a', ambient: 0.3, envStrength: 0.6 }
    ed.start = 1; ed.end = kind === 'r6' ? 80 : 120; ed.frame = 1; ed.fps = 24
    ed.projectName = 'Untitled'
    this.projectId = null
    if (kind === 'general') {
      ed.addPrimitive('Cube', { name: 'Cube' })
      ed.addLight('sun', { name: 'Sun' })
      ed.addCamera({ name: 'Camera', position: [7.4, 5.3, 6.9], target: [0, 0.8, 0] })
      ed.select(ed.byName('Cube'))
    } else if (kind === 'r6') {
      ed.projectName = 'R6 Animation'
      const floor = ed.addPrimitive('Plane', { name: 'Floor', params: { size: 20 }, color: 0x6b6b6b })
      floor.position.y = 0
      ed.addLight('sun', { name: 'Sun' })
      ed.addCamera({ name: 'Camera', position: [0, 3.2, 11], target: [0, 2.4, 0] })
      const rig = buildR6(ed, { name: 'R6 Rig' })
      ed.select(rig)
    }
    ed.evaluate()
    ed.resetHistory()
    ed.emit('change'); ed.emit('select'); ed.emit('frame')
    this.vp.setShading(this.vp.shading)
    if (kind === 'r6') { this.vp.animateCam(new T.Vector3(7.5, 5.5, 8), new T.Vector3(0, 2.5, 0)); this.setWorkspace('Animation') }
    else this.vp.animateCam(new T.Vector3(10.5, 7.5, 6.5), new T.Vector3(0, 0.6, 0))
    document.title = ed.projectName + ' — ' + APP_NAME
  }
  async confirmNew(kind) {
    if (this.ed.dirty && !(await confirmBox('New file', 'Discard unsaved changes in the current scene?', 'Discard', true))) return
    this.newScene(kind)
  }
  async thumbnail() {
    try { return this.vp.screenshot(240, 'image/jpeg', 0.7) } catch { return null }
  }
  async save(as = false) {
    const ed = this.ed
    if (!this.projectId || as) {
      const name = await prompt(as ? 'Save As' : 'Save Project', ed.projectName === 'Untitled' ? '' : ed.projectName, { placeholder: 'Project name' })
      if (!name?.trim()) return
      ed.projectName = name.trim()
      this.projectId = 'p_' + Date.now().toString(36)
    }
    try {
      const data = JSON.stringify(serializeProject(ed))
      await projects.put({ id: this.projectId, name: ed.projectName, updated: Date.now(), thumb: await this.thumbnail(), size: data.length, data })
      ed.dirty = false
      document.title = ed.projectName + ' — ' + APP_NAME
      toast(`Saved “${ed.projectName}”`, 'ok')
      this.status_('Saved ' + ed.projectName)
    } catch (e) { toast('Save failed: ' + e.message, 'error') }
  }
  scheduleAutosave() {
    clearTimeout(this._as)
    this._as = setTimeout(async () => {
      try { const data = JSON.stringify(serializeProject(this.ed)); await projects.put({ id: '__autosave', name: this.ed.projectName + ' (recovered)', updated: Date.now(), thumb: null, size: data.length, data, auto: true, pid: this.projectId }) } catch { /* storage full */ }
    }, 4000)
  }
  async openProjectRecord(id) {
    const rec = await projects.get(id)
    if (!rec) return toast('Project not found', 'error')
    await this.loadData(rec.data)
    this.projectId = rec.auto ? rec.pid || null : rec.id
    if (!rec.auto) this.ed.projectName = rec.name
    document.title = this.ed.projectName + ' — ' + APP_NAME
  }
  async loadData(data) {
    if (this.ed.mode !== 'object') this.setMode('object')
    await loadProject(this.ed, data)
    this.ed.resetHistory()
    this.vp.setShading(this.vp.shading)
    this.vp.frameSelected(this.ed.nodes())
    toast('Opened ' + this.ed.projectName, 'ok')
  }
  async openFile() {
    const [f] = await pickFile('.rublender,.json')
    if (!f) return
    try { await this.loadData(await f.text()); this.projectId = null; this.ed.projectName = f.name.replace(/\.(rublender|json)$/i, '') } catch (e) { toast('Could not open: ' + e.message, 'error') }
  }
  async downloadProject() {
    try { const r = await deliverText(JSON.stringify(serializeProject(this.ed)), (this.ed.projectName || 'scene') + '.rublender', 'application/json'); toast('Saved to ' + r.where, 'ok') } catch (e) { toast(e.message, 'error') }
  }
  async importModels(files) {
    files ||= await pickFile(IMPORT_ACCEPT, true)
    if (!files.length) return
    const rob = files.filter(f => /\.rbxmx?$/i.test(f.name)), proj = files.filter(f => /\.(rublender|json)$/i.test(f.name))
    if (proj.length) { try { await this.loadData(await proj[0].text()) } catch (e) { toast(e.message, 'error') } return }
    if (rob.length) return this.importRoblox(false, rob[0])
    this.status_('Importing…')
    try {
      if (this.ed.mode !== 'object') this.setMode('object')
      const res = await importModelFiles(this.ed, files)
      if (!res.length) return toast('Unsupported file type', 'error')
      this.ed.select(res.at(-1).node)
      this.ed.commit('Import'); this.ed.emit('change')
      this.vp.frameSelected([res.at(-1).node])
      toast(`Imported ${res.map(r => r.file).join(', ')}${res.some(r => r.note) ? ' (' + res.find(r => r.note).note + ')' : ''}`, 'ok', 3500)
    } catch (e) { console.error(e); toast('Import failed: ' + e.message, 'error', 4500) }
    this.status_('')
  }
  async importRoblox(animOnly = false, file) {
    file ||= (await pickFile('.rbxm,.rbxmx'))[0]
    if (!file) return
    const ed = this.ed
    try {
      const parsed = /\.rbxm$/i.test(file.name) ? parseRbxm(await file.arrayBuffer()) : parseRbxmx(await file.text())
      let rig = null
      if (parsed.parts && !animOnly) {
        const n = Object.keys(parsed.parts).length
        if (n < 6) toast(`Found ${n}/6 R6 body parts — missing parts use defaults`, 'warn', 4000)
        rig = buildR6(ed, { name: file.name.replace(/\.[^.]+$/, ''), parts: parsed.parts, position: ed.cursor.toArray() })
        ed.select(rig)
      }
      if (parsed.animation) {
        rig ||= this.activeRig() || buildR6(ed, { name: 'R6 Rig' })
        const r = applyAnimation(ed, rig, parsed.animation)
        ed.select(rig); ed.setFrame(ed.start)
        toast(`Imported animation “${parsed.animation.name}” — ${r.frames} keyframes`, 'ok', 3500)
      } else if (!rig) throw Error(animOnly ? 'No KeyframeSequence found in this file' : 'No R6 body parts (Head, Torso, Left/Right Arm, Left/Right Leg) found')
      else toast('R6 rig imported — use Pose Mode to animate', 'ok')
      ed.commit('Import Roblox'); ed.emit('change'); ed.emit('keys')
      this.vp.frameSelected([rig])
      if (this.workspace !== 'Animation' && this.workspace !== 'Rigging') this.setWorkspace('Animation')
    } catch (e) { toast(e.message, 'error', 5000) }
  }
  async exportAs(fmt, opts = {}) {
    this.status_('Exporting ' + fmt.toUpperCase() + '…')
    try {
      const { blob, file } = await exportScene(this.ed, fmt, opts)
      const r = await deliver(blob, file)
      if (opts.robloxSmooth) toast(`Open ${file} with Roblox Studio’s 3D Importer for smooth MeshParts.`, 'ok', 6500)
      else toast(`Exported ${file} → ${r.where}`, 'ok', 3500)
    } catch (e) { console.error(e); toast('Export failed: ' + e.message, 'error', 4500) }
    this.status_('')
  }
  async exportRoblox(kind, rig = this.activeRig()) {
    this._exports = (this._exports || 0) + 1
    const bin = (data, file) => deliver(new Blob([data], { type: 'application/octet-stream' }), file)
    if (['scene', 'scene-xml', 'smooth', 'rbxl', 'rbxlx'].includes(kind)) {
      const place = kind === 'rbxl' || kind === 'rbxlx'
      const format = place ? kind : kind === 'scene-xml' ? 'rbxmx' : 'rbxm'
      const file = (this.ed.projectName || 'RuBlender').replace(/[^\w-]+/g, '_') + (kind === 'smooth' ? '-smooth' : '') + '.' + format
      try {
        const data = exportRoblox(this.ed, { format, smooth: place || kind === 'smooth' })
        const r = format.endsWith('x') ? await deliverText(data, file, 'application/xml') : await bin(data, file)
        toast(`Exported ${r?.where || file}. ${place ? 'Open as a place.' : 'Insert as a model.'}`, 'ok', 5000)
      } catch (e) { console.error(e); toast(e.message, 'error', 4500) }
      return
    }
    if (!rig) return toast('Add or import an R6 rig first', 'warn')
    const name = (rig.name || 'RuBlender').replace(/[^\w-]+/g, '_')
    try {
      if (kind === 'rbxm') { const r = await bin(exportRoblox(this.ed, { rig }), name + '.rbxm'); toast(`Rig + animation exported → ${r?.where || name + '.rbxm'}. In Studio: Insert from File, then Animation Editor ▸ Load.`, 'ok', 5500) }
      if (kind === 'anim') { await deliverText(exportKeyframeSequence(this.ed, rig, { name: name + '_Anim' }), name + '_Animation.rbxmx', 'application/xml'); toast('Animation exported (.rbxmx)', 'ok') }
      if (kind === 'lua') { const lua = exportLuaScript(this.ed, rig, { name: name + '_Anim' }); this.showLua(lua, name) }
      if (kind === 'model') { await deliverText(exportRigModel(rig, this.ed), name + '.rbxmx', 'application/xml'); toast('Rig model exported (.rbxmx)', 'ok') }
    } catch (e) { toast(e.message, 'error', 4500) }
  }
  showLua(lua, name) {
    const ta = h('textarea.field', { rows: 12, readOnly: true }, lua)
    modal('Roblox Studio Script', [h('p', 'Paste this into Roblox Studio ▸ View ▸ Command Bar and press Enter. A KeyframeSequence appears in ServerStorage.'), ta], {
      wide: true, actions: [
        { label: 'Download .lua', action: async () => { await deliverText(lua, name + '_Animation.lua'); return false } },
        { label: 'Copy', primary: true, action: async () => { try { await navigator.clipboard.writeText(lua); toast('Copied', 'ok') } catch { ta.select(); document.execCommand('copy'); toast('Copied', 'ok') } return false } },
      ],
    })
  }
  setupDrop() {
    addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() })
    addEventListener('drop', e => { if (!e.dataTransfer?.files.length) return; e.preventDefault(); this.importModels([...e.dataTransfer.files]) })
  }

  // ======================= render =======================
  renderImage() {
    const R = this.renderSettings
    const hasCam = !!this.vp.activeSceneCamera()
    let canvas
    try { canvas = this.vp.renderImage(R.width, R.height, { useSceneCamera: hasCam, transparent: R.transparent }) } catch (e) { return toast('Render failed: ' + e.message, 'error') }
    const url = canvas.toDataURL('image/png')
    modal(`Render — ${canvas.width}×${canvas.height}${hasCam ? '' : ' (viewport camera)'}`, [h('img.renderimg', { src: url, alt: 'Render result' }), hasCam ? null : h('p.hint', 'Tip: add a Camera to frame your final shot.')], {
      wide: true, actions: [{ label: 'Close' }, { label: 'Save PNG', primary: true, action: async () => { canvas.toBlob(async b => { const r = await deliver(b, (this.ed.projectName || 'render').replace(/\W+/g, '_') + '.png'); toast('Saved to ' + r.where, 'ok') }, 'image/png'); return false } }],
    })
  }
  screenshot() { fetch(this.vp.screenshot(4000, 'image/png')).then(r => r.blob()).then(b => deliver(b, 'viewport.png')).then(r => toast('Saved ' + r.where, 'ok')) }
  async renderAnimation() {
    const ed = this.ed, vp = this.vp
    const c = vp.renderer.domElement
    if (!c.captureStream || !globalThis.MediaRecorder) return toast('Video recording is not supported in this browser', 'error')
    const type = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t))
    if (!type) return toast('No supported video format', 'error')
    const prev = { overlays: vp.overlays, shading: vp.shading, view: vp.view }
    vp.overlays = false; vp.setShading('rendered')
    if (vp.activeSceneCamera() && vp.view !== 'camera') vp.toggleCameraView()
    const stream = c.captureStream(ed.fps)
    const hasSound = ed.nodes().some(o => rb(o).kind === 'sound')
    const actx = hasSound && audioCtx()
    if (actx?.createMediaStreamDestination) { this._audioDest = actx.createMediaStreamDestination(); this._audioDest.stream.getAudioTracks().forEach(t => stream.addTrack(t)) }
    vp.vfxTimeline = true
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8e6 })
    const chunks = []
    rec.ondataavailable = e => e.data.size && chunks.push(e.data)
    const prog = h('div.progress', h('div'))
    const dlg = modal('Rendering animation…', [h('p', `Frames ${ed.start}–${ed.end} at ${ed.fps} fps`), prog], { actions: [{ label: 'Stop', action: () => { stopAt = 0 } }] })
    let stopAt = ed.end
    ed.playing = false
    stopAllSfx()
    ed.setFrame(ed.start)
    this._rendering = true; this._sfxPrev = ed.start - 1
    rec.start()
    await new Promise(res => {
      let f = ed.start
      const step = () => {
        if (f > stopAt || !dlg.open && stopAt) { res(); return }
        ed.setFrame(f); updateVfx(ed); vp.render()
        prog.firstChild.style.width = ((f - ed.start) / Math.max(1, ed.end - ed.start) * 100) + '%'
        f++
        setTimeout(step, 1000 / ed.fps)
      }
      step()
    })
    rec.stop()
    await new Promise(r => (rec.onstop = r))
    this._rendering = false; this._audioDest = null; vp.vfxTimeline = false; stopAllSfx()
    if (dlg.open) dlg.close()
    vp.overlays = prev.overlays; vp.setShading(prev.shading); if (prev.view !== vp.view) vp.toggleCameraView()
    const blob = new Blob(chunks, { type: type.split(';')[0] })
    const r = await deliver(blob, (ed.projectName || 'animation').replace(/\W+/g, '_') + (type.includes('mp4') ? '.mp4' : '.webm'))
    toast('Video saved to ' + r.where, 'ok', 4000)
  }

  // ======================= keyboard =======================
  setupKeys() {
    addEventListener('keydown', e => {
      const t = e.target
      if (t.closest?.('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return
      const ed = this.ed, vp = this.vp, k = e.key, ctrl = e.ctrlKey || e.metaKey
      const run = fn => { e.preventDefault(); closeMenus(); fn() }
      if (ctrl && k.toLowerCase() === 'z') return run(() => e.shiftKey ? this.redo() : this.undo())
      if (ctrl && k.toLowerCase() === 'y') return run(() => this.redo())
      if (ctrl && k.toLowerCase() === 's') return run(() => this.save(e.shiftKey))
      if (ctrl && k.toLowerCase() === 'o') return run(() => this.openFile())
      if (ctrl && k.toLowerCase() === 'j') return run(() => this.join())
      if (ctrl && k.toLowerCase() === 'p') return run(() => this.parentToActive())
      if (ctrl && k.toLowerCase() === 'i' && ed.mode === 'edit') return run(() => this.editMode.invert())
      if (ctrl && k === 'Tab') return run(() => this.setMode(ed.mode === 'pose' ? 'object' : 'pose'))
      if (k === 'F12') return run(() => ctrl ? this.renderAnimation() : this.renderImage())
      if (k === 'F2') return run(() => this.rename(ed.active))
      if (ctrl) return
      if (e.altKey) {
        if (k.toLowerCase() === 'a') return run(() => this.selectAll(false))
        if (k.toLowerCase() === 'h') return run(() => this.hide(false))
        if (k.toLowerCase() === 'g') return run(() => this.clearT('position'))
        if (k.toLowerCase() === 'r') return run(() => ed.mode === 'pose' ? this.poseReset() : this.clearT('rotation'))
        if (k.toLowerCase() === 's') return run(() => this.clearT('scale'))
        if (k.toLowerCase() === 'p') return run(() => this.clearParent())
        if (k.toLowerCase() === 'z') return run(() => this.toggleXray())
        return
      }
      if (e.shiftKey && k.toLowerCase() === 'd') return run(() => this.duplicate())
      if (e.shiftKey && k.toLowerCase() === 'a') return run(() => this.openMenu('Add', { x: innerWidth / 2 - 100, y: innerHeight / 3 }))
      if (k === ' ') return run(() => this.togglePlay())
      if (k === 'Tab') return run(() => this.setMode(ed.mode === 'edit' ? 'object' : 'edit'))
      if (k === 'Delete' || k.toLowerCase() === 'x') return run(() => this.deleteSel())
      if (k === 'Escape') return run(() => { if (ed.mode !== 'object') this.setMode('object') })
      if (k === 'Home') return run(() => vp.frameSelected(ed.nodes()))
      if (k === 'ArrowRight') return run(() => ed.setFrame(ed.frame + 1))
      if (k === 'ArrowLeft') return run(() => ed.setFrame(Math.max(0, ed.frame - 1)))
      if (k === 'ArrowUp') return run(() => this.timeline.jumpKey(1))
      if (k === 'ArrowDown') return run(() => this.timeline.jumpKey(-1))
      const code = e.code
      if (code === 'Numpad1') return run(() => vp.setView([0, 0, 1]))
      if (code === 'Numpad3') return run(() => vp.setView([1, 0, 0]))
      if (code === 'Numpad7') return run(() => vp.setView([0, 1, 0.0001]))
      if (code === 'Numpad5') return run(() => { vp.setOrtho(vp.camera !== vp.ortho); this.updateHeader() })
      if (code === 'Numpad0') return run(() => { vp.toggleCameraView(); this.updateHeader() })
      if (code === 'NumpadDecimal') return run(() => vp.frameSelected())
      switch (k.toLowerCase()) {
        case 'g': return run(() => vp.setTool('move'))
        case 'r': return run(() => vp.setTool('rotate'))
        case 's': return run(() => vp.setTool('scale'))
        case 'w': return run(() => vp.setTool('select'))
        case 'a': return run(() => this.selectAll(true))
        case 'h': return run(() => this.hide(true))
        case 'n': return run(() => this.toggleSidebar())
        case 'i': return run(() => ed.mode === 'edit' ? this.meshOp('inset') : this.insertKey())
        case 'e': return run(() => this.meshOp('extrude'))
        case 'f': return run(() => this.meshOp('fill'))
        case 'm': return run(() => this.meshOp('merge'))
        case 'l': return run(() => ed.mode === 'edit' && this.editMode.selectLinked())
        case '1': if (ed.mode === 'edit') return run(() => { this.editMode.setSelectMode('vert'); this.updateHeader() }); break
        case '3': if (ed.mode === 'edit') return run(() => { this.editMode.setSelectMode('face'); this.updateHeader() }); break
      }
    })
  }

  // ======================= dialogs =======================
  preferences() {
    const ed = this.ed
    modal('Preferences', [
      panel('Appearance', [h('button.btn.full', { onclick: () => openThemes(this) }, h('span', { html: icon('palette') }), 'Change Theme…')]),
      panel('Viewport', [
        h('div.prow', h('span.plab', 'Gizmo size'), numField({ value: this.vp.gizmo.size, min: 0.4, max: 3, step: 0.05, onchange: v => { this.vp.gizmo.size = v; this.vp.dirty = true } })),
        h('div.prow', h('span.plab', 'Default interpolation'), select(['smooth', 'linear', 'step', 'in', 'out', 'bounce', 'elastic', 'back'], ed.defaultEase || 'smooth', v => (ed.defaultEase = v))),
      ]),
      panel('Storage', [h('button.btn.full', { onclick: async () => { const list = await projects.list(); toast(`${list.length} project(s) stored on this device`, 'info') } }, 'Count saved projects')]),
    ])
  }
  guide() {
    modal('Quick Start', [
      h('h3', 'Navigate'),
      h('ul', h('li', 'One finger: orbit · Two fingers: pinch zoom & pan · Double-tap object: focus'), h('li', 'Use the axis gizmo (top-right) to snap to Front / Right / Top views; drag it to orbit'), h('li', 'Desktop: left-drag orbit, right-drag pan, wheel zoom')),
      h('h3', 'Model'),
      h('ul', h('li', 'Add ▸ Mesh to create objects. Tap to select, use Move / Rotate / Scale on the left toolbar'), h('li', 'Long-press (or right-click) for a context menu'), h('li', 'Edit Mode (Tab): select vertices or faces, then Extrude, Inset, Merge, Fill…'), h('li', 'Properties ▸ Modifiers: Subdivision, Mirror, Array, Solidify, Displace and more')),
      h('h3', 'Animate'),
      h('ul', h('li', 'Move the playhead, pose your object, press Key (I). Repeat at another frame, then Play'), h('li', 'Turn on ● Auto Keying to record every change'), h('li', 'Drag diamonds in the timeline to retime keys; pick their interpolation')),
      h('h3', 'Roblox R6'),
      h('ul', h('li', 'Add ▸ R6 Rig or File ▸ Import ▸ Roblox R6 (.rbxm/.rbxmx)'), h('li', 'Pose Mode: tap a limb and rotate it. Presets: Walk, Run, Jump, Wave, Dance…'), h('li', 'File ▸ Export ▸ R6 Animation (.rbxmx) — import it in Roblox Studio\'s Animation Editor')),
      h('h3', 'AI'),
      h('ul', h('li', 'Tap “Connect AI”, create a private link and paste it into Claude, ChatGPT or any MCP client. Keep RuBlender open while the AI builds.')),
    ], { wide: true })
  }
  shortcuts() {
    const rows = [['G / R / S', 'Move / Rotate / Scale tool'], ['W', 'Select tool'], ['Tab', 'Edit Mode'], ['Ctrl+Tab', 'Pose Mode (rig)'], ['Shift+A', 'Add menu'], ['Shift+D', 'Duplicate'], ['X / Delete', 'Delete'], ['A / Alt+A', 'Select all / none'], ['H / Alt+H', 'Hide / reveal'], ['I', 'Insert keyframe (Inset in Edit Mode)'], ['E / F / M', 'Extrude / Fill / Merge (Edit Mode)'], ['1 / 3', 'Vertex / Face select (Edit Mode)'], ['Space', 'Play / pause'], ['← / →', 'Previous / next frame'], ['↑ / ↓', 'Next / previous keyframe'], ['Numpad 1 3 7', 'Front / Right / Top view'], ['Numpad 5', 'Perspective / Ortho'], ['Numpad 0', 'Camera view'], ['Numpad . / Home', 'Frame selected / all'], ['N', 'Toggle sidebar'], ['Alt+Z', 'X-Ray'], ['Ctrl+Z / Ctrl+Shift+Z', 'Undo / Redo'], ['Ctrl+S', 'Save'], ['Ctrl+J', 'Join meshes'], ['Ctrl+P / Alt+P', 'Parent / clear parent'], ['F12', 'Render image'], ['F2', 'Rename']]
    modal('Keyboard Shortcuts', h('div', rows.map(([k, d]) => h('div.stat', h('span', d), h('b', h('kbd', k))))), { wide: true })
  }
  r6Help() {
    modal('Roblox R6 Workflow', [
      h('h3', '1 · Get a rig'),
      h('p', 'Use Add ▸ R6 Rig, or in Roblox Studio right-click your R6 character ▸ Save to File… (.rbxmx recommended) and import it with File ▸ Import ▸ Roblox R6. Body part sizes and colors are read from the file.'),
      h('h3', '2 · Animate'),
      h('p', 'Select the rig and switch to Pose Mode. Tap a body part, rotate it, and press Key. Move the playhead and repeat. Start from a preset (Walk, Run, Jump, Wave, Dance, Punch…) and tweak it.'),
      h('h3', '3 · Back to Roblox'),
      h('ol', h('li', 'File ▸ Export ▸ R6 Animation (.rbxmx)'), h('li', 'In Studio open Avatar ▸ Animation Editor and select your R6 rig'), h('li', 'Click ⋯ ▸ Import ▸ From File and pick the exported file'), h('li', 'Publish with ⋯ ▸ Publish to Roblox')),
      h('p', 'Alternative: Export ▸ R6 Animation (Lua) and paste the script into the Command Bar — it creates a KeyframeSequence in ServerStorage.'),
      h('p.hint', 'Existing animations: right-click a KeyframeSequence in Studio ▸ Save to File… and import it with File ▸ Import ▸ Roblox Animation.'),
    ], { wide: true })
  }
  about() {
    modal('About ' + APP_NAME, [
      h('div', { style: { display: 'flex', gap: '14px', alignItems: 'center' } }, h('img', { src: './icon-192.png', alt: '', style: { width: '72px', height: '72px', borderRadius: '16px', flex: 'none' } }), h('div', h('h3', { style: { margin: 0 } }, APP_NAME + ' ' + VERSION + ' (' + VERSION_NAME + ')'), h('p', { style: { margin: '2px 0' } }, 'Mobile-first 3D modeling & animation studio'))),
      h('p', 'Built with three.js. Runs in the browser, on Android & iOS (Capacitor) and on desktop (Electron).'),
      h('p', 'Created by @el6s. RuBlender is an independent project and is not affiliated with the Blender Foundation or Roblox Corporation.'),
    ])
  }
}

function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]) }
