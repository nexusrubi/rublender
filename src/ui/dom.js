import { icon } from './icons.js'

export const $ = (s, r = document) => r.querySelector(s)
export const $$ = (s, r = document) => [...r.querySelectorAll(s)]

/** Tiny element builder: h('button.btn#id', {onclick, title}, children...) */
export function h(tag, attrs, ...kids) {
  const m = tag.match(/^([a-z0-9-]+)?((?:[.#][\w-]+)*)$/i)
  const el = document.createElement(m?.[1] || 'div')
  if (m?.[2]) for (const part of m[2].match(/[.#][\w-]+/g)) part[0] === '.' ? el.classList.add(part.slice(1)) : (el.id = part.slice(1))
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'html') el.innerHTML = v
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v)
    else if (k === 'dataset') Object.assign(el.dataset, v)
    else if (k in el && typeof v !== 'string') el[k] = v
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)))
  return el
}

export function ibtn(name, title, onclick, cls = '') {
  return h('button.ibtn' + (cls ? '.' + cls.split(' ').join('.') : ''), { title, 'aria-label': title, onclick, html: icon(name) })
}

let toastBox
export function toast(msg, kind = 'info', ms = 2600) {
  toastBox ??= document.body.appendChild(h('div.toasts'))
  const t = h('div.toast.' + kind, msg)
  toastBox.append(t)
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300) }, ms)
}

// ---------- Popup menus ----------
let openMenu = null
export function closeMenus() { openMenu?.remove(); openMenu = null }
document.addEventListener('pointerdown', e => { if (openMenu && !openMenu.contains(e.target)) closeMenus() }, true)
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus() })

/**
 * items: [{label, icon, shortcut, action, disabled, checked, sub:[...]} | '-' | {heading}]
 * anchor: element or {x,y}
 */
export function popupMenu(items, anchor, opts = {}) {
  closeMenus()
  const menu = buildMenu(items)
  document.body.append(menu)
  place(menu, anchor, opts)
  openMenu = menu
  return menu
}
function buildMenu(items, nested = false) {
  const menu = h('div.menu' + (nested ? '.sub' : ''), { role: 'menu' })
  for (const it of items) {
    if (!it) continue
    if (it === '-') { menu.append(h('div.msep')); continue }
    if (it.heading) { menu.append(h('div.mhead', it.heading)); continue }
    const row = h('button.mitem', { role: 'menuitem', disabled: !!it.disabled },
      h('span.mico', { html: it.icon ? icon(it.icon) : it.checked != null ? (it.checked ? icon('check') : '') : '' }),
      h('span.mlabel', it.label),
      it.sub ? h('span.mkey', { html: icon('chevronRight') }) : h('span.mkey', it.shortcut || ''))
    if (it.sub) {
      let sub
      const show = () => {
        if (sub?.isConnected) return
        menu.querySelectorAll('.menu.sub').forEach(s => s.remove())
        sub = buildMenu(it.sub, true)
        menu.append(sub)
        const r = row.getBoundingClientRect(), mr = menu.getBoundingClientRect()
        sub.style.top = (r.top - mr.top - 4) + 'px'
        sub.style.left = (mr.width - 4) + 'px'
        requestAnimationFrame(() => {
          const sr = sub.getBoundingClientRect()
          if (sr.right > innerWidth - 4) { sub.style.left = 'auto'; sub.style.right = (mr.width - 4) + 'px' }
          if (sr.right > innerWidth - 4 && sub.getBoundingClientRect().left < 4) { sub.style.left = '8px'; sub.style.right = 'auto'; sub.style.top = (r.bottom - mr.top) + 'px' }
          if (sr.bottom > innerHeight - 4) sub.style.top = Math.max(-mr.top + 4, innerHeight - 4 - sr.height - mr.top) + 'px'
        })
      }
      row.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') show() })
      row.addEventListener('click', e => { e.stopPropagation(); show() })
    } else {
      row.addEventListener('pointerenter', () => menu.querySelectorAll(':scope > .menu.sub').forEach(s => s.remove()))
      row.addEventListener('click', e => { e.stopPropagation(); closeMenus(); it.action?.() })
    }
    menu.append(row)
  }
  return menu
}
function place(menu, anchor, { align = 'left', above = false } = {}) {
  let x, y
  if (anchor instanceof Element) {
    const r = anchor.getBoundingClientRect()
    x = align === 'right' ? r.right : r.left
    y = above ? r.top : r.bottom + 2
    if (above) menu.style.transform = 'translateY(-100%)'
  } else ({ x, y } = anchor)
  menu.style.left = x + 'px'; menu.style.top = y + 'px'
  requestAnimationFrame(() => {
    const r = menu.getBoundingClientRect()
    if (align === 'right' && anchor instanceof Element) menu.style.left = Math.max(4, x - r.width) + 'px'
    const r2 = menu.getBoundingClientRect()
    if (r2.right > innerWidth - 4) menu.style.left = Math.max(4, innerWidth - 4 - r2.width) + 'px'
    if (r2.bottom > innerHeight - 4) { menu.style.transform = ''; menu.style.top = Math.max(4, innerHeight - 4 - r2.height) + 'px' }
    if (r2.top < 4) { menu.style.transform = ''; menu.style.top = '4px' }
  })
}

// ---------- Modal dialogs ----------
export function modal(title, body, { actions = [], wide = false, onclose, cls = '' } = {}) {
  const dlg = h('dialog.modal' + (wide ? '.wide' : '') + (cls ? '.' + cls : ''))
  const close = () => { dlg.close(); }
  dlg.addEventListener('close', () => { onclose?.(); dlg.remove() })
  dlg.addEventListener('click', e => { if (e.target === dlg) close() })
  dlg.append(
    h('div.mhdr', h('h2', title), ibtn('x', 'Close', close)),
    h('div.mbody', body),
    ...(actions.length ? [ h('div.mfoot', actions.map(a => h('button.btn' + (a.primary ? '.primary' : '') + (a.danger ? '.danger' : ''), { onclick: async () => { const r = await a.action?.(); if (r !== false) close() } }, a.label)))] : []))
  document.body.append(dlg)
  dlg.showModal()
  return dlg
}

export function prompt(title, value = '', { label = '', placeholder = '' } = {}) {
  return new Promise(res => {
    const inp = h('input.field', { value, placeholder })
    let done = false
    const dlg = modal(title, [label ? h('label.lbl', label) : null, inp], {
      actions: [{ label: 'Cancel' }, { label: 'OK', primary: true, action: () => { done = true; res(inp.value) } }],
      onclose: () => { if (!done) res(null) },
    })
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { done = true; res(inp.value); dlg.close() } })
    setTimeout(() => { inp.focus(); inp.select() }, 30)
  })
}

export function confirmBox(title, text, okLabel = 'OK', danger = false) {
  return new Promise(res => {
    let done = false
    modal(title, h('p', text), {
      actions: [{ label: 'Cancel' }, { label: okLabel, primary: !danger, danger, action: () => { done = true; res(true) } }],
      onclose: () => { if (!done) res(false) },
    })
  })
}

/** Number field with Blender-style drag-to-scrub. */
export function numField({ value = 0, step = 0.1, min = -Infinity, max = Infinity, precision = 3, label = '', color = '', onchange, oninput }) {
  const wrap = h('label.num' + (color ? '.' + color : ''))
  const lab = h('span.nlab', label)
  const inp = h('input', { type: 'text', inputMode: 'decimal', spellcheck: false })
  const fmt = v => Number.isFinite(v) ? String(+v.toFixed(precision)) : '0'
  let cur = value
  inp.value = fmt(value)
  wrap.append(lab, inp)
  const commit = (v, final = true) => {
    v = Math.min(max, Math.max(min, v)); cur = v; inp.value = fmt(v)
    final ? onchange?.(v) : (oninput || onchange)?.(v)
  }
  inp.addEventListener('change', () => {
    let v
    try { v = Function('"use strict";return(' + inp.value.replace(/[^-+*/().\d\se]/gi, '') + ')')() } catch { v = NaN }
    if (Number.isFinite(v)) commit(v); else inp.value = fmt(cur)
  })
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur() })
  // drag on label to scrub
  let sx = null, start = 0, moved = false
  wrap.addEventListener('pointerdown', e => {
    if (document.activeElement === inp) return
    sx = e.clientX; start = cur; moved = false
    wrap.setPointerCapture(e.pointerId)
    e.preventDefault()
  })
  wrap.addEventListener('pointermove', e => {
    if (sx == null) return
    const dx = e.clientX - sx
    if (Math.abs(dx) > 3) moved = true
    if (moved) { commit(start + Math.round(dx / 4) * step * (e.shiftKey ? 0.1 : 1), false); wrap.classList.add('drag') }
  })
  wrap.addEventListener('pointerup', () => {
    if (sx == null) return
    sx = null; wrap.classList.remove('drag')
    if (moved) commit(cur, true)
    else { inp.focus(); inp.select() }
  })
  wrap.set = v => { if (document.activeElement !== inp) { cur = v; inp.value = fmt(v) } }
  return wrap
}

export function vec3Field(label, values, opts, onchange) {
  const cols = ['x', 'y', 'z']
  const fields = values.map((v, i) => numField({ ...opts, value: v, label: cols[i].toUpperCase(), color: 'ax' + cols[i], onchange: nv => { values[i] = nv; onchange([...values], i, true) }, oninput: nv => { values[i] = nv; onchange([...values], i, false) } }))
  const el = h('div.prow', h('span.plab', label), h('div.vec', fields))
  el.set = vals => vals.forEach((v, i) => { values[i] = v; fields[i].set(v) })
  return el
}

export function toggle(label, checked, onchange) {
  const inp = h('input', { type: 'checkbox', checked, onchange: () => onchange(inp.checked) })
  return h('label.chk', inp, h('span.box', { html: icon('check') }), h('span', label))
}

export function select(options, value, onchange) {
  const s = h('select.field', { onchange: () => onchange(s.value) }, options.map(o => {
    const [v, l] = Array.isArray(o) ? o : [o, o]
    return h('option', { value: v, selected: v === value }, l)
  }))
  return s
}

export function colorField(value, onchange, oninput) {
  const c = h('input.color', { type: 'color', value })
  c.addEventListener('input', () => (oninput || onchange)(c.value))
  c.addEventListener('change', () => onchange(c.value))
  return c
}

export function panel(title, body, { open = true, actions } = {}) {
  const det = h('details.panel', { open }, h('summary', h('span.pchev', { html: icon('chevronRight') }), h('span', title), actions ? h('span.pact', actions) : null), h('div.pbody', body))
  return det
}

export function pickFile(accept, multiple = false) {
  return new Promise(res => {
    const inp = h('input', { type: 'file', accept, multiple, style: { display: 'none' } })
    inp.addEventListener('change', () => { res([...inp.files]); inp.remove() })
    inp.addEventListener('cancel', () => { res([]); inp.remove() })
    document.body.append(inp)
    inp.click()
  })
}
