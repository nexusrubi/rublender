import * as T from 'three'
import { cloneTree, isNode, rb, DECOR_KINDS } from '../core/editor.js'

/** Strip viewport helpers and runtime objects from a cloned tree. */
export function stripRuntime(root, { lights = false } = {}) {
  const kill = []
  root.traverse(o => { if (o.userData.helper || (!lights && o.userData.runtime)) kill.push(o) })
  kill.forEach(o => o.removeFromParent())
  return root
}

export function serializeProject(ed) {
  const w = cloneTree(ed.world)
  stripRuntime(w)
  w.traverse(o => { if (o.isMesh && o.__base && rb(o)?.mods?.length) o.geometry = o.__base })
  return {
    format: 'rublender', version: 2, app: 'RuBlender',
    name: ed.projectName, frame: ed.frame, start: ed.start, end: ed.end, fps: ed.fps,
    activeCamera: ed.activeCamera,
    assets: usedAssets(ed),
    scene: w.toJSON(),
  }
}

function usedAssets(ed) {
  const out = {}
  for (const o of ed.nodes()) { const a = rb(o).sfx?.asset; if (a && ed.assets[a]) out[a] = ed.assets[a] }
  return out
}

export async function loadProject(ed, data) {
  if (typeof data === 'string') data = JSON.parse(data)
  if (Array.isArray(data)) return loadLegacy(ed, data)
  if (data?.format !== 'rublender' || !data.scene) throw Error('Not a RuBlender project')
  const world = await new T.ObjectLoader().parseAsync(data.scene)
  ed.clear()
  ed.scene.remove(ed.world)
  ed.world = world
  world.name = '__world'
  ed.scene.add(world)
  Object.assign(ed, { projectName: data.name || 'Untitled', frame: data.frame || 1, start: data.start ?? 1, end: data.end || 120, fps: data.fps || 24, activeCamera: data.activeCamera })
  world.userData.env ??= { background: '#3a3a3a', ambient: 0.3 }
  ed.assets = { ...(data.assets || {}) }
  world.traverse(o => {
    if (!isNode(o)) return
    rb(o).keys ??= {}
    if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (rb(o).mods?.length) { o.__base = o.geometry; ed.rebuildMesh(o) } }
  })
  world.traverse(o => { if (isNode(o) && DECOR_KINDS.includes(rb(o).kind)) ed.decorate(o) })
  ed.evaluate()
  ed.emit('change'); ed.emit('select'); ed.emit('frame')
}

/** Projects saved by RuBlender ≤ 0.1 (array of objects). */
function loadLegacy(ed, list) {
  ed.clear()
  for (const o of list) {
    let m
    if (o.geometry) m = ed.addMeshFromGeometry(new T.BufferGeometryLoader().parse(o.geometry), o.name || 'Mesh', { color: o.color })
    else m = ed.addPrimitive(o.type || 'Cube', { name: o.name, color: o.color, position: o.p })
    if (o.p) m.position.set(...o.p)
    if (o.r) m.rotation.set(...o.r)
    if (o.s) m.scale.set(...o.s)
    for (const [f, k] of Object.entries(o.keys || {})) {
      if (!k?.p) continue
      const q = new T.Quaternion().setFromEuler(new T.Euler(...(k.r || [0, 0, 0])))
      rb(m).keys[f] = { p: k.p, q: q.toArray(), s: k.s || [1, 1, 1], e: k.ease || 'smooth' }
    }
  }
  ed.emit('change')
}
