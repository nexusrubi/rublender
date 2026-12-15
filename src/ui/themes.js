// UI themes: color palettes, fonts and shapes. Pure CSS (see the THEMES section of app.css).
import { h, modal, toast } from './dom.js'

export const THEMES = {
  blender: { name: 'Blender Dark', desc: 'The classic pro look.', vp: '#3d3d3d', swatch: ['#303030', '#4772b3', '#ff9a1f'] },
  roblox: { name: 'Roblox', desc: 'Navy and Roblox blue, rounded buttons, bold font.', vp: '#34466e', swatch: ['#152044', '#00a2ff', '#ffcc00'] },
  minecraft: { name: 'Blocky Craft', desc: 'Pixel font, stone blocks, grass and dirt.', vp: '#5d7fa8', swatch: ['#3b3b3b', '#5b8c32', '#8b6a45'] },
  sunset: { name: 'Gloomy Sunset', desc: 'Dusky purple with warm orange light.', vp: '#3a2a3e', swatch: ['#241826', '#ff7a45', '#b04aa8'] },
  midnight: { name: 'Midnight', desc: 'Deep blue-black with violet accents.', vp: '#1e1c35', swatch: ['#11101f', '#8a6bff', '#4fd8ff'] },
  ocean: { name: 'Ocean', desc: 'Calm teal and sea foam.', vp: '#28495c', swatch: ['#0f2a38', '#1fb5c9', '#ffb070'] },
}

const KEY = 'rb.theme'
export const currentTheme = () => (THEMES[localStorage.getItem(KEY)] ? localStorage.getItem(KEY) : 'blender')

/** Apply a theme to the document (and the 3D viewport background through app.vp). */
export function applyTheme(id = currentTheme(), app) {
  const t = THEMES[id] || THEMES.blender
  document.documentElement.dataset.theme = id
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t.swatch[0])
  if (app?.vp) { app.vp.solidBg = t.vp; app.vp.dirty = true; app.timeline?.draw?.() }
}
export function setTheme(id, app) {
  localStorage.setItem(KEY, id)
  applyTheme(id, app)
}

export function openThemes(app) {
  const grid = h('div.themegrid')
  const render = () => {
    const cur = currentTheme()
    grid.replaceChildren(...Object.entries(THEMES).map(([id, t]) => h('button.themecard' + (id === cur ? '.on' : ''), {
      dataset: { th: id },
      onclick: () => { setTheme(id, app); render(); toast('Theme: ' + t.name, 'ok', 1200) },
    },
      h('div.tbanner', { style: { background: `linear-gradient(135deg, ${t.swatch[0]} 0 45%, ${t.swatch[1]} 45% 75%, ${t.swatch[2]} 75%)` } }),
      h('div.tmeta', h('b', t.name), h('div.tsw', t.swatch.map(c => h('i', { style: { background: c } })))),
      h('small', t.desc))))
  }
  render()
  return modal('Themes', [grid], { cls: 'themes', wide: true })
}
