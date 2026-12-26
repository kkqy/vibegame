import { heroes, sidearms } from '../shared/catalog.ts'
import { advanceBullets } from '../shared/combat.ts'
import { spawn } from '../shared/foes.ts'
import { newRun } from '../shared/run.ts'
import { B, type Run } from '../shared/state.ts'
import { weapons } from '../shared/weapons.ts'
import { icon } from './icons.ts'
import { book, settings } from './profile.ts'
import { drawPractice } from './render.ts'
import { panel } from './screens.ts'
import { layer } from './ui.ts'

const practice:{ctx:CanvasRenderingContext2D,s:Run}[]=[]
let last=0

export function armory(hero:number,alt:boolean,lobby:boolean) {
  const h=heroes[hero]
  const other=sidearms[hero]
  const locked=!book.mastery.includes(hero)
  const choices=[[h.skills[0],h.tips[0]],[other.name,other.tip]]
  panel('武器箱 · '+h.name,'port',`<div class="armory">
    ${choices.map(([name,tip],i)=>{
      const active=Number(alt)===i
      const disabled=i===1 && locked
      return `<button data-action="equip:${i}" aria-pressed="${active}" style="--accent:${h.color}" ${disabled?'disabled':''}>
        <canvas width="268" height="98"></canvas>
        <span><strong>${name}</strong>${disabled?icon('lock'):active?icon('check')+' 已装备':'装备'}</span>
        <p>${tip}</p></button>`
    }).join('')}</div>
    <p class="workshop-note">${locked?'和「'+h.name+'」一起击败任意守卫，即可解锁'+other.name+'。':'两把武器只改变普通攻击。战技和绝技保持不变。'}
    ${lobby?'更换武器后需要重新准备。':''}</p>`,'medium')
  practice.length=0
  for(const [i,canvas] of Array.from(layer.querySelectorAll('canvas')).entries()) {
    const s=newRun({mode:'story',difficulty:1,seed:'工坊'},[{hero,id:0,name:h.name,alt:!!i}])
    s.time=300
    s.players[0].inv=0
    for(const [kind,x,y] of [[0,115,372],[1,167,333],[2,222,372]]) {
      const e=spawn(s,kind,x,y)
      e.hp=e.max=10000
      e.elite=0
      e.tx=x
    }
    practice.push({s,ctx:canvas.getContext('2d')!})
  }
  last=0
  practiceFrame(performance.now())
}

export function practiceFrame(now:number) {
  if(last && (settings.reduced || now-last<31)) return
  const count=last?Math.round(Math.min(now-last,90)*.06):12
  last=now
  for(const {s,ctx} of practice) {
    const p=s.players[0]
    for(let n=0;n<count;n++) {
      s.t++
      if(p.shot)p.shot--
      if(p.anim)p.anim--
      s.fx=s.fx.filter(f=>--f.ttl>0 && f.type!=='crit' && f.type!=='hit')
      for(const e of s.foes) {
        e.hp=e.max
        if(e.hit)e.hit--
        e.x+=(e.tx-e.x)*.03
        if(e.kind===1)e.y=333+Math.sin(s.t*.04)*15
      }
      weapons(s,p,B.fire,0,false)
      advanceBullets(s)
    }
    drawPractice(ctx,s)
  }
}
