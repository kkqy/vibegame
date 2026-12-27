import { flying } from '../shared/foes.ts'
import { move } from '../shared/motion.ts'
import { B, clamp, living, mergeInput, type Player, type Run } from '../shared/state.ts'
import { shotAim, shotInterval, startSkill, startUltimate } from '../shared/weapons.ts'
import type { Point } from '../shared/world.ts'

type Moving = Point & {id:number, hp?:number, online?:boolean}

function continuous(a:Moving,b:Moving) {
  return a.online!==false && b.online!==false && (a.hp??1)>0 && (b.hp??1)>0 &&
    Math.abs(a.x-b.x)<=58 && Math.abs(a.y-b.y)<=58
}

function adjacent(a:Run|undefined,b:Run):a is Run {
  return !!a && a.stage===b.stage && a.phase===b.phase && b.t>a.t && b.t-a.t<=6 && !b.waiting
}

function position<T extends Point>(actor:T,a:T,b:T,t:number) {
  return {...actor,x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}
}

// 队友脚下的影子在落台后才出现。冲刺残影沿画面里的移动方向，射击保留最新瞄准方向。
function companionPose(p:Player,a:Player,b:Player,t:number) {
  const pose=position(p,a,b,t)
  const y=Math.round(pose.y)
  pose.floor=a.floor>=0 && y===a.y ? a.floor : b.floor>=0 && y===b.y ? b.floor : -1
  pose.vx=a.vx+(b.vx-a.vx)*t
  if(!p.anim && !(p.input & B.fire)) pose.face=b.face
  pose.dash=pose.face*(b.x-a.x)>0 ? Math.round(a.dash+(b.dash-a.dash)*t) : 0
  return pose
}

export type MotionHistory={previous?:Run, older?:Run, delay:number}

export type PendingInput={seq:number, tick:number, before:number, mask:number}

// 从最近快照生成到本机按键送达，包含两个单程。最多预演四分之一秒。
export function predictionSteps(age:number,latency:number) {
  return clamp(Math.floor((age+latency)*.06)+1,1,15)
}

export function smoothFrame(s:Run,history:MotionHistory|undefined,age:number,latency:number,id:number,input:number,pending:PendingInput[]=[],continued=0) {
  const {previous:prev,older,delay=0}=history??{}
  if(!adjacent(prev,s)) return s
  const t=clamp(age*.06/(s.t-prev.t),0,1)
  // 连续两包同屏到达时，画面时间可能还在前一段。只在实收坐标间移动。
  const ageBehind=age-delay
  const delayed=clamp(ageBehind*.06/(s.t-prev.t),0,1)
  const earlier=adjacent(older,prev) ? older : undefined
  const back=earlier ? clamp(1+ageBehind*.06/(prev.t-earlier.t),0,1) : 1

  function tween<T extends Moving>(previous:T[],current:T[],past?:T[],place=position<T>,buffered=(o:T)=>true) {
    const from=new Map(previous.map(o=>[o.id,o]))
    const first=past && ageBehind<0 ? new Map(past.map(o=>[o.id,o])) : undefined
    return current.map(o=>{
      const a=from.get(o.id)
      if(!a || !continuous(a,o)) return o
      if(past && buffered(o)) {
        const b=first?.get(o.id)
        if(b && continuous(b,a)) return place(o,b,a,back)
        return place(o,a,o,delayed)
      }
      return place(o,a,o,t)
    })
  }
  const players=tween(prev.players,s.players,earlier?.players,companionPose)
  const index=s.players.findIndex(p=>p.id===id)
  const self=s.players[index]
  const lead=predictionSteps(age,latency)
  if(living(self) && s.offer?.player!==id) {
    const actor={...self}
    // 首包确认前，预演和服务器都从断线前一直按住的键开始。
    actor.input|=continued
    const view={...s,fx:[]}
    const end=s.t+lead
    let held=pending[0]?.before??input
    let next=0
    for(let tick=s.t+1;tick<=end;tick++) {
      // 与房间推进一致，帧间短按即使已经松开，也生效一次。
      let pressed=0
      while(next<pending.length && pending[next].tick<=tick) {
        const command=pending[next++]
        pressed|=command.mask & ~held
        held=command.mask
      }
      if(actor.cd) actor.cd--
      if(actor.slow) actor.slow--
      if(actor.shot) actor.shot--
      if(actor.haste) actor.haste--
      if(actor.skill) actor.skill--
      if(actor.ult) actor.ult--
      pressed|=held & ~actor.input
      actor.input=mergeInput(held,pressed)
      move(view,actor,actor.input,pressed)
      // 先按普攻目标转身。朔发动突袭时，有明确的左右输入就按该方向移动。
      if(actor.input & B.fire && !actor.shot) {
        actor.shot=shotInterval(view,actor)
        if(!actor.dash) actor.face=shotAim(view,actor).face
      }
      startSkill(view,actor,pressed)
      startUltimate(view,actor,pressed)
    }
    players[index]=actor
  }
  const foes=tween(prev.foes,s.foes,earlier?.foes,position,e=>!e.boss && !flying.has(e.kind))
  // 准星与危险区的蓄力进度对齐本机按键送达的时刻。保留锁定点，等服务器确认才出招。
  for(const [i,e] of foes.entries()) {
    if(e.boss && e.wind && (e.move===0 || e.move===2)) foes[i]={...e,wind:Math.max(1,e.wind-lead)}
  }
  const dangers=s.dangers.map(a=>a.owner<0 && a.time>0?{...a,time:Math.max(1,a.time-lead)}:a)
  return {...s,players,foes,dangers,bullets:tween(prev.bullets,s.bullets),drops:tween(prev.drops,s.drops)}
}
