import { summarize } from './commands.js'

export const DEFAULT_RELAY = 'https://rublender-mcp.roblenderstudio.workers.dev'
const STORE = 'ruPrivatePairing'

/**
 * Pairs the editor with the RuBlender MCP relay (Cloudflare Worker).
 * The AI client talks MCP to  <relay>/mcp/<token>;  this editor long-polls  /poll/<token>
 * with its private owner key, executes the command locally and posts the result to /resolve/<token>.
 */
export class Bridge {
  constructor(execute) {
    this.execute = execute
    this.listeners = new Set()
    this.log = []
    this.mode = localStorage.getItem('ruAIMode') || 'auto' // auto | ask
    this.relay = localStorage.getItem('ruRelay') || DEFAULT_RELAY
    this.status = 'offline'
    this.error = ''
    try { this.pairing = JSON.parse(localStorage.getItem(STORE) || 'null') } catch { this.pairing = null }
    this.askHandler = null
    this.lastContact = 0
    if (this.pairing) this.start()
  }
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn) }
  emit() { this.listeners.forEach(fn => fn(this)) }
  setMode(m) { this.mode = m; localStorage.setItem('ruAIMode', m); this.emit() }
  setRelay(url) {
    url = String(url || '').trim().replace(/\/+$/, '').replace(/\/mcp(\/[\w-]*)?$/, '')
    if (!/^https:\/\//.test(url)) throw Error('Relay must be an https:// URL')
    this.relay = url; localStorage.setItem('ruRelay', url); this.emit()
  }
  get endpoint() { return this.pairing?.endpoint || '' }

  async call(path, body = {}) {
    const res = await fetch(this.relay + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(this.pairing ? { Authorization: 'Bearer ' + this.pairing.owner } : {}) },
      body: JSON.stringify(body),
    })
    if (res.status === 404 && path.startsWith('/poll')) throw Object.assign(Error('This link expired. Create a new link.'), { expired: true })
    if (!res.ok) throw Error('Relay error ' + res.status)
    return res.json()
  }

  async pair() {
    if (this.pairing) return this.pairing
    this.status = 'connecting'; this.emit()
    try {
      const p = await this.call('/session')
      if (!p.token || !p.owner || !p.endpoint) throw Error('The relay did not return a pairing link')
      this.pairing = p
      localStorage.setItem(STORE, JSON.stringify(p))
      this.addLog('info', 'Private MCP link created')
      this.start()
      return p
    } catch (e) {
      this.status = 'error'; this.error = e.message === 'Failed to fetch' ? 'Cannot reach the relay. Check your internet connection.' : e.message
      this.emit(); throw e
    }
  }
  async disconnect() {
    const p = this.pairing
    this.stop()
    this.pairing = null
    localStorage.removeItem(STORE)
    this.status = 'offline'; this.emit()
    if (p) { try { await fetch(this.relay + '/revoke/' + p.token, { method: 'POST', headers: { Authorization: 'Bearer ' + p.owner, 'Content-Type': 'application/json' }, body: '{}' }) } catch { /* offline: link will simply stop responding */ } }
    this.addLog('info', 'Disconnected')
  }

  start() {
    if (this.timer) return
    this.status = 'waiting'; this.error = ''; this.emit()
    let delay = 1000
    const tick = async () => {
      if (!this.pairing) return
      try {
        const { pending } = await this.call('/poll/' + this.pairing.token)
        this.lastContact = Date.now()
        if (this.status !== 'waiting' && this.status !== 'busy') { this.status = 'waiting'; this.error = ''; this.emit() }
        delay = pending ? 150 : 1000
        if (pending && pending.expires > Date.now() && pending.id !== this.handled) await this.handle(pending)
      } catch (e) {
        if (e.expired) { this.addLog('error', e.message); this.stop(); this.pairing = null; localStorage.removeItem(STORE); this.status = 'offline'; this.emit(); return }
        this.status = 'error'; this.error = e.message === 'Failed to fetch' ? 'Relay unreachable — retrying…' : e.message
        this.emit()
        delay = Math.min(10000, delay * 1.8)
      }
      this.timer = setTimeout(tick, document.hidden ? Math.max(delay, 2500) : delay)
    }
    this.timer = setTimeout(tick, 50)
  }
  stop() { clearTimeout(this.timer); this.timer = null }

  async handle(p) {
    this.handled = p.id
    const label = summarize(p.args)
    let allow = true
    if (this.mode === 'ask' && this.askHandler) allow = await this.askHandler(p.args, label, p.expires)
    let result
    this.status = 'busy'; this.emit()
    if (!allow) { result = { error: 'The user declined this request in RuBlender.' }; this.addLog('denied', label) }
    else if (Date.now() > p.expires) { result = { error: 'Request expired before approval' }; this.addLog('error', label + ' (expired)') }
    else {
      try {
        result = await this.execute(p.args)
        this.addLog(result?.error ? 'error' : 'ok', label, result?.error)
      } catch (e) { result = { error: e.message }; this.addLog('error', label, e.message) }
    }
    try { await this.call('/resolve/' + this.pairing.token, { id: p.id, result }) }
    catch (e) { this.addLog('error', 'Could not deliver result: ' + e.message) }
    this.status = 'waiting'; this.emit()
  }
  addLog(kind, text, detail) {
    this.log.unshift({ kind, text, detail, time: new Date() })
    this.log.length = Math.min(this.log.length, 60)
    this.emit()
  }
}
