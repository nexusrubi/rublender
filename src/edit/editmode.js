import * as T from 'three'
import { weld, fromArrays, subdivide } from '../core/meshops.js'
import { rb } from '../core/editor.js'

const COL_V = new T.Color(0x111111), COL_VS = new T.Color(0xff9a1f)

/** Vertex / face editing of a single mesh ("Edit Mode"). */
export class EditMode {
  constructor(editor, viewport) {
    this.ed = editor; this.vp = viewport
    this.active = false
    this.selectMode = 'vert'
    this.selV = new Set(); this.selF = new Set()
    this.proxy = new T.Object3D()
    editor.scene.add(this.proxy)
    this.group = new T.Group(); this.group.userData.overlay = true
    viewport.overlay.add(this.group)
    editor.on('restore', () => this.onRestore())
  }
  get geo() { return this.mesh?.geometry }

  enter(mesh) {
    if (!mesh?.isMesh || mesh.isSkinnedMesh) return false
    this.mesh = mesh
    this.meshId = rb(mesh).id
    const base = weld(this.ed.baseGeometry(mesh))
    const prim = rb(mesh).prim?.type
    if (prim && !['UV Sphere', 'Ico Sphere', 'Torus', 'Capsule', 'Rounded Cube'].includes(prim)) for (const m of [mesh.material].flat()) { m.flatShading = true; m.needsUpdate = true }
    this.ed.setBaseGeometry(mesh, base)
    rb(mesh).prim = null
    mesh.geometry = base // show cage without modifiers
    this.active = true
    this.selV.clear(); this.selF.clear()
    this.mat0 = { po: mesh.material.polygonOffset, f: mesh.material.polygonOffsetFactor, u: mesh.material.polygonOffsetUnits }
    Object.assign(mesh.material, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
    this.rebuild()
    return true
  }
  exit() {
    if (!this.active) return
    this.active = false
    const m = this.mesh
    if (m && this.mat0) Object.assign(m.material, { polygonOffset: this.mat0.po, polygonOffsetFactor: this.mat0.f, polygonOffsetUnits: this.mat0.u })
    this.clearOverlay()
    if (m) { m.geometry = m.__base; this.ed.rebuildMesh(m) }
    this.mesh = null
  }
  onRestore() {
    if (!this.active) return
    const m = this.ed.byId(this.meshId)
    if (!m) { this.active = false; this.clearOverlay(); this.mesh = null; this.ed.emit('request-mode', 'object'); return }
    this.mesh = m
    if (m.__base) m.geometry = m.__base
    Object.assign(m.material, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
    const n = m.geometry.getAttribute('position').count, nf = m.geometry.index.count / 3
    this.selV = new Set([...this.selV].filter(i => i < n)); this.selF = new Set([...this.selF].filter(i => i < nf))
    this.rebuild()
  }

  // ---------- topology helpers ----------
  analyze() {
    const g = this.geo, idx = g.index.array, pos = g.getAttribute('position')
    const nf = idx.length / 3
    const edgeMap = new Map(), key = (a, b) => a < b ? a + ',' + b : b + ',' + a
    for (let f = 0; f < nf; f++) for (let k = 0; k < 3; k++) {
      const kk = key(idx[f * 3 + k], idx[f * 3 + (k + 1) % 3])
      const e = edgeMap.get(kk); e ? e.push(f) : edgeMap.set(kk, [f])
    }
    const normals = [], A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3()
    for (let f = 0; f < nf; f++) {
      A.fromBufferAttribute(pos, idx[f * 3]); B.fromBufferAttribute(pos, idx[f * 3 + 1]); C.fromBufferAttribute(pos, idx[f * 3 + 2])
      normals.push(new T.Triangle(A, B, C).getNormal(new T.Vector3()))
    }
    // quad partner across the longest edge when coplanar
    const partner = new Int32Array(nf).fill(-1), diag = new Array(nf)
    for (let f = 0; f < nf; f++) {
      let best = -1, bk = null
      for (let k = 0; k < 3; k++) {
        const a = idx[f * 3 + k], b = idx[f * 3 + (k + 1) % 3]
        A.fromBufferAttribute(pos, a); B.fromBufferAttribute(pos, b)
        const l = A.distanceToSquared(B)
        if (l > best) { best = l; bk = key(a, b) }
      }
      diag[f] = bk
      const other = edgeMap.get(bk)?.find(x => x !== f)
      if (other != null && normals[f].dot(normals[other]) > 0.999) partner[f] = other
    }
    for (let f = 0; f < nf; f++) if (partner[f] >= 0 && partner[partner[f]] !== f) partner[f] = -1
    this.topo = { edgeMap, normals, partner, diag, key }
  }
  faceGroup(f) { const p = this.topo.partner[f]; return p >= 0 ? [f, p] : [f] }

  // ---------- overlay ----------
  clearOverlay() { for (const c of [...this.group.children]) { this.group.remove(c); c.geometry?.dispose() } }
  rebuild() {
    this.clearOverlay()
    const g = this.geo
    if (!g.index) { g.setIndex([...Array(g.getAttribute('position').count).keys()]) }
    this.analyze()
    const pos = g.getAttribute('position')
    const xray = this.ed.settings.xray
    // edges (hide quad diagonals)
    const lines = []
    for (const [k, faces] of this.topo.edgeMap) {
      if (faces.length === 2 && this.topo.partner[faces[0]] === faces[1] && this.topo.diag[faces[0]] === k) continue
      const [a, b] = k.split(',').map(Number); lines.push(a, b)
    }
    const eg = new T.BufferGeometry(); eg.setAttribute('position', pos); eg.setIndex(lines)
    this.edges = new T.LineSegments(eg, new T.LineBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.9, depthTest: !xray }))
    // vertices
    const vg = new T.BufferGeometry(); vg.setAttribute('position', pos)
    vg.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(pos.count * 3), 3))
    this.points = new T.Points(vg, new T.PointsMaterial({ size: matchMedia('(pointer: coarse)').matches ? 8 : 6, sizeAttenuation: false, vertexColors: true, depthTest: !xray }))
    this.points.visible = this.selectMode === 'vert'
    // selected faces
    const fg = new T.BufferGeometry(); fg.setAttribute('position', pos)
    this.faces = new T.Mesh(fg, new T.MeshBasicMaterial({ color: 0xff9a1f, transparent: true, opacity: 0.35, side: T.DoubleSide, depthTest: !xray, polygonOffset: true, polygonOffsetFactor: -1 }))
    for (const o of [this.edges, this.points, this.faces]) { o.matrixAutoUpdate = false; o.renderOrder = 5; this.group.add(o) }
    this.refreshSel()
    this.tick()
  }
  tick() {
    if (!this.mesh) return
    this.mesh.updateWorldMatrix(true, false)
    // nudge the cage slightly toward the camera so edges/points win the depth test on every GPU
    const cam = this.vp.camera, mp = new T.Vector3().setFromMatrixPosition(this.mesh.matrixWorld)
    const toCam = cam.position.clone().sub(mp)
    const eps = cam.isOrthographicCamera ? 0.01 : Math.max(0.002, toCam.length() * 0.01)
    const off = cam.isOrthographicCamera ? new T.Vector3(0, 0, 1).applyQuaternion(cam.quaternion).multiplyScalar(eps) : toCam.normalize().multiplyScalar(eps)
    const M = new T.Matrix4().makeTranslation(off.x, off.y, off.z).multiply(this.mesh.matrixWorld)
    for (const o of this.group.children) { o.matrix.copy(M); o.matrixWorldNeedsUpdate = true }
  }
  refreshSel() {
    if (!this.points) return
    const g = this.geo, idx = g.index.array
    // in face mode, vertex selection derives from faces
    if (this.selectMode === 'face') { this.selV.clear(); for (const f of this.selF) for (let k = 0; k < 3; k++) this.selV.add(idx[f * 3 + k]) }
    else { this.selF.clear(); for (let f = 0; f < idx.length / 3; f++) if (this.selV.has(idx[f * 3]) && this.selV.has(idx[f * 3 + 1]) && this.selV.has(idx[f * 3 + 2])) this.selF.add(f) }
    const col = this.points.geometry.getAttribute('color')
    for (let i = 0; i < col.count; i++) { const c = this.selV.has(i) ? COL_VS : COL_V; col.setXYZ(i, c.r, c.g, c.b) }
    col.needsUpdate = true
    const fi = []; for (const f of this.selF) fi.push(idx[f * 3], idx[f * 3 + 1], idx[f * 3 + 2])
    this.faces.geometry.setIndex(fi)
    this.points.visible = this.selectMode === 'vert'
    this.vp.dirty = true
    this.vp.attachGizmo()
    this.ed.emit('editsel')
  }
  setSelectMode(m) {
    if (m === this.selectMode) return
    this.selectMode = m
    if (m === 'face') { /* keep faces fully covered */ const idx = this.geo.index.array; this.selF.clear(); for (let f = 0; f < idx.length / 3; f++) if (this.selV.has(idx[f * 3]) && this.selV.has(idx[f * 3 + 1]) && this.selV.has(idx[f * 3 + 2])) this.selF.add(f) }
    this.refreshSel()
  }

  // ---------- picking ----------
  tap(x, y, additive) {
    const vp = this.vp, g = this.geo, pos = g.getAttribute('position')
    if (this.selectMode === 'vert') {
      const r = vp.renderer.domElement.getBoundingClientRect()
      const cam = vp.camera, mw = this.mesh.matrixWorld, v = new T.Vector3(), w = new T.Vector3()
      const hit = vp.raycast(x, y, [this.mesh])[0]
      const camPos = cam.getWorldPosition(new T.Vector3())
      let best = -1, bd = (matchMedia('(pointer: coarse)').matches ? 30 : 16) ** 2
      for (let i = 0; i < pos.count; i++) {
        w.fromBufferAttribute(pos, i).applyMatrix4(mw)
        v.copy(w).project(cam)
        if (v.z > 1) continue
        const sx = (v.x + 1) / 2 * r.width + r.left, sy = (1 - v.y) / 2 * r.height + r.top
        const d = (sx - x) ** 2 + (sy - y) ** 2
        if (d >= bd) continue
        if (!this.ed.settings.xray && !this.visible(w, camPos)) continue
        bd = d; best = i
      }
      if (best < 0 && hit && !additive) {
        // tap on a face in vertex mode: pick its closest vertex
        const f = hit.faceIndex, idx = g.index.array
        let md = Infinity
        for (let k = 0; k < 3; k++) { const vi = idx[f * 3 + k]; w.fromBufferAttribute(pos, vi).applyMatrix4(mw); const d = w.distanceToSquared(hit.point); if (d < md) { md = d; best = vi } }
      }
      if (best < 0) { if (!additive) this.selV.clear() }
      else if (additive) this.selV.has(best) ? this.selV.delete(best) : this.selV.add(best)
      else { this.selV.clear(); this.selV.add(best) }
    } else {
      const hit = vp.raycast(x, y, [this.mesh])[0]
      if (!hit) { if (!additive) this.selF.clear() }
      else {
        const grp = this.faceGroup(hit.faceIndex)
        if (additive && grp.every(f => this.selF.has(f))) grp.forEach(f => this.selF.delete(f))
        else { if (!additive) this.selF.clear(); grp.forEach(f => this.selF.add(f)) }
      }
    }
    this.refreshSel()
  }
  visible(w, camPos) {
    const dir = w.clone().sub(camPos), dist = dir.length()
    this.vp.raycaster.set(camPos, dir.normalize())
    const h = this.vp.raycaster.intersectObject(this.mesh, false)[0]
    return !h || h.distance > dist - Math.max(0.002, dist * 0.002)
  }
  selectAll(on = true) {
    if (!this.active) return
    const n = this.geo.getAttribute('position').count, nf = this.geo.index.count / 3
    if (this.selectMode === 'vert') { this.selV = on ? new Set([...Array(n).keys()]) : new Set() }
    else this.selF = on ? new Set([...Array(nf).keys()]) : new Set()
    this.refreshSel()
  }
  invert() {
    if (this.selectMode === 'vert') { const n = this.geo.getAttribute('position').count; this.selV = new Set([...Array(n).keys()].filter(i => !this.selV.has(i))) }
    else { const nf = this.geo.index.count / 3; this.selF = new Set([...Array(nf).keys()].filter(i => !this.selF.has(i))) }
    this.refreshSel()
  }
  selectLinked() {
    const idx = this.geo.index.array, nf = idx.length / 3
    const vs = new Set(this.selV)
    let grew = true
    while (grew) { grew = false; for (let f = 0; f < nf; f++) { const a = idx[f * 3], b = idx[f * 3 + 1], c = idx[f * 3 + 2]; if (vs.has(a) || vs.has(b) || vs.has(c)) for (const v of [a, b, c]) if (!vs.has(v)) { vs.add(v); grew = true } } }
    this.selV = vs
    if (this.selectMode === 'face') { this.selF.clear(); for (let f = 0; f < nf; f++) if (vs.has(idx[f * 3])) this.selF.add(f) }
    this.refreshSel()
  }

  // ---------- transform ----------
  gizmoProxy() {
    if (!this.active || !this.selV.size) return null
    const pos = this.geo.getAttribute('position'), c = new T.Vector3(), v = new T.Vector3()
    for (const i of this.selV) c.add(v.fromBufferAttribute(pos, i))
    c.divideScalar(this.selV.size).applyMatrix4(this.mesh.matrixWorld)
    this.proxy.position.copy(c)
    if (this.vp.space === 'local') this.mesh.getWorldQuaternion(this.proxy.quaternion); else this.proxy.quaternion.identity()
    this.proxy.scale.set(1, 1, 1)
    this.proxy.updateMatrixWorld()
    return this.proxy
  }
  /** Replace geometry with a private copy so undo snapshots stay intact. */
  fork() {
    const g = this.geo.clone()
    this.ed.setBaseGeometry(this.mesh, g)
    this.mesh.geometry = g
    return g
  }
  beginDrag() {
    const g = this.fork()
    this.rebuild()
    this.dragStart = { proxy: this.proxy.matrixWorld.clone(), pos: Float32Array.from(g.getAttribute('position').array) }
  }
  drag() {
    if (!this.dragStart) return
    this.proxy.updateMatrixWorld()
    const mw = this.mesh.matrixWorld, inv = mw.clone().invert()
    const M = inv.multiply(this.proxy.matrixWorld.clone().multiply(this.dragStart.proxy.clone().invert())).multiply(mw)
    const pos = this.geo.getAttribute('position'), s = this.dragStart.pos, v = new T.Vector3()
    for (const i of this.selV) { v.set(s[i * 3], s[i * 3 + 1], s[i * 3 + 2]).applyMatrix4(M); pos.setXYZ(i, v.x, v.y, v.z) }
    pos.needsUpdate = true
    this.geo.computeVertexNormals(); this.geo.computeBoundingSphere(); this.geo.computeBoundingBox()
  }
  endDrag() {
    this.dragStart = null
    this.analyze()
    this.rebuild()
    this.ed.commit('Move vertices')
    this.ed.emit('change')
  }

  // ---------- operators ----------
  replace(pos, idx, newSelV) {
    const g = fromArrays(pos, idx); g.computeVertexNormals()
    this.ed.setBaseGeometry(this.mesh, g)
    this.mesh.geometry = g
    if (newSelV) { this.selV = new Set(newSelV); if (this.selectMode === 'face') { this.selF.clear(); for (let f = 0; f < idx.length / 3; f++) if (this.selV.has(idx[f * 3]) && this.selV.has(idx[f * 3 + 1]) && this.selV.has(idx[f * 3 + 2])) this.selF.add(f) } }
    this.rebuild()
  }
  data() { return { pos: Array.from(this.geo.getAttribute('position').array), idx: Array.from(this.geo.index.array) } }
  compact(pos, idx) {
    const used = new Map(), np = [], ni = []
    for (const i of idx) { if (!used.has(i)) { used.set(i, np.length / 3); np.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]) } ni.push(used.get(i)) }
    return { pos: np, idx: ni, map: used }
  }
  selectedFaces() { return [...this.selF] }

  extrude(dist = 0.5) {
    const faces = this.selectedFaces()
    if (!faces.length) return 'Select faces to extrude'
    const { pos, idx } = this.data()
    const inF = new Set(faces)
    const count = new Map(), key = (a, b) => a < b ? a + ',' + b : b + ',' + a
    for (const f of faces) for (let k = 0; k < 3; k++) { const kk = key(idx[f * 3 + k], idx[f * 3 + (k + 1) % 3]); count.set(kk, (count.get(kk) || 0) + 1) }
    const nmap = new Map()
    const avg = new T.Vector3()
    for (const f of faces) avg.add(this.topo.normals[f])
    avg.normalize()
    const dup = v => { if (!nmap.has(v)) { nmap.set(v, pos.length / 3); pos.push(pos[v * 3] + avg.x * dist, pos[v * 3 + 1] + avg.y * dist, pos[v * 3 + 2] + avg.z * dist) } return nmap.get(v) }
    const sides = []
    for (const f of faces) for (let k = 0; k < 3; k++) {
      const a = idx[f * 3 + k], b = idx[f * 3 + (k + 1) % 3]
      if (count.get(key(a, b)) === 1) sides.push([a, b])
    }
    for (const f of faces) for (let k = 0; k < 3; k++) idx[f * 3 + k] = dup(idx[f * 3 + k])
    for (const [a, b] of sides) { const a2 = nmap.get(a), b2 = nmap.get(b); idx.push(a, b, b2, a, b2, a2) }
    // internal original faces of a closed region are removed (they become the cap)
    this.replace(pos, idx, [...nmap.values()])
    this.selF = new Set(faces); this.refreshSel()
    this.ed.commit('Extrude'); this.ed.emit('change')
    if (this.vp.tool !== 'move') this.vp.setTool('move')
    return null
  }
  remove() {
    const { pos, idx } = this.data()
    let keep = []
    if (this.selectMode === 'face') { for (let f = 0; f < idx.length / 3; f++) if (!this.selF.has(f)) keep.push(idx[f * 3], idx[f * 3 + 1], idx[f * 3 + 2]) }
    else for (let f = 0; f < idx.length / 3; f++) { const t = idx.slice(f * 3, f * 3 + 3); if (!t.some(v => this.selV.has(v))) keep.push(...t) }
    if (!keep.length) return 'Cannot delete every face'
    const c = this.compact(pos, keep)
    this.selV.clear(); this.selF.clear()
    this.replace(c.pos, c.idx, [])
    this.ed.commit('Delete'); this.ed.emit('change')
    return null
  }
  merge() {
    if (this.selV.size < 2) return 'Select 2 or more vertices'
    const { pos, idx } = this.data()
    const sel = [...this.selV], t = sel[0], c = [0, 0, 0]
    for (const v of sel) for (let k = 0; k < 3; k++) c[k] += pos[v * 3 + k] / sel.length
    pos.splice(t * 3, 3, ...c)
    const ni = idx.map(v => this.selV.has(v) ? t : v), keep = []
    for (let f = 0; f < ni.length; f += 3) { const [a, b, d] = ni.slice(f, f + 3); if (a !== b && b !== d && a !== d) keep.push(a, b, d) }
    const r = this.compact(pos, keep)
    this.replace(r.pos, r.idx, r.map.has(t) ? [r.map.get(t)] : [])
    this.ed.commit('Merge'); this.ed.emit('change')
    return null
  }
  fill() {
    const sel = [...this.selV]
    if (sel.length < 3 || sel.length > 12) return 'Select 3–12 vertices'
    const { pos, idx } = this.data()
    const P = sel.map(v => new T.Vector3(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]))
    const c = P.reduce((a, b) => a.add(b), new T.Vector3()).divideScalar(P.length)
    // best-fit normal (Newell) then angular sort
    let n = new T.Vector3()
    for (let i = 0; i < P.length; i++) { const a = P[i].clone().sub(c), b = P[(i + 1) % P.length].clone().sub(c); n.add(a.cross(b)) }
    if (n.lengthSq() < 1e-10) n.set(0, 1, 0)
    n.normalize()
    const u = new T.Vector3().crossVectors(n, Math.abs(n.y) < 0.9 ? new T.Vector3(0, 1, 0) : new T.Vector3(1, 0, 0)).normalize(), w = new T.Vector3().crossVectors(n, u)
    const order = sel.map((v, i) => ({ v, a: Math.atan2(P[i].clone().sub(c).dot(w), P[i].clone().sub(c).dot(u)) })).sort((a, b) => a.a - b.a).map(o => o.v)
    // face outward from mesh centre
    this.geo.computeBoundingBox(); const mc = this.geo.boundingBox.getCenter(new T.Vector3())
    const flip = n.dot(c.clone().sub(mc)) < 0
    for (let i = 1; i < order.length - 1; i++) flip ? idx.push(order[0], order[i + 1], order[i]) : idx.push(order[0], order[i], order[i + 1])
    this.replace(pos, idx, sel)
    this.ed.commit('Fill'); this.ed.emit('change')
    return null
  }
  flip() {
    const { pos, idx } = this.data()
    const faces = this.selF.size ? [...this.selF] : [...Array(idx.length / 3).keys()]
    for (const f of faces) { const t = idx[f * 3 + 1]; idx[f * 3 + 1] = idx[f * 3 + 2]; idx[f * 3 + 2] = t }
    this.replace(pos, idx, [...this.selV])
    this.ed.commit('Flip normals'); this.ed.emit('change')
  }
  duplicateSel() {
    const faces = this.selectedFaces()
    if (!faces.length) return 'Select faces to duplicate'
    const { pos, idx } = this.data(), map = new Map()
    const d = v => { if (!map.has(v)) { map.set(v, pos.length / 3); pos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]) } return map.get(v) }
    for (const f of faces) idx.push(d(idx[f * 3]), d(idx[f * 3 + 1]), d(idx[f * 3 + 2]))
    this.replace(pos, idx, [...map.values()])
    this.ed.commit('Duplicate'); this.ed.emit('change')
    return null
  }
  subdivideAll(smooth = false) {
    const g = subdivide(this.geo, 1, smooth); g.computeVertexNormals()
    this.ed.setBaseGeometry(this.mesh, g); this.mesh.geometry = g
    this.selV.clear(); this.selF.clear(); this.rebuild()
    this.ed.commit('Subdivide'); this.ed.emit('change')
  }
  inset(amount = 0.2) {
    const faces = this.selectedFaces()
    if (!faces.length) return 'Select faces to inset'
    const r = this.extrude(0)
    if (r) return r
    // scale the new cap toward its centroid
    const pos = this.fork().getAttribute('position'), c = new T.Vector3(), v = new T.Vector3()
    for (const i of this.selV) c.add(v.fromBufferAttribute(pos, i))
    c.divideScalar(this.selV.size)
    for (const i of this.selV) { v.fromBufferAttribute(pos, i).lerp(c, amount); pos.setXYZ(i, v.x, v.y, v.z) }
    pos.needsUpdate = true; this.geo.computeVertexNormals()
    this.rebuild()
    this.ed.undoStack.pop(); this.ed.commit('Inset')
    return null
  }
  stats() {
    if (!this.active) return ''
    const n = this.geo.getAttribute('position').count, nf = this.geo.index.count / 3
    return this.selectMode === 'vert' ? `Verts ${this.selV.size}/${n}` : `Faces ${this.selF.size}/${nf}`
  }
}
