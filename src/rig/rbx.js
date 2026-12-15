import * as T from 'three'

/**
 * Minimal Roblox instance tree + serializers for binary (.rbxm) and XML (.rbxmx) model files.
 * Property values are tagged: P.string('x'), P.cframe(matrix4), P.ref(inst) …
 */
export class Inst {
  constructor(cls, props = {}, children = []) {
    this.cls = cls; this.props = props; this.children = []
    for (const c of children.flat(Infinity)) if (c) this.add(c)
  }
  add(c) { c.parent = this; this.children.push(c); return c }
}

export const P = {
  string: v => ['string', String(v ?? '')],
  content: v => ['content', String(v ?? '')],
  bool: v => ['bool', !!v],
  int: v => ['int', v | 0],
  float: v => ['float', +v || 0],
  token: v => ['token', v >>> 0],
  ref: v => ['ref', v || null],
  vector2: (x, y) => ['vector2', [x, y]],
  vector3: v => ['vector3', [...v]],
  cframe: m => ['cframe', m.clone()],
  color3: c => ['color3', toRGB(c)],
  color3uint8: c => ['color3uint8', toRGB(c)],
  numberRange: (a, b = a) => ['numberrange', [a, b]],
  numberSeq: kps => ['numberseq', kps.map(k => Array.isArray(k) ? [k[0], k[1], k[2] || 0] : [k.t, k.v, k.e || 0])],
  colorSeq: kps => ['colorseq', kps.map(([t, c]) => [t, ...toRGB(c)])],
}
function toRGB(c) {
  if (Array.isArray(c)) return c
  const col = new T.Color(c)
  return [col.r, col.g, col.b].map(v => Math.min(1, Math.max(0, v))) // sRGB 0..1
}
const DEFAULTS = {
  string: '', content: '', bool: false, int: 0, float: 0, token: 0, ref: null, vector2: [0, 0], vector3: [0, 0, 0],
  cframe: new T.Matrix4(), color3: [1, 1, 1], color3uint8: [0.64, 0.64, 0.65], numberrange: [0, 0], numberseq: [[0, 0, 0], [1, 0, 0]], colorseq: [[0, 1, 1, 1], [1, 1, 1, 1]],
}

function flatten(roots) {
  const list = []
  const walk = (o, parent) => { o._parent = parent; list.push(o); o.children.forEach(c => walk(c, o)) }
  roots.forEach(r => walk(r, null))
  list.forEach((o, i) => { o._ref = i })
  return list
}

// ------------------------------------------------------------------ XML (.rbxmx)
const esc = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c])
const num = v => (Math.abs(v) < 1e-9 ? 0 : +(+v).toFixed(6))
const refName = o => 'RBX' + o._ref.toString(16).toUpperCase().padStart(8, '0')
const u8c = c => Math.round(Math.min(1, Math.max(0, c)) * 255)

function xmlProp(name, [type, v]) {
  const n = esc(name)
  switch (type) {
    case 'string': return `<string name="${n}">${esc(v)}</string>`
    case 'content': return v ? `<Content name="${n}"><url>${esc(v)}</url></Content>` : `<Content name="${n}"><null></null></Content>`
    case 'bool': return `<bool name="${n}">${v}</bool>`
    case 'int': return `<int name="${n}">${v}</int>`
    case 'float': return `<float name="${n}">${num(v)}</float>`
    case 'token': return `<token name="${n}">${v}</token>`
    case 'ref': return `<Ref name="${n}">${v ? refName(v) : 'null'}</Ref>`
    case 'vector2': return `<Vector2 name="${n}"><X>${num(v[0])}</X><Y>${num(v[1])}</Y></Vector2>`
    case 'vector3': return `<Vector3 name="${n}"><X>${num(v[0])}</X><Y>${num(v[1])}</Y><Z>${num(v[2])}</Z></Vector3>`
    case 'cframe': { const e = v.elements; return `<CoordinateFrame name="${n}"><X>${num(e[12])}</X><Y>${num(e[13])}</Y><Z>${num(e[14])}</Z><R00>${num(e[0])}</R00><R01>${num(e[4])}</R01><R02>${num(e[8])}</R02><R10>${num(e[1])}</R10><R11>${num(e[5])}</R11><R12>${num(e[9])}</R12><R20>${num(e[2])}</R20><R21>${num(e[6])}</R21><R22>${num(e[10])}</R22></CoordinateFrame>` }
    case 'color3': return `<Color3 name="${n}"><R>${num(v[0])}</R><G>${num(v[1])}</G><B>${num(v[2])}</B></Color3>`
    case 'color3uint8': return `<Color3uint8 name="${n}">${((0xff000000 | u8c(v[0]) << 16 | u8c(v[1]) << 8 | u8c(v[2])) >>> 0)}</Color3uint8>`
    case 'numberrange': return `<NumberRange name="${n}">${num(v[0])} ${num(v[1])} </NumberRange>`
    case 'numberseq': return `<NumberSequence name="${n}">${v.map(k => k.map(num).join(' ')).join(' ')} </NumberSequence>`
    case 'colorseq': return `<ColorSequence name="${n}">${v.map(k => k.map(num).join(' ') + ' 0').join(' ')} </ColorSequence>`
  }
  throw Error('Unknown property type ' + type)
}

export function toRbxmx(roots) {
  flatten(roots)
  const item = o => `<Item class="${esc(o.cls)}" referent="${refName(o)}"><Properties>${Object.entries(o.props).map(([k, v]) => xmlProp(k, v)).join('')}</Properties>${o.children.map(item).join('')}</Item>`
  return `<roblox xmlns:xmime="http://www.w3.org/2005/05/xmlmime" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="http://www.roblox.com/roblox.xsd" version="4">
<External>null</External><External>nil</External>
${roots.map(item).join('\n')}
</roblox>`
}

// ------------------------------------------------------------------ binary (.rbxm)
class Buf {
  constructor() { this.parts = []; this.len = 0 }
  bytes(a) { const b = a instanceof Uint8Array ? a : Uint8Array.from(a); this.parts.push(b); this.len += b.length; return this }
  u8(v) { return this.bytes([v & 255]) }
  u32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, true); return this.bytes(b) }
  i32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, v | 0, true); return this.bytes(b) }
  f32(v) { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, v, true); return this.bytes(b) }
  str(s) { const b = new TextEncoder().encode(s); this.u32(b.length); return this.bytes(b) }
  done() { const out = new Uint8Array(this.len); let p = 0; for (const b of this.parts) { out.set(b, p); p += b.length } return out }
}
const fdv = new DataView(new ArrayBuffer(4))
const rbxFloat = f => { fdv.setFloat32(0, f); const b = fdv.getUint32(0); return ((b << 1) | (b >>> 31)) >>> 0 }
const zig = x => ((x << 1) ^ (x >> 31)) >>> 0
function interleave(words) {
  const n = words.length, out = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) { const v = words[i]; out[i] = v >>> 24; out[n + i] = (v >>> 16) & 255; out[2 * n + i] = (v >>> 8) & 255; out[3 * n + i] = v & 255 }
  return out
}
const floatsI = fs => interleave(fs.map(rbxFloat))
function refsI(refs) { let prev = 0; return interleave(refs.map(r => { const d = r - prev; prev = r; return zig(d) })) }
/** LZ4 block containing only literals: valid for every LZ4 decoder, no compression needed. */
function lz4Literal(data) {
  const n = data.length, head = [Math.min(n, 15) << 4]
  if (n >= 15) { let r = n - 15; while (r >= 255) { head.push(255); r -= 255 } head.push(r) }
  const out = new Uint8Array(head.length + n); out.set(head); out.set(data, head.length); return out
}
function chunk(out, tag, data, compress = true) {
  const name = new TextEncoder().encode(tag.padEnd(4, '\0'))
  out.bytes(name)
  if (compress) { const c = lz4Literal(data); out.u32(c.length).u32(data.length).u32(0).bytes(c) }
  else out.u32(0).u32(data.length).u32(0).bytes(data)
}
const BIN_TYPE = { string: 1, content: 1, bool: 2, int: 3, float: 4, color3: 0x0c, vector2: 0x0d, vector3: 0x0e, cframe: 0x10, token: 0x12, ref: 0x13, numberseq: 0x15, colorseq: 0x16, numberrange: 0x17, color3uint8: 0x1a }

function writeValues(b, type, vals) {
  switch (type) {
    case 'string': case 'content': vals.forEach(v => b.str(v)); break
    case 'bool': vals.forEach(v => b.u8(v ? 1 : 0)); break
    case 'int': b.bytes(interleave(vals.map(zig))); break
    case 'float': b.bytes(floatsI(vals)); break
    case 'token': b.bytes(interleave(vals.map(v => v >>> 0))); break
    case 'ref': b.bytes(refsI(vals.map(v => (v ? v._ref : -1)))); break
    case 'vector2': for (let k = 0; k < 2; k++) b.bytes(floatsI(vals.map(v => v[k]))); break
    case 'vector3': case 'color3': for (let k = 0; k < 3; k++) b.bytes(floatsI(vals.map(v => v[k]))); break
    case 'color3uint8': for (let k = 0; k < 3; k++) b.bytes(vals.map(v => u8c(v[k]))); break
    case 'cframe':
      for (const m of vals) { const e = m.elements; b.u8(0); for (const i of [0, 4, 8, 1, 5, 9, 2, 6, 10]) b.f32(e[i]) }
      for (const k of [12, 13, 14]) b.bytes(floatsI(vals.map(m => m.elements[k])))
      break
    case 'numberrange': vals.forEach(([a, c]) => { b.f32(a); b.f32(c) }); break
    case 'numberseq': vals.forEach(kps => { b.u32(kps.length); kps.forEach(k => { b.f32(k[0]); b.f32(k[1]); b.f32(k[2]) }) }); break
    case 'colorseq': vals.forEach(kps => { b.u32(kps.length); kps.forEach(k => { b.f32(k[0]); b.f32(k[1]); b.f32(k[2]); b.f32(k[3]); b.f32(0) }) }); break
    default: throw Error('Unknown property type ' + type)
  }
}

export function toRbxm(roots) {
  const list = flatten(roots)
  const classes = [...new Set(list.map(o => o.cls))].sort()
  const byClass = classes.map(c => list.filter(o => o.cls === c))
  const out = new Buf()
  out.bytes(new TextEncoder().encode('<roblox!')).bytes([0x89, 0xff, 0x0d, 0x0a, 0x1a, 0x0a]).bytes([0, 0])
  out.i32(classes.length).i32(list.length).u32(0).u32(0)
  { const m = new Buf(); m.u32(1).str('ExplicitAutoJoints').str('true'); chunk(out, 'META', m.done()) }
  byClass.forEach((insts, id) => {
    const service = classes[id] === 'Workspace'
    const b = new Buf(); b.u32(id).str(classes[id]).u8(service ? 1 : 0).u32(insts.length).bytes(refsI(insts.map(o => o._ref)))
    if (service) b.bytes(insts.map(() => 1))
    chunk(out, 'INST', b.done())
  })
  byClass.forEach((insts, id) => {
    const props = new Map()
    for (const o of insts) for (const [k, [type]] of Object.entries(o.props)) if (!props.has(k)) props.set(k, type)
    for (const [k, type] of props) {
      const vals = insts.map(o => { const p = o.props[k]; if (p && p[0] !== type) throw Error(`Property ${classes[id]}.${k} has mixed types`); return p ? p[1] : DEFAULTS[type] })
      const b = new Buf(); b.u32(id).str(k).u8(BIN_TYPE[type]); writeValues(b, type, vals)
      chunk(out, 'PROP', b.done())
    }
  })
  { const b = new Buf(); b.u8(0).u32(list.length).bytes(refsI(list.map(o => o._ref))).bytes(refsI(list.map(o => (o._parent ? o._parent._ref : -1)))); chunk(out, 'PRNT', b.done()) }
  chunk(out, 'END', new TextEncoder().encode('</roblox>'), false)
  return out.done()
}

// ------------------------------------------------------------------ helpers for building Roblox parts
/** Rigid CFrame (rotation + position, no scale) from a world matrix. */
export function rigid(m, centerLocal) {
  const p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3()
  m.decompose(p, q, s)
  if (centerLocal) p.copy(centerLocal.clone().applyMatrix4(m))
  return new T.Matrix4().compose(p, q, new T.Vector3(1, 1, 1))
}

export const MATERIAL = { Plastic: 256, SmoothPlastic: 272, Neon: 288, Wood: 512, WoodPlanks: 528, Marble: 784, Slate: 800, Concrete: 816, Granite: 832, Brick: 848, Pebble: 864, Cobblestone: 880, CorrodedMetal: 1040, DiamondPlate: 1056, Foil: 1072, Metal: 1088, Grass: 1280, Sand: 1296, Fabric: 1312, Ice: 1536, Glass: 1568, ForceField: 1584 }

export function part(cls, { name, cframe, size, color = '#a3a2a5', material = 'Plastic', transparency = 0, reflectance = 0, anchored = true, canCollide = true, shape }, children = []) {
  const props = {
    Name: P.string(name), CFrame: P.cframe(cframe), size: P.vector3(size.map(v => Math.max(0.001, v))),
    Color3uint8: P.color3uint8(color), Material: P.token(MATERIAL[material] ?? 256), Transparency: P.float(transparency), Reflectance: P.float(reflectance),
    Anchored: P.bool(anchored), CanCollide: P.bool(canCollide),
    TopSurface: P.token(0), BottomSurface: P.token(0),
  }
  if (cls === 'Part') props.shape = P.token(shape ?? 1)
  return new Inst(cls, props, children)
}
