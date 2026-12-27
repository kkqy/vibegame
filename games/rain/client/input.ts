import { B, mergeInput, type Player, type Run } from '../shared/state.ts'
import { areaSkillReady } from '../shared/weapons.ts'
import { pingReadyAt } from '../shared/run.ts'
import { cooldownText, dashWait } from './guidance.ts'
import { keyName, settings } from './profile.ts'

const buttons=[B.left,B.right,B.jump,B.down,B.fire,B.skill,B.ult,B.dash,B.use,B.ping]
const padLabels=['←','→','A','↓','X','Y','RB','B','↑','LT']
export const usingPad=[false,false]

export function hintKey(slot:number,action:number) {
  return usingPad[slot]?padLabels[action]:keyName(settings.keys[slot][action])
}

const touches=new Map<number,HTMLButtonElement>()
const held=new Set<string>()
const tapped=new Set<string>()
const surface=document.querySelector<HTMLElement>('#touch')!
const lastPad:number[]=[]
let transient=0
const menuPad:boolean[]=[]
const menuHeld:number[]=[]
export function press(key:string) {
  if (!held.has(key)) tapped.add(key)
  held.add(key)
}
export function release(key:string) {
  held.delete(key)
}
export function clearInput(keepHeld=false) {
  // 选遗物时仍会收到松手事件。保留原来按住的左右移动和普攻，不重放下落、交互或技能。
  for(const key of held) {
    if(!keepHeld || !settings.keys.some(row=>row[0]===key || row[1]===key || row[4]===key)) held.delete(key)
  }
  tapped.clear()
  for(const [id,key] of touches) {
    if(keepHeld && (Number(key.dataset.touch) & (B.left|B.right|B.fire))) continue
    touches.delete(id)
    key.classList.remove('pressed')
  }
  transient=0
}
export function touchControls() {
  surface.innerHTML=['左','右','下落','跳跃','普攻','战技','绝技','冲刺','交互','标记'].map((label,i)=>
    `<button data-touch="${buttons[[0,1,3,2,4,5,6,7,8,9][i]]}" aria-label="${label}" class="pad pad-${i}">${i===0?'◀':i===1?'▶':label}</button>`).join('')
  const keys=Array.from(surface.querySelectorAll('button'))
  const directions=keys.slice(0,3)
  function setTouch(id:number,key?:HTMLButtonElement) {
    const previous=touches.get(id)
    if(previous===key) return
    if(key) {
      touches.set(id,key)
      transient|=Number(key.dataset.touch)
      key.classList.add('pressed')
    } else touches.delete(id)
    if(previous && !Array.from(touches.values()).includes(previous)) previous.classList.remove('pressed')
  }
  for(const el of keys) {
    el.onpointerdown=e=>{
      e.preventDefault()
      el.setPointerCapture(e.pointerId)
      setTouch(e.pointerId,el)
    }
    el.onlostpointercapture=e=>setTouch(e.pointerId)
    if(!directions.includes(el)) continue
    el.onpointermove=e=>{
      if(!touches.has(e.pointerId)) return
      // 横竖屏下「下落」的位置不同。滑过键间空隙时保留原方向。
      const target=document.elementFromPoint(e.clientX,e.clientY)
      if(target instanceof HTMLButtonElement && directions.includes(target)) setTouch(e.pointerId,target)
    }
  }
}
export function updateTouch(s:Run,player:Player,action:string) {
  const keys=surface.children as HTMLCollectionOf<HTMLButtonElement>
  const team=s.players.length>1 && !s.waiting
  surface.classList.toggle('down',!player.hp)
  if(keys[9].hidden===team) keys[9].hidden=!team
  keys[5].classList.toggle('in-range',settings.hints && areaSkillReady(s,player))
  keys[8].classList.toggle('available',!!action)
  for(const [i,text] of [[8,action||'交互'],[9,player.hp?'标记':'呼救']] as const) {
    if(keys[i].textContent!==text) keys[i].textContent=keys[i].ariaLabel=text
  }
  for(const [i,frames] of [[5,player.skill],[6,player.ult],[7,dashWait(player)],[9,Math.max(0,player.ping-pingReadyAt)]]) {
    const key=keys[i]
    const text=cooldownText(frames)
    if(key.dataset.wait!==text) key.dataset.wait=text
  }
}

export function showTouch(visible:boolean) {
  surface.hidden=!visible||!settings.touch
  document.body.classList.toggle('touching',!surface.hidden)
}

function controller(pad:Gamepad) {
  const down=(n:number)=>pad.buttons[n]?.pressed
  let result=0
  if(down(14)||pad.axes[0]<-.36) result|=B.left
  if(down(15)||pad.axes[0]>.36) result|=B.right
  if(down(13)||pad.axes[1]>.71) result|=B.down
  if(down(12)) result|=B.use
  if(down(0)) result|=B.jump
  if(down(1)||down(4)) result|=B.dash
  if(down(2)||down(7)) result|=B.fire
  if(down(3)) result|=B.skill
  if(down(5)) result|=B.ult
  if(down(6)) result|=B.ping
  if(down(8)) result|=B.reroll
  if(down(9)) result|=B.cancel
  // 确认和返回也用于跳跃、交互、冲刺。菜单已用过的键，松开后才能再次操作。
  menuHeld[pad.index]&=result
  return result & ~menuHeld[pad.index]
}

export function readInput(duo:boolean) {
  const result=[0,0]
  for(const key of touches.values()) result[0]|=Number(key.dataset.touch)
  if(!duo && (held.has('Space')||tapped.has('Space')) && !settings.keys[0].includes('Space')) result[0]|=B.jump
  const pads=Array.from(navigator.getGamepads?.()??[]).filter((p):p is Gamepad=>p!==null)
  for(let n=0;n<(duo?2:1);n++) {
    let taps=n===0?transient:0
    for (const [i,k] of settings.keys[n].entries()) {
      if(held.has(k)) result[n]|=buttons[i]
      else if(tapped.has(k)) taps|=buttons[i]
    }
    const pad=duo && pads.length===1?(n===1?pads[0]:null):pads[n]
    const input=pad?controller(pad):0
    if(input || pad && menuHeld[pad.index]) usingPad[n]=true
    else if(!pad || result[n] || taps) usingPad[n]=false
    result[n]=mergeInput(result[n]|input,taps)
    if (settings.auto) result[n]|=B.fire
  }
  transient=0
  tapped.clear()
  return result
}

export function padCommand(mode:'play'|'menu'|'choice',owner?:number) {
  const pads=Array.from(navigator.getGamepads?.()??[]).filter((p):p is Gamepad=>p!==null)
  let command=''
  for (const [i,pad] of pads.entries()) {
    const input=controller(pad)
    const now=input & ~lastPad[i]
    lastPad[i]=input
    const up=pad.axes[1]<-.68
    const movedUp=up && !menuPad[i]
    menuPad[i]=up
    // 两只手柄都要记住菜单里新按的键。即使 1P 已确认，也不能把同帧的 2P 翻页当成购买。
    if (mode!=='play') menuHeld[pad.index]|=now
    if (command || owner!==undefined && (pads.length===1?1:i)!==owner) continue
    if (mode==='choice' && now) usingPad[owner??0]=true
    if (now & B.cancel) command='Escape'
    else if (now & B.dash) command='Backspace'
    else if (now & B.jump || mode==='choice' && (now & B.use)) command='Enter'
    else if (now & B.reroll) command='Tab'
    else if (mode==='choice' && now & B.skill) command='Digit0'
    else if (now & B.left) command='ArrowLeft'
    else if (now & B.right) command='ArrowRight'
    else if (now & B.down) command='ArrowDown'
    else if ((now & B.use) || movedUp) command='ArrowUp'
  }
  return command
}
