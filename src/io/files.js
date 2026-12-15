// File delivery (web download / native share) and project storage (IndexedDB).

export const isNative = () => !!globalThis.Capacitor?.isNativePlatform?.()

function blobToBase64(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob) })
}

/** Save a file: native → app Documents + share sheet, web → download (or Web Share on mobile when available). */
export async function deliver(blob, filename) {
  if (!blob?.size) throw Error('Export is empty')
  filename = filename.replace(/[\\/:*?"<>|]+/g, '_')
  const cap = globalThis.Capacitor
  if (isNative()) {
    const fs = cap.Plugins?.Filesystem, share = cap.Plugins?.Share
    if (!fs) throw Error('Native file plugin unavailable')
    const data = await blobToBase64(blob)
    const saved = await fs.writeFile({ path: 'RuBlender/' + filename, data, directory: 'DOCUMENTS', recursive: true })
    if (share) { try { await share.share({ title: filename, url: saved.uri, dialogTitle: 'Share ' + filename }) } catch { /* user cancelled */ } }
    return { where: 'Documents/RuBlender/' + filename }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = filename
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
  return { where: 'Downloads/' + filename }
}
export const deliverText = (text, filename, type = 'text/plain') => deliver(new Blob([text], { type }), filename)

// ---------- IndexedDB project store ----------
let dbp
function db() {
  dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open('rublender', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('projects', { keyPath: 'id' })
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error)
  })
  return dbp
}
async function tx(mode, fn) {
  const d = await db()
  return new Promise((res, rej) => {
    const t = d.transaction('projects', mode), s = t.objectStore('projects')
    const req = fn(s)
    t.oncomplete = () => res(req?.result); t.onerror = () => rej(t.error)
  })
}
export const projects = {
  list: async () => (await tx('readonly', s => s.getAll()) || []).map(({ data, ...meta }) => meta).sort((a, b) => b.updated - a.updated),
  get: id => tx('readonly', s => s.get(id)),
  put: rec => tx('readwrite', s => s.put(rec)),
  remove: id => tx('readwrite', s => s.delete(id)),
}
