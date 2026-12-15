import * as T from 'three'
import { cloneTree, isNode, rb, sampleKeys } from '../core/editor.js'
import { stripRuntime } from './project.js'

export const EXPORT_FORMATS = [
  { id: 'glb', label: 'glTF Binary (.glb)', note: 'Best for Roblox Studio, Unity, Godot, Blender. Includes animation.' },
  { id: 'gltf', label: 'glTF Embedded (.gltf)', note: 'Text glTF with embedded buffers.' },
  { id: 'obj', label: 'Wavefront (.obj)', note: 'Static geometry, widely supported.' },
  { id: 'stl', label: 'STL (.stl)', note: '3D printing. Binary.' },
  { id: 'ply', label: 'Stanford (.ply)', note: 'Geometry with vertex colors.' },
  { id: 'usdz', label: 'USDZ (.usdz)', note: 'Apple AR Quick Look (iPhone / iPad).' },
]

function exportRoot(ed, { selectedOnly = false, lights = true } = {}) {
  const src = selectedOnly && ed.selection.length ? ed.topLevel(ed.selection) : null
  let root
  if (src) { root = new T.Group(); for (const o of src) { const c = cloneTree(o); o.updateWorldMatrix(true, false); o.matrixWorld.decompose(c.position, c.quaternion, c.scale); root.add(c) } }
  else root = cloneTree(ed.world)
  root.name = ed.projectName || 'Scene'
  stripRuntime(root, { lights })
  const hidden = []
  root.traverse(o => { if (o !== root && o.visible === false) hidden.push(o) })
  hidden.forEach(o => o.removeFromParent())
  return root
}

/** Bake editor keyframes into a three.js AnimationClip (sampled every frame so easing is preserved). */
export function bakeClip(ed, root, name = 'Animation') {
  const tracks = []
  const fps = ed.fps
  root.traverse(o => {
    if (!isNode(o)) return
    const keys = rb(o).keys
    const frames = Object.keys(keys || {}).map(Number).sort((a, b) => a - b)
    if (!frames.length) return
    const f0 = Math.min(frames[0], ed.start), f1 = Math.max(frames.at(-1), frames[0] + 1)
    const times = [], P = [], Q = [], S = []
    for (let f = f0; f <= f1; f++) {
      const k = sampleKeys(keys, f)
      times.push((f - ed.start) / fps); P.push(...k.p); Q.push(...k.q); S.push(...k.s)
    }
    tracks.push(new T.VectorKeyframeTrack(o.uuid + '.position', times, P), new T.QuaternionKeyframeTrack(o.uuid + '.quaternion', times, Q), new T.VectorKeyframeTrack(o.uuid + '.scale', times, S))
  })
  return tracks.length ? new T.AnimationClip(name, -1, tracks) : null
}

export async function exportScene(ed, format, opts = {}) {
  const name = (ed.projectName || 'scene').replace(/[^\w-]+/g, '_')
  if (format === 'glb' || format === 'gltf') {
    const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
    const root = exportRoot(ed, opts)
    if (opts.robloxSmooth) {
      const { toCreasedNormals, mergeVertices, deinterleaveGeometry } = await import('three/addons/utils/BufferGeometryUtils.js')
      root.traverse(o => {
        if (!o.isMesh || o.isSkinnedMesh || Object.keys(o.geometry.morphAttributes).length) return
        // Work on a copy. Average across UV seams but keep sharp corners and cap edges.
        const g = o.geometry.clone()
        deinterleaveGeometry(g)
        g.deleteAttribute('tangent')
        const type = rb(o)?.prim?.type
        if ((type === 'UV Sphere' || type === 'Ico Sphere') && !rb(o).mods?.length) {
          const normal = g.getAttribute('position').clone()
          const v = new T.Vector3()
          for (let i = 0; i < normal.count; i++) {
            v.fromBufferAttribute(normal, i).normalize()
            normal.setXYZ(i, v.x, v.y, v.z)
          }
          g.setAttribute('normal', normal)
          o.geometry = g
        } else {
          o.geometry = mergeVertices(toCreasedNormals(g, Math.PI / 3), 1e-6)
        }
        for (const mat of [].concat(o.material)) mat.flatShading = false
      })
    }
    const clip = opts.animation !== false ? bakeClip(ed, root) : null
    const out = await new GLTFExporter().parseAsync(root, { binary: format === 'glb', onlyVisible: true, animations: clip ? [clip] : [], embedImages: true })
    return format === 'glb' ? { blob: new Blob([out], { type: 'model/gltf-binary' }), file: name + '.glb' } : { blob: new Blob([JSON.stringify(out)], { type: 'model/gltf+json' }), file: name + '.gltf' }
  }
  const root = exportRoot(ed, { ...opts, lights: false })
  const extra = []
  root.traverse(o => { if (o.isCamera || o.isLight) extra.push(o) })
  extra.forEach(o => o.removeFromParent())
  root.updateMatrixWorld(true)
  if (format === 'obj') {
    const { OBJExporter } = await import('three/addons/exporters/OBJExporter.js')
    return { blob: new Blob([new OBJExporter().parse(root)], { type: 'text/plain' }), file: name + '.obj' }
  }
  if (format === 'stl') {
    const { STLExporter } = await import('three/addons/exporters/STLExporter.js')
    return { blob: new Blob([new STLExporter().parse(root, { binary: true })], { type: 'model/stl' }), file: name + '.stl' }
  }
  if (format === 'ply') {
    const { PLYExporter } = await import('three/addons/exporters/PLYExporter.js')
    const data = await new Promise(res => new PLYExporter().parse(root, res, { binary: true }))
    return { blob: new Blob([data], { type: 'application/octet-stream' }), file: name + '.ply' }
  }
  if (format === 'usdz') {
    const { USDZExporter } = await import('three/addons/exporters/USDZExporter.js')
    // USDZ only understands standard materials on meshes
    const data = await new USDZExporter().parseAsync(root)
    return { blob: new Blob([data], { type: 'model/vnd.usdz+zip' }), file: name + '.usdz' }
  }
  throw Error('Unknown export format ' + format)
}
