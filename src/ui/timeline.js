import { MOBILE_MQ } from './mq.js'
import { h, numField, ibtn, popupMenu, select } from './dom.js'
import { icon } from './icons.js'
import { rb, isNode, EASINGS } from '../core/editor.js'
import { rigBones } from '../rig/r6.js'

const RULER = 22, ROW = 20

/** Timeline + dope sheet drawn on a canvas, with scrubbing, key selection and key dragging. */
export class Timeline {
  constructor(app) {
    this.app = app; this.ed = app.ed
    this.selKeys = new Set() // "id:frame"
    this.view = { f0: -2, ppf: 8 } // first visible frame, pixels per frame
    this.expanded = false
    this._ch = 0
    const ed = this.ed
    this.frameField = numField({ value: ed.frame, step: 1, precision: 0, min: 0, max: 100000, label: '', onchange: v => ed.setFrame(v) })
    this.frameField.classList.add('framebox')
    this.startField = numField({ value: ed.start, step: 1, precision: 0, min: 0, max: 100000, label: 'Start', onchange: v => { ed.start = Math.round(v); ed.emit('frame') } })
    this.endField = numField({ value: ed.end, step: 1, precision: 0, min: 1, max: 100000, label: 'End', onchange: v => { ed.end = Math.max(ed.start + 1, Math.round(v)); ed.emit('frame') } })
    this.startField.classList.add('rangebox', 'hide-m'); this.endField.classList.add('rangebox', 'hide-m')
    this.playBtn = ibtn('play', 'Play (Space)', () => app.togglePlay())
    this.recBtn = ibtn('record', 'Auto Keying', () => { ed.autoKey = !ed.autoKey; this.sync(); app.vp.dirty = true; app.updateInfo() }, 'rec')
    this.easeSel = select(EASINGS.map(e => [e, e[0].toUpperCase() + e.slice(1)]), 'smooth', v => this.setEase(v))
    this.easeSel.style.width = '96px'; this.easeSel.classList.add('hide-m'); this.easeSel.title = 'Interpolation of selected keys'
    this.canvas = h('canvas')
    this.wrap = h('div.tlcanvas', this.canvas)
    this.el = h('div.area.timeline',
      h('div.ahdr',
        h('button.dd', { onclick: e => this.viewMenu(e.currentTarget) }, h('span', { html: icon('clock') }), h('span.hide-m', 'Timeline'), h('span', { html: icon('chevronDown') })),
        this.recBtn,
        h('div.seg', h('button', { title: 'Jump to start', html: icon('first'), onclick: () => ed.setFrame(ed.start) }), h('button', { title: 'Previous keyframe', html: icon('prevKey'), onclick: () => this.jumpKey(-1) }), this.segPlay = h('button', { title: 'Play (Space)', html: icon('play'), onclick: () => app.togglePlay() }), h('button', { title: 'Next keyframe', html: icon('nextKey'), onclick: () => this.jumpKey(1) }), h('button', { title: 'Jump to end', html: icon('last'), onclick: () => ed.setFrame(ed.end) })),
        this.frameField,
        h('span.spacer'),
        h('button.dd', { title: 'Insert keyframe (I)', onclick: () => app.insertKey() }, h('span', { html: icon('key'), style: { color: 'var(--key)' } }), h('span', 'Key')),
        h('button.dd.hide-m', { title: 'Delete selected keys (X)', onclick: () => this.deleteSelected() }, h('span', { html: icon('trash') })),
        this.easeSel,
        this.startField, this.endField,
        h('button.ibtn', { title: 'Expand dope sheet', html: icon('layers'), onclick: () => this.toggleExpanded() })),
      this.wrap)
    new ResizeObserver(() => this.draw()).observe(this.wrap)
    for (const ev of ['frame', 'select', 'change', 'restore', 'keys', 'mode', 'history']) ed.on(ev, () => { this.sync(); this.draw() })
    this.setupInput()
    this.sync()
  }
  toggleExpanded() {
    this.expanded = !this.expanded
    this.el.classList.toggle('expanded', this.expanded)
    if (!matchMedia(MOBILE_MQ).matches) this.app.setTimelineHeight(this.expanded ? 260 : 150)
    this.draw()
  }
  sync() {
    const ed = this.ed
    this.frameField.set(ed.frame); this.startField.set(ed.start); this.endField.set(ed.end)
    this.segPlay.innerHTML = icon(ed.playing ? 'pause' : 'play')
    this.recBtn.classList.toggle('on', ed.autoKey)
  }
  viewMenu(anchor) {
    const ed = this.ed
    popupMenu([
      { label: 'Frame All', action: () => this.frameAll() },
      { label: this.expanded ? 'Collapse Dope Sheet' : 'Expand Dope Sheet', action: () => this.toggleExpanded() },
      '-',
      { heading: 'Selected keys' },
      { label: 'Select All Keys', action: () => { this.rows().forEach(r => Object.keys(rb(r.node).keys).forEach(f => this.selKeys.add(rb(r.node).id + ':' + f))); this.draw() } },
      { label: 'Delete Keys', icon: 'trash', action: () => this.deleteSelected() },
      { label: 'Duplicate Keys to Current Frame', icon: 'copy', action: () => this.pasteAtFrame() },
      { label: 'Interpolation', sub: EASINGS.map(e => ({ label: e, action: () => this.setEase(e) })) },
      '-',
      { label: 'Set End to Last Key', action: () => { ed.end = Math.max(ed.start + 1, ed.lastKeyFrame()); ed.emit('frame') } },
      { label: 'Playback FPS', sub: [12, 24, 25, 30, 60].map(f => ({ label: f + ' fps', checked: ed.fps === f, action: () => { ed.fps = f; ed.emit('frame') } })) },
    ], anchor)
  }
  frameAll() {
    const w = this.wrap.clientWidth - 20 - this.ch
    const len = Math.max(10, this.ed.end - this.ed.start + 4)
    this.view.ppf = Math.max(1.5, Math.min(60, w / len)); this.view.f0 = this.ed.start - 2
    this.draw()
  }

  /** Rows: summary + selected nodes (or bones of the posed rig). */
  rows() {
    const ed = this.ed
    let nodes = []
    if (ed.mode === 'pose' && ed.poseRig()) nodes = Object.values(rigBones(ed.poseRig()))
    else for (const o of ed.selection) {
      if (rb(o).kind === 'rig') nodes.push(o, ...Object.values(rigBones(o)))
      else nodes.push(o)
    }
    if (!nodes.length) nodes = ed.animatedNodes().slice(0, 30)
    // sound + VFX clips always get their own track
    for (const o of ed.nodes()) if (['sound', 'vfx'].includes(rb(o).kind) && !nodes.includes(o)) nodes.push(o)
    return nodes.map(n => ({ node: n, label: n.name }))
  }
  get ch() { return this.wrap.clientHeight >= 90 ? (matchMedia(MOBILE_MQ).matches ? 84 : 120) : 0 }
  fx(f) { return this._ch + (f - this.view.f0) * this.view.ppf }
  xf(x) { return (x - this._ch) / this.view.ppf + this.view.f0 }

  draw() {
    const c = this.canvas, w = this.wrap.clientWidth, hgt = this.wrap.clientHeight
    if (!w || !hgt) return
    const dpr = Math.min(devicePixelRatio, 2)
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(hgt * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(hgt * dpr) }
    const g = c.getContext('2d'), ed = this.ed
    this._ch = this.ch
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    const C = this.colors(); g.fillStyle = C.bg; g.fillRect(0, 0, w, hgt)
    // range shading
    g.fillStyle = '#1d1d1d'
    g.fillRect(0, 0, Math.max(0, this.fx(ed.start)), hgt)
    g.fillRect(this.fx(ed.end + 1), 0, w, hgt)
    // grid
    const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]
    const step = steps.find(s => s * this.view.ppf >= 34) || 1000
    g.font = '10.5px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'
    const first = Math.floor(this.view.f0 / step) * step
    for (let f = first; this.fx(f) < w; f += step) {
      const x = Math.round(this.fx(f)) + 0.5
      g.fillStyle = '#ffffff10'; g.fillRect(x, RULER, 1, hgt)
    }
    g.fillStyle = C.header; g.fillRect(0, 0, w, RULER); g.fillStyle = '#ffffff12'; g.fillRect(0, RULER - 1, w, 1)
    for (let f = first; this.fx(f) < w; f += step) { const x = Math.round(this.fx(f)) + 0.5; g.fillStyle = C.dim; g.fillText(String(f), x, RULER / 2 + 1) }
    // rows
    const rows = this.rows()
    const compact = hgt < 90
    const showRows = compact ? [] : rows
    let y = RULER
    const diamond = (x, yy, s, fill, stroke) => { g.beginPath(); g.moveTo(x, yy - s); g.lineTo(x + s, yy); g.lineTo(x, yy + s); g.lineTo(x - s, yy); g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = stroke; g.lineWidth = 1; g.stroke() }
    // summary row
    const summary = new Map()
    for (const r of rows) for (const [f, k] of Object.entries(rb(r.node).keys || {})) { const s = summary.get(+f) || { sel: false }; if (this.selKeys.has(rb(r.node).id + ':' + f)) s.sel = true; summary.set(+f, s) }
    const sy = compact ? RULER + (hgt - RULER) / 2 : y + ROW / 2
    g.fillStyle = compact ? 'transparent' : C.sum; g.fillRect(0, y, w, ROW)
    // hold bars between identical keys skipped for simplicity; draw diamonds
    for (const [f, s] of summary) { const x = this.fx(f); if (x > -10 && x < w + 10) diamond(x, sy, compact ? 6 : 5.5, s.sel ? '#ffb43a' : '#d6d6d6', '#111') }
    y += ROW
    for (const [i, r] of showRows.entries()) {
      if (y > hgt) break
      g.fillStyle = i % 2 ? C.rowA : C.bg; g.fillRect(0, y, w, ROW)
      const id = rb(r.node).id, keys = Object.keys(rb(r.node).keys || {}).map(Number).sort((a, b) => a - b)
      const cy = y + ROW / 2
      for (let k = 0; k < keys.length - 1; k++) {
        const a = rb(r.node).keys[keys[k]], b = rb(r.node).keys[keys[k + 1]]
        if (a && b && JSON.stringify([a.p, a.q, a.s]) === JSON.stringify([b.p, b.q, b.s])) { g.fillStyle = '#5a5a5a'; g.fillRect(this.fx(keys[k]), cy - 2, this.fx(keys[k + 1]) - this.fx(keys[k]), 4) }
      }
      const clip = this.clipOf(r.node)
      if (clip) {
        const x0 = this.fx(clip.f0), x1 = Math.max(x0 + 6, this.fx(clip.f1))
        g.fillStyle = clip.color + (ed.selection.includes(r.node) ? 'ee' : '99'); g.beginPath(); g.roundRect(x0, y + 3, x1 - x0, ROW - 6, 4); g.fill()
        if (clip.wave) { g.strokeStyle = '#0006'; g.beginPath(); for (let xx = x0 + 2; xx < x1 - 2; xx += 3) { const a = Math.abs(Math.sin(xx * 0.7) * Math.sin(xx * 0.13)) * (ROW / 2 - 5); g.moveTo(xx, cy - a); g.lineTo(xx, cy + a) } g.stroke() }
        g.fillStyle = '#fff'; g.font = '600 10px system-ui'; g.textAlign = 'left'; g.fillText(clip.label, x0 + 5, cy + 0.5); g.textAlign = 'center'
      }
      for (const f of keys) { const x = this.fx(f); if (x > -10 && x < w + 10) diamond(x, cy, 5, this.selKeys.has(id + ':' + f) ? '#ffb43a' : (ed.active === r.node ? '#e8e8e8' : '#bdbdbd'), '#111') }
      y += ROW
    }
    // channel list (left column)
    if (this._ch) {
      g.fillStyle = C.ch; g.fillRect(0, RULER, this._ch, hgt)
      g.fillStyle = '#1a1a1a'; g.fillRect(this._ch - 1, RULER, 1, hgt)
      g.textAlign = 'left'; g.font = '11.5px system-ui'
      g.fillStyle = C.sel; g.fillRect(0, RULER, this._ch - 1, ROW)
      g.fillStyle = '#dfe6f5'; g.fillText('Summary', 8, RULER + ROW / 2)
      showRows.forEach((r, i) => {
        const yy = RULER + ROW * (i + 1)
        if (yy > hgt) return
        g.fillStyle = i % 2 ? C.rowA : C.ch; g.fillRect(0, yy, this._ch - 1, ROW)
        g.fillStyle = ed.active === r.node ? '#ffaf29' : ed.selection.includes(r.node) ? '#ffffff' : '#b8b8b8'
        let t = r.label; while (g.measureText(t).width > this._ch - 22 && t.length > 2) t = t.slice(0, -2) + '…'
        g.fillText((rb(r.node).kind === 'bone' ? '  ' : '') + t, 8, yy + ROW / 2)
      })
      g.fillStyle = C.header; g.fillRect(0, 0, this._ch, RULER)
    }
    // playhead
    const px = Math.round(this.fx(ed.frame)) + 0.5
    g.fillStyle = C.accent; g.fillRect(px - 0.5, 0, 2, hgt)
    const label = String(ed.frame), lw = Math.max(26, g.measureText(label).width + 12)
    g.beginPath(); g.roundRect(px - lw / 2, 2, lw, RULER - 4, 4); g.fill()
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '600 11px system-ui'; g.fillText(label, px, RULER / 2 + 1)
  }

  /** Sound / VFX clip span on the timeline. */
  /** Canvas colors from the active UI theme (CSS variables). */
  colors() {
    const th = document.documentElement.dataset.theme || 'blender'
    if (this._c?.th === th) return this._c
    const cs = getComputedStyle(document.documentElement), v = (n, d) => cs.getPropertyValue(n).trim() || d
    return (this._c = { th, bg: v('--region', '#282828'), rowA: v('--panel-body', '#2f2f2f'), header: v('--header', '#303030'), ch: v('--area', '#303030'), sel: v('--sel', '#334d80'), sum: v('--sel', '#334d80') + '88', accent: v('--accent', '#4772b3'), dim: v('--dim', '#9a9a9a') })
  }
  clipOf(o) {
    const d = rb(o), ed = this.ed
    if (d.kind === 'sound') { const f0 = d.sfx.frame ?? ed.start; return { f0, f1: f0 + Math.max(1, (d.sfx.duration || 0.5) / (d.sfx.pitch || 1) * ed.fps), color: '#2fbf9a', label: '♪ ' + (d.sfx.preset || 'Sound'), wave: true, key: 'frame', obj: d.sfx } }
    if (d.kind === 'vfx') { const f0 = d.vfx.startFrame ?? ed.start, burst = d.vfx.burst > 0 && !d.vfx.rate; return { f0, f1: burst ? f0 + Math.max(...d.vfx.lifetime) * ed.fps : ed.end, color: '#a35cff', label: '✦ ' + (d.vfx.preset || 'VFX'), key: 'startFrame', obj: d.vfx } }
    return null
  }
  hitClip(x, y) {
    if (y < RULER + ROW || x < this._ch) return null
    const r = this.rows()[Math.floor((y - RULER - ROW) / ROW)]
    const c = r && this.clipOf(r.node)
    if (!c) return null
    const f = this.xf(x)
    return f >= c.f0 - 0.5 && f <= Math.max(c.f1, c.f0 + 6 / this.view.ppf) ? { ...c, node: r.node } : null
  }
  hitKey(x, y) {
    const hgt = this.wrap.clientHeight, compact = hgt < 90
    const rows = this.rows()
    const f = Math.round(this.xf(x))
    if (x < this._ch || Math.abs(this.fx(f) - x) > 9) return null
    if (compact || (y >= RULER && y < RULER + ROW)) {
      const hits = rows.filter(r => rb(r.node).keys?.[f]).map(r => rb(r.node).id + ':' + f)
      return hits.length ? { frame: f, ids: hits } : null
    }
    const i = Math.floor((y - RULER - ROW) / ROW)
    const r = rows[i]
    if (r && rb(r.node).keys?.[f]) return { frame: f, ids: [rb(r.node).id + ':' + f], node: r.node }
    return null
  }
  setupInput() {
    const c = this.canvas, ed = this.ed
    let st = null
    const pinch = new Map()
    c.addEventListener('pointerdown', e => {
      c.setPointerCapture(e.pointerId)
      const r = c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
      pinch.set(e.pointerId, { x: e.clientX })
      if (pinch.size === 2) { const [a, b] = [...pinch.values()]; st = { type: 'pinch', d: Math.abs(a.x - b.x), ppf: this.view.ppf, f: this.xf((a.x + b.x) / 2 - r.left) }; return }
      if (e.button === 1 || (e.button === 0 && e.altKey)) { st = { type: 'pan', x, f0: this.view.f0 }; return }
      const hit = y > RULER - 2 ? this.hitKey(x, y) : null
      const clip = !hit && this.hitClip(x, y)
      if (clip) { ed.select(clip.node); st = { type: 'clip', clip, x, f: Math.round(this.xf(x)), moved: 0 }; this.draw(); return }
      if (hit) {
        const additive = e.shiftKey || e.ctrlKey || e.metaKey
        const already = hit.ids.every(id => this.selKeys.has(id))
        if (!additive && !already) this.selKeys.clear()
        if (additive && already) hit.ids.forEach(id => this.selKeys.delete(id)); else hit.ids.forEach(id => this.selKeys.add(id))
        if (hit.node && ed.mode === 'pose') ed.select(hit.node)
        st = { type: 'keys', x, f: hit.frame, moved: 0 }
        this.syncEase()
      } else {
        if (y > RULER && !(e.shiftKey)) this.selKeys.clear()
        if (x < this._ch && y > RULER + ROW) { const r = this.rows()[Math.floor((y - RULER - ROW) / ROW)]; if (r) ed.select(r.node, { toggle: e.shiftKey }); this.draw(); return }
        st = { type: 'scrub' }
        ed.setFrame(Math.round(this.xf(x)))
      }
      this.draw()
    })
    c.addEventListener('pointermove', e => {
      if (!st) return
      const r = c.getBoundingClientRect(), x = e.clientX - r.left
      if (pinch.has(e.pointerId)) pinch.get(e.pointerId).x = e.clientX
      if (st.type === 'pinch' && pinch.size === 2) {
        const [a, b] = [...pinch.values()], d = Math.abs(a.x - b.x)
        this.view.ppf = Math.max(1, Math.min(80, st.ppf * d / Math.max(10, st.d)))
        this.view.f0 = st.f - ((a.x + b.x) / 2 - r.left) / this.view.ppf
        this.draw(); return
      }
      if (st.type === 'pan') { this.view.f0 = st.f0 - (x - st.x) / this.view.ppf; this.draw() }
      else if (st.type === 'scrub') { const f = Math.round(this.xf(x)); if (f !== ed.frame) ed.setFrame(f) }
      else if (st.type === 'clip') {
        const df = Math.round(this.xf(x)) - st.f
        if (df) { st.clip.obj[st.clip.key] = (st.clip.obj[st.clip.key] ?? ed.start) + df; st.f += df; st.moved += df; ed.emit('frame'); this.draw() }
      }
      else if (st.type === 'keys') {
        const df = Math.round(this.xf(x)) - st.f
        if (df !== 0) { this.moveKeys(df); st.f += df; st.moved += df }
      }
    })
    const end = e => {
      pinch.delete(e.pointerId)
      if (st?.type === 'keys' && st.moved) { ed.commit('Move keys'); ed.evaluate() }
      if (st?.type === 'clip' && st.moved) { ed.commit('Move clip'); ed.emit('change') }
      if (pinch.size === 0) st = null
    }
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end)
    c.addEventListener('wheel', e => {
      e.preventDefault()
      const r = c.getBoundingClientRect(), x = e.clientX - r.left
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > Math.abs(e.deltaX) && !e.shiftKey) {
        const f = this.xf(x)
        this.view.ppf = Math.max(1, Math.min(80, this.view.ppf * Math.exp(-e.deltaY * 0.0015)))
        this.view.f0 = f - x / this.view.ppf
      } else this.view.f0 += (e.deltaX || e.deltaY) / this.view.ppf
      this.draw()
    }, { passive: false })
  }
  selectedKeyRefs() {
    return [...this.selKeys].map(s => { const i = s.lastIndexOf(':'); return { node: this.ed.byId(s.slice(0, i)), frame: +s.slice(i + 1) } }).filter(r => r.node && rb(r.node).keys[r.frame])
  }
  moveKeys(df) {
    const refs = this.selectedKeyRefs()
    if (refs.some(r => r.frame + df < 0)) return
    const moved = refs.map(r => ({ ...r, k: rb(r.node).keys[r.frame] }))
    moved.forEach(r => delete rb(r.node).keys[r.frame])
    this.selKeys.clear()
    moved.forEach(r => { rb(r.node).keys[r.frame + df] = r.k; this.selKeys.add(rb(r.node).id + ':' + (r.frame + df)) })
    this.ed.evaluate(); this.ed.emit('keys')
  }
  deleteSelected() {
    const refs = this.selectedKeyRefs()
    if (!refs.length) return this.app.deleteKey()
    refs.forEach(r => delete rb(r.node).keys[r.frame])
    this.selKeys.clear()
    this.ed.commit('Delete keys'); this.ed.evaluate(); this.ed.emit('keys')
  }
  pasteAtFrame() {
    const refs = this.selectedKeyRefs(), ed = this.ed
    if (!refs.length) return
    const min = Math.min(...refs.map(r => r.frame))
    for (const r of refs) rb(r.node).keys[ed.frame + r.frame - min] = structuredClone(rb(r.node).keys[r.frame])
    ed.commit('Duplicate keys'); ed.evaluate(); ed.emit('keys')
  }
  setEase(e) {
    const refs = this.selectedKeyRefs()
    this.ed.defaultEase = e
    if (!refs.length) return
    refs.forEach(r => (rb(r.node).keys[r.frame].e = e))
    this.ed.commit('Interpolation'); this.ed.evaluate(); this.draw()
  }
  syncEase() { const r = this.selectedKeyRefs()[0]; if (r) this.easeSel.value = rb(r.node).keys[r.frame].e || 'smooth' }
  jumpKey(dir) {
    const ed = this.ed
    const frames = [...new Set(this.rows().flatMap(r => Object.keys(rb(r.node).keys || {}).map(Number)))].sort((a, b) => a - b)
    const f = dir > 0 ? frames.find(x => x > ed.frame) : frames.reverse().find(x => x < ed.frame)
    if (f != null) ed.setFrame(f)
  }
}
