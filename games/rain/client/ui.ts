import { player } from '#platform/session'
import { regions } from '../shared/catalog.ts'
import type { Run } from '../shared/state.ts'
import { icon, type Icon } from './icons.ts'
import { drift, wordmark } from './title.ts'
import { mix } from './audio.ts'

export const layer=document.querySelector<HTMLElement>('#layer')!
export const field=document.querySelector<HTMLCanvasElement>('#game')!
export const scene=document.querySelector<HTMLElement>('#title-scene')!
export const hud=document.querySelector<HTMLElement>('#hud')!
export const quick=document.querySelector<HTMLElement>('#quick')!
const wind=document.querySelector<HTMLCanvasElement>('#wind')!

export function escape(text:string) {
  return text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
}
export function tool(action:string, symbol:Icon, title:string) {
  return '<button class="tool" data-action="'+action+'" aria-label="'+title+'" title="'+title+'">'+icon(symbol)+'</button>'
}
export function toolbar() {
  const fs=!!document.fullscreenElement
  quick.innerHTML=tool('portal','back','返回游戏大厅')+tool('mute',mix.muted?'mute':'sound',mix.muted?'开启声音':'静音')+tool('fullscreen',fs?'collapse':'expand',fs?'退出全屏':'全屏')
}
export function home(voyages:Run[]) {
  const options:[string,Icon,string][]=[
    ['single','single','单人启程'],['duo','duo','本地双人'],['online','online',player.matches.length?'<span>联机合作<small>重返房间 · '+player.matches.length+'</small></span>':'联机合作'],
    ['archive','book','航海图鉴'],['settings','gear','游戏设置']
  ]
  if(voyages.length) {
    const [resume]=voyages
    const label=voyages.length>1?'单人 · 双人':(resume.players.length===1?'单人':'双人')+' · '+regions[resume.stage.region].name
    options.unshift(['resume','play',`<span>继续航程<small>${label}</small></span>`])
  }
  layer.innerHTML='<section class="home"><h1 class="wordmark" aria-label="余潮信使">'+
    '<canvas width="426" height="122"></canvas><div class="subtitle"><i></i><span>AFTERTIDE</span><i></i></div></h1>'+
    '<nav class="home-nav">'+options.map(([action,symbol,name],i)=>
      '<button data-action="'+action+'" class="main-choice'+(i===0?' selected':'')+'"><b>'+icon('play')+'</b>'+icon(symbol)+name+'</button>').join('')+
    '</nav></section><footer class="home-footer"><span><kbd>↑</kbd><kbd>↓</kbd> 选择</span><span><kbd>Enter</kbd> 确认</span><span class="version">'+escape(player.name)+'</span></footer>'
  wordmark(layer.querySelector('canvas')!)
  toolbar()
}

let lastTime=-100
export function windFrame(time:number,still:boolean) {
  if (scene.hidden || (time-lastTime<42 && !still)) return
  const w=Math.ceil(innerWidth/2.7), h=Math.ceil(innerHeight/2.7)
  if (wind.width!==w || wind.height!==h) {wind.width=w;wind.height=h}
  else if (still && lastTime===0) return
  lastTime=still?0:time
  drift(wind,lastTime/1000)
}

let timer=0
export function toast(message:string) {
  const div=document.querySelector<HTMLElement>('#toast')!
  div.textContent=message
  const clear=()=>{if(div.textContent===message) div.textContent=''}
  clearTimeout(timer)
  timer=window.setTimeout(clear,3100)
  return clear
}
