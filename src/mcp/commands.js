import * as T from 'three'
import { rb, isNode, EASINGS } from '../core/editor.js'
import { PRIMS, PRIM_ALIASES } from '../core/primitives.js'
import { MODIFIERS } from '../core/meshops.js'
import { fromArrays } from '../core/meshops.js'
import { VFX_PRESETS, VFX_SHAPES, vfxParams } from '../fx/vfx.js'
import { SFX_NAMES, SFX_PRESETS, sfxDuration } from '../fx/sfx.js'
import { MATERIALS, PATTERN_NAMES, applyMaterial as applyRbxMaterial, setTexture } from '../core/textures.js'
import { PREFABS, buildPrefab } from '../core/prefabs.js'
import { buildR6, rigBones, applyPreset, resetPose, PRESETS, R6_PARTS } from '../rig/r6.js'

const r3 = v => v.toArray().slice(0, 3).map(x => +(+x).toFixed(4))
const MAX = 10000

function vec(v, name) {
  if (v === undefined) return undefined
  if (!Array.isArray(v) || v.length !== 3 || !v.every(x => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= MAX)) throw Error(`"${name}" must be [x, y, z] numbers`)
  return v
}
function color(c) {
  if (c === undefined) return undefined
  if (typeof c === 'number') return c
  if (!/^#[0-9a-f]{6}$/i.test(c)) throw Error('Colors use #RRGGBB')
  return c
}

export function describeNode(ed, o) {
  const d = rb(o)
  const out = { name: o.name, kind: d.kind, position: r3(o.position), rotation: r3(o.rotation), scale: r3(o.scale) }
  if (d.prim) out.shape = d.prim.type
  if (o.parent && isNode(o.parent)) out.parent = o.parent.name
  if (!o.visible) out.hidden = true
  if (o.isMesh) {
    const m = Array.isArray(o.material) ? o.material[0] : o.material
    if (m?.color) out.color = '#' + m.color.getHexString()
    if (m?.roughness != null) out.roughness = +m.roughness.toFixed(2)
    if (m?.metalness) out.metalness = +m.metalness.toFixed(2)
    out.vertices = o.geometry.getAttribute('position')?.count
    if (d.mods?.length) out.modifiers = d.mods.map(m => m.type)
  }
  if (d.kind === 'light') Object.assign(out, { light: d.light.type, intensity: d.light.intensity, color: d.light.color })
  if (d.kind === 'bone') out.bone = d.bone.part
  if (d.kind === 'vfx') out.vfx = { preset: d.vfx.preset, rate: d.vfx.rate, burst: d.vfx.burst, colors: d.vfx.colors, shape: d.vfx.shape, start_frame: d.vfx.startFrame }
  if (d.kind === 'sound') out.sfx = { preset: d.sfx.preset, frame: d.sfx.frame, volume: d.sfx.volume, pitch: d.sfx.pitch, duration: +(d.sfx.duration || 0).toFixed(2), custom: !!d.sfx.recipe, imported: !!d.sfx.asset }
  if (o.isMesh) { const m = Array.isArray(o.material) ? o.material[0] : o.material; if (m?.userData.rbxMaterial) out.material_type = m.userData.rbxMaterial; if (m?.userData.tex) out.texture = m.userData.tex.pattern || 'image' }
  const keys = Object.keys(d.keys || {})
  if (keys.length) out.keyframes = keys.map(Number).sort((a, b) => a - b)
  return out
}

const VFX_NUM = { rate: [0, 500], burst: [0, 3000], spread: [0, 180], gravity: [-100, 100], drag: [0, 50], spin: [-2000, 2000], swirl: [-50, 50], area: [0, 50], seed: [0, 1e6], lightIntensity: [0, 200] }
const VFX_PAIR = { lifetime: [0.02, 30], speed: [-100, 100], size: [0, 100], opacity: [0, 1] }
function cleanVfx(params = {}) {
  if (typeof params !== 'object') throw Error('params must be an object')
  const out = {}
  for (const [k, v] of Object.entries(params)) {
    if (VFX_NUM[k]) { if (typeof v !== 'number' || !Number.isFinite(v)) throw Error(k + ' must be a number'); out[k] = Math.min(VFX_NUM[k][1], Math.max(VFX_NUM[k][0], v)) }
    else if (VFX_PAIR[k]) { const a = Array.isArray(v) ? v : [v, v]; if (a.length !== 2 || !a.every(x => typeof x === 'number' && Number.isFinite(x))) throw Error(k + ' must be [start, end] numbers'); out[k] = a.map(x => Math.min(VFX_PAIR[k][1], Math.max(VFX_PAIR[k][0], x))) }
    else if (k === 'colors') { const a = Array.isArray(v) ? v : [v, v]; out.colors = [color(a[0]), color(a[1] ?? a[0])] }
    else if (k === 'shape') { if (!VFX_SHAPES.includes(v)) throw Error('shape: ' + VFX_SHAPES.join(', ')); out.shape = v }
    else if (k === 'color_mode') out.colorMode = v === 'random' ? 'random' : 'life'
    else if (['additive', 'light', 'preroll', 'enabled'].includes(k)) out[k] = !!v
    else throw Error('Unknown VFX param "' + k + '". Params: ' + [...Object.keys(VFX_NUM), ...Object.keys(VFX_PAIR), 'colors', 'shape', 'color_mode', 'additive', 'light', 'preroll', 'enabled'].join(', '))
  }
  return out
}
const WAVES = ['sine', 'square', 'saw', 'triangle', 'noise']
function cleanRecipe(layers) {
  if (!Array.isArray(layers) || !layers.length || layers.length > 8) throw Error('layers: 1–8 sound layers')
  const n = (v, lo, hi, d) => v == null ? d : (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : (() => { throw Error('sound layer values must be numbers') })())
  return { layers: layers.map(L => {
    if (!WAVES.includes(L?.wave)) throw Error('layer.wave: ' + WAVES.join(', '))
    const o = { wave: L.wave, f0: n(L.f0, 20, 12000, 440), dur: n(L.dur, 0.01, 10, 0.3), vol: n(L.vol, 0, 1, 0.4), t0: n(L.t0, 0, 10, 0), attack: n(L.attack, 0.001, 5, 0.004), decay: n(L.decay, 0, 10, 1.6) }
    o.f1 = n(L.f1, 20, 12000, o.f0)
    if (L.vibrato) o.vibrato = { rate: n(L.vibrato.rate, 0, 100, 6), depth: n(L.vibrato.depth, 0, 2000, 10) }
    if (L.filter) { if (!['lowpass', 'highpass', 'bandpass'].includes(L.filter.type)) throw Error('filter.type: lowpass, highpass, bandpass'); o.filter = { type: L.filter.type, freq: n(L.filter.freq, 20, 20000, 1000), q: n(L.filter.q, 0.1, 30, 0.7) }; if (L.filter.f1 != null) o.filter.f1 = n(L.filter.f1, 20, 20000, 1000) }
    if (L.arp) { if (!Array.isArray(L.arp) || L.arp.length > 32) throw Error('arp: up to 32 semitone offsets'); o.arp = L.arp.map(x => n(x, -48, 48, 0)); o.arpRate = n(L.arp_rate ?? L.arpRate, 0.01, 2, 0.08) }
    return o
  }) }
}

export function createExecutor(ed, vp, ui) {
  const find = name => {
    if (typeof name !== 'string' || !name) throw Error('Missing "name"')
    const all = ed.findAll(name)
    if (all.length === 1) return all[0]
    if (all.length > 1) {
      const nonBone = all.filter(o => rb(o).kind !== 'bone')
      if (nonBone.length === 1) return nonBone[0]
      throw Error(`Several objects are named "${name}"; rename them first`)
    }
    throw Error(`No object named "${name}". Use action "inspect" to list objects.`)
  }
  const findRig = name => {
    const o = name ? find(name) : ed.nodes().find(n => rb(n).kind === 'rig')
    let r = o; while (r && rb(r)?.kind !== 'rig') r = r.parent
    if (!r || !isNode(r)) throw Error('No R6 rig found. Create one with {action:"rig", operation:"create"}')
    return r
  }
  const applyPose = (o, a) => {
    const p = vec(a.position, 'position'), r = vec(a.rotation, 'rotation'), s = vec(a.scale, 'scale')
    if (p) o.position.set(...p)
    if (r) o.rotation.set(...r)
    if (s) o.scale.set(...s)
  }
  const applyMaterial = (o, a) => {
    if (!o.isMesh) {
      if (rb(o).kind === 'light') {
        const L = rb(o).light
        if (a.color) L.color = color(a.color)
        if (a.intensity != null) L.intensity = +a.intensity
        ed.decorate(o); vp.refreshLights()
      }
      return
    }
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    for (const m of mats) {
      if (a.material_type) { if (!MATERIALS[a.material_type]) throw Error('material_type: ' + Object.keys(MATERIALS).join(', ')); if (a.color !== undefined) m.color.set(color(a.color)); applyRbxMaterial(o, m, a.material_type, { keepColor: a.color !== undefined }) }
      if (a.texture !== undefined) {
        if (a.texture === 'none' || a.texture === null) setTexture(o, m, null)
        else {
          if (!PATTERN_NAMES.includes(a.texture)) throw Error('texture: none, ' + PATTERN_NAMES.join(', '))
          const tc = Array.isArray(a.texture_colors) ? a.texture_colors.map(color) : []
          setTexture(o, m, { pattern: a.texture, scale: Math.min(50, Math.max(0.05, +a.texture_scale || 1)), bump: Math.min(1, Math.max(0, a.bump ?? 0.3)), a: tc[0], b: tc[1], seed: a.seed | 0 })
        }
      } else if (a.texture_scale && m.userData.tex) setTexture(o, m, { ...m.userData.tex, scale: Math.min(50, Math.max(0.05, +a.texture_scale)) })
      if (a.color !== undefined) m.color.set(color(a.color))
      if (a.roughness != null) m.roughness = Math.min(1, Math.max(0, +a.roughness))
      if (a.metalness != null) m.metalness = Math.min(1, Math.max(0, +a.metalness))
      if (a.opacity != null) { m.opacity = Math.min(1, Math.max(0, +a.opacity)); m.transparent = m.opacity < 1 }
      if (a.emissive !== undefined) m.emissive?.set(color(a.emissive))
      if (a.emissive_strength != null) m.emissiveIntensity = +a.emissive_strength
      if (a.flat != null) m.flatShading = !!a.flat
      if (a.wireframe != null) m.wireframe = !!a.wireframe
      m.needsUpdate = true
    }
  }
  const key = (o, frame, ease) => {
    if (!Number.isInteger(frame) || frame < 0 || frame > 100000) throw Error('Invalid frame')
    if (ease && !EASINGS.includes(ease)) throw Error('ease must be one of ' + EASINGS.join(', '))
    ed.keyNode(o, frame, ease)
    if (frame > ed.end) ed.end = frame
  }

  const actions = {
    inspect: () => ({
      objects: ed.nodes().filter(o => rb(o).kind !== 'bone').map(o => describeNode(ed, o)),
      rigs: ed.nodes().filter(o => rb(o).kind === 'rig').map(r => ({ name: r.name, bones: Object.values(rigBones(r)).map(b => describeNode(ed, b)) })),
      selection: ed.selection.map(o => o.name),
      timeline: { frame: ed.frame, start: ed.start, end: ed.end, fps: ed.fps },
      shapes: [...Object.keys(PRIMS), ...Object.keys(PRIM_ALIASES)],
      modifiers: Object.keys(MODIFIERS), presets: Object.keys(PRESETS), easings: EASINGS,
      vfx_presets: Object.keys(VFX_PRESETS), sfx_presets: SFX_NAMES, prefabs: Object.keys(PREFABS),
      material_types: Object.keys(MATERIALS), textures: PATTERN_NAMES,
      units: 'meters (1 R6 stud = 1 unit); rotations are XYZ Euler radians; Y is up',
    }),
    create: a => {
      let o
      const kind = a.kind || (a.light ? 'light' : 'mesh')
      if (kind === 'light') o = ed.addLight(['point', 'sun', 'spot'].includes(a.light) ? a.light : 'point', { name: a.name, position: vec(a.position, 'position') })
      else if (kind === 'camera') o = ed.addCamera({ name: a.name, position: vec(a.position, 'position'), target: vec(a.target, 'target') })
      else if (kind === 'empty') o = ed.addEmpty({ name: a.name, position: vec(a.position, 'position') })
      else if (kind === 'rig' || a.shape === 'R6 Rig') o = buildR6(ed, { name: a.name, position: vec(a.position, 'position') })
      else if (kind === 'vfx') return actions.vfx(a)
      else if (kind === 'sound') return actions.sfx(a)
      else if (kind === 'prefab') return actions.prefab(a)
      else {
        const shape = PRIM_ALIASES[a.shape] || a.shape || 'Cube'
        if (!PRIMS[shape] && shape !== 'Triangle') throw Error('Unknown shape. Use one of: ' + Object.keys(PRIMS).join(', '))
        o = ed.addPrimitive(shape, { name: a.name, position: vec(a.position, 'position'), params: a.params && typeof a.params === 'object' ? a.params : undefined })
      }
      applyPose(o, { ...a, position: kind === 'rig' ? undefined : a.position })
      applyMaterial(o, a)
      if (a.parent) ed.setParent(o, find(a.parent), false)
      return { ok: true, name: o.name }
    },
    vfx: a => {
      const existing = a.name && ed.findAll(a.name).find(o => rb(o).kind === 'vfx')
      if (a.preset && !VFX_PRESETS[a.preset]) throw Error('VFX presets: ' + Object.keys(VFX_PRESETS).join(', '))
      const over = cleanVfx(a.params)
      if (a.frame != null) over.startFrame = a.frame | 0
      let o
      if (existing) { o = existing; rb(o).vfx = a.preset ? vfxParams(a.preset, { startFrame: rb(o).vfx.startFrame, ...over }) : Object.assign(rb(o).vfx, over); if (rb(o).vfx.startFrame == null) delete rb(o).vfx.startFrame; ed.decorate(o) }
      else o = ed.addVfx(a.preset || 'Sparkles', { name: a.name, position: vec(a.position, 'position') || [0, 0, 0], params: over })
      applyPose(o, { ...a, position: existing ? a.position : undefined })
      if (a.parent) ed.setParent(o, find(a.parent), false)
      vp.refreshLights()
      return { ok: true, name: o.name, vfx: rb(o).vfx }
    },
    sfx: a => {
      const existing = a.name && ed.findAll(a.name).find(o => rb(o).kind === 'sound')
      if (a.preset && !SFX_PRESETS[a.preset]) throw Error('SFX presets: ' + SFX_NAMES.join(', ') + ' — or pass "layers" to design a custom sound')
      const sfx = existing ? rb(existing).sfx : { preset: a.preset || 'Blip', frame: ed.frame, volume: 1, pitch: 1, loop: false }
      if (a.preset) { sfx.preset = a.preset; delete sfx.recipe; delete sfx.asset }
      if (a.layers) { sfx.recipe = cleanRecipe(a.layers); sfx.preset = a.sound_name || a.name || 'Custom'; delete sfx.asset }
      if (a.frame != null) sfx.frame = Math.max(0, a.frame | 0)
      if (a.volume != null) sfx.volume = Math.min(4, Math.max(0, +a.volume || 0))
      if (a.pitch != null) sfx.pitch = Math.min(4, Math.max(0.1, +a.pitch || 1))
      if (a.loop != null) sfx.loop = !!a.loop
      if (!sfx.asset) sfx.duration = sfxDuration(sfx.recipe || SFX_PRESETS[sfx.preset] || { layers: [] })
      const o = existing || ed.addSound(sfx.preset, { name: a.name, position: vec(a.position, 'position') || [0, 1, 0], sfx })
      const end = sfx.frame + Math.ceil(sfx.duration * ed.fps / (sfx.pitch || 1))
      if (end > ed.end && end < 3600) ed.end = end
      return { ok: true, name: o.name, frame: sfx.frame, duration: +sfx.duration.toFixed(2) }
    },
    prefab: a => {
      const name = a.preset || a.prefab || a.shape
      if (!PREFABS[name]) throw Error('Prefabs: ' + Object.keys(PREFABS).join(', '))
      const o = buildPrefab(ed, name, { position: vec(a.position, 'position') || [0, 0, 0] })
      if (a.name) o.name = ed.uniqueName(a.name)
      applyPose(o, { ...a, position: undefined })
      vp.refreshLights()
      return { ok: true, name: o.name, parts: o.children.filter(isNode).map(c => c.name) }
    },
    export_roblox: a => {
      if (!ui?.exportRoblox) throw Error('Export is not available here')
      const kind = { rig: 'rbxm', scene: 'scene', animation: 'anim', lua: 'lua' }[a.type || 'scene']
      if (!kind) throw Error('type: scene | rig | animation | lua')
      Promise.resolve(ui.exportRoblox(kind)).catch(() => { })
      return { ok: true, note: 'The file is being saved on the user\'s device (' + kind + ')' }
    },
    transform: a => { const o = find(a.name); applyPose(o, a); return { ok: true, ...describeNode(ed, o) } },
    material: a => { const o = find(a.name); applyMaterial(o, a); return { ok: true, name: o.name } },
    delete: a => { const o = find(a.name); ed.remove([o]); return { ok: true } },
    rename: a => { const o = find(a.name); o.name = ed.uniqueName(String(a.new_name || '').slice(0, 100) || o.name); return { ok: true, name: o.name } },
    duplicate: a => { const o = find(a.name); const [c] = ed.duplicate([o]); if (a.new_name) c.name = ed.uniqueName(a.new_name); applyPose(c, a); return { ok: true, name: c.name } },
    parent: a => { const o = find(a.name); ed.setParent(o, a.parent ? find(a.parent) : null, a.keep_transform !== false); return { ok: true } },
    select: a => { const names = Array.isArray(a.names) ? a.names : [a.name]; ed.select(null); names.filter(Boolean).forEach(n => ed.select(find(n), { add: true })); return { ok: true, selection: ed.selection.map(o => o.name) } },
    visibility: a => { const o = find(a.name); o.visible = a.visible !== false; return { ok: true } },
    keyframe: a => {
      const o = find(a.name); applyPose(o, a)
      key(o, a.frame ?? ed.frame, a.ease)
      return { ok: true, name: o.name, frame: a.frame ?? ed.frame }
    },
    animate: a => {
      const o = find(a.name)
      if (!Array.isArray(a.keys) || !a.keys.length) throw Error('"keys" must be a non-empty array')
      if (a.clear) rb(o).keys = {}
      const keep = { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() }
      for (const k of a.keys.slice(0, 3600)) { applyPose(o, k); key(o, k.frame, k.ease) ; o.position.copy(keep.p); o.quaternion.copy(keep.q); o.scale.copy(keep.s) }
      ed.evaluate()
      return { ok: true, keys: Object.keys(rb(o).keys).length }
    },
    mesh: a => {
      const V = a.vertices, F = a.faces
      if (!Array.isArray(V) || V.length < 3 || V.length > 20000) throw Error('vertices: 3–20000 [x,y,z] points')
      if (!Array.isArray(F) || !F.length || F.length > 40000) throw Error('faces: 1–40000 index triples / quads')
      const pos = V.flatMap((v, i) => vec(v, 'vertices[' + i + ']'))
      const idx = []
      for (const f of F) {
        if (!Array.isArray(f) || f.length < 3 || f.length > 64 || !f.every(i => Number.isInteger(i) && i >= 0 && i < V.length)) throw Error('Each face lists 3+ vertex indices')
        for (let i = 1; i < f.length - 1; i++) idx.push(f[0], f[i], f[i + 1])
      }
      const g = fromArrays(pos, idx); g.computeVertexNormals()
      const existing = a.name && ed.findAll(a.name)[0]
      let o
      if (existing?.isMesh && a.replace) { ed.setBaseGeometry(existing, g); rb(existing).prim = null; o = existing }
      else o = ed.addMeshFromGeometry(g, String(a.name || 'Mesh').slice(0, 100))
      applyPose(o, a); applyMaterial(o, a)
      if (a.flat !== false) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.flatShading = a.flat ?? false; m.needsUpdate = true })
      return { ok: true, name: o.name, vertices: V.length, triangles: idx.length / 3 }
    },
    mesh_edit: a => actions.modifier({ name: a.name, type: { subdivide: 'subsurf' }[a.operation] || a.operation, params: { amount: a.amount, count: a.count, levels: a.count || 1, thickness: a.amount, offset: a.offset, axis: a.axis } }),
    modifier: a => {
      const o = find(a.name)
      if (!o.isMesh) throw Error('Modifiers need a mesh')
      const d = rb(o); d.mods ??= []
      const op = a.operation || (a.remove != null ? 'remove' : a.apply ? 'apply' : 'add')
      if (op === 'clear') d.mods.length = 0
      else if (op === 'remove') {
        const i = typeof a.remove === 'number' ? a.remove : d.mods.findIndex(m => m.type === (a.type || a.remove))
        if (i < 0 || i >= d.mods.length) throw Error('No such modifier on ' + o.name)
        d.mods.splice(i, 1)
      }
      else if (op === 'apply') { ed.applyModifiers(o) }
      else {
        const def = MODIFIERS[a.type]
        if (!def) throw Error('Unknown modifier. Use one of: ' + Object.keys(MODIFIERS).join(', '))
        const params = { ...def.params }
        for (const [k, v] of Object.entries(a.params || {})) if (v !== undefined && k in params) params[k] = v
        if (a.type === 'inflate' && a.params?.amount != null) params.amount = a.params.amount
        if (d.mods.length >= 8) throw Error('Max 8 modifiers per object')
        d.mods.push({ type: a.type, params, enabled: true })
      }
      ed.rebuildMesh(o)
      return { ok: true, modifiers: d.mods.map(m => m.type), vertices: o.geometry.getAttribute('position').count }
    },
    rig: a => {
      const op = a.operation || 'create'
      if (op === 'create') { const r = buildR6(ed, { name: a.name || 'R6 Rig', position: vec(a.position, 'position') }); return { ok: true, name: r.name, bones: R6_PARTS, note: 'Rig faces the viewer. Pose bones with operation "pose" (rotation radians, in joint space).' } }
      const rig = findRig(a.rig || a.name)
      const bones = rigBones(rig)
      if (op === 'preset') { if (!PRESETS[a.preset]) throw Error('Presets: ' + Object.keys(PRESETS).join(', ')); applyPreset(ed, rig, a.preset, a.frame || 1); ed.evaluate(); return { ok: true } }
      if (op === 'reset') { resetPose(rig); return { ok: true } }
      if (op === 'pose' || op === 'key') {
        const poses = a.bones && typeof a.bones === 'object' ? a.bones : { [a.bone]: { rotation: a.rotation, position: a.offset } }
        for (const [part, p] of Object.entries(poses)) {
          const b = bones[part]; if (!b) throw Error('Bones: ' + R6_PARTS.join(', '))
          if (p?.rotation) b.rotation.set(...vec(p.rotation, 'rotation'))
          if (p?.position) { const rest = rb(b).rest?.p; b.position.set(...rest).add(new T.Vector3(...vec(p.position, 'position'))) }
          if (op === 'key' || a.frame != null) key(b, a.frame ?? ed.frame, a.ease)
        }
        return { ok: true }
      }
      throw Error('rig operation: create | pose | key | preset | reset')
    },
    timeline: a => {
      if (a.fps) ed.fps = Math.min(120, Math.max(1, a.fps | 0))
      if (a.start != null) ed.start = Math.max(0, a.start | 0)
      if (a.end != null) ed.end = Math.max(ed.start + 1, a.end | 0)
      if (a.frame != null) ed.setFrame(a.frame | 0)
      if (a.play != null) ed.playing = !!a.play
      ed.emit('frame')
      return { ok: true, frame: ed.frame, start: ed.start, end: ed.end, fps: ed.fps }
    },
    world: a => {
      const env = ed.world.userData.env
      if (a.background) env.background = color(a.background)
      if (a.ambient != null) env.ambient = +a.ambient
      if (a.shading === 'wireframe') a.shading = 'wire'
      if (a.shading && ['wire', 'solid', 'material', 'rendered'].includes(a.shading)) vp.setShading(a.shading)
      vp.setShading(vp.shading)
      return { ok: true }
    },
    clear_scene: () => { ed.clear(); return { ok: true } },
    undo: () => ({ ok: !!ed.undo() }),
    screenshot: () => ({ type: 'image', mimeType: 'image/jpeg', data: vp.screenshot(900, 'image/jpeg', 0.75).split(',')[1] }),
    view: a => {
      const named = { front: [0, 0, 1], back: [0, 0, -1], right: [1, 0, 0], left: [-1, 0, 0], top: [0, 1, 0], bottom: [0, -1, 0], persp: [1, 0.75, 1] }
      if (a.direction === 'camera') vp.toggleCameraView()
      else if (typeof a.direction === 'string') { if (!named[a.direction]) throw Error('direction: ' + Object.keys(named).join(', ') + ', camera'); vp.setView(named[a.direction]) }
      else if (a.direction) vp.setView(vec(a.direction, 'direction'))
      if (a.target) vp.frameSelected([find(a.target)])
      if (a.frame_all) vp.frameSelected(ed.nodes())
      return { ok: true }
    },
  }

  function run(a) {
    if (!a || typeof a !== 'object') throw Error('Invalid command')
    if (a.action === 'batch') {
      const ops = a.operations
      if (!Array.isArray(ops) || !ops.length || ops.length > 500) throw Error('operations: 1–500 commands')
      const snap = ed.snapshot()
      const results = []
      try {
        ops.forEach((op, i) => {
          if (op?.action === 'batch' || op?.action === 'screenshot' || op?.action === 'export_roblox') throw Error(`operations[${i}]: ${op.action} not allowed in batch`)
          try { results.push(actions[op.action] ? actions[op.action](op) : (() => { throw Error('Unknown action ' + op.action) })()) }
          catch (e) { throw Error(`operations[${i}] (${op?.action}): ${e.message}`) }
        })
      } catch (e) { ed.restore(snap); throw Error(e.message + ' — batch rolled back') }
      return { ok: true, count: results.length, results: results.map(r => r?.name || r?.ok) }
    }
    const fn = actions[a.action]
    if (!fn) throw Error('Unknown action "' + a.action + '". Actions: ' + Object.keys(actions).join(', '))
    return fn(a)
  }

  return function execute(a) {
    const result = run(a)
    if (!['inspect', 'screenshot', 'undo', 'export_roblox'].includes(a.action)) {
      ed.evaluate()
      ed.commit('AI: ' + a.action)
      ed.emit('change'); ed.emit('select'); ed.emit('frame')
    }
    return result
  }
}

export function summarize(a) {
  if (!a) return ''
  if (a.action === 'batch') return `Batch of ${a.operations?.length || 0} operations`
  return [a.action, a.operation, a.shape || a.kind, a.name ? `"${a.name}"` : '', a.preset].filter(Boolean).join(' ')
}
