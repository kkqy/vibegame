import { player, readSave, saveKey, writeSave } from '#platform/session'
import { mix } from './audio.ts'
import { ending, type Run } from '../shared/state.ts'
import { restoreFrame, snapshot, type Frame } from '../shared/protocol.ts'
import type { Relic } from '../shared/relics.ts'

export const keyLabels = ['向左','向右','跳跃','下落','普攻','战技','绝技','冲刺','交互','标记']
export const defaults = [
  ['KeyA','KeyD','KeyW','KeyS','KeyJ','KeyK','KeyL','ShiftLeft','KeyE','KeyQ'],
  ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Comma','Period','Slash','ShiftRight','Enter','KeyP']
]
export function keyName(code:string) {
  const map:Record<string,string>={ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',ShiftLeft:'左 Shift',ShiftRight:'右 Shift',Space:'空格',Comma:'逗号',Period:'句点',Slash:'斜杠',Enter:'回车',Semicolon:'分号',Quote:'引号',Backquote:'~',Backslash:'反斜杠'}
  return map[code] || code.replace(/^Key|^Digit/,'')
}
export const settings = {
  reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,
  shake:true,numbers:true,auto:false,touch:matchMedia('(pointer: coarse)').matches,
  hints:true,volume:mix,keys:structuredClone(defaults)
}
type Stats = {
  seenIntro:boolean, races:number, trials: Record<string,number>, mastery: number[], relics: Relic[], areas: number[], diary: number[], replies:number[], foes: number[], combos: string[],
  victories: number, otherEnding:boolean, regularEnding:boolean, chartEnding:boolean, best:number, heroes:number[],
  runs: number, sails: number, kills:number, bosses:number, rescues:number, chests:number, secrets:number, fastest:number, rounds:string[], dispatch:Record<string,number>, stamps:number[]
}
export const book: Stats = {
  seenIntro:false,races:0,trials:{},mastery:[0],relics:[],areas:[],diary:[],replies:[],foes:[],combos:[],victories:0,otherEnding:false,regularEnding:false,chartEnding:false,best:0,heroes:[],
  runs:0,sails:0,kills:0,bosses:0,rescues:0,chests:0,secrets:0,fastest:0,rounds:[],dispatch:{},stamps:[]
}
const stored=readSave<Stats & {lastRound?:string}>('log')
if(stored?.lastRound) {
  stored.rounds=[stored.lastRound]
  delete stored.lastRound
}
Object.assign(book,stored)
Object.assign(settings,JSON.parse(localStorage.getItem(saveKey('settings'))||'{}'))
Object.assign(mix,settings.volume)
settings.volume=mix

export function saveSettings() {
  document.body.classList.toggle('still',settings.reduced)
  localStorage.setItem(saveKey('settings'),JSON.stringify(settings))
}

export function save(run:Run) {
  if(run.drill) return
  const slot=run.players.length===1?'single':'duo'
  writeSave(slot,run.phase==='won'||run.phase==='lost'?null:snapshot(run))
}

export function saved(slot:'single'|'duo') {
  const frame=readSave<Frame>(slot)
  return frame ? restoreFrame(frame) : null
}

export function voyages() {
  return [saved('single'),saved('duo')].filter(run=>run!==null)
}

function drillKey(region:number,difficulty:number,hero:number,alt=false) {
  return [region,difficulty,hero,Number(alt)].join('-')
}

export function drillRecord(kind:number,difficulty:number,hero:number,alt:boolean) {
  const ticks=book.trials[drillKey(kind,difficulty,hero,alt)]
  return ticks?(ticks/60).toFixed(2)+' 秒':'尚未击败'
}

export function logRun(r:Run,final=false,round?:string) {
  if(round && book.rounds.includes(round)) return
  if(r.drill) {
    if(final && r.phase==='won') {
      const p=r.players[0]
      const id=drillKey(r.stage.region,r.difficulty,p.hero,p.alt)
      book.trials[id]=Math.min(book.trials[id]??r.t,r.t)
      writeSave('log',book)
    }
    return
  }
  book.races|=r.stats.races??0
  book.mastery=[...new Set([...book.mastery,...r.stats.mastery])]
  book.relics=[...new Set([...book.relics,...r.loot])]
  book.areas=[...new Set([...book.areas,...r.visited])]
  book.diary=[...new Set([...book.diary,...r.diary])]
  book.replies=[...new Set([...book.replies,...r.replies])]
  book.foes=[...new Set([...book.foes,...r.bestiary])]
  book.combos=[...new Set([...book.combos,...r.stats.combos])]
  if (r.mode==='endless') book.best=Math.max(book.best,r.depth)
  if (final) {
    if(round) {
      // 每间房只能回看最后一轮。保留其他仍有席位的结算，方便跨房间重返。
      const [code]=round.split('-')
      book.rounds=book.rounds.filter(key=>{
        const [other]=key.split('-')
        return other!==code && player.matches.includes(other)
      })
      book.rounds.push(round)
    }
    if (r.rule && (r.mode==='endless' || r.phase==='won')) {
      const key=r.seed+r.mode+r.difficulty
      const best=book.dispatch[key]
      book.dispatch[key]=r.mode==='story'?Math.min(best||r.t,r.t):Math.max(best||0,r.depth)
      if(r.phase==='won' && !book.stamps.includes(r.rule)) book.stamps.push(r.rule)
    }
    book.runs++
    book.kills+=r.kills
    book.bosses+=r.bosses
    book.sails+=r.stats.sails
    book.chests+=r.stats.chests
    book.secrets+=r.secrets
    book.rescues+=r.players.reduce((n,p)=>n+p.rescues,0)
    if (r.phase==='won') {
      book.victories++
      if (ending(r)===2) book.chartEnding=true
      else if (ending(r)===1) book.otherEnding=true
      else book.regularEnding=true
      book.heroes=[...new Set([...book.heroes,...r.players.map(p=>p.hero)])]
      book.fastest=Math.min(book.fastest || r.t,r.t)
    }
  }
  writeSave('log',book)
}

export function duration(ticks: number) {
  const sec=Math.floor(ticks/60)
  return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0')
}
