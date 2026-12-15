import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

/** Primitive catalogue: label, icon, default params, builder. Sizes follow Blender defaults (2 m cube). */
export const PRIMS = {
  Cube: { icon: 'cube', params: { size: 2 }, build: p => new T.BoxGeometry(p.size, p.size, p.size) },
  'Rounded Cube': { icon: 'cube', params: { size: 2, radius: 0.25 }, build: p => new RoundedBoxGeometry(p.size, p.size, p.size, 4, Math.min(p.radius, p.size / 2)) },
  'UV Sphere': { icon: 'sphere', params: { radius: 1, segments: 32, rings: 16 }, build: p => new T.SphereGeometry(p.radius, p.segments, p.rings) },
  'Ico Sphere': { icon: 'sphere', params: { radius: 1, detail: 2 }, build: p => new T.IcosahedronGeometry(p.radius, p.detail) },
  Cylinder: { icon: 'cylinder', params: { radius: 1, depth: 2, vertices: 32 }, build: p => new T.CylinderGeometry(p.radius, p.radius, p.depth, p.vertices) },
  Cone: { icon: 'cone', params: { radius: 1, depth: 2, vertices: 32 }, build: p => new T.ConeGeometry(p.radius, p.depth, p.vertices) },
  Torus: { icon: 'torus', params: { major: 1, minor: 0.25, segments: 48, ring: 16 }, build: p => new T.TorusGeometry(p.major, p.minor, p.ring, p.segments).rotateX(-Math.PI / 2) },
  Plane: { icon: 'plane', params: { size: 2 }, build: p => new T.PlaneGeometry(p.size, p.size).rotateX(-Math.PI / 2) },
  Circle: { icon: 'plane', params: { radius: 1, vertices: 32 }, build: p => new T.CircleGeometry(p.radius, p.vertices).rotateX(-Math.PI / 2) },
  Capsule: { icon: 'cylinder', params: { radius: 0.5, length: 1, segments: 16 }, build: p => new T.CapsuleGeometry(p.radius, p.length, 6, p.segments) },
  Pyramid: { icon: 'cone', params: { radius: 1.2, depth: 1.6 }, build: p => new T.ConeGeometry(p.radius, p.depth, 4).rotateY(Math.PI / 4) },
  Wedge: { icon: 'cube', params: { size: 2 }, build: p => wedge(p.size) },
  Grid: { icon: 'grid', params: { size: 2, divisions: 10 }, build: p => new T.PlaneGeometry(p.size, p.size, p.divisions, p.divisions).rotateX(-Math.PI / 2) },
}
// Aliases used by older projects / AI tools
export const PRIM_ALIASES = {
  Sphere: 'UV Sphere', 'Rounded box': 'Rounded Cube', 'Low-poly sphere': 'Ico Sphere', Triangle: 'Triangle', Box: 'Cube',
}

function wedge(s) {
  const h = s / 2
  const v = [
    -h, -h, -h, h, -h, -h, h, -h, h, -h, -h, h, // bottom 0-3
    -h, h, h, h, h, h, // top back edge 4,5 (at +z)
  ]
  const idx = [0, 1, 2, 0, 2, 3, // bottom
    3, 2, 5, 3, 5, 4, // back (+z)
    0, 4, 5, 0, 5, 1, // slope
    0, 3, 4, // left
    1, 5, 2] // right
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3))
  g.setIndex(idx)
  const ng = g.toNonIndexed(); ng.computeVertexNormals()
  return ng
}

export function buildPrimitive(type, params = {}) {
  type = PRIM_ALIASES[type] || type
  if (type === 'Triangle') {
    const g = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 0, 1.7, 0], 3))
    g.computeVertexNormals(); return g
  }
  const def = PRIMS[type] || PRIMS.Cube
  const p = { ...def.params, ...params }
  const g = def.build(p)
  g.computeBoundingSphere()
  return g
}

export function primLift(type, params = {}) {
  // how far to raise a new primitive so it rests on the ground
  type = PRIM_ALIASES[type] || type
  const g = buildPrimitive(type, params)
  g.computeBoundingBox()
  const y = -g.boundingBox.min.y
  g.dispose()
  return y
}
