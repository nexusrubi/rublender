import { h } from './dom.js'
import { icon } from './icons.js'
import { isNode, rb } from '../core/editor.js'

const KIND_ICON = { mesh: 'mesh', light: 'light', camera: 'camera', empty: 'empty', rig: 'rig', bone: 'bone', vfx: 'sparkles', sound: 'sound' }
export const kindIcon = o => {
  const d = rb(o)
  if (d.kind === 'light') return { sun: 'sun', spot: 'spot' }[d.light?.type] || 'light'
  if (d.kind === 'empty' && d.imported) return 'group'
  return KIND_ICON[d.kind] || 'object'
}

/** Children that are editor nodes (looking through non-node intermediates, e.g. imported hierarchies). */
export function nodeChildren(o) {
  const out = []
  const walk = p => { for (const c of p.children) { if (isNode(c)) out.push(c); else if (!c.userData.helper && !c.userData.runtime) walk(c) } }
  walk(o)
  return out
}

export class Outliner {
  constructor(app) {
    this.app = app
    this.ed = app.ed
    this.open = new Set()
    this.filter = ''
    this.search = h('input.field.osearch', { placeholder: 'Search…', oninput: () => { this.filter = this.search.value.toLowerCase(); this.render() } })
    this.tree = h('div.tree')
    this.el = h('div.area.outliner',
      h('div.ahdr', h('span', { html: icon('list') }), h('b', { style: { marginLeft: '4px' } }, 'Outliner'), this.search, h('button.ibtn.sheet-close', { title: 'Close', onclick: () => app.closeSheet(), html: icon('x') })),
      this.tree)
    for (const ev of ['change', 'select', 'restore', 'keys']) this.ed.on(ev, () => this.render())
    this.ed.on('mode', () => this.render())
    this.render()
  }
  render() {
    const ed = this.ed
    // auto-expand ancestors of the active item
    for (let p = ed.active?.parent; p && p !== ed.world; p = p.parent) if (isNode(p)) this.open.add(rb(p).id)
    const rows = []
    const sel = new Set(ed.selection)
    const walk = (o, depth) => {
      const kids = nodeChildren(o)
      const d = rb(o)
      const match = !this.filter || o.name.toLowerCase().includes(this.filter)
      const isOpen = this.open.has(d.id) || !!this.filter
      if (match || kids.length) {
        if (match || this.filter) rows.push(this.row(o, depth, kids.length > 0, isOpen, sel))
      }
      if (kids.length && isOpen) kids.forEach(k => walk(k, depth + 1))
    }
    const top = nodeChildren(ed.world)
    top.forEach(o => walk(o, 0))
    this.tree.replaceChildren(...(rows.length ? rows : [h('div.oempty', this.filter ? 'No matches' : 'Scene is empty. Add an object from the Add menu.')]))
    this.tree.querySelector('.active')?.scrollIntoView?.({ block: 'nearest' })
  }
  row(o, depth, hasKids, isOpen, sel) {
    const ed = this.ed, d = rb(o)
    const tw = h('span.tw' + (isOpen ? '.open' : ''), { html: hasKids ? icon('chevronRight') : '' })
    tw.addEventListener('click', e => { e.stopPropagation(); this.open.has(d.id) ? this.open.delete(d.id) : this.open.add(d.id); this.render() })
    const vis = h('button.ibtn.ovis', { title: o.visible ? 'Hide' : 'Show', html: icon(o.visible ? 'eye' : 'eyeOff') })
    vis.addEventListener('click', e => { e.stopPropagation(); o.visible = !o.visible; ed.commit(o.visible ? 'Show' : 'Hide'); ed.emit('change') })
    const row = h('div.oitem' + (sel.has(o) ? '.sel' : '') + (ed.active === o ? '.active' : '') + (o.visible ? '' : '.hidden'), { style: { paddingLeft: 4 + depth * 14 + 'px' }, draggable: d.kind !== 'bone' },
      tw,
      h('span.oico.' + d.kind, { html: icon(kindIcon(o)) }),
      h('span.oname', o.name),
      ed.hasKeys(o) ? h('span.okeys', { title: 'Animated', html: icon('keyFill') }) : null,
      d.mods?.length ? h('span.okeys', { style: { color: '#7fb0ff' }, title: 'Modifiers', html: icon('wrench') }) : null,
      d.kind !== 'bone' ? vis : null)
    row.addEventListener('click', e => {
      if (d.kind === 'bone' && ed.mode !== 'pose') { ed.select(o.parent && findRig(o)); ed.emit('request-mode', 'pose'); ed.select(o); return }
      ed.select(o, { toggle: e.shiftKey || e.ctrlKey || e.metaKey || this.app.vp.multi })
    })
    row.addEventListener('dblclick', () => this.app.rename(o))
    row.addEventListener('contextmenu', e => { e.preventDefault(); if (!sel.has(o)) ed.select(o); this.app.contextMenu({ x: e.clientX, y: e.clientY }) })
    let lp
    row.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') lp = setTimeout(() => { if (!sel.has(o)) ed.select(o); this.app.contextMenu({ x: e.clientX, y: e.clientY }) }, 550) })
    row.addEventListener('pointerup', () => clearTimeout(lp)); row.addEventListener('pointermove', () => clearTimeout(lp))
    // drag & drop parenting
    row.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', d.id); e.dataTransfer.effectAllowed = 'move' })
    row.addEventListener('dragover', e => { e.preventDefault(); row.classList.add('drop') })
    row.addEventListener('dragleave', () => row.classList.remove('drop'))
    row.addEventListener('drop', e => {
      e.preventDefault(); row.classList.remove('drop')
      const child = ed.byId(e.dataTransfer.getData('text/plain'))
      if (!child || child === o || d.kind === 'bone' && rb(child).kind === 'bone') return
      ed.setParent(child, o, true); this.open.add(d.id); ed.commit('Parent')
    })
    return row
  }
}
function findRig(o) { while (o && rb(o)?.kind !== 'rig') o = o.parent; return o }
