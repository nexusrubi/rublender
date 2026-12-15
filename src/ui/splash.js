import { h, modal, toast, confirmBox } from './dom.js'
import { icon } from './icons.js'
import { projects } from '../io/files.js'
import { VERSION as ver, VERSION_NAME } from '../version.js'

export async function showSplash(app) {
  if (document.querySelector('dialog.splash')) return
  const recent = h('div.recent', h('p.hint', 'Loading…'))
  let dlg
  const go = fn => () => { dlg.close(); fn() }
  const body = h('div',
    h('div.splash-hero', h('img.art', { src: './icon-512.png', alt: '' }), h('div.ver', 'v' + ver + ' · ' + VERSION_NAME), h('div.t', h('h1', 'Ru', h('span', 'Blender'), h('i.rmst', 'RMST')), h('p', 'Model · Animate · Rig · Render — anywhere'))),
    h('div.splash-cols',
      h('div',
        h('h4', 'New File'),
        h('button.slink', { onclick: go(() => app.newScene('general')) }, h('span', { html: icon('cube') }), h('div', 'General', h('small', 'Cube, light and camera'))),
        h('button.slink', { onclick: go(() => app.newScene('r6')) }, h('span', { html: icon('rig') }), h('div', 'R6 Animation', h('small', 'Roblox R6 rig ready to animate'))),
        h('button.slink', { onclick: go(() => app.newScene('empty')) }, h('span', { html: icon('plus') }), h('div', 'Empty', h('small', 'Start from scratch'))),
        h('h4', { style: { marginTop: '14px' } }, 'Open'),
        h('button.slink', { onclick: go(() => app.openFile()) }, h('span', { html: icon('folder') }), h('div', 'Open Project…', h('small', '.rublender file'))),
        h('button.slink', { onclick: go(() => app.importModels()) }, h('span', { html: icon('import') }), h('div', 'Import Model…', h('small', 'glTF · FBX · OBJ · STL · PLY · DAE'))),
        h('button.slink', { onclick: go(() => app.importRoblox()) }, h('span', { html: icon('rig') }), h('div', 'Import Roblox R6…', h('small', '.rbxm / .rbxmx rig or animation'))),
      ),
      h('div',
        h('h4', 'Recent Projects'),
        recent,
        h('h4', { style: { marginTop: '14px' } }, 'Get Started'),
        h('button.slink.hot', { onclick: go(() => import('./learn.js').then(m => m.openLessons(app))) }, h('span', { html: icon('learn') }), h('div', 'Learn RuBlender', h('small', '6 short hands-on lessons — start here if you are new'))),
        h('button.slink', { onclick: go(() => app.guide()) }, h('span', { html: icon('help') }), h('div', 'Quick Start Guide', h('small', 'Touch controls, modeling & animation'))),
        h('button.slink', { onclick: go(() => import('./ai.js').then(m => m.openAIPanel(app))) }, h('span', { html: icon('ai') }), h('div', 'Connect an AI', h('small', 'Claude, ChatGPT & MCP clients build for you'))),
      )))
  dlg = modal('', body, { wide: true, cls: 'splash' })
  dlg.querySelector('.mhdr h2').append(h('span.muted', { style: { fontWeight: 500 } }, 'Welcome'))
  const list = await projects.list().catch(() => [])
  const items = list.map(p => {
    const row = h('button.rp', { onclick: async () => { dlg.close(); await app.openProjectRecord(p.id) } },
      p.thumb ? h('img', { src: p.thumb, alt: '' }) : h('div.ph', { style: { display: 'grid', placeItems: 'center' }, html: icon(p.auto ? 'clock' : 'cube') }),
      h('div.nm', h('div', p.name), h('small', (p.auto ? 'Autosave · ' : '') + new Date(p.updated).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) + ' · ' + Math.max(1, Math.round((p.size || 0) / 1024)) + ' KB')),
      h('span.ibtn', { title: 'Delete', html: icon('trash'), onclick: async e => { e.stopPropagation(); if (await confirmBox('Delete project', `Delete “${p.name}” from this device?`, 'Delete', true)) { await projects.remove(p.id); row.remove(); toast('Deleted') } } }))
    return row
  })
  recent.replaceChildren(...(items.length ? items : [h('p.hint', 'No saved projects yet. Use File ▸ Save (Ctrl+S).')]))
}
