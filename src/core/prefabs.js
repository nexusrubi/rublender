// Ready-made models built from primitives + Roblox-style materials (one tap in Add ▸ Prefab).
import * as T from 'three'
import { applyMaterial } from './textures.js'

// part: [primitive, params, position, rotationDeg, scale, color, material, name]
const P = (prim, params, pos, rot = [0, 0, 0], scale = [1, 1, 1], color = '#a3a2a5', mat = 'Plastic', name) => ({ prim, params, pos, rot, scale, color, mat, name })

export const PREFABS = {
  Tree: { icon: 'tree', parts: [
    P('Cylinder', { radius: 0.25, depth: 2, vertices: 10 }, [0, 1, 0], 0, 1, '#7c5a3a', 'Wood', 'Trunk'),
    P('Ico Sphere', { radius: 1.3, detail: 1 }, [0, 2.7, 0], 0, [1, 0.9, 1], '#3f8f3a', 'Grass', 'Leaves'),
    P('Ico Sphere', { radius: 0.9, detail: 1 }, [0.6, 3.3, 0.2], 0, 1, '#4ba446', 'Grass', 'Leaves'),
  ] },
  'Pine Tree': { icon: 'tree', parts: [
    P('Cylinder', { radius: 0.2, depth: 1.2, vertices: 8 }, [0, 0.6, 0], 0, 1, '#6b4a2e', 'Wood', 'Trunk'),
    P('Cone', { radius: 1.3, depth: 1.6, vertices: 8 }, [0, 1.8, 0], 0, 1, '#2f6e3a', 'Grass', 'Leaves'),
    P('Cone', { radius: 1, depth: 1.4, vertices: 8 }, [0, 2.6, 0], 0, 1, '#357a40', 'Grass', 'Leaves'),
    P('Cone', { radius: 0.7, depth: 1.2, vertices: 8 }, [0, 3.3, 0], 0, 1, '#3c8746', 'Grass', 'Leaves'),
  ] },
  Rock: { icon: 'sphere', parts: [
    P('Ico Sphere', { radius: 0.8, detail: 0 }, [0, 0.45, 0], [10, 30, 5], [1.3, 0.7, 1], '#8a8a8a', 'Slate', 'Rock'),
    P('Ico Sphere', { radius: 0.45, detail: 0 }, [0.9, 0.25, 0.3], [0, 70, 20], [1, 0.7, 1], '#7b7b7b', 'Slate', 'Pebble'),
  ] },
  House: { icon: 'box3', parts: [
    P('Cube', { size: 1 }, [0, 1.25, 0], 0, [4, 2.5, 3.5], '#d8c39a', 'Brick', 'Walls'),
    P('Pyramid', { radius: 1, depth: 1 }, [0, 3.2, 0], 0, [3.3, 1.5, 2.9], '#8c2f2f', 'WoodPlanks', 'Roof'),
    P('Cube', { size: 1 }, [0, 0.8, 1.76], 0, [0.9, 1.6, 0.05], '#5a3b22', 'Wood', 'Door'),
    P('Cube', { size: 1 }, [-1.2, 1.5, 1.76], 0, [0.8, 0.7, 0.05], '#9fd3ff', 'Glass', 'Window'),
    P('Cube', { size: 1 }, [1.2, 1.5, 1.76], 0, [0.8, 0.7, 0.05], '#9fd3ff', 'Glass', 'Window'),
  ] },
  Crate: { icon: 'cube', parts: [P('Cube', { size: 1 }, [0, 0.5, 0], 0, 1, '#a8793f', 'WoodPlanks', 'Crate')] },
  Chest: { icon: 'cube', parts: [
    P('Cube', { size: 1 }, [0, 0.35, 0], 0, [1.2, 0.7, 0.8], '#7a4d22', 'WoodPlanks', 'Base'),
    P('Cylinder', { radius: 0.4, depth: 1.2, vertices: 16 }, [0, 0.7, 0], [0, 0, 90], [1, 1, 1], '#86562a', 'WoodPlanks', 'Lid'),
    P('Cube', { size: 1 }, [0, 0.62, 0.41], 0, [0.18, 0.22, 0.05], '#f5c542', 'Metal', 'Lock'),
  ] },
  Coin: { icon: 'cylinder', parts: [P('Cylinder', { radius: 0.5, depth: 0.1, vertices: 32 }, [0, 0.8, 0], [90, 0, 0], 1, '#ffcc33', 'Metal', 'Coin')] },
  Sword: { icon: 'object', parts: [
    P('Cube', { size: 1 }, [0, 1.6, 0], 0, [0.16, 1.9, 0.05], '#d9dde3', 'Metal', 'Blade'),
    P('Cube', { size: 1 }, [0, 0.62, 0], 0, [0.7, 0.1, 0.14], '#5b4a2f', 'Metal', 'Guard'),
    P('Cylinder', { radius: 0.06, depth: 0.5, vertices: 12 }, [0, 0.32, 0], 0, 1, '#3b2a1a', 'Fabric', 'Handle'),
    P('UV Sphere', { radius: 0.09, segments: 12, rings: 8 }, [0, 0.05, 0], 0, 1, '#f5c542', 'Metal', 'Pommel'),
  ] },
  'Street Lamp': { icon: 'bulb', light: { pos: [0, 3.1, 0], color: '#ffd28a' }, parts: [
    P('Cylinder', { radius: 0.08, depth: 3, vertices: 12 }, [0, 1.5, 0], 0, 1, '#2d2f33', 'Metal', 'Pole'),
    P('Cylinder', { radius: 0.3, depth: 0.1, vertices: 16 }, [0, 0.05, 0], 0, 1, '#2d2f33', 'Metal', 'Base'),
    P('UV Sphere', { radius: 0.25, segments: 16, rings: 12 }, [0, 3.15, 0], 0, 1, '#fff1c9', 'Neon', 'Bulb'),
  ] },
  Campfire: { icon: 'fire', vfx: [{ preset: 'Fire', pos: [0, 0.15, 0] }, { preset: 'Smoke', pos: [0, 0.9, 0] }], parts: [
    ...[0, 60, 120].map(a => P('Cylinder', { radius: 0.1, depth: 1.2, vertices: 8 }, [0, 0.1, 0], [90, a, 0], 1, '#5c3b22', 'Wood', 'Log')),
    ...Array.from({ length: 8 }, (_, i) => P('Ico Sphere', { radius: 0.16, detail: 0 }, [Math.cos(i * Math.PI / 4) * 0.75, 0.08, Math.sin(i * Math.PI / 4) * 0.75], 0, 1, '#777', 'Slate', 'Stone')),
  ] },
  Torch: { icon: 'fire', vfx: [{ preset: 'Fire', pos: [0, 1.45, 0], params: { size: [0.45, 0.08], rate: 40, area: 0.08 } }], parts: [
    P('Cylinder', { radius: 0.07, depth: 1.3, vertices: 10 }, [0, 0.65, 0], 0, 1, '#6b4a2e', 'Wood', 'Stick'),
    P('Cylinder', { radius: 0.13, depth: 0.2, vertices: 10 }, [0, 1.35, 0], 0, 1, '#2d2f33', 'Metal', 'Holder'),
  ] },
  Fence: { icon: 'grid', parts: [
    ...[-1.5, -0.5, 0.5, 1.5].map(x => P('Cube', { size: 1 }, [x, 0.6, 0], 0, [0.18, 1.2, 0.18], '#b98b55', 'Wood', 'Post')),
    P('Cube', { size: 1 }, [0, 0.85, 0], 0, [3.4, 0.14, 0.08], '#c79a62', 'WoodPlanks', 'Rail'),
    P('Cube', { size: 1 }, [0, 0.4, 0], 0, [3.4, 0.14, 0.08], '#c79a62', 'WoodPlanks', 'Rail'),
  ] },
  Table: { icon: 'box3', parts: [
    P('Cube', { size: 1 }, [0, 0.95, 0], 0, [2, 0.1, 1.2], '#a0703f', 'WoodPlanks', 'Top'),
    ...[[-0.9, -0.5], [0.9, -0.5], [-0.9, 0.5], [0.9, 0.5]].map(([x, z]) => P('Cube', { size: 1 }, [x, 0.45, z], 0, [0.1, 0.9, 0.1], '#7b5330', 'Wood', 'Leg')),
  ] },
  Chair: { icon: 'box3', parts: [
    P('Cube', { size: 1 }, [0, 0.5, 0], 0, [0.8, 0.08, 0.8], '#a0703f', 'WoodPlanks', 'Seat'),
    P('Cube', { size: 1 }, [0, 0.95, -0.36], 0, [0.8, 0.9, 0.08], '#a0703f', 'WoodPlanks', 'Back'),
    ...[[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]].map(([x, z]) => P('Cube', { size: 1 }, [x, 0.25, z], 0, [0.07, 0.5, 0.07], '#7b5330', 'Wood', 'Leg')),
  ] },
  'Spawn Pad': { icon: 'target', vfx: [{ preset: 'Heal', pos: [0, 0.2, 0], params: { area: 1.6 } }], parts: [
    P('Cylinder', { radius: 2, depth: 0.2, vertices: 40 }, [0, 0.1, 0], 0, 1, '#636363', 'DiamondPlate', 'Pad'),
    P('Torus', { major: 1.8, minor: 0.06, segments: 48, ring: 8 }, [0, 0.21, 0], 0, 1, '#00c3ff', 'Neon', 'Ring'),
  ] },
  Obby: { icon: 'grid', parts: [
    P('Cube', { size: 1 }, [0, 0.25, 0], 0, [3, 0.5, 3], '#4b9c3d', 'Grass', 'Start'),
    ...[[3.5, 0.8], [6.5, 1.5], [9.5, 2.2]].map(([x, y]) => P('Cube', { size: 1 }, [x, y, 0], 0, [1.6, 0.4, 1.6], '#2f8cff', 'SmoothPlastic', 'Jump')),
    P('Cube', { size: 1 }, [12.5, 2.6, 0], 0, [1.6, 0.4, 3], '#ff3b3b', 'Neon', 'Kill Brick'),
    P('Cube', { size: 1 }, [15.5, 3, 0], 0, [3, 0.5, 3], '#f5c542', 'Marble', 'Finish'),
  ] },
  Car: { icon: 'box3', parts: [
    P('Rounded Cube', { size: 1, radius: 0.15 }, [0, 0.75, 0], 0, [2, 0.6, 4], '#d6322f', 'SmoothPlastic', 'Body'),
    P('Rounded Cube', { size: 1, radius: 0.15 }, [0, 1.3, -0.2], 0, [1.7, 0.6, 2], '#9fd3ff', 'Glass', 'Cabin'),
    ...[[-1, -1.3], [1, -1.3], [-1, 1.3], [1, 1.3]].map(([x, z]) => P('Cylinder', { radius: 0.4, depth: 0.3, vertices: 20 }, [x, 0.4, z], [0, 0, 90], 1, '#1e1e1e', 'Fabric', 'Wheel')),
  ] },
}
export const PREFAB_NAMES = Object.keys(PREFABS)

/** Build a prefab under a new Empty at `position`. Returns the group node. */
export function buildPrefab(ed, name, { position } = {}) {
  const def = PREFABS[name]
  if (!def) throw Error('Unknown prefab ' + name + '. Options: ' + PREFAB_NAMES.join(', '))
  const root = ed.addEmpty({ name, position: position || ed.cursor?.toArray() || [0, 0, 0] })
  rb(root).size = 0.5
  for (const p of def.parts) {
    const m = ed.addPrimitive(p.prim, { params: p.params, color: p.color, position: p.pos, name: p.name, parent: root })
    const r = Array.isArray(p.rot) ? p.rot : [p.rot, p.rot, p.rot]
    m.rotation.set(...r.map(T.MathUtils.degToRad))
    m.scale.set(...(Array.isArray(p.scale) ? p.scale : [p.scale, p.scale, p.scale]))
    m.material.color.set(p.color)
    applyMaterial(m, m.material, p.mat, { keepColor: true })
  }
  for (const v of def.vfx || []) ed.addVfx(v.preset, { position: v.pos, params: v.params, parent: root })
  if (def.light) {
    const l = ed.addLight('point', { position: def.light.pos, parent: root, name: 'Lamp Light' })
    Object.assign(rb(l).light, { color: def.light.color, intensity: 25, shadow: false }); ed.decorate(l)
  }
  ed.decorate(root)
  return root
}
const rb = o => o.userData.rb
