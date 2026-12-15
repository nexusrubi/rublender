// RuBlender logo generator: original crab mascot holding a 3D cube.
// node scripts/logo.mjs  → writes public/logo.svg, public/logo-holiday.svg, public/icon.svg, public/icon-holiday.svg
import fs from 'node:fs'

const f = n => +n.toFixed(1)
function shellPath(cx, cy, rx, ry, spikes = 9) {
  // spiky top half (angles 180°→360°), smooth belly below
  const pts = []
  const a0 = Math.PI * 1.04, a1 = Math.PI * 1.96, n = spikes * 2
  for (let i = 0; i <= n; i++) {
    const a = a0 + (a1 - a0) * i / n
    const r = i % 2 ? 1.13 : 1
    pts.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r])
  }
  const [sx, sy] = pts[0], [ex, ey] = pts[pts.length - 1]
  let d = `M${f(sx)},${f(sy)} ` + pts.slice(1).map(p => `L${f(p[0])},${f(p[1])}`).join(' ')
  d += ` C${f(ex + 14)},${f(cy + ry * .55)} ${f(cx + rx * .55)},${f(cy + ry * .95)} ${cx},${f(cy + ry * .95)}`
  d += ` C${f(cx - rx * .55)},${f(cy + ry * .95)} ${f(sx - 14)},${f(cy + ry * .55)} ${f(sx)},${f(sy)} Z`
  return d
}

export function mascot({ hat = false } = {}) {
  const cx = 256, cy = 268
  const shell = shellPath(cx, cy, 168, 112)
  const legs = [[-1, 0], [1, 0]].map(([s]) => [0, 1, 2].map(i => {
    const x0 = cx + s * (128 - i * 22), y0 = cy + 44 + i * 16
    const x1 = cx + s * (206 - i * 18), y1 = cy + 104 + i * 12
    return `<path d="M${x0},${y0} Q${cx + s * (196 - i * 16)},${y0 - 4} ${x1},${y1}"/>`
  }).join('')).join('')
  const cube = (x, y, s) => {
    const h = s * .58
    const T = [[x, y - h], [x + s, y], [x, y + h], [x - s, y]]
    const L = [[x - s, y], [x, y + h], [x, y + h + s * 1.08], [x - s, y + s * 1.08]]
    const R = [[x, y + h], [x + s, y], [x + s, y + s * 1.08], [x, y + h + s * 1.08]]
    const p = a => a.map(q => q.map(f).join(',')).join(' ')
    return `<g stroke="#eaf2ff" stroke-width="4" stroke-linejoin="round">
      <polygon points="${p(L)}" fill="url(#cubeL)"/><polygon points="${p(R)}" fill="url(#cubeR)"/><polygon points="${p(T)}" fill="url(#cubeT)"/></g>`
  }
  const claw = (s) => {
    // pincer: big lobe + finger, mirrored by s
    const x = cx + s * 92, y = 384
    return `<g transform="translate(${x},${y}) scale(${s},1)">
      <path d="M8,-34 C-30,-40 -52,-6 -38,22 C-26,46 14,44 30,22 L2,8 C-10,2 -8,-14 12,-14 Z" fill="url(#shellG)" stroke="#b8390a" stroke-width="5" stroke-linejoin="round"/>
      <path d="M12,-14 C24,-30 40,-30 46,-20 C36,-14 26,-10 14,-6 Z" fill="url(#shellG)" stroke="#b8390a" stroke-width="5" stroke-linejoin="round"/></g>`
  }
  const arms = [-1, 1].map(s => `<path d="M${cx + s * 150},${cy + 20} C${cx + s * 196},${cy + 70} ${cx + s * 170},${cy + 118} ${cx + s * 118},${cy + 116}"/>`).join('')
  const hatSvg = hat ? `
  <g transform="translate(4 26) rotate(-9 256 150)">
    <path d="M150,150 C160,70 250,22 330,36 C392,48 436,96 446,170 C430,140 408,120 380,122 C360,124 352,140 350,150 Z" fill="url(#hatG)"/>
    <path d="M196,96 C240,52 300,40 340,48" fill="none" stroke="#ff7b7b" stroke-width="8" stroke-linecap="round" opacity=".55"/>
    <rect x="132" y="132" width="246" height="44" rx="22" fill="url(#furG)"/>
    <circle cx="446" cy="182" r="28" fill="url(#furG)"/>
  </g>` : ''
  return `
  <defs>
    <linearGradient id="shellG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffa53a"/><stop offset=".55" stop-color="#f76d12"/><stop offset="1" stop-color="#d9480f"/></linearGradient>
    <linearGradient id="cubeT" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b9d4ff"/><stop offset="1" stop-color="#7fa8f0"/></linearGradient>
    <linearGradient id="cubeL" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4f86e0"/><stop offset="1" stop-color="#3561b5"/></linearGradient>
    <linearGradient id="cubeR" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f569e"/><stop offset="1" stop-color="#213f7a"/></linearGradient>
    <linearGradient id="hatG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff4747"/><stop offset="1" stop-color="#b3121b"/></linearGradient>
    <linearGradient id="furG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dfe6f0"/></linearGradient>
  </defs>
  <g fill="none" stroke="#d24a0c" stroke-width="15" stroke-linecap="round">${legs}</g>
  <path d="${shell}" fill="url(#shellG)" stroke="#f76d12" stroke-width="10" stroke-linejoin="round"/>
  <path d="M150,226 C190,190 250,180 300,186" fill="none" stroke="#ffd08a" stroke-width="10" stroke-linecap="round" opacity=".55"/>
  <g fill="#fff"><ellipse cx="208" cy="262" rx="27" ry="31"/><ellipse cx="304" cy="262" rx="27" ry="31"/></g>
  <g fill="#1b1b22"><circle cx="213" cy="266" r="17"/><circle cx="309" cy="266" r="17"/></g>
  <g fill="#fff"><circle cx="219" cy="258" r="6"/><circle cx="315" cy="258" r="6"/></g>
  <g fill="#ff5a6e" opacity=".45"><ellipse cx="166" cy="306" rx="17" ry="10"/><ellipse cx="346" cy="306" rx="17" ry="10"/></g>
  <path d="M236,310 Q256,328 276,310" fill="none" stroke="#6b1d00" stroke-width="7" stroke-linecap="round"/>
  ${cube(256, 378, 56)}
  <g fill="none" stroke="#d24a0c" stroke-width="20" stroke-linecap="round">${arms}</g>
  ${claw(-1)}${claw(1)}
  ${hatSvg}`
}

export function iconSVG({ hat = false, bg = true } = {}) {
  const back = bg ? `<defs><linearGradient id="bgG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#30323d"/><stop offset="1" stop-color="#17181d"/></linearGradient>
    <radialGradient id="glowG" cx=".5" cy=".55" r=".5"><stop offset="0" stop-color="#ff8a1f" stop-opacity=".38"/><stop offset="1" stop-color="#ff8a1f" stop-opacity="0"/></radialGradient></defs>
    <rect width="512" height="512" rx="112" fill="url(#bgG)"/><circle cx="256" cy="290" r="250" fill="url(#glowG)"/>` : ''
  const inner = `<g transform="translate(256 ${bg ? 262 : 256}) scale(${bg ? .9 : 1}) translate(-256 ${hat ? -262 : -280})">${mascot({ hat })}</g>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${back}${inner}</svg>`
}

if (import.meta.url === `file://${process.argv[1]}`) {
  fs.mkdirSync('public', { recursive: true })
  fs.writeFileSync('public/logo.svg', iconSVG({ bg: false }))
  fs.writeFileSync('public/logo-holiday.svg', iconSVG({ bg: false, hat: true }))
  fs.writeFileSync('public/icon.svg', iconSVG())
  fs.writeFileSync('public/icon-holiday.svg', iconSVG({ hat: true }))
  console.log('logos written')
}
