// Renders public/icon*.svg to PNGs for native/desktop icons (needs Playwright).  node scripts/logo-png.cjs
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path')
;(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1024, height: 1024 } })
  const jobs = [['public/icon.svg', 'resources/icon.png', true], ['public/icon-holiday.svg', 'resources/icon-holiday.png', true],
    ['public/icon.svg', 'resources/icon-square.png', false], ['public/icon-holiday.svg', 'resources/icon-holiday-square.png', false]]
  fs.mkdirSync('resources', { recursive: true })
  for (const [src, out, rounded] of jobs) {
    let svg = fs.readFileSync(src, 'utf8')
    if (!rounded) svg = svg.replace('rx="112"', 'rx="0"') // full-bleed for Android/iOS, which mask icons themselves
    await p.setContent(`<style>html,body{margin:0;background:transparent}</style>${svg.replace('<svg ', '<svg width="1024" height="1024" ')}`)
    await p.screenshot({ path: out, omitBackground: true })
  }
  await b.close(); console.log('pngs written')
})()
