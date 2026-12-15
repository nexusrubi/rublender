// Writes Android/iOS launcher icons from resources/icon.png (1024×1024). Needs Pillow (Linux) or sips (macOS).
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process'
const source = 'resources/icon.png'
function image(target, size) {
  fs.mkdirSync(path.dirname(target), { recursive: true })
  const r = process.platform === 'darwin'
    ? spawnSync('sips', ['-s', 'format', 'png', '-z', String(size), String(size), source, '--out', target], { stdio: 'inherit' })
    : spawnSync('python3', ['-c', 'from PIL import Image; import sys; Image.open(sys.argv[1]).convert("RGB").resize((int(sys.argv[3]),int(sys.argv[3])),Image.Resampling.LANCZOS).save(sys.argv[2])', source, target, String(size)], { stdio: 'inherit' })
  if (r.status !== 0) throw Error('Icon conversion failed')
}
const ios = 'ios/App/App/Assets.xcassets/AppIcon.appiconset'
if (fs.existsSync(ios)) {
  const config = JSON.parse(fs.readFileSync(ios + '/Contents.json', 'utf8'))
  for (const item of config.images) if (item.filename) image(ios + '/' + item.filename, Math.round(parseFloat(item.size || '1024') * parseFloat(item.scale || '1')))
}
const root = 'android/app/src/main/res'
if (fs.existsSync(root)) {
  for (const [density, size] of Object.entries({ mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 }))
    for (const name of ['ic_launcher', 'ic_launcher_round', 'ic_launcher_foreground'])
      image(root + '/mipmap-' + density + '/' + name + '.png', name.endsWith('foreground') ? Math.round(size * 2.25) : size)
}
