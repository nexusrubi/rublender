// RuBlender SFX — procedural sound-effect synth (no downloads) + playback manager.
// Every sound is described by a small JSON "recipe" so AIs can author sounds too.

const SR = 44100

/** Layer: { wave:'sine'|'square'|'saw'|'triangle'|'noise', f0, f1 (Hz sweep), t0 (start s), dur, vol,
 *          attack, decay (exp release), vibrato:{rate,depth}, filter:{type,freq,q}, arp:[semitones], arpRate } */
export const SFX_PRESETS = {
  Jump:      { layers: [{ wave: 'square', f0: 220, f1: 660, dur: 0.22, vol: 0.35, attack: 0.005, filter: { type: 'lowpass', freq: 3000 } }] },
  Coin:      { layers: [{ wave: 'square', f0: 988, f1: 988, dur: 0.08, vol: 0.3 }, { wave: 'square', f0: 1319, f1: 1319, t0: 0.08, dur: 0.28, vol: 0.3 }] },
  Laser:     { layers: [{ wave: 'saw', f0: 1600, f1: 120, dur: 0.25, vol: 0.3, filter: { type: 'lowpass', freq: 4000 } }] },
  Explosion: { layers: [{ wave: 'noise', dur: 1.2, vol: 0.9, attack: 0.002, filter: { type: 'lowpass', freq: 900, f1: 120 } }, { wave: 'sine', f0: 90, f1: 30, dur: 0.8, vol: 0.8 }] },
  Hit:       { layers: [{ wave: 'noise', dur: 0.12, vol: 0.6, filter: { type: 'bandpass', freq: 1400, q: 1 } }, { wave: 'sine', f0: 180, f1: 60, dur: 0.15, vol: 0.6 }] },
  Punch:     { layers: [{ wave: 'noise', dur: 0.18, vol: 0.7, filter: { type: 'lowpass', freq: 600 } }, { wave: 'triangle', f0: 120, f1: 40, dur: 0.2, vol: 0.7 }] },
  Powerup:   { layers: [{ wave: 'square', f0: 330, f1: 330, dur: 0.6, vol: 0.25, arp: [0, 4, 7, 12, 16, 19, 24], arpRate: 0.07, filter: { type: 'lowpass', freq: 5000 } }] },
  Whoosh:    { layers: [{ wave: 'noise', dur: 0.5, vol: 0.5, attack: 0.18, filter: { type: 'bandpass', freq: 400, f1: 2400, q: 2 } }] },
  Click:     { layers: [{ wave: 'square', f0: 1800, f1: 1200, dur: 0.03, vol: 0.3 }] },
  Footstep:  { layers: [{ wave: 'noise', dur: 0.09, vol: 0.5, filter: { type: 'lowpass', freq: 500 } }, { wave: 'sine', f0: 110, f1: 70, dur: 0.07, vol: 0.4 }] },
  Magic:     { layers: [{ wave: 'sine', f0: 880, f1: 880, dur: 1.0, vol: 0.2, arp: [0, 7, 12, 19, 24, 19, 12], arpRate: 0.06, vibrato: { rate: 7, depth: 12 } }, { wave: 'noise', dur: 0.9, vol: 0.12, attack: 0.3, filter: { type: 'highpass', freq: 6000 } }] },
  Heal:      { layers: [{ wave: 'triangle', f0: 523, f1: 523, dur: 0.8, vol: 0.3, arp: [0, 4, 7, 12], arpRate: 0.12, vibrato: { rate: 5, depth: 6 } }] },
  Hurt:      { layers: [{ wave: 'saw', f0: 400, f1: 150, dur: 0.3, vol: 0.3, vibrato: { rate: 30, depth: 40 }, filter: { type: 'lowpass', freq: 2000 } }] },
  Death:     { layers: [{ wave: 'square', f0: 500, f1: 60, dur: 1.1, vol: 0.25, vibrato: { rate: 8, depth: 20 }, filter: { type: 'lowpass', freq: 2500 } }] },
  Sword:     { layers: [{ wave: 'noise', dur: 0.3, vol: 0.4, attack: 0.05, filter: { type: 'bandpass', freq: 2500, f1: 6000, q: 4 } }, { wave: 'sine', f0: 2600, f1: 2400, t0: 0.05, dur: 0.5, vol: 0.12, vibrato: { rate: 40, depth: 30 } }] },
  Bell:      { layers: [{ wave: 'sine', f0: 880, f1: 880, dur: 1.6, vol: 0.35 }, { wave: 'sine', f0: 2200, f1: 2200, dur: 0.9, vol: 0.12 }, { wave: 'sine', f0: 3520, f1: 3520, dur: 0.4, vol: 0.06 }] },
  Blip:      { layers: [{ wave: 'triangle', f0: 660, f1: 880, dur: 0.07, vol: 0.35 }] },
  Error:     { layers: [{ wave: 'square', f0: 180, f1: 180, dur: 0.15, vol: 0.25 }, { wave: 'square', f0: 140, f1: 140, t0: 0.17, dur: 0.25, vol: 0.25 }] },
  Win:       { layers: [{ wave: 'square', f0: 523, f1: 523, dur: 1.0, vol: 0.22, arp: [0, 4, 7, 12, 7, 12, 16, 24], arpRate: 0.1, filter: { type: 'lowpass', freq: 4000 } }, { wave: 'triangle', f0: 131, f1: 131, dur: 1.0, vol: 0.3 }] },
  Splash:    { layers: [{ wave: 'noise', dur: 0.7, vol: 0.6, attack: 0.01, filter: { type: 'bandpass', freq: 1800, f1: 500, q: 0.8 } }] },
  Rumble:    { layers: [{ wave: 'noise', dur: 2.0, vol: 0.8, attack: 0.3, filter: { type: 'lowpass', freq: 160 } }] },
  Wind:      { layers: [{ wave: 'noise', dur: 3.0, vol: 0.4, attack: 0.8, filter: { type: 'bandpass', freq: 500, f1: 900, q: 3 } }] },
  Engine:    { layers: [{ wave: 'saw', f0: 55, f1: 70, dur: 2.0, vol: 0.3, vibrato: { rate: 18, depth: 6 }, filter: { type: 'lowpass', freq: 600 } }] },
  Thunder:   { layers: [{ wave: 'noise', dur: 0.15, vol: 1, filter: { type: 'highpass', freq: 1500 } }, { wave: 'noise', t0: 0.05, dur: 2.4, vol: 0.9, attack: 0.05, filter: { type: 'lowpass', freq: 400, f1: 90 } }] },
}
export const SFX_NAMES = Object.keys(SFX_PRESETS)

export function sfxDuration(recipe) {
  return Math.max(0.05, ...(recipe.layers || []).map(l => (l.t0 || 0) + (l.dur || 0.3)))
}

// --- simple biquad (RBJ cookbook) --------------------------------------------------------
function biquad(type, freq, q) {
  const w = 2 * Math.PI * Math.min(freq, SR * 0.45) / SR, a = Math.sin(w) / (2 * (q || 0.707)), c = Math.cos(w)
  let b0, b1, b2, a0 = 1 + a, a1 = -2 * c, a2 = 1 - a
  if (type === 'highpass') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0 }
  else if (type === 'bandpass') { b0 = a; b1 = 0; b2 = -a }
  else { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0 }
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0]
}

/** Render a recipe to Float32 mono samples (deterministic, runs anywhere — no AudioContext needed). */
export function synth(recipe) {
  const len = Math.ceil(sfxDuration(recipe) * SR) + 64, out = new Float32Array(len)
  let seed = 1234567
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1
  for (const L of recipe.layers || []) {
    const s0 = Math.floor((L.t0 || 0) * SR), n = Math.floor((L.dur || 0.3) * SR)
    const att = Math.max(1, (L.attack ?? 0.004) * SR), vol = L.vol ?? 0.4
    let ph = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0, coef = null, lastF = -1
    for (let i = 0; i < n && s0 + i < len; i++) {
      const t = i / n, sec = i / SR
      let f = (L.f0 ?? 440) * Math.pow((L.f1 ?? L.f0 ?? 440) / (L.f0 ?? 440), t)
      if (L.arp) f *= Math.pow(2, L.arp[Math.min(L.arp.length - 1, Math.floor(sec / (L.arpRate || 0.08)))] / 12)
      if (L.vibrato) f += Math.sin(sec * 2 * Math.PI * L.vibrato.rate) * L.vibrato.depth
      ph = (ph + f / SR) % 1
      let v
      switch (L.wave) {
        case 'square': v = ph < 0.5 ? 1 : -1; break
        case 'saw': v = ph * 2 - 1; break
        case 'triangle': v = 1 - 4 * Math.abs(ph - 0.5); break
        case 'noise': v = rnd(); break
        default: v = Math.sin(ph * 2 * Math.PI)
      }
      if (L.filter) {
        const ff = L.filter.f1 ? L.filter.freq * Math.pow(L.filter.f1 / L.filter.freq, t) : L.filter.freq
        if (!coef || (i & 63) === 0 && ff !== lastF) { coef = biquad(L.filter.type, ff, L.filter.q); lastF = ff }
        const y = coef[0] * v + coef[1] * x1 + coef[2] * x2 - coef[3] * y1 - coef[4] * y2
        x2 = x1; x1 = v; y2 = y1; y1 = y; v = y
      }
      const env = Math.min(1, i / att) * Math.pow(1 - t, L.decay ?? 1.6)
      out[s0 + i] += v * env * vol
    }
  }
  let peak = 0; for (const v of out) peak = Math.max(peak, Math.abs(v))
  if (peak > 0.98) for (let i = 0; i < len; i++) out[i] *= 0.98 / peak
  return out
}

export function wavBytes(samples, rate = SR) {
  const buf = new ArrayBuffer(44 + samples.length * 2), d = new DataView(buf)
  const w = (o, s) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)))
  w(0, 'RIFF'); d.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVEfmt ')
  d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true)
  d.setUint32(24, rate, true); d.setUint32(28, rate * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true)
  w(36, 'data'); d.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) d.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true)
  return new Uint8Array(buf)
}
export function wavDataURL(samples) {
  const b = wavBytes(samples); let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000))
  return 'data:audio/wav;base64,' + btoa(s)
}

/** Recipe for a sfx descriptor: preset name, explicit recipe, or nothing. */
export function recipeOf(sfx) {
  if (sfx.recipe?.layers) return sfx.recipe
  return SFX_PRESETS[sfx.preset] || SFX_PRESETS.Blip
}

// --- playback --------------------------------------------------------------------------
let ctx = null
const buffers = new Map() // key -> AudioBuffer
export function audioCtx() {
  if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; ctx = new C() }
  if (ctx.state === 'suspended') ctx.resume()
  return ctx
}

function keyOf(sfx) { return sfx.asset ? 'asset:' + sfx.asset : 'recipe:' + JSON.stringify(recipeOf(sfx)) }

/** Decode/synthesize an AudioBuffer for a sfx descriptor (cached). ed.assets holds imported audio dataURLs. */
export async function bufferFor(sfx, ed, c = audioCtx()) {
  if (!c) return null
  const k = keyOf(sfx)
  if (buffers.has(k)) return buffers.get(k)
  let buf
  if (sfx.asset) {
    const url = ed?.assets?.[sfx.asset]
    if (!url) return null
    const bin = await (await fetch(url)).arrayBuffer()
    buf = await c.decodeAudioData(bin)
    sfx.duration = buf.duration
  } else {
    const s = synth(recipeOf(sfx))
    buf = c.createBuffer(1, s.length, SR); buf.copyToChannel(s, 0)
  }
  buffers.set(k, buf)
  return buf
}

/** Play a sfx now. offset = seconds into the sound. dest = optional extra destination (video export). */
export async function playSfx(sfx, ed, { offset = 0, dest = null } = {}) {
  const c = audioCtx(); if (!c) return null
  const buf = await bufferFor(sfx, ed, c); if (!buf) return null
  const src = c.createBufferSource(); src.buffer = buf
  src.playbackRate.value = sfx.pitch || 1; src.loop = !!sfx.loop
  const g = c.createGain(); g.gain.value = sfx.volume ?? 1
  src.connect(g); g.connect(c.destination); if (dest) g.connect(dest)
  src.start(0, Math.max(0, offset) % buf.duration)
  live.add(src); src.onended = () => live.delete(src)
  return src
}
const live = new Set()
export function stopAllSfx() { for (const s of live) try { s.stop() } catch { } live.clear() }

/** Called on each timeline frame change while playing: fires sounds whose start frame was crossed. */
export function sfxTimelineTick(ed, prev, cur, dest = null) {
  if (cur < prev) { stopAllSfx(); prev = cur - 1 } // looped back
  for (const o of ed.nodes()) {
    const d = o.userData.rb
    if (d?.kind !== 'sound' || !o.visible || d.sfx.mute) continue
    const f = d.sfx.frame ?? ed.start
    if (f > prev && f <= cur) playSfx(d.sfx, ed, { offset: (cur - f) / ed.fps, dest })
  }
}

/** WAV of a sfx descriptor (for export / download). */
export async function sfxWav(sfx, ed) {
  if (sfx.asset) return await (await fetch(ed.assets[sfx.asset])).blob()
  return new Blob([wavBytes(synth(recipeOf(sfx)))], { type: 'audio/wav' })
}
