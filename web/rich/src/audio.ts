import { saveKey } from '../../session.ts'
import { cues, voices, type Cue } from './lines.ts'

export const prefs: Record<'music' | 'effect' | 'voice' | 'chat' | 'muted', number> = {
  music: 42,
  effect: 66,
  voice: 72,
  chat: 95,
  muted: 0,
  ...JSON.parse(localStorage.getItem(saveKey('isle-audio')) || '{}'),
}
let ctx: AudioContext
let castGain: GainNode
let musicGain: GainNode
let foley: AudioBuffer | undefined
// 每段拟音在文件中占 1.5 秒。表中依次为片段序号、起始播放速率和相对音量。
const effects: Record<string, [number, number, number]> = {
  roll: [0, 1.32, 0.95],
  coin: [1, 1.08, 0.72],
  pay: [1, 0.75, 0.52],
  home: [2, 1.36, 0.81],
  card: [3, 1.65, 0.82],
  trap: [4, 1.12, 0.9],
  route: [5, 1.24, 0.59],
  shield: [6, 0.92, 0.75],
}
const music = new Audio()
music.preload = 'none'
let track = ''
music.loop = true
const themes = ['day', 'sakura', 'glacier', 'day', 'dunes', 'night', 'forest', 'orbit']
let talking = false
// 人声优先。音乐和角色台词在有人发言时平滑降低，不改动玩家保存的音量。
export function mixMusic(speaking = talking) {
  talking = speaking
  if (!musicGain) return
  const level = prefs.muted ? 0 : (prefs.music / 100) * (track === 'night' ? 0.42 : 0.8)
  const listening = talking && prefs.chat > 0
  const backing = listening ? 0.29 : line && prefs.voice ? 0.53 : 1
  musicGain.gain.setTargetAtTime(level * backing, ctx.currentTime, listening ? 0.035 : 0.11)
  const voice = prefs.muted ? 0 : prefs.voice / 100
  castGain.gain.setTargetAtTime(voice * (listening ? 0.43 : 1), ctx.currentTime, 0.045)
}
export function volume() {
  mixMusic()
  localStorage.setItem(saveKey('isle-audio'), JSON.stringify(prefs))
}
export function soundtrack(map = -1) {
  const next = themes[map] ?? 'day'
  if (next !== track) {
    track = next
    music.src = '/rich/sound/' + next + '.mp3'
    volume()
  }
  if (ctx && music.paused && !document.hidden) void music.play().catch(() => {})
}
function enable() {
  if (!ctx) {
    ctx = new AudioContext()
    castGain = ctx.createGain()
    castGain.connect(ctx.destination)
    musicGain = ctx.createGain()
    musicGain.gain.value = 0
    ctx.createMediaElementSource(music).connect(musicGain).connect(ctx.destination)
    void fetch('/rich/sound/effects.mp3')
      .then((r) => r.arrayBuffer())
      .then((bytes) => ctx.decodeAudioData(bytes))
      .then((bank) => {
        foley = bank
      })
      .catch(() => {})
    volume()
  }
  if (ctx.state === 'suspended') void ctx.resume()
  if (track && music.paused) void music.play().catch(() => {})
}
document.addEventListener('pointerdown', enable)
document.addEventListener('keydown', enable)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    music.pause()
    stopLine()
  } else if (ctx) enable()
})
export function sound(name: string, speed = 1) {
  if (!ctx || prefs.muted || !prefs.effect) return
  if (foley && effects[name]) {
    const [index, rate, level] = effects[name]
    const source = ctx.createBufferSource(),
      gain = ctx.createGain()
    source.buffer = foley
    source.playbackRate.value = rate * (1 + 0.16 * (speed - 1))
    gain.gain.value = (level * prefs.effect) / 100
    source.connect(gain).connect(ctx.destination)
    source.start(0, index * 1.5, 1.5)
    return
  }
  const notes: Record<string, number[]> = {
    click: [520, 750],
    hop: [330],
    home: [330, 415, 494, 660],
    coin: [990, 1320, 1660],
    card: [550, 880, 1100],
    pay: [391, 311, 220],
    trap: [190, 110, 80],
    shield: [690, 920],
    roll: [240, 175, 290, 220, 300, 390, 250],
    out: [250, 168, 120],
    win: [523, 659, 784, 1046, 784, 1046, 1318],
    start: [392, 523, 659, 784],
    message: [720, 965],
    fork: [620, 970, 780],
    route: [480, 830],
  }
  const fast = ['roll', 'click', 'hop'].includes(name)
  notes[name]?.forEach((f, i) => {
    const time = ctx.currentTime + i * (fast ? 0.043 : 0.084)
    const osc = ctx.createOscillator(),
      gain = ctx.createGain()
    osc.type = name === 'roll' ? 'triangle' : 'sine'
    osc.frequency.setValueAtTime(f, time)
    osc.frequency.exponentialRampToValueAtTime(f * (name === 'roll' ? 0.47 : 1.15), time + 0.07)
    gain.gain.setValueAtTime(0.0001, time)
    gain.gain.exponentialRampToValueAtTime((fast ? 0.0008 : 0.00138) * prefs.effect, time + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + (fast ? 0.095 : 0.34))
    osc.connect(gain).connect(ctx.destination)
    osc.start(time)
    osc.stop(time + 0.36)
  })
}
const banks = new Map<number, Promise<AudioBuffer>>()
let line: AudioBufferSourceNode | undefined
export function stopLine() {
  line?.disconnect()
  line = undefined
  mixMusic()
}
export async function speak(hero: number, cue: Cue) {
  stopLine()
  if (!ctx || !voices[hero] || prefs.muted || !prefs.voice || document.hidden) return
  const source = ctx.createBufferSource()
  line = source
  if (!banks.has(hero)) {
    banks.set(
      hero,
      fetch('/rich/sound/voices/' + voices[hero] + '.mp3')
        .then((r) => r.arrayBuffer())
        .then((bytes) => ctx.decodeAudioData(bytes)),
    )
  }
  try {
    source.buffer = await banks.get(hero)!
    if (source !== line) return
    source.onended = () => {
      if (source === line) stopLine()
    }
    source.connect(castGain)
    mixMusic()
    source.start(0, cues.indexOf(cue) * 2.5, 2.5)
  } catch {
    if (source === line) stopLine()
    banks.delete(hero)
  }
}

let capture: AudioWorkletNode | undefined,
  stream: MediaStream | undefined,
  loaded = false
export async function openMic(send: (bytes: ArrayBuffer) => void, ended: () => void) {
  if (!navigator.mediaDevices?.getUserMedia || !ctx?.audioWorklet)
    throw new Error('请使用支持语音的浏览器，通过 HTTPS 或本机地址打开')
  if (!loaded) {
    await ctx.audioWorklet.addModule('/rich/capture.js')
    loaded = true
  }
  stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  })
  capture = new AudioWorkletNode(ctx, 'voice-capture')
  capture.port.onmessage = (e) => send(e.data)
  stream.getAudioTracks()[0].onended = ended
  ctx.createMediaStreamSource(stream).connect(capture).connect(ctx.destination)
}
const playback = new Map<number, number>()
export function closeMic() {
  stream?.getTracks().forEach((track) => track.stop())
  capture?.port.close()
  capture?.disconnect()
  stream = capture = undefined
}
export function hear(id: number, bytes: ArrayBuffer) {
  if (!ctx || ctx.state !== 'running' || !prefs.chat || prefs.muted) return
  const pcm = new Int16Array(bytes)
  const buffer = ctx.createBuffer(1, pcm.length, 16000)
  const out = buffer.getChannelData(0)
  for (let i = 0; i < pcm.length; i++) out[i] = ((pcm[i] / 32768) * prefs.chat) / 100
  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.connect(ctx.destination)
  const last = playback.get(id) ?? 0
  const time = last < ctx.currentTime || last > ctx.currentTime + 0.25 ? ctx.currentTime + 0.06 : last
  src.start(time)
  playback.set(id, time + buffer.duration)
}
