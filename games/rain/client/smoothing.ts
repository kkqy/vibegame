import { move } from '../shared/motion.ts'
import { clamp, living, type Run } from '../shared/state.ts'
import type { Point } from '../shared/world.ts'

// 同伴与弹道在相邻快照间移动。过门、传送和坠海返场直接落到新位置。
function tween<T extends Point & {id:number}>(previous:T[],current:T[],t:number) {
  const from=new Map(previous.map(o=>[o.id,o]))
  return current.map(o=>{
    const a=from.get(o.id)
    if(!a || Math.abs(o.x-a.x)>58 || Math.abs(o.y-a.y)>58) return o
    return {...o,x:a.x+(o.x-a.x)*t,y:a.y+(o.y-a.y)*t}
  })
}

export function smoothFrame(s:Run,prev:Run|undefined,age:number,latency:number,id:number,input:number) {
  if(!prev || prev.stage!==s.stage || s.t<=prev.t || s.t-prev.t>6 || s.phase!==prev.phase || s.waiting) return s
  const t=clamp(age*.06/(s.t-prev.t),0,1)
  const players=tween(prev.players,s.players,t)
  const index=s.players.findIndex(p=>p.id===id)
  const self=s.players[index]
  if(living(self) && s.offer?.player!==id) {
    // 自己的移动用同一套碰撞规则预演最多 6 帧。伤害、拾取与技能结果仍由服务器决定。
    const frames=clamp(Math.round((age+latency/2)*.06),0,6)
    const actor={...self}
    const view={...s,fx:[]}
    for(let i=0;i<frames;i++) {
      move(view,actor,input,input & ~actor.input)
      actor.input=input
    }
    players[index]=actor
  }
  return {...s,players,foes:tween(prev.foes,s.foes,t),bullets:tween(prev.bullets,s.bullets,t),drops:tween(prev.drops,s.drops,t)}
}
