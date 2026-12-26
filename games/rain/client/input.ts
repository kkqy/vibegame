import { B, type Player } from '../shared/state.ts'
import { pingReadyAt } from '../shared/run.ts'
import { keyName, settings } from './profile.ts'

const buttons=[B.left,B.right,B.jump,B.down,B.fire,B.skill,B.ult,B.dash,B.use,B.ping]
const padLabels=['←','→','A','↓','X','Y','RB','B','↑','LT']
const usingPad=[false,false]

export function hintKey(slot:number,action:number) {
  return usingPad[slot]?padLabels[action]:keyName(settings.keys[slot][action])
}

const touches=new Map<number,number>()
const held=new Set<string>()
const tapped=new Set<string>()
const surface=document.querySelector<HTMLElement>('#touch')!
const lastPad:number[]=[]
let transient=0
const menuPad:boolean[]=[]
export function press(key:string) {
  if (!held.has(key)) tapped.add(key)
  held.add(key)
}
export function release(key:string) {
  held.delete(key)
}
export function clearInput() {
  held.clear()
  tapped.clear()
  touches.clear()
  transient=0
  for (const b of surface.children) b.classList.remove('pressed')
}
export function touchControls() {
  surface.innerHTML=['左','右','下落','跳跃','普攻','战技','绝技','冲刺','交互','标记'].map((label,i)=>
    `<button data-touch="${buttons[[0,1,3,2,4,5,6,7,8,9][i]]}" aria-label="${label}" class="pad pad-${i}">${i===0?'◀':i===1?'▶':label}</button>`).join('')
  for(const el of surface.querySelectorAll('button')) {
    el.onpointerdown=e=>{
      e.preventDefault()
      el.setPointerCapture(e.pointerId)
      const b=Number(el.dataset.touch)
      touches.set(e.pointerId,b)
      transient|=b
      el.classList.add('pressed')
    }
    el.onpointermove=e=>{
      const was=touches.get(e.pointerId)
      if(was!==B.left && was!==B.right) return
      const right=e.clientX>=surface.children[1].getBoundingClientRect().left
      touches.set(e.pointerId,right?B.right:B.left)
      surface.children[0].classList.toggle('pressed',!right)
      surface.children[1].classList.toggle('pressed',right)
    }
    el.onlostpointercapture=e=>{
      const button=touches.get(e.pointerId)
      touches.delete(e.pointerId)
      if(button===B.left || button===B.right) {
        surface.children[0].classList.remove('pressed')
        surface.children[1].classList.remove('pressed')
      }
      el.classList.remove('pressed')
    }
  }
}
export function updateTouch(player:Player,team:boolean,action:string) {
  const keys=surface.children as HTMLCollectionOf<HTMLButtonElement>
  surface.classList.toggle('down',!player.hp)
  keys[9].hidden=!team
  keys[8].classList.toggle('available',!!action)
  for(const [i,text] of [[8,action||'交互'],[9,player.hp?'标记':'呼救']] as const) {
    if(keys[i].textContent!==text) keys[i].textContent=keys[i].ariaLabel=text
  }
  for(const [i,frames] of [[5,player.skill],[6,player.ult],[7,player.cd],[9,Math.max(0,player.ping-pingReadyAt)]]) {
    const key=keys[i]
    const text=frames?(frames/60).toFixed(1):''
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
  return result
}

export function readInput(duo:boolean) {
  const result=[transient,0]
  const down=(k:string)=>held.has(k)||tapped.has(k)
  for(const code of touches.values()) result[0]|=code
  if(!duo && down('Space') && !settings.keys[0].includes('Space')) result[0]|=B.jump
  const pads=Array.from(navigator.getGamepads?.()??[]).filter((p):p is Gamepad=>p!==null)
  for(let n=0;n<(duo?2:1);n++) {
    for (const [i,k] of settings.keys[n].entries()) if (down(k)) result[n]|=buttons[i]
    const pad=duo && pads.length===1?(n===1?pads[0]:null):pads[n]
    const input=pad?controller(pad):0
    if(input) usingPad[n]=true
    else if(!pad || result[n]) usingPad[n]=false
    result[n]|=input
    if (settings.auto) result[n]|=B.fire
  }
  transient=0
  tapped.clear()
  return result
}

export function padCommand(owner?:number) {
  const pads=Array.from(navigator.getGamepads?.()??[]).filter((p):p is Gamepad=>p!==null)
  for (const [i,pad] of pads.entries()) {
    const input=controller(pad)
    const now=input & ~lastPad[i]
    lastPad[i]=input
    const up=pad.axes[1]<-.68
    const movedUp=up && !menuPad[i]
    menuPad[i]=up
    if (owner!==undefined && (pads.length===1?1:i)!==owner) continue
    if (now & B.cancel) return 'Escape'
    if (now & B.dash) return 'Backspace'
    if (now & B.jump) return 'Enter'
    if (now & B.reroll) return 'Tab'
    if (now & B.left) return 'ArrowLeft'
    if (now & B.right) return 'ArrowRight'
    if (now & B.down) return 'ArrowDown'
    if ((now & B.use) || movedUp) return 'ArrowUp'
  }
  return ''
}
