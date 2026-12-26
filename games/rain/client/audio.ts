import type { Effect, Run } from '../shared/state.ts'

type Track = 'home' | 'coast' | 'guardian' | 'abyss'
type Cue = Effect['type'] | 'menu' | 'select' | 'error' | 'boss'
export const mix = { muted:false, music:47, sound:59 }

const tracks = new Map<Track, HTMLAudioElement>()
let current: Track = 'home'
let ctx: AudioContext | undefined
let noise: AudioBuffer
let last = 0
const times = new Map<Cue,number>()

export function unlockAudio() {
  if (!ctx) {
    ctx=new AudioContext()
    noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate)
    const samples=noise.getChannelData(0)
    for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1
  }
  if (ctx.state==='suspended') void ctx.resume()
  track(current)
}

export function track(name: Track) {
  current=name
  if (!ctx || mix.muted || !mix.music || document.hidden) return
  let player=tracks.get(name)
  if (!player) {
    player=new Audio('music/'+name+'.mp3')
    player.loop=true
    player.volume=0
    tracks.set(name,player)
  }
  if (player.paused) void player.play().catch(()=>{})
}

setInterval(()=>{
  for(const [name,player] of tracks) {
    const target = current===name && !mix.muted && !document.hidden ? mix.music/100:0
    const d=target-player.volume
    player.volume=Math.abs(d)<0.04 ? target : player.volume+Math.sign(d)*0.04
    if (!player.volume && !target && !player.paused) player.pause()
  }
},40)

export function refreshAudio() {
  if (mix.muted || document.hidden) {
    for(const player of tracks.values()) player.pause()
  } else track(current)
}

export function cue(key: Cue, pitch = 1) {
  if (!ctx || mix.muted || !mix.sound || document.hidden) return
  const audio=ctx
  const now=audio.currentTime
  if ((times.get(key)??-1)+0.045>now) return
  times.set(key,now)
  function play(type: OscillatorType|'noise', from:number, to:number, length:number, volume:number) {
    const env=audio.createGain()
    env.gain.setValueAtTime(0,now)
    env.gain.linearRampToValueAtTime(volume*mix.sound/100,now+0.005)
    env.gain.exponentialRampToValueAtTime(0.0001,now+length)
    env.connect(audio.destination)
    if (type==='noise') {
      const source=audio.createBufferSource()
      source.buffer=noise
      const filter=audio.createBiquadFilter()
      filter.type='bandpass'
      filter.frequency.setValueAtTime(from,now)
      filter.frequency.exponentialRampToValueAtTime(to,now+length)
      source.connect(filter).connect(env)
      source.start(now)
      source.stop(now+length)
    } else {
      const osc=audio.createOscillator()
      osc.type=type
      osc.frequency.setValueAtTime(from*pitch,now)
      osc.frequency.exponentialRampToValueAtTime(to*pitch,now+length)
      osc.connect(env)
      osc.start(now)
      osc.stop(now+length)
    }
  }
  switch(key) {
    case 'menu': play('sine',470,613,0.072,0.12); break
    case 'select': play('triangle',420,1070,0.19,0.22); break
    case 'ping': case 'revive': play('sine',1030,1390,0.4,0.22); break
    case 'jump':play('triangle',213,510,0.105,0.13);break
    case 'dash':case 'slash':play('noise',2800,170,0.25,0.31);break
    case 'spark':play('square',542,88,0.083,0.058);play('noise',1800,120,0.12,0.17);break
    case 'crit':play('triangle',1450,310,0.16,0.1);break
    case 'hit':play('noise',923,144,0.086,0.21);break
    case 'blast':play('noise',581,47,0.37,0.47);play('sine',142,38,0.28,0.23);break
    case 'down':case 'error':play('sawtooth',186,46,0.24,0.13);break
    case 'loot':play('sine',517,1380,0.68,0.17);play('triangle',1077,2190,0.45,0.068);break
    case 'coin': play('sine',1199,1631,0.14,0.12);break
    case 'ring':play('sine',490,484,0.74,0.13);play('sine',996,961,0.45,0.07);break
    case 'boss':play('sawtooth',76,54,0.9,0.13);play('noise',616,85,0.93,0.38);break
    case 'line':play('noise',3401,618,0.22,0.23);break
  }
}

export function playScene(run: Run, x: number) {
  const desired = run.phase==='boss' ? 'guardian' : run.phase==='won' || run.phase==='lost'?'home':run.detour?'abyss':'coast'
  if (desired!==current) {
    if (desired==='guardian') cue('boss')
    track(desired)
  }
  if (last>=run.uid) last=0
  for (const fx of run.fx) {
    if (fx.id<=last || Math.abs(fx.x-x)>403) continue
    const tone = fx.label==='日'?1:fx.label==='月'?1.25:fx.label==='星'?1.5:1
    cue(fx.type,tone)
  }
  last=run.uid-1
}
