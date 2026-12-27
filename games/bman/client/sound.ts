import { saveKey } from '#platform/session'
import type { Effect, Game } from '../shared/world.ts'

export const prefs = {
  music: 55, effects: 70, mute: false, shake: !matchMedia('(prefers-reduced-motion: reduce)').matches, preview: true,
  ...JSON.parse(localStorage.getItem(saveKey('settings')) || '{}') as Partial<Record<'music' | 'effects', number> & Record<'mute' | 'shake' | 'preview', boolean>>,
}
type Track = 'theme' | 'meadow' | 'abyss' | 'arena' | 'boss'
let ctx: AudioContext, bus: GainNode, fx: GainNode, noise: AudioBuffer
let track: Track = 'theme'
let current: { source: AudioBufferSourceNode, gain: GainNode, track: Track } | undefined
let loading: Track | undefined
const stems = new Map<Track, AudioBuffer>()

export function volume() {
  localStorage.setItem(saveKey('settings'), JSON.stringify(prefs))
  if (!ctx) return
  bus.gain.setTargetAtTime(prefs.mute ? 0 : prefs.music / 100 * .64, ctx.currentTime, .025)
  fx.gain.setTargetAtTime(prefs.mute ? 0 : prefs.effects / 100 * .75, ctx.currentTime, .015)
}

export function wake() {
  if (!ctx) {
    ctx = new AudioContext()
    bus = ctx.createGain()
    fx = ctx.createGain()
    bus.connect(ctx.destination)
    fx.connect(ctx.destination)
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    volume()
    void play(track)
  }
  if (ctx.state === 'suspended') void ctx.resume()
}

export function score(g?: Game) {
  const song = !g ? 'theme' : g.mode === 'pvp' ? 'arena' : g.floor % 3 === 0 ? 'boss'
    : g.mode === 'endless' || g.chapter % 2 === 1 ? 'abyss' : 'meadow'
  if (song === track) return
  track = song
  if (ctx) void play(track)
}

async function play(next: Track) {
  if (current?.track === next || loading === next) return
  let buffer = stems.get(next)
  if (!buffer) {
    loading = next
    try {
      const response = await fetch('/bman/music/' + next + '.mp3')
      buffer = await ctx.decodeAudioData(await response.arrayBuffer())
      // 主菜单反复使用，其余曲目只保留当前一首的解码结果。
      if (next !== 'theme') for (const key of stems.keys()) if (key !== 'theme') stems.delete(key)
      stems.set(next, buffer)
    } catch {
      return
    } finally {
      if (loading === next) loading = undefined
    }
  }
  if (track !== next) return
  const t = ctx.currentTime
  if (current) {
    current.gain.gain.cancelScheduledValues(t)
    current.gain.gain.setTargetAtTime(0, t, .11)
    current.source.stop(t + .55)
  }
  const source = ctx.createBufferSource()
  const gain = ctx.createGain()
  source.buffer = buffer
  source.loop = true
  source.connect(gain).connect(bus)
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(1, t + .45)
  source.start()
  current = { source, gain, track: next }
}

function tone(freq: number, to: number, duration: number, level: number, wave: OscillatorType = 'square', delay = 0) {
  const t = ctx.currentTime + delay
  const o = ctx.createOscillator(), gain = ctx.createGain()
  o.type = wave
  o.frequency.setValueAtTime(freq, t)
  o.frequency.exponentialRampToValueAtTime(to, t + duration)
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(level, t + .006)
  gain.gain.exponentialRampToValueAtTime(.0001, t + duration)
  o.connect(gain).connect(fx)
  o.start(t)
  o.stop(t + duration)
}
function burst(pitch: number, duration: number, level: number) {
  const t = ctx.currentTime
  const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain()
  src.buffer = noise
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(pitch, t)
  filter.frequency.exponentialRampToValueAtTime(100, t + duration)
  gain.gain.setValueAtTime(level, t)
  gain.gain.exponentialRampToValueAtTime(.001, t + duration)
  src.connect(filter).connect(gain).connect(fx)
  src.start(t)
  src.stop(t + duration)
}
export function sfx(cue: Effect | 'tap' | 'hover' | 'lose' | 'go') {
  if (!ctx || prefs.mute) return
  switch (cue) {
    case 'tap': case 'guard': tone(530, 940, .14, .11); break
    case 'hover': tone(600, 660, .065, .07, 'triangle'); break
    case 'plant': tone(310, 72, .22, .28, 'triangle'); burst(1700, .07, .14); break
    case 'blast': case 'chain': burst(4200, .61, .8); tone(142, 30, .55, .47, 'sine'); tone(68, 36, .29, .2, 'triangle'); break
    case 'box': burst(2500, .18, .12); break
    case 'hit': tone(280, 66, .12, .16, 'sawtooth'); break
    case 'hurt': tone(384, 58, .3, .23, 'sawtooth'); burst(1850, .17, .21); break
    case 'defeat': tone(530, 45, .38, .18); break
    case 'dash': burst(6100, .29, .22); tone(100, 780, .16, .24, 'triangle'); break
    case 'ride': burst(1300, .12, .13); tone(100, 580, .24, .19, 'triangle'); break
    case 'pickup': tone(916, 1440, .16, .12); tone(1450, 1850, .14, .09, 'square', .1); break
    case 'warn': tone(370, 375, .18, .13); tone(370, 375, .18, .1, 'square', .19); break
    case 'lose': tone(260, 50, .9, .18, 'sawtooth'); break
    case 'clear': case 'revive': tone(410, 1660, .55, .21, 'triangle'); tone(825, 3300, .49, .1, 'sine', .12); break
    case 'go': tone(940, 945, .36, .18); break
  }
}
document.addEventListener('visibilitychange', () => {
  if (!ctx) return
  if (document.hidden) void ctx.suspend()
  else void ctx.resume()
})
