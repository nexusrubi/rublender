import * as T from 'three'
import { h, numField, vec3Field, toggle, select, colorField, panel, popupMenu, ibtn, toast, pickFile } from './dom.js'
import { icon } from './icons.js'
import { rb, isNode } from '../core/editor.js'
import { MODIFIERS } from '../core/meshops.js'
import { PRIMS, buildPrimitive } from '../core/primitives.js'
import { PRESETS, R6_PARTS, rigBones, findRig } from '../rig/r6.js'
import { kindIcon } from './outliner.js'
import { VFX_PRESETS, VFX_SHAPES, vfxParams } from '../fx/vfx.js'
import { SFX_NAMES, SFX_PRESETS, sfxDuration, playSfx } from '../fx/sfx.js'
import { MATERIALS, PATTERN_NAMES, makeTexture, setTexture, applyMaterial, ensureUV } from '../core/textures.js'

const thumbs = {}
const thumb = p => (thumbs[p] ??= makeTexture({ pattern: p }).image.toDataURL('image/jpeg', 0.7))

const D2R = Math.PI / 180
const SWATCHES = ['#e6e6e6', '#8c8c8c', '#2b2b2b', '#e8424f', '#ff9a1f', '#f5cd30', '#83b828', '#2fbf9a', '#3d82e0', '#7a5cff', '#d65db1', '#8b5a2b', '#f5d0b5', '#0d69ac', '#a4bd47', '#ffffff']
const MAT_PRESETS = {
  Plastic: { roughness: 0.45, metalness: 0 }, Matte: { roughness: 0.95, metalness: 0 }, Metal: { roughness: 0.25, metalness: 1, color: '#c8c8cc' },
  Gold: { roughness: 0.22, metalness: 1, color: '#ffc451' }, Chrome: { roughness: 0.04, metalness: 1, color: '#ffffff' }, Glass: { roughness: 0.02, metalness: 0, opacity: 0.35, color: '#bfe3ff' },
  Neon: { roughness: 0.4, emissive: '#3d82e0', emissiveIntensity: 3, color: '#3d82e0' }, Rubber: { roughness: 1, metalness: 0, color: '#2a2a2a' },
}

export class Properties {
  constructor(app) {
    this.app = app; this.ed = app.ed
    this.tab = 'object'
    this.tabs = h('div.ptabs')
    this.body = h('div.pbody-wrap')
    this.el = h('div.area.props-area', { style: { flex: 1 } },
      h('div.ahdr', h('span', { html: icon('sliders') }), h('b', { style: { marginLeft: '4px' } }, 'Properties'), h('span.spacer'), h('button.ibtn.sheet-close', { title: 'Close', onclick: () => app.closeSheet(), html: icon('x') })),
      h('div.props', this.tabs, this.body))
    this.live = []
    let raf = 0
    const rerender = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => this.render()) }
    for (const ev of ['select', 'restore', 'mode', 'change']) this.ed.on(ev, rerender)
    for (const ev of ['transform', 'evaluated', 'frame']) this.ed.on(ev, () => this.live.forEach(f => f()))
    this.render()
  }
  available() {
    const a = this.ed.active, k = a && rb(a).kind
    const t = []
    if (a) t.push(['object', 'object', 'Object'])
    if (k === 'mesh') t.push(['modifiers', 'wrench', 'Modifiers'], ['material', 'material', 'Material'])
    if (a && k !== 'bone') t.push(['data', { rig: 'rig', light: 'light', camera: 'camera', empty: 'empty', vfx: 'sparkles', sound: 'sound' }[k] || 'mesh', { rig: 'R6 Rig', vfx: 'Effect', sound: 'Sound' }[k] || 'Data'])
    if (k === 'bone') t.push(['data', 'rig', 'R6 Rig'])
    t.push(['world', 'world', 'Scene & World'])
    return t
  }
  setTab(t) { this.tab = t; this.render() }
  render() {
    const tabs = this.available()
    if (!tabs.some(t => t[0] === this.tab)) this.tab = tabs[0][0]
    this.tabs.replaceChildren(...tabs.map(([id, ic, label]) => h('button' + (id === this.tab ? '.on' : ''), { title: label, html: icon(ic), onclick: () => this.setTab(id) })))
    this.live = []
    const a = this.ed.active
    const content = this['tab_' + this.tab]?.(a) || []
    const scroll = this.body.scrollTop
    this.body.replaceChildren(...[content].flat(Infinity).filter(Boolean))
    this.body.scrollTop = scroll
  }
  commit(label) { this.ed.commit(label); this.ed.emit('change') }

  header(o) {
    const name = h('input.field', { value: o.name, onchange: () => { o.name = this.ed.uniqueName(name.value.trim() || o.name); this.commit('Rename') } })
    return h('div.ptitle', h('span', { html: icon(kindIcon(o)) }), name)
  }

  // ---------------- Object ----------------
  tab_object(o) {
    const ed = this.ed
    const deg = () => [o.rotation.x / D2R, o.rotation.y / D2R, o.rotation.z / D2R]
    const after = (label, final) => { ed.emit('transform'); this.app.vp.dirty = true; if (final) { if (ed.autoKey) { ed.keyNode(o); ed.emit('keys') } ed.commit(label) } }
    const loc = vec3Field('Location', o.position.toArray(), { step: 0.1, precision: 3 }, (v, i, f) => { o.position.fromArray(v); after('Move', f) })
    const rot = vec3Field('Rotation°', deg(), { step: 5, precision: 2 }, (v, i, f) => { o.rotation.set(v[0] * D2R, v[1] * D2R, v[2] * D2R); after('Rotate', f) })
    const scl = vec3Field('Scale', o.scale.toArray(), { step: 0.05, precision: 3 }, (v, i, f) => { o.scale.fromArray(v); after('Scale', f) })
    const box = new T.Box3()
    const dims = h('div.stat')
    const updDims = () => { if (!o.isMesh) return; o.geometry.computeBoundingBox(); box.copy(o.geometry.boundingBox); const s = box.getSize(new T.Vector3()).multiply(o.scale); dims.innerHTML = `<span>Dimensions</span><b>${s.toArray().map(v => v.toFixed(2)).join(' × ')} m</b>` }
    updDims()
    this.live.push(() => { loc.set(o.position.toArray()); rot.set(deg()); scl.set(o.scale.toArray()); updDims() })
    const d = rb(o)
    const parents = ed.nodes().filter(n => n !== o && !o.getObjectById(n.id) && rb(n).kind !== 'bone')
    const parentSel = select([['', '— none —'], ...parents.map(p => [rb(p).id, p.name])], isNode(o.parent) ? rb(o.parent).id : '', v => { ed.setParent(o, v ? ed.byId(v) : null, true); this.commit('Parent') })
    const keyed = Object.keys(d.keys || {}).length
    return [
      this.header(o),
      panel('Transform', [loc, rot, scl, o.isMesh ? dims : null,
        h('div.brow', h('button.btn', { onclick: () => { o.position.set(0, 0, 0); after('Clear location', true); this.render() } }, 'Clear Loc'), h('button.btn', { onclick: () => { o.rotation.set(0, 0, 0); after('Clear rotation', true); this.render() } }, 'Clear Rot'), h('button.btn', { onclick: () => { o.scale.set(1, 1, 1); after('Clear scale', true); this.render() } }, 'Clear Scale'))]),
      d.kind !== 'bone' ? panel('Relations', [h('div.prow', h('span.plab', 'Parent'), parentSel)]) : null,
      panel('Animation', [
        h('div.stat', h('span', 'Keyframes'), h('b', String(keyed))),
        h('div.brow', h('button.btn', { onclick: () => this.app.insertKey() }, h('span', { html: icon('key') }), 'Insert Key'), h('button.btn', { disabled: !keyed, onclick: () => this.app.deleteKey() }, 'Delete Key')),
        keyed ? h('button.btn.full', { onclick: () => { d.keys = {}; this.commit('Clear keyframes'); ed.emit('keys') } }, 'Clear All Keyframes') : null,
      ]),
      d.kind !== 'bone' ? panel('Visibility', [
        toggle('Visible in viewport', o.visible, v => { o.visible = v; this.commit('Visibility') }),
        toggle('Lock transform', !!d.locked, v => { d.locked = v || undefined; this.app.vp.attachGizmo(); this.commit('Lock') }),
        o.isMesh ? toggle('Cast shadows', o.castShadow, v => { o.castShadow = v; this.commit('Shadows') }) : null,
      ], { open: false }) : null,
    ]
  }

  // ---------------- Modifiers ----------------
  tab_modifiers(o) {
    const ed = this.ed, d = rb(o)
    d.mods ??= []
    const rebuild = (final, label = 'Modifier') => { try { ed.rebuildMesh(o) } catch (e) { toast(e.message, 'error') } this.app.vp.dirty = true; if (final) { ed.commit(label); ed.emit('change') } }
    const addBtn = h('button.btn.full', { onclick: e => popupMenu(Object.entries(MODIFIERS).map(([id, m]) => ({ label: m.label, icon: m.icon, action: () => { d.mods.push({ type: id, params: structuredClone(m.params), enabled: true }); rebuild(true, 'Add modifier'); this.render() } })), e.currentTarget) }, h('span', { html: icon('plus') }), 'Add Modifier')
    const cards = d.mods.map((m, i) => {
      const def = MODIFIERS[m.type]
      if (!def) return null
      const rows = Object.entries(def.params).map(([k, dv]) => {
        const v = m.params[k] ?? dv
        if (typeof dv === 'boolean') return toggle(k[0].toUpperCase() + k.slice(1), v, nv => { m.params[k] = nv; rebuild(true) })
        if (k === 'axis') return h('div.prow', h('span.plab', 'Axis'), h('div.seg', ['x', 'y', 'z'].map(ax => h('button' + (v === ax ? '.on' : ''), { onclick: () => { m.params.axis = ax; rebuild(true); this.render() } }, ax.toUpperCase()))))
        if (Array.isArray(dv)) return vec3Field(k === 'offset' ? 'Offset' : k, [...v], { step: 0.05 }, (nv, j, f) => { m.params[k] = nv; rebuild(f) })
        const isInt = ['levels', 'count', 'iterations', 'seed'].includes(k)
        const lim = { levels: [1, 4], count: [1, 64], iterations: [0, 30], ratio: [0.02, 1], factor: [-2, 3], seed: [0, 999] }[k] || [-100, 100]
        return h('div.prow', h('span.plab', k[0].toUpperCase() + k.slice(1)), numField({ value: v, step: isInt ? 1 : 0.02, precision: isInt ? 0 : 3, min: lim[0], max: lim[1], onchange: nv => { m.params[k] = isInt ? Math.round(nv) : nv; rebuild(true) }, oninput: nv => { m.params[k] = isInt ? Math.round(nv) : nv; if (!isInt || k !== 'levels') rebuild(false) } }))
      })
      return h('div.modcard',
        h('div.mh', h('span', { html: icon(def.icon) }), h('span.t', def.label),
          ibtn(m.enabled === false ? 'eyeOff' : 'eye', 'Toggle', () => { m.enabled = m.enabled === false; rebuild(true); this.render() }),
          ibtn('chevronDown', 'Move down', () => { if (i < d.mods.length - 1) { d.mods.splice(i + 1, 0, d.mods.splice(i, 1)[0]); rebuild(true); this.render() } }),
          ibtn('x', 'Remove', () => { d.mods.splice(i, 1); rebuild(true, 'Remove modifier'); this.render() })),
        h('div.mb', rows))
    })
    return [this.header(o), addBtn, h('div', { style: { height: '6px' } }), ...cards,
      d.mods.length ? h('button.btn.full', { onclick: () => { ed.applyModifiers(o); ed.commit('Apply modifiers'); ed.emit('change'); this.render(); toast('Modifiers applied') } }, h('span', { html: icon('check') }), 'Apply All Modifiers') : h('p.hint', 'Modifiers change the shape non-destructively. Try Subdivision Surface for smooth shapes, or Mirror to model symmetric objects.')]
  }

  // ---------------- Material ----------------
  tab_material(o) {
    const ed = this.ed
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    this.slot = Math.min(this.slot || 0, mats.length - 1)
    const m = mats[this.slot]
    const changed = (final, label = 'Material') => { m.needsUpdate = true; this.app.vp.dirty = true; ed.emit('material'); if (final) ed.commit(label) }
    const row = (l, el) => h('div.prow', h('span.plab', l), el)
    const nf = (key, min, max, step = 0.01) => numField({ value: m[key] ?? 0, min, max, step, precision: 3, onchange: v => { m[key] = v; if (key === 'opacity') m.transparent = v < 1; changed(true) }, oninput: v => { m[key] = v; if (key === 'opacity') m.transparent = v < 1; changed(false) } })
    const setC = (prop, final) => v => { m[prop].set(v); changed(final) }
    return [
      this.header(o),
      mats.length > 1 ? row('Slot', select(mats.map((mm, i) => [String(i), mm.name || 'Material ' + (i + 1)]), String(this.slot), v => { this.slot = +v; this.render() })) : null,
      panel('Surface', [
        row('Base Color', colorField('#' + m.color.getHexString(), setC('color', true), setC('color', false))),
        h('div.swatches', SWATCHES.map(c => h('button', { style: { background: c }, title: c, onclick: () => { m.color.set(c); changed(true); this.render() } }))),
        m.metalness != null ? row('Metallic', nf('metalness', 0, 1)) : null,
        m.roughness != null ? row('Roughness', nf('roughness', 0, 1)) : null,
        row('Alpha', nf('opacity', 0, 1)),
        m.emissive ? row('Emission', colorField('#' + m.emissive.getHexString(), setC('emissive', true), setC('emissive', false))) : null,
        m.emissive ? row('Strength', nf('emissiveIntensity', 0, 50, 0.1)) : null,
      ]),
      panel('Material Type', [
        h('p.hint', { style: { margin: '0 0 6px' } }, 'Roblox-style materials. Tap one, then pick any color above.'),
        h('div.matgrid', Object.entries(MATERIALS).map(([name, p]) => h('button' + ((m.userData.rbxMaterial || 'Plastic') === name ? '.on' : ''), {
          title: name, onclick: () => { applyMaterial(o, m, name); changed(true, 'Material: ' + name); this.render() },
        }, h('i', { style: { backgroundColor: p.color, backgroundImage: p.pattern ? `url(${thumb(p.pattern)})` : 'none', boxShadow: p.emissive ? `0 0 10px ${p.color}` : '', opacity: p.opacity ?? 1 } }), h('span', name.replace(/([a-z])([A-Z])/g, '$1 $2'))))),
      ]),
      this.texturePanel(o, m, changed),
      panel('Quick Looks', h('div.bgrid', Object.entries(MAT_PRESETS).map(([name, p]) => h('button.btn', {
        onclick: () => {
          if (p.color) m.color.set(p.color)
          m.roughness = p.roughness ?? m.roughness; m.metalness = p.metalness ?? 0
          m.opacity = p.opacity ?? 1; m.transparent = m.opacity < 1
          m.emissive?.set(p.emissive || '#000000'); m.emissiveIntensity = p.emissiveIntensity ?? 1
          changed(true, 'Material preset'); this.render()
        },
      }, name))), { open: false }),
      panel('Settings', [
        toggle('Flat shading', !!m.flatShading, v => { m.flatShading = v; changed(true) }),
        toggle('Wireframe', !!m.wireframe, v => { m.wireframe = v; changed(true) }),
        toggle('Backface (double sided)', m.side === T.DoubleSide, v => { m.side = v ? T.DoubleSide : T.FrontSide; changed(true) }),
      ], { open: false }),
      h('p.hint', 'Switch the viewport to ', h('b', 'Material Preview'), ' or ', h('b', 'Rendered'), ' shading to see metal, roughness and emission.'),
    ]
  }

  texturePanel(o, m, changed) {
    const tex = m.userData.tex
    const set = (spec, label = 'Texture') => { setTexture(o, m, spec); changed(true, label); this.render() }
    const cur = tex ? { ...tex, image: undefined } : null
    const upload = async () => {
      const [file] = await pickFile('image/*'); if (!file) return
      const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file) })
      setTexture(o, m, { image: url, scale: 1, uv: 'model', onload: () => { this.app.vp.dirty = true } })
      m.color.set('#ffffff'); changed(true, 'Image texture'); this.render()
    }
    const two = ['Checker', 'Grid', 'Stripes', 'Dots', 'Hexagons', 'Bricks', 'Tiles'].includes(tex?.pattern)
    return panel('Texture', [
      h('div.texgrid', [
        h('button' + (!tex ? '.on' : ''), { title: 'None', onclick: () => set(null, 'Remove texture') }, h('i.none'), h('span', 'None')),
        ...PATTERN_NAMES.map(pn => h('button' + (tex?.pattern === pn ? '.on' : ''), { title: pn, onclick: () => set({ pattern: pn, scale: tex?.scale || 1, bump: 0.4, a: tex?.a, b: tex?.b }) }, h('i', { style: { backgroundImage: `url(${thumb(pn)})` } }), h('span', pn))),
      ]),
      h('button.btn.full', { onclick: upload }, h('span', { html: icon('image') }), tex?.image ? 'Replace Image…' : 'Upload Image / Decal…'),
      tex ? h('div.prow', h('span.plab', 'Tiling'), numField({ value: tex.scale || 1, min: 0.05, max: 50, step: 0.05, onchange: v => { m.map.repeat.set(v, v); tex.scale = v; changed(true, 'Texture tiling') }, oninput: v => { m.map.repeat.set(v, v); tex.scale = v; changed(false) } })) : null,
      tex && !tex.image ? h('div.prow', h('span.plab', 'Bumpiness'), numField({ value: tex.bump || 0, min: 0, max: 3, step: 0.05, onchange: v => set({ ...cur, bump: v }) })) : null,
      tex && two ? h('div.prow', h('span.plab', 'Colors'), h('div.brow', colorField(tex.a || '#ffffff', v => set({ ...cur, a: v })), colorField(tex.b || '#9a9a9a', v => set({ ...cur, b: v })))) : null,
      tex && !tex.image ? h('button.btn.full', { onclick: () => set({ ...cur, seed: (Math.random() * 1e6) | 0 }) }, 'Randomize pattern') : null,
      tex ? h('div.prow', h('span.plab', 'Mapping'), select([['box', 'Box (any mesh)'], ['model', 'Model UVs']], tex.uv || 'box', v => { tex.uv = v; if (v === 'box' || !o.geometry.getAttribute('uv')) ensureUV(o); else if (rb(o).prim) { this.ed.setBaseGeometry(o, buildPrimitive(rb(o).prim.type, rb(o).prim.params)) } changed(true, 'Texture mapping') })) : null,
    ])
  }

  // ---------------- Object data ----------------
  // ---------------- VFX ----------------
  vfxData(o) {
    const ed = this.ed, p = rb(o).vfx
    const redo = (final, label = 'Edit effect') => { this.app.vp.dirty = true; if (final) this.commit(label) }
    const rebuild = final => { ed.decorate(o); this.app.vp.refreshLights(); redo(final) }
    const row = (l, el, tip) => h('div.prow', { title: tip || '' }, h('span.plab', l), el)
    const num = (key, min, max, step, tip, idx) => row(tip?.label || key, numField({
      value: idx == null ? p[key] : p[key][idx], min, max, step, precision: step >= 1 ? 0 : 2,
      onchange: v => { idx == null ? (p[key] = v) : (p[key][idx] = v); redo(true) },
      oninput: v => { idx == null ? (p[key] = v) : (p[key][idx] = v); redo(false) },
    }), tip?.tip)
    const pair = (label, key, min, max, step, tip) => h('div.prow', { title: tip }, h('span.plab', label),
      h('div.pair', ...[0, 1].map(i => numField({ value: p[key][i], min, max, step, precision: 2, label: i ? 'end' : 'start', onchange: v => { p[key][i] = v; redo(true) }, oninput: v => { p[key][i] = v; redo(false) } }))))
    const presets = h('div.matgrid.vfxgrid', Object.keys(VFX_PRESETS).map(n => h('button.matbtn' + (p.preset === n ? '.on' : ''), {
      title: 'Use the ' + n + ' preset', onclick: () => { const keep = { startFrame: p.startFrame }; rb(o).vfx = vfxParams(n, keep); if (keep.startFrame == null) delete rb(o).vfx.startFrame; if (o.name.match(/^(\w+)(\.\d+)?$/) && VFX_PRESETS[o.name.replace(/\.\d+$/, '')]) o.name = ed.uniqueName(n); rebuild(true); this.render() },
    }, h('span.sw', { style: { background: `linear-gradient(135deg, ${VFX_PRESETS[n].colors?.[0] || '#fff'}, ${VFX_PRESETS[n].colors?.[1] || '#888'})` } }), n)))
    return [
      this.header(o),
      h('p.hint', 'Particle effect. It loops while you edit and follows the timeline when you play. Pick a look, then tweak below.'),
      panel('Looks', [presets]),
      panel('Emission', [
        toggle('Enabled', p.enabled !== false, v => { p.enabled = v; redo(true) }),
        num('rate', 0, 500, 1, { label: 'Rate /sec', tip: 'Particles spawned per second' }),
        num('burst', 0, 1000, 1, { label: 'Burst', tip: 'Particles spawned all at once at the start frame' }),
        pair('Lifetime s', 'lifetime', 0.02, 20, 0.05, 'How long each particle lives (random between min and max)'),
        num('area', 0, 20, 0.05, { label: 'Area', tip: 'Radius of the spawn disc' }),
        h('div.prow', { title: 'Frame the effect starts on (bursts fire here)' }, h('span.plab', 'Start frame'), numField({ value: p.startFrame ?? ed.start, step: 1, precision: 0, onchange: v => { p.startFrame = Math.round(v); redo(true) } })),
        toggle('Pre-warm (already running at start)', p.preroll !== false, v => { p.preroll = v; redo(true) }),
      ]),
      panel('Motion', [
        pair('Speed', 'speed', -50, 50, 0.1, 'Launch speed (studs/sec)'),
        num('spread', 0, 180, 1, { label: 'Spread °', tip: '0 = straight up, 180 = every direction' }),
        num('gravity', -50, 50, 0.1, { label: 'Gravity', tip: 'Positive floats up, negative falls down' }),
        num('drag', 0, 20, 0.1, { label: 'Drag', tip: 'Slows particles over time' }),
        num('swirl', -20, 20, 0.1, { label: 'Swirl', tip: 'Spins particles around the emitter' }),
        num('spin', -720, 720, 5, { label: 'Spin °/s', tip: 'Rotates each sprite' }),
      ]),
      panel('Appearance', [
        row('Shape', select(VFX_SHAPES.map(s => [s, s[0].toUpperCase() + s.slice(1)]), p.shape, v => { p.shape = v; rebuild(true) })),
        pair('Size', 'size', 0, 50, 0.05, 'Size at birth and at death'),
        h('div.prow', h('span.plab', 'Colors'), h('div.pair', colorField(p.colors[0], v => { p.colors[0] = v; redo(true) }, v => { p.colors[0] = v; redo(false) }), colorField(p.colors[1], v => { p.colors[1] = v; redo(true) }, v => { p.colors[1] = v; redo(false) }))),
        pair('Opacity', 'opacity', 0, 1, 0.05, 'Opacity at birth and at death'),
        toggle('Glow (additive)', !!p.additive, v => { p.additive = v; rebuild(true) }),
        toggle('Rainbow colors', p.colorMode === 'random', v => { p.colorMode = v ? 'random' : 'life'; redo(true) }),
        toggle('Emit light (Rendered view)', !!p.light, v => { p.light = v; rebuild(true) }),
        p.light ? num('lightIntensity', 0, 100, 0.5, { label: 'Light power' }) : null,
        h('button.btn.full', { onclick: () => { p.seed = Math.floor(Math.random() * 9999); redo(true) } }, h('span', { html: icon('redo') }), 'Randomize'),
      ]),
      h('p.hint', 'Exports to Roblox as a ParticleEmitter (File ▸ Export ▸ Whole Scene as Roblox Model).'),
    ]
  }

  // ---------------- SFX ----------------
  soundData(o) {
    const ed = this.ed, s = rb(o).sfx
    const row = (l, el, tip) => h('div.prow', { title: tip || '' }, h('span.plab', l), el)
    const ch = (final = true) => { this.app.timeline?.draw?.(); if (final) this.commit('Edit sound') }
    const setPreset = n => { s.preset = n; delete s.recipe; delete s.asset; s.duration = sfxDuration(SFX_PRESETS[n]); if (/Sound(\.\d+)?$/.test(o.name)) o.name = ed.uniqueName(n + ' Sound'); playSfx(s, ed); ch(); this.render() }
    const grid = h('div.matgrid.sfxgrid', SFX_NAMES.map(n => h('button.matbtn' + (!s.asset && s.preset === n ? '.on' : ''), { title: 'Preview & use ' + n, onclick: () => setPreset(n) }, h('span', { html: icon('music') }), n)))
    return [
      this.header(o),
      h('div.brow', h('button.btn.accent', { onclick: () => playSfx(s, ed) }, h('span', { html: icon('play') }), 'Preview'), h('button.btn', { onclick: () => this.app.exportSound(o) }, h('span', { html: icon('save') }), 'Save .wav')),
      h('p.hint', s.asset ? 'Imported audio file.' : 'Generated sound — no download needed. Tap a sound to hear it.'),
      panel('Sound', [
        row('Start frame', numField({ value: s.frame ?? ed.start, step: 1, precision: 0, onchange: v => { s.frame = Math.round(v); ch() } }), 'The sound plays when the playhead reaches this frame'),
        h('button.btn.full', { onclick: () => { s.frame = ed.frame; ch(); this.render() } }, 'Move to current frame (' + ed.frame + ')'),
        row('Volume', numField({ value: s.volume ?? 1, min: 0, max: 4, step: 0.05, precision: 2, onchange: v => { s.volume = v; ch() } })),
        row('Pitch', numField({ value: s.pitch ?? 1, min: 0.1, max: 4, step: 0.05, precision: 2, onchange: v => { s.pitch = v; ch(); playSfx(s, ed) } }), 'Playback speed — higher is squeakier'),
        toggle('Loop', !!s.loop, v => { s.loop = v; ch() }),
        toggle('Mute', !!s.mute, v => { s.mute = v; ch() }),
        h('div.stat', h('span', 'Length'), h('b', ((s.duration || 0) / (s.pitch || 1)).toFixed(2) + ' s')),
      ]),
      panel('Sound Library', [grid, h('button.btn.full', { onclick: () => this.app.importAudio() }, h('span', { html: icon('import') }), 'Import Audio File…')]),
    ]
  }

  tab_data(o) {
    const d = rb(o)
    if (d.kind === 'mesh') return this.meshData(o)
    if (d.kind === 'light') return this.lightData(o)
    if (d.kind === 'camera') return this.cameraData(o)
    if (d.kind === 'rig' || d.kind === 'bone') return this.app.rigPanel(findRig(o))
    if (d.kind === 'vfx') return this.vfxData(o)
    if (d.kind === 'sound') return this.soundData(o)
    if (d.kind === 'empty') return [this.header(o), panel('Empty', [h('div.prow', h('span.plab', 'Size'), numField({ value: d.size || 1, min: 0.05, max: 50, step: 0.05, onchange: v => { d.size = v; this.ed.decorate(o); this.commit('Empty size') } }))])]
    return [this.header(o)]
  }
  meshData(o) {
    const ed = this.ed, d = rb(o), g = o.geometry
    const tris = g.index ? g.index.count / 3 : g.getAttribute('position').count / 3
    const out = [this.header(o), panel('Mesh', [
      h('div.stat', h('span', 'Vertices'), h('b', g.getAttribute('position').count.toLocaleString())),
      h('div.stat', h('span', 'Triangles'), h('b', Math.round(tris).toLocaleString())),
      d.prim ? h('div.stat', h('span', 'Primitive'), h('b', d.prim.type)) : h('div.stat', h('span', 'Type'), h('b', 'Editable mesh')),
      h('div.brow', h('button.btn', { onclick: () => this.app.shade(true) }, 'Shade Smooth'), h('button.btn', { onclick: () => this.app.shade(false) }, 'Shade Flat')),
      h('button.btn.full', { onclick: () => this.app.setMode('edit') }, h('span', { html: icon('edit') }), 'Edit Mesh (Tab)'),
    ])]
    if (d.prim && PRIMS[d.prim.type]) {
      const def = PRIMS[d.prim.type]
      out.push(panel('Primitive Settings', Object.entries(def.params).map(([k, dv]) => {
        const isInt = ['segments', 'rings', 'vertices', 'detail', 'divisions', 'ring'].includes(k)
        return h('div.prow', h('span.plab', k[0].toUpperCase() + k.slice(1)), numField({
          value: d.prim.params[k] ?? dv, step: isInt ? 1 : 0.05, precision: isInt ? 0 : 3, min: isInt ? (k === 'detail' ? 0 : 3) : 0.01, max: isInt ? (k === 'detail' ? 6 : 128) : 100,
          oninput: v => { d.prim.params[k] = isInt ? Math.round(v) : v; ed.setBaseGeometry(o, buildPrimitive(d.prim.type, d.prim.params)); this.app.vp.dirty = true },
          onchange: v => { d.prim.params[k] = isInt ? Math.round(v) : v; ed.setBaseGeometry(o, buildPrimitive(d.prim.type, d.prim.params)); this.commit('Primitive') },
        }))
      })))
    }
    return out
  }
  lightData(o) {
    const ed = this.ed, L = rb(o).light
    const upd = (final) => { ed.decorate(o); this.app.vp.refreshLights(); if (final) this.commit('Light') }
    const row = (l, el) => h('div.prow', h('span.plab', l), el)
    return [this.header(o), panel('Light', [
      row('Type', h('div.seg', ['point', 'sun', 'spot'].map(t => h('button' + (L.type === t ? '.on' : ''), { onclick: () => { L.type = t; if (t === 'sun' && L.intensity > 20) L.intensity = 3; if (t !== 'sun' && L.intensity < 5) L.intensity = 40; upd(true); this.render() } }, t[0].toUpperCase() + t.slice(1))))),
      row('Color', colorField(L.color, v => { L.color = v; upd(true) }, v => { L.color = v; upd(false) })),
      row(L.type === 'sun' ? 'Strength' : 'Power', numField({ value: L.intensity, min: 0, max: 5000, step: L.type === 'sun' ? 0.1 : 1, oninput: v => { L.intensity = v; upd(false) }, onchange: v => { L.intensity = v; upd(true) } })),
      L.type !== 'sun' ? row('Range', numField({ value: L.distance, min: 0, max: 1000, step: 0.5, onchange: v => { L.distance = v; upd(true) } })) : null,
      L.type === 'spot' ? row('Spot Angle°', numField({ value: L.angle, min: 1, max: 89, step: 1, onchange: v => { L.angle = v; upd(true) } })) : null,
      toggle('Cast shadows', !!L.shadow, v => { L.shadow = v; upd(true) }),
    ]), h('p.hint', 'Lights affect the ', h('b', 'Rendered'), ' viewport shading and final renders.')]
  }
  cameraData(o) {
    const ed = this.ed, C = rb(o).cam
    return [this.header(o), panel('Camera', [
      h('div.prow', h('span.plab', 'Field of View°'), numField({ value: C.fov, min: 5, max: 150, step: 1, onchange: v => { C.fov = v; ed.decorate(o); this.commit('Camera') } })),
      h('div.brow',
        h('button.btn' + (ed.activeCamera === rb(o).id ? '.primary' : ''), { onclick: () => { ed.activeCamera = rb(o).id; this.commit('Active camera'); this.render() } }, ed.activeCamera === rb(o).id ? 'Active Camera' : 'Set Active'),
        h('button.btn', { onclick: () => { ed.activeCamera = rb(o).id; this.app.vp.toggleCameraView() } }, 'Look Through')),
      h('button.btn.full', { onclick: () => this.app.alignCameraToView(o) }, 'Align Camera to View'),
    ])]
  }

  // ---------------- World ----------------
  tab_world() {
    const ed = this.ed, env = ed.world.userData.env ??= {}, vp = this.app.vp
    const row = (l, el) => h('div.prow', h('span.plab', l), el)
    const R = this.app.renderSettings
    return [
      h('div.ptitle', h('span', { html: icon('world') }), h('span', ed.projectName)),
      panel('Output', [
        row('Resolution X', numField({ value: R.width, min: 64, max: 4096, step: 16, precision: 0, onchange: v => (R.width = Math.round(v)) })),
        row('Resolution Y', numField({ value: R.height, min: 64, max: 4096, step: 16, precision: 0, onchange: v => (R.height = Math.round(v)) })),
        h('div.brow', ...[['HD', 1280, 720], ['FHD', 1920, 1080], ['Square', 1080, 1080], ['Phone', 1080, 1920]].map(([n, w, hh]) => h('button.btn', { onclick: () => { R.width = w; R.height = hh; this.render() } }, n))),
        toggle('Transparent background', !!R.transparent, v => (R.transparent = v)),
        h('button.btn.primary.full', { onclick: () => this.app.renderImage() }, h('span', { html: icon('render') }), 'Render Image (F12)'),
      ]),
      panel('Frame Range', [
        row('Start', numField({ value: ed.start, min: 0, max: 100000, step: 1, precision: 0, onchange: v => { ed.start = Math.round(v); ed.emit('frame') } })),
        row('End', numField({ value: ed.end, min: 1, max: 100000, step: 1, precision: 0, onchange: v => { ed.end = Math.max(ed.start + 1, Math.round(v)); ed.emit('frame') } })),
        row('Frame Rate', select(['12', '24', '25', '30', '48', '60'], String(ed.fps), v => { ed.fps = +v; ed.emit('frame') })),
      ]),
      panel('World', [
        row('Background', colorField(env.background || '#3a3a3a', v => { env.background = v; vp.dirty = true; ed.commit('World') }, v => { env.background = v; vp.dirty = true })),
        row('Ambient', numField({ value: env.ambient ?? 0.3, min: 0, max: 5, step: 0.05, onchange: v => { env.ambient = v; vp.setShading(vp.shading) } })),
        row('Env. Light', numField({ value: env.envStrength ?? 0.6, min: 0, max: 5, step: 0.05, onchange: v => { env.envStrength = v; vp.setShading(vp.shading) } })),
        h('p.hint', 'Background, ambient and environment light apply to Material Preview / Rendered shading.'),
      ]),
      panel('Snapping', [
        toggle('Snap while transforming', ed.settings.snap, v => { ed.settings.snap = v; vp.applySnap(); ed.emit('tool') }),
        row('Grid step', numField({ value: ed.settings.snapStep, min: 0.01, max: 10, step: 0.05, onchange: v => { ed.settings.snapStep = v; vp.applySnap() } })),
      ], { open: false }),
    ]
  }
}
