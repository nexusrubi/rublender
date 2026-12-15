import './styles/app.css'
import { App } from './ui/app.js'

const root = document.getElementById('app')
try {
  window.rublender = new App(root)
} catch (e) {
  console.error(e)
  root.innerHTML = `<div style="padding:24px;font:14px system-ui;color:#eee"><h2>RuBlender could not start</h2><p>${String(e.message).replace(/</g, '&lt;')}</p><p>WebGL is required. Try updating your browser or device.</p></div>`
}
// Keep the screen-reader / back-button from closing the app on Android
addEventListener('beforeunload', e => { if (window.rublender?.ed?.dirty) { e.preventDefault(); e.returnValue = '' } })
