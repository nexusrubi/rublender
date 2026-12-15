// Interactive lessons (coach marks that watch what you do), context hints and rich tooltips.
import { h, modal, toast } from './dom.js'
import { icon } from './icons.js'
import { rb } from '../core/editor.js'
import { vfxParams } from '../fx/vfx.js'

const $ = s => document.querySelector(s)
const visible = el => el && el.offsetParent !== null && el.getBoundingClientRect().width > 0
const pick = (...sels) => sels.map(s => typeof s === 'string' ? $(s) : s).find(visible)
const kinds = (ed, k) => ed.nodes().filter(o => rb(o).kind === k)
const T = {
  add: app => pick('.mobilebar [data-mb=add]', '[data-tour=add]'),
  props: app => pick('.mobilebar [data-mb=props]', '.props-area .ptabs'),
  mode: app => app.modeBtn,
  tool: name => () => pick(`.toolbar [title^="${name}"]`),
  key: app => pick('.timeline [title^="Insert keyframe"]'),
  play: app => pick('.timeline .seg [title^="Play"]'),
  tl: app => pick('.timeline .tlcanvas', '.timeline'),
  ai: app => pick('.mobilebar [data-mb=ai]', '.aipill'),
  menu: app => pick('.ahdr .only-land', '.topbar .mobmenu', '.menubar .mbtn'),
  frame: app => pick('.navbtns [title^="Frame selected"]'),
  matTab: app => pick('.ptabs [title=Material]', '.mobilebar [data-mb=props]'),
}

/** Lessons. Each step: text, tip, target(app) → element to spotlight, check(app, base) → done?, doIt(app) */
export const LESSONS = [
  { id: 'basics', title: 'Look around', icon: 'hand', mins: 1, desc: 'Orbit, zoom and select — the 3 moves you use all the time.', steps: [
    { text: 'Orbit the view: drag on an empty part of the viewport.', tip: 'Mouse: left-drag (or middle-drag). Touch: one finger.', start: app => ({ p: app.vp.camera.position.clone() }), check: (app, b) => app.vp.camera.position.distanceTo(b.p) > 0.6 },
    { text: 'Zoom in or out.', tip: 'Touch: pinch with two fingers. Mouse: scroll wheel. Or drag the magnifier button.', target: () => pick('.navbtns [title^="Drag to zoom"]'), start: app => ({ d: app.vp.camera.position.distanceTo(app.vp.controls.target) }), check: (app, b) => Math.abs(app.vp.camera.position.distanceTo(app.vp.controls.target) - b.d) / b.d > 0.12 },
    { text: 'Tap an object to select it. It gets an orange outline.', start: app => { app.ed.select(null); return {} }, check: app => app.ed.selection.length > 0, doIt: app => app.ed.select(app.ed.nodes().find(o => o.isMesh) || app.ed.nodes()[0]) },
    { text: 'Tap “Frame selected” to zoom onto it.', target: T.frame, manual: true },
  ] },
  { id: 'model', title: 'Your first model', icon: 'cube', mins: 3, desc: 'Add a shape, move it, scale it and paint it.', steps: [
    { text: 'Tap Add, then pick Cube.', target: T.add, start: app => ({ n: app.ed.nodes().filter(o => o.isMesh).length }), check: (app, b) => app.ed.nodes().filter(o => o.isMesh).length > b.n && app.ed.active?.isMesh, doIt: app => app.add('Cube') },
    { text: 'Choose the Move tool and drag one of the colored arrows.', tip: 'Red = X, green = Y (up), blue = Z.', target: T.tool('Move'), start: app => ({ p: app.ed.active?.position.clone() }), check: (app, b) => app.ed.active && b.p && app.ed.active.position.distanceTo(b.p) > 0.2 },
    { text: 'Now pick the Scale tool and make it bigger or smaller.', target: T.tool('Scale'), start: app => ({ s: app.ed.active?.scale.clone() }), check: (app, b) => app.ed.active && b.s && app.ed.active.scale.distanceTo(b.s) > 0.1 },
    { text: 'Open Properties ▸ Material and tap a color swatch.', target: T.matTab, start: app => ({ c: app.ed.active?.material?.color?.getHex() }), check: (app, b) => app.ed.active?.material?.color && app.ed.active.material.color.getHex() !== b.c },
    { text: 'Pick a Material Type, like Brick, Wood or Neon.', tip: 'Material types are exported to Roblox too.', target: () => pick('.matgrid', '.mobilebar [data-mb=props]'), start: app => ({ m: app.ed.active?.material?.userData.rbxMaterial }), check: (app, b) => app.ed.active?.material?.userData.rbxMaterial && app.ed.active.material.userData.rbxMaterial !== b.m },
    { text: 'Add a texture from the Texture grid (Checker, Bricks, Grass…).', target: () => pick('.texgrid', '.mobilebar [data-mb=props]'), check: app => !!app.ed.active?.material?.userData.tex },
  ] },
  { id: 'animate', title: 'Animate an R6 character', icon: 'rig', mins: 4, desc: 'Pose a Roblox character, set keyframes and play it back.', steps: [
    { text: 'Add an R6 rig: tap Add ▸ R6 Rig (in the gallery it is under More).', target: T.add, check: app => kinds(app.ed, 'rig').length > 0, doIt: app => app.addRig() },
    { text: 'Switch to Pose Mode with the mode menu.', target: T.mode, check: app => app.ed.mode === 'pose', doIt: app => { app.ed.select(kinds(app.ed, 'rig')[0]); app.setMode('pose') } },
    { text: 'Tap the Right Arm and rotate it up with the Rotate tool.', tip: 'Drag the rings of the rotate gizmo.', target: T.tool('Rotate'), check: app => { const b = app.ed.nodes().find(o => rb(o).kind === 'bone' && rb(o).bone?.part === 'Right Arm'); return b && Math.abs(b.rotation.x) + Math.abs(b.rotation.z) > 0.3 } },
    { text: 'Press Key to save this pose on the current frame.', target: T.key, check: app => app.ed.nodes().some(o => rb(o).kind === 'bone' && Object.keys(rb(o).keys).length) },
    { text: 'Move the playhead to frame 20 (drag in the timeline), change the pose and press Key again.', target: T.tl, check: app => new Set(app.ed.nodes().filter(o => rb(o).kind === 'bone').flatMap(o => Object.keys(rb(o).keys))).size >= 2 },
    { text: 'Press Play ▶ to watch it move!', tip: 'Short on time? Pose Mode ▸ Presets has Walk, Run, Wave, Dance…', target: T.play, check: app => app.ed.playing },
  ] },
  { id: 'fx', title: 'Effects & sounds', icon: 'sparkles', mins: 2, desc: 'Fire, sparkles, explosions — with sound on the timeline.', steps: [
    { text: 'Add a Fire effect: tap Add ▸ Effects (VFX) ▸ Fire.', target: T.add, check: app => kinds(app.ed, 'vfx').length > 0, doIt: app => app.addVfx('Fire') },
    { text: 'Open Properties ▸ Effect and try another look or change the colors.', target: T.props, start: app => ({ v: JSON.stringify(rb(kinds(app.ed, 'vfx').at(-1)).vfx) }), check: (app, b) => kinds(app.ed, 'vfx').some(o => JSON.stringify(rb(o).vfx) !== b.v) },
    { text: 'Add a sound: tap Add ▸ Sounds (SFX) ▸ Explosion. You will hear it right away.', target: T.add, check: app => kinds(app.ed, 'sound').length > 0, doIt: app => app.addSound('Explosion') },
    { text: 'Drag the green sound bar in the timeline to a new frame.', target: T.tl, start: app => ({ f: kinds(app.ed, 'sound').map(o => rb(o).sfx.frame).join() }), check: (app, b) => kinds(app.ed, 'sound').map(o => rb(o).sfx.frame).join() !== b.f },
    { text: 'Press Play ▶ — the sound fires when the playhead reaches it.', target: T.play, check: app => app.ed.playing },
  ] },
  { id: 'roblox', title: 'Export to Roblox', icon: 'export', mins: 2, desc: 'Get your rig + animation into Roblox Studio as a .rbxm.', steps: [
    { text: 'You need an R6 rig with animation. Tap “Do it for me” for a waving rig.', check: app => kinds(app.ed, 'rig').some(r => app.ed.nodes(r).some(b => Object.keys(rb(b).keys).length)), doIt: app => { const r = kinds(app.ed, 'rig')[0] || app.addRig(); app.ed.select(r); app.applyRigPreset?.('Wave') } },
    { text: 'File ▸ Export ▸ R6 Rig + Animation (.rbxm).', tip: 'Want everything (parts, effects, sounds)? Use “Whole Scene as Roblox Model”.', target: T.menu, start: app => ({ n: app._exports || 0 }), check: (app, b) => (app._exports || 0) > b.n, doIt: app => app.exportRoblox('rbxm') },
    { text: 'In Roblox Studio: drag the .rbxm file into the 3D view. Then open Avatar ▸ Animation Editor, click the rig and load the saved animation from AnimSaves.', manual: true },
  ] },
  { id: 'ai', title: 'Build with AI', icon: 'ai', mins: 1, desc: 'Let Claude or ChatGPT build scenes, effects and sounds for you.', steps: [
    { text: 'Tap AI to open the connection panel.', target: T.ai, check: () => [...document.querySelectorAll('dialog[open] h2')].some(e => /Connect AI/.test(e.textContent)), doIt: app => import('./ai.js').then(m => m.openAIPanel(app)) },
    { text: 'Copy the MCP link into your AI app, then ask: “Build a campfire scene with fire VFX and a crackle sound”.', manual: true },
  ] },
]

const done = () => { try { return JSON.parse(localStorage.getItem('rb.lessons') || '{}') } catch { return {} } }
const markDone = id => { const d = done(); d[id] = Date.now(); localStorage.setItem('rb.lessons', JSON.stringify(d)) }

export function openLessons(app) {
  const d = done()
  let dlg
  const cards = LESSONS.map((L, i) => h('button.lesson' + (d[L.id] ? '.done' : ''), { onclick: () => { dlg.close(); startLesson(app, L) } },
    h('span.lnum', { html: d[L.id] ? icon('check') : String(i + 1) }),
    h('span.lico', { html: icon(L.icon) }),
    h('div.ltxt', h('b', L.title), h('small', L.desc)),
    h('span.lmin', L.mins + ' min')))
  const n = LESSONS.filter(L => d[L.id]).length
  dlg = modal('Learn RuBlender', [
    h('p.hint', 'Short hands-on lessons. Each step lights up the button to press and moves on by itself when you have done it.'),
    h('div.lprog', h('div', { style: { width: (n / LESSONS.length * 100) + '%' } })), h('small.muted', `${n} of ${LESSONS.length} done`),
    h('div.lessons', cards),
  ], { cls: 'learn' })
}

let current = null
export function startLesson(app, L, from = 0) {
  stopLesson()
  const card = h('div.coach')
  const ring = h('div.coach-ring')
  document.body.append(ring, card)
  document.body.classList.add('in-lesson')
  const st = current = { L, i: from, base: null, card, ring, timer: 0, min: false }
  const step = () => L.steps[st.i]
  const enter = () => { st.base = step().start?.(app) || {}; render() }
  const next = () => {
    if (st.i >= L.steps.length - 1) { markDone(L.id); stopLesson(); celebrate(app, L); return }
    st.i++; enter()
  }
  const render = () => {
    const s = step()
    card.classList.toggle('min', st.min)
    card.replaceChildren(
      h('div.chead', h('span', { html: icon(L.icon) }), h('b', L.title), h('span.cstep', `${st.i + 1}/${L.steps.length}`), h('span.spacer'),
        h('button.ibtn', { title: st.min ? 'Expand' : 'Minimize', html: icon(st.min ? 'chevronDown' : 'minus'), onclick: () => { st.min = !st.min; render() } }),
        h('button.ibtn', { title: 'Stop lesson', html: icon('x'), onclick: stopLesson })),
      st.min ? null : h('div.cbody',
        h('div.cdots', L.steps.map((_, k) => h('i' + (k < st.i ? '.ok' : k === st.i ? '.on' : '')))),
        h('p.ctext', s.text), s.tip ? h('p.ctip', s.tip) : null,
        h('div.cbtns',
          st.i ? h('button.btn', { onclick: () => { st.i--; enter() } }, 'Back') : null,
          h('span.spacer'),
          s.doIt ? h('button.btn', { onclick: async () => { try { await s.doIt(app) } catch (e) { toast(e.message, 'error') } } }, 'Do it for me') : null,
          h('button.btn' + (s.manual ? '.primary' : ''), { onclick: next }, s.manual ? (st.i === L.steps.length - 1 ? 'Finish' : 'Next') : 'Skip'))))
  }
  st.timer = setInterval(() => {
    const s = step(); if (!s) return
    const el = s.target?.(app)
    if (el && !st.min) { const r = el.getBoundingClientRect(); Object.assign(ring.style, { display: 'block', left: r.left - 5 + 'px', top: r.top - 5 + 'px', width: r.width + 10 + 'px', height: r.height + 10 + 'px' }) }
    else ring.style.display = 'none'
    try { if (!s.manual && s.check?.(app, st.base)) { toast('✓ ' + (s.done || 'Nice!'), 'ok', 1200); next() } } catch { }
  }, 350)
  enter()
}
export function stopLesson() {
  if (!current) return
  clearInterval(current.timer); document.body.classList.remove('in-lesson'); current.card.remove(); current.ring.remove(); current = null
}
function celebrate(app, L) {
  const nextL = LESSONS[LESSONS.indexOf(L) + 1]
  const d = modal('Lesson complete! 🎉', [h('p', `You finished “${L.title}”.`), nextL ? h('p.hint', 'Up next: ' + nextL.title + ' — ' + nextL.desc) : h('p.hint', 'You finished every lesson. You are ready to build!')],
    { actions: [{ label: 'All lessons', action: () => openLessons(app) }, nextL ? { label: 'Next lesson', primary: true, action: () => startLesson(app, nextL) } : { label: 'Done', primary: true }] })
  return d
}

// ---------------- context hints ----------------
export function hintFor(app) {
  const ed = app.ed, a = ed.active, k = a && rb(a).kind
  if (ed.mode === 'edit') return 'Edit Mode: tap points or faces, then Extrude / Inset · Done to finish'
  if (ed.mode === 'pose') return a ? 'Rotate the limb, press Key · move the playhead and repeat' : 'Tap a limb to pose it — or try Presets'
  if (!ed.nodes().some(o => rb(o).kind !== 'bone')) return 'Empty scene — tap ＋ Add, or Learn for a guided lesson'
  if (!a) return 'Tap to select · drag to orbit · pinch / scroll to zoom'
  if (k === 'rig') return 'R6 character — Pose Mode to animate · File ▸ Export for Roblox'
  if (k === 'vfx') return 'Effect — change its look in Properties ▸ Effect'
  if (k === 'sound') return 'Sound — drag its green bar in the timeline · Play to hear it'
  if (k === 'light') return 'Light — switch to Rendered view to see it'
  if (k === 'camera') return 'Camera — the camera button shows what it sees'
  if (a.isMesh) return 'Drag the arrows to move · Properties ▸ Material for colors & textures'
  return 'Use Move / Rotate / Scale on the left toolbar to place it.'
}

// ---------------- rich tooltips (mouse) ----------------
const TIP_DESC = {
  'Select': 'Tap objects to select them without a gizmo.',
  'Move': 'Drag the arrows to slide along one axis, or the squares for two.',
  'Rotate': 'Drag the rings to spin around an axis.',
  'Scale': 'Drag the handles to resize. The white center scales evenly.',
  'Multi-select': 'Every tap adds to the selection.',
  'Duplicate': 'Copy the selection, then move the copy.',
  'Delete': 'Remove the selection (Undo brings it back).',
  'Insert key': 'Save the current pose/position on this frame.',
  'Insert keyframe': 'Save the current pose/position on this frame.',
  'Auto Keying': 'Every change you make is keyed automatically.',
  'Snapping': 'Moves jump in fixed steps for tidy building.',
  'X-Ray': 'See and select through objects.',
  'Overlays': 'Show or hide grid, outlines and helpers.',
  'Wireframe': 'Show only edges.', 'Solid': 'Fast clay view for modeling.',
  'Material Preview': 'See colors, textures and reflections.', 'Rendered': 'Final look with real lights, shadows and glowing effects.',
  'Camera view': 'Look through the scene camera (what renders see).',
  'Frame selected': 'Zoom the view onto the selection.',
  'Perspective / Orthographic': 'Flat (ortho) views are great for lining things up.',
  'Drag to zoom': 'Drag up/down on this button to zoom.', 'Drag to pan': 'Drag on this button to slide the view.',
  'Toggle sidebar': 'Show or hide the Outliner and Properties.',
  'Play': 'Play the animation with sound.',
  'Undo': 'Step back.', 'Redo': 'Step forward again.', 'Save': 'Save the project on this device.',
}
export function setupTooltips() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return
  const tip = h('div.rtip'); document.body.append(tip)
  let t = 0, cur = null
  const hide = () => { clearTimeout(t); tip.classList.remove('show'); if (cur?.dataset.rtitle) { cur.title = cur.dataset.rtitle; delete cur.dataset.rtitle } cur = null }
  document.addEventListener('pointerover', e => {
    const el = e.target.closest?.('[title]')
    if (!el || el === cur || !el.title || el.closest('.menu')) return
    hide(); cur = el
    const title = el.title; el.dataset.rtitle = title; el.removeAttribute('title')
    const m = title.match(/^(.*?)\s*\(([^)]{1,16})\)\s*$/)
    const name = m ? m[1] : title, key = m && /^[A-Z0-9][\w+.]*$|Ctrl|Shift|Alt|Numpad|Space|Tab/.test(m[2]) ? m[2] : null
    const desc = TIP_DESC[name] || TIP_DESC[name.split(/[ :—]/)[0]]
    tip.replaceChildren(h('div.rt', h('b', m && !key ? title : name), key ? h('kbd', key) : null), desc ? h('div.rd', desc) : null)
    t = setTimeout(() => {
      if (cur !== el || !el.isConnected) return
      const r = el.getBoundingClientRect(); tip.classList.add('show')
      const tw = tip.offsetWidth, th = tip.offsetHeight
      let x = Math.min(innerWidth - tw - 6, Math.max(6, r.left + r.width / 2 - tw / 2)), y = r.bottom + 8
      if (y + th > innerHeight - 6) y = r.top - th - 8
      if (r.left < 90 && r.width < 60 && r.top > 60) { x = r.right + 8; y = r.top + r.height / 2 - th / 2 } // left toolbar → show to the right
      tip.style.left = x + 'px'; tip.style.top = y + 'px'
    }, 380)
  })
  document.addEventListener('pointerout', e => { if (cur && !cur.contains(e.relatedTarget)) hide() })
  document.addEventListener('pointerdown', hide, true)
}

export function isFreshUser() { return !localStorage.getItem('rb.seen') }
export function markSeen() { localStorage.setItem('rb.seen', '1') }
export { vfxParams }
