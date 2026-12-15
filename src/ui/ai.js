import { h, modal, toast } from './dom.js'
import { icon } from './icons.js'
import { DEFAULT_RELAY } from '../mcp/bridge.js'

const CLIENTS = {
  Claude: [
    'Open claude.ai (or the Claude app) ▸ Settings ▸ Connectors.',
    'Choose “Add custom connector”, name it RuBlender and paste your private link.',
    'In a chat, enable the RuBlender connector and ask: “Build a cozy low-poly cabin in RuBlender”.',
  ],
  ChatGPT: [
    'Open ChatGPT ▸ Settings ▸ Apps & Connectors ▸ Advanced, and enable Developer mode (if your plan requires it).',
    'Create a new connector / app with your private link as the MCP server URL (no authentication).',
    'Start a chat with the RuBlender app enabled and describe what to build.',
  ],
  'Claude Code / CLI': [
    'Run:  claude mcp add --transport http rublender <your link>',
    'Gemini CLI: add  "rublender": { "httpUrl": "<your link>" }  under mcpServers in ~/.gemini/settings.json.',
    'Any MCP client that supports Streamable HTTP works the same way.',
  ],
}

export function openAIPanel(app) {
  const b = app.bridge
  let client = 'Claude'
  const body = h('div')
  const render = () => {
    const linked = !!b.pairing
    const statusText = !linked ? 'Not connected' : b.status === 'waiting' ? 'Linked — waiting for your AI' : b.status === 'busy' ? 'AI is working…' : b.status === 'error' ? (b.error || 'Connection problem') : b.status
    const link = h('input.field', { readOnly: true, value: b.endpoint, placeholder: 'Create a link first', onclick: e => e.target.select() })
    body.replaceChildren(
      h('div.aistate.' + (linked ? b.status : 'offline'), h('span.dot'), h('div', h('b', statusText), h('div.muted', linked ? 'Keep RuBlender open while the AI works. Every AI change can be undone (Ctrl+Z).' : 'Let Claude, ChatGPT or any MCP client build and animate in this scene.'))),
      linked
        ? h('div', h('label.lbl', 'Your private MCP link'), h('div.linkbox', link, h('button.btn.primary', { onclick: async () => { try { await navigator.clipboard.writeText(b.endpoint); toast('Link copied', 'ok') } catch { link.select(); document.execCommand('copy'); toast('Link copied', 'ok') } } }, h('span', { html: icon('copy') }), 'Copy')),
            h('p.hint', 'Anyone with this link can edit your open scene. Disconnect when you are done.'))
        : h('button.btn.primary.full', { style: { height: '40px' }, onclick: async () => { try { await b.pair(); toast('Private link ready — copy it into your AI', 'ok') } catch (e) { toast(e.message, 'error', 5000) } } }, h('span', { html: icon('link') }), 'Create private AI link'),
      h('div.tabsrow', Object.keys(CLIENTS).map(c => h('button' + (c === client ? '.on' : ''), { onclick: () => { client = c; render() } }, c))),
      h('ol.steps', CLIENTS[client].map(s => h('li', s))),
      h('h3', 'Permissions'),
      h('div.seg', { style: { width: 'fit-content' } },
        h('button' + (b.mode === 'auto' ? '.on' : ''), { style: { padding: '0 12px' }, onclick: () => { b.setMode('auto'); render() } }, 'Allow automatically'),
        h('button' + (b.mode === 'ask' ? '.on' : ''), { style: { padding: '0 12px' }, onclick: () => { b.setMode('ask'); render() } }, 'Ask before each change')),
      h('h3', 'Activity'),
      b.log.length ? h('div.alog', b.log.map(l => h('div.k-' + l.kind, h('time', l.time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })), h('span', l.text, l.detail ? h('span.det', ' — ' + l.detail) : null)))) : h('p.hint', 'AI commands will appear here.'),
      h('details', { style: { marginTop: '12px' } }, h('summary.muted', 'Advanced'),
        h('label.lbl', 'Relay server'),
        h('div.linkbox', h('input.field', { value: b.relay, id: 'relayUrl' }), h('button.btn', { onclick: () => { try { b.setRelay(body.querySelector('#relayUrl').value || DEFAULT_RELAY); toast('Relay saved', 'ok') } catch (e) { toast(e.message, 'error') } } }, 'Save')),
        h('p.hint', 'Default: ', h('code', DEFAULT_RELAY), '. Deploy your own from the repository’s mcp/ folder with Wrangler.')),
    )
  }
  render()
  const off = b.on(render)
  modal('Connect AI (MCP)', body, {
    wide: true,
    onclose: off,
    actions: [
      b.pairing ? { label: 'Disconnect', danger: true, action: async () => { await b.disconnect(); toast('AI disconnected'); return false } } : null,
      { label: 'Done', primary: true },
    ].filter(Boolean),
  })
}

/** Approval prompt for "Ask before each change" mode. */
export function attachApproval(app) {
  app.bridge.askHandler = (args, label, expires) => new Promise(res => {
    const box = h('div.approve',
      h('h4', h('span', { html: icon('ai') }), 'AI wants to: ', label),
      h('pre', JSON.stringify(args, null, 1).slice(0, 1200)),
      h('div.brow',
        h('button.btn', { onclick: () => done(false) }, 'Deny'),
        h('button.btn', { onclick: () => { app.bridge.setMode('auto'); done(true) } }, 'Allow all'),
        h('button.btn.primary', { onclick: () => done(true) }, 'Allow')))
    const t = setTimeout(() => done(false), Math.max(1000, expires - Date.now() - 500))
    function done(v) { clearTimeout(t); box.remove(); res(v) }
    document.body.append(box)
  })
}
