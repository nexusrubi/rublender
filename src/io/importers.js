import * as T from 'three'
import { isNode } from '../core/editor.js'

export const IMPORT_ACCEPT = '.glb,.gltf,.obj,.mtl,.fbx,.stl,.ply,.dae,.rbxm,.rbxmx,.rublender,.json,.png,.jpg,.jpeg,.bin'
export const IMPORT_FORMATS = [
  ['glb', 'glTF 2.0 (.glb/.gltf)'], ['fbx', 'FBX (.fbx)'], ['obj', 'Wavefront (.obj + .mtl)'], ['stl', 'STL (.stl)'], ['ply', 'Stanford (.ply)'], ['dae', 'Collada (.dae)'],
]

function toStandard(mat) {
  if (!mat || mat.isMeshStandardMaterial) return mat
  const m = new T.MeshStandardMaterial({
    color: mat.color?.clone() ?? new T.Color(0xcccccc), map: mat.map || null, normalMap: mat.normalMap || null,
    emissive: mat.emissive?.clone() ?? new T.Color(0), emissiveMap: mat.emissiveMap || null,
    transparent: mat.transparent, opacity: mat.opacity ?? 1, side: mat.side, alphaTest: mat.alphaTest || 0,
    roughness: mat.shininess != null ? Math.max(0.05, 1 - Math.min(1, mat.shininess / 100)) : 0.6, metalness: 0,
    vertexColors: mat.vertexColors, name: mat.name,
  })
  mat.dispose()
  return m
}

/** Convert a loaded three.js object into editor nodes and add it to the scene. */
export function adopt(ed, root, name) {
  root.name = name
  const meshes = []
  root.traverse(o => {
    if (o.isLight) { o.userData.runtime = true }
    if (o.isMesh) {
      o.material = Array.isArray(o.material) ? o.material.map(toStandard) : toStandard(o.material)
      o.castShadow = o.receiveShadow = true
      if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals()
      meshes.push(o)
    }
  })
  if (!meshes.length) throw Error('No meshes found in file')
  // fit absurd scales (e.g. FBX in centimetres)
  const box = new T.Box3().setFromObject(root), size = box.getSize(new T.Vector3()).length()
  let note = ''
  if (size > 200 || size < 0.02) {
    const k = 4 / size
    root.scale.multiplyScalar(k)
    note = `scaled ×${+k.toPrecision(3)} to fit`
  }
  // single mesh → adopt directly, else group container
  let top
  if (meshes.length === 1 && root.children.length <= 1 && !meshes[0].isSkinnedMesh) {
    const m = meshes[0]
    m.updateWorldMatrix(true, false)
    m.removeFromParent()
    m.matrixWorld.decompose(m.position, m.quaternion, m.scale)
    m.name = m.name || name
    ed.register(m, 'mesh', { mods: [] })
    top = m
  } else {
    ed.register(root, 'empty', { size: 0.5, imported: true })
    for (const m of meshes) { if (!isNode(m)) { m.name = m.name || 'Mesh'; ed.register(m, 'mesh', { mods: [], skinned: m.isSkinnedMesh || undefined }) } }
    top = root
    ed.decorate(root)
  }
  // rest on the ground
  const b = new T.Box3().setFromObject(top)
  if (Number.isFinite(b.min.y) && b.min.y < -0.01 || b.min.y > 5) top.position.y -= b.min.y
  ed.attach(top)
  return { node: top, note, meshes: meshes.length }
}

/** Load model files (supports multi-file glTF/OBJ selections). */
export async function importModelFiles(ed, files) {
  const urls = new Map(files.map(f => [f.name.toLowerCase(), URL.createObjectURL(f)]))
  const manager = new T.LoadingManager()
  manager.setURLModifier(url => {
    const base = decodeURIComponent(url.split(/[\\/]/).pop().split('?')[0]).toLowerCase()
    return urls.get(base) || url
  })
  const results = []
  try {
    for (const f of files) {
      const ext = f.name.split('.').pop().toLowerCase()
      const nm = f.name.replace(/\.[^.]+$/, '')
      const url = urls.get(f.name.toLowerCase())
      let obj
      if (ext === 'glb' || ext === 'gltf') {
        const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
        const g = await new GLTFLoader(manager).loadAsync(url)
        obj = g.scene
      } else if (ext === 'obj') {
        const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js')
        const loader = new OBJLoader(manager)
        const mtl = files.find(x => x.name.toLowerCase().endsWith('.mtl'))
        if (mtl) {
          const { MTLLoader } = await import('three/addons/loaders/MTLLoader.js')
          const mats = new MTLLoader(manager).parse(await mtl.text(), '')
          mats.preload(); loader.setMaterials(mats)
        }
        obj = loader.parse(await f.text())
      } else if (ext === 'fbx') {
        const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js')
        obj = new FBXLoader(manager).parse(await f.arrayBuffer(), '')
      } else if (ext === 'stl') {
        const { STLLoader } = await import('three/addons/loaders/STLLoader.js')
        const g = new STLLoader().parse(await f.arrayBuffer())
        obj = new T.Group(); obj.add(new T.Mesh(g.rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0xcccccc, vertexColors: !!g.attributes.color })))
      } else if (ext === 'ply') {
        const { PLYLoader } = await import('three/addons/loaders/PLYLoader.js')
        const g = new PLYLoader().parse(await f.arrayBuffer())
        if (!g.index && !g.attributes.normal) g.computeVertexNormals()
        obj = new T.Group(); obj.add(new T.Mesh(g, new T.MeshStandardMaterial({ color: 0xcccccc, vertexColors: !!g.attributes.color })))
      } else if (ext === 'dae') {
        const { ColladaLoader } = await import('three/addons/loaders/ColladaLoader.js')
        obj = new ColladaLoader(manager).parse(await f.text(), '').scene
      } else continue
      results.push({ file: f.name, ...adopt(ed, obj, nm) })
    }
  } finally {
    setTimeout(() => urls.forEach(u => URL.revokeObjectURL(u)), 60000)
  }
  return results
}
