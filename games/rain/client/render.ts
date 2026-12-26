import { heroes } from '../shared/catalog.ts'
import { bossMoves, signatures } from '../shared/foes.ts'
import { reviveGoal } from '../shared/run.ts'
import type { Point } from '../shared/world.ts'
import { edgeDirection, interaction, routeTarget } from './guidance.ts'
import { clamp, distance, living, near, type Player, type Run } from '../shared/state.ts'
import { bot, courier } from './heroes.ts'
import { enemyArt } from './beasts.ts'
import { background, particles } from './landscape.ts'
import { siteArt, tramArt, vaultArt } from './objects.ts'
import { cream, font, glint, glow, gold, ink, label, line, mint, noise, oval, rect, red, ring, type Pen } from './pixel.ts'
import { hintKey } from './input.ts'
import { settings } from './profile.ts'
import { field } from './ui.ts'

function warnings(c:Pen,s:Run,t:number) {
  for(const a of s.dangers) {
    const {x,y,radius:r}=a
    const color=a.owner>=0?mint:red
    const hot=a.time<=0
    if(a.shape==='turret'||a.shape==='beacon') {
      bot(c,x,y-15)
      rect(c,'#337389',x-5,y-5,10,4)
      continue
    }
    c.globalAlpha=a.time>82?.35:a.time>52?.7:1
    if(a.shape==='tide') {
      const start=x-322
      rect(c,hot?'#ff6f6999':'#f3275e37',start,y-r,606,r*2)
      for(const side of [-1,1]) {
        rect(c,hot?cream:color,start,y+side*r,606,2)
        for(let i=0;i<26;i++) {
          const xx=start+i*24+t%24
          line(c,hot?gold:red,xx,y+side*(r-3),xx+8,y+side*(r-8),2)
        }
      }
      if(hot) line(c,cream,start,y,start+606,y,3)
    } else if(a.shape==='pillar') {
      rect(c,a.owner>=0?'#6affa338':hot?'#ffe289ad':'#f3275e42',x-r,0,r*2,540)
      rect(c,color,x-r,0,2,540)
      rect(c,color,x+r,0,2,540)
      if(hot) {
        for(let i=0;i<18;i++) line(c,cream,x+Math.cos(t+i)*r,i*30,x+Math.cos(t+i+1)*r,(i+1)*30,4)
      }
    } else if(a.shape==='shock') {
      rect(c,hot?'#ff566393':'#ff527647',x-r,y-22,r*2,22)
      rect(c,color,x-r,y-2,r*2,3)
      for(let i=-r;i<r;i+=16) line(c,hot?cream:color,x+i,y,x+i+14,y-14,2)
    } else {
      oval(c,a.owner>=0?'#5affe328':hot?'#ff673871':'#ff416438',x,y,r)
      ring(c,color,x,y,r,0,Math.PI*2,2)
      if(hot) {
        for(let i=0;i<9;i++) {
          const a=t*.11+i*2.399
          rect(c,i%2?gold:cream,x+Math.cos(a)*r*.8,y+Math.sin(a)*r*.6,2,4)
        }
      } else ring(c,cream,x,y,r*Math.min(1,a.time/40))
    }
    if(!hot && a.owner<0 && a.time<=82) label(c,'!',x,y-22+(t%20<10?0:1),color)
    c.globalAlpha=1
  }
  for(const e of s.foes) if(e.wind) {
    if(e.boss) label(c,e.move===7?signatures[e.kind]:bossMoves[e.move],e.x,e.y+18,'#ffbe96')
    if (e.boss && e.move!==0 && e.move!==2) continue
    const length=Math.hypot(e.x-e.tx,e.y-e.ty)
    const startY=e.y-e.size
    for(let i=0;i<length;i+=7) {
      const f=i/length
      rect(c,i%2?red:'#ffadb9',e.x+(e.tx-e.x)*f,startY+(e.ty-startY)*f,3,1)
    }
    ring(c,red,e.tx,e.ty,8)
    glint(c,cream,e.tx,e.ty,4)
  }
}

function projectiles(c:Pen,s:Run,t:number) {
  for(const a of s.bullets) {
    const {x,y,vx,vy,size:r,color}=a
    if (a.owner<0) {
      oval(c,ink,x,y,r+1)
      oval(c,color,x,y,r)
      oval(c,cream,x,y,r-2)
      ring(c,color,x,y,r+3,t/8,t/8+2)
    } else if(a.style==='disc') {
      oval(c,ink,x,y,8)
      ring(c,gold,x,y,7,0,Math.PI*2,2)
      ring(c,cream,x,y,5,t*.46,t*.46+3,2)
      glint(c,cream,x,y)
    } else if(a.style==='hook') {
      const from=s.players.find(p=>p.id===a.owner)!
      line(c,ink,x,y,from.x,from.y-11,2)
      line(c,mint,x,y,from.x,from.y-11)
      oval(c,ink,x,y,7)
      ring(c,mint,x,y,5,.2,6.1,2)
      rect(c,cream,x-2,y-1,5,3)
    } else if(a.style==='bolt') {
      for(const d of [-1,1]) {
        line(c,d<0?'#e380ff':color,x,y,x+4*d,y-8,2)
        line(c,color,x+4*d,y-8,x-d,y-31)
        line(c,color,x-d,y-31,x+3*d,y-46)
      }
      glint(c,cream,x,y,4)
    } else if(a.style==='spear') {
      const dx=vx/580,dy=vy/580
      line(c,'#672d22',x,y,x-dx*27,y-dy*27,3)
      line(c,color,x,y,x-dx*24,y-dy*24,2)
      for(const d of [-1,1]) line(c,cream,x,y,x-dx*7+d*dy*5,y-dy*7-d*dx*5,2)
    } else if(a.style==='wave') {
      const angle=Math.atan2(vy,vx)
      ring(c,color,x,y,r,angle-1.45,angle+1.45,3)
      ring(c,cream,x,y,r+2,angle-1.13,angle+1.13,2)
    } else {
      line(c,color+'99',x,y,x-vx*.036,y-vy*.036,2)
      line(c,cream,x,y,x-vx*.017,y-vy*.017)
      if (a.style==='bomb'||a.style==='orb') {
        oval(c,ink,x,y,r+1)
        oval(c,color,x,y,r)
        glint(c,cream,x,y,2)
      } else {
        rect(c,color,x-2,y-1,5,3)
        rect(c,cream,x-1,y,3)
      }
    }
  }
}

function fx(c:Pen,s:Run) {
  for(const f of s.fx) {
    const {x,y,color,dx,dy,type}=f
    const u=1-f.ttl/(f.label?42:19)
    const opacity=Math.min(1,f.ttl/11)
    c.globalAlpha=opacity
    const hit=type==='hit'||type==='crit'
    if (type==='line') {
      const midX=(x+dx)/2+noise(f.id)*21-11
      const midY=(y+dy)/2-13
      line(c,color,x,y-12,midX,midY,2)
      line(c,color,midX,midY,dx,dy-12,2)
    } else if (type==='blast'||type==='ring') {
      const r=2+Math.max(9,dx)*(1-(1-u)**3)
      c.globalAlpha=opacity*.84
      if (!settings.reduced) {
        if(u<.26 && type==='blast') oval(c,color+'44',x,y-6,r)
        ring(c,color,x,y-6,r,0,Math.PI*2,u<.5?2:1)
        if(u<.6) ring(c,cream,x,y-6,r*.74)
      }
    } else if(type==='dash') {
      for(let i=0;i<5;i++) rect(c,color,x+dx*u*66,y-4-4*i,-dx*(10+noise(i)*35),1)
    } else if(type==='jump') {
      rect(c,color,x-10-13*u,y+4*u,9,2)
      rect(c,color,x+2+13*u,y+4*u,9,2)
    } else if(type==='spark' && u<.33) {
      glint(c,color,x+dx*18,y+dy*18,4)
      glint(c,'white',x+dx*21,y+dy*21,2)
    } else if(type==='slash') {
      const angle=dx===1?0:Math.PI
      ring(c,color,x,y-12,19+u*22,angle-1.6+u,angle+1.3+u,3)
    }
    if (!settings.reduced && (hit||type==='blast'||type==='loot'||type==='down'||type==='coin')) {
      const n=type==='blast'?15:hit?4:9
      for(let i=0;i<n;i++) {
        const a=f.id+i*2.4
        const d=u*(14+noise(i)*13)
        rect(c,color,x+Math.sin(a)*d,y-9+Math.cos(a)*d+u*u*9,2,2)
      }
    }
    if (f.label && (!hit||settings.numbers)) {
      c.globalAlpha=opacity
      if (hit) {
        const lane=Math.floor((s.t+f.ttl-42)/12)%3-1
        label(c,f.label,x+lane*27,y-18-u*44,color,type==='crit'?16:12)
      } else label(c,f.label,x,y-34-u*19,color)
    }
    c.globalAlpha=1
  }
}

function actor(c:Pen,s:Run,p:Player,t:number) {
  const h=heroes[p.hero]
  const {x,y}=p
  c.save()
  if (!p.online) c.globalAlpha=.45
  if (p.floor>=0) oval(c,'#08132785',x,y,11,2)
  if (p.inv && p.hp && s.time>118 && Math.floor(t/4)%2 && !settings.reduced) c.globalAlpha=.61
  if(p.ride) {
    rect(c,ink,x-6,y-39,13,17)
    rect(c,gold,x-4,y-37,9,14)
    oval(c,ink,x,y-36,5)
    oval(c,cream,x,y-36,3)
    rect(c,ink,x-9,y-3,19,5)
    rect(c,h.color,x-8,y-2,17,2)
  }
  if (p.dash) {
    c.globalAlpha=.31
    for(let i=1;i<4;i++) courier(c,p.hero,x-i*p.face*9,y,t,p.face,true,false,false,true)
    c.globalAlpha=1
  }
  if(p.shield) {
    ring(c,mint,x,y-14,20)
    ring(c,'#b7f7ff',x,y-14,19,t*.07,t*.07+2.1)
  }
  if(p.active || s.bag.sun) {
    const a=t*.08
    for(const r of [a,a+Math.PI]) {
      const xx=x+Math.cos(r)*33, yy=y-14+Math.sin(r)*21
      glow(c,xx,yy,13,h.color)
      glint(c,cream,xx,yy,4)
    }
  }
  courier(c,p.hero,x,y,t,p.face,Math.abs(p.vx)>12,p.floor<0,!!p.anim,!!p.dash,!p.hp,p.alt)
  if(p.hp && (p.id===0||s.bag.gun)) {
    const bx=x-p.face*22,by=y-29+Math.sin(t*.091)*2
    bot(c,bx,by,p.face)
    glow(c,bx,by+8,7,mint)
  }
  if (!p.online || !p.hp) {
    label(c,(p.id+1)+'P '+(!p.online?'离线':p.revive?'救援中':'待救'),x,y+19,red)
    rect(c,ink,x-18,y+7,36,5)
    rect(c,mint,x-17,y+8,p.revive*34/reviveGoal,3)
  } else if(s.players.length>1) {
    label(c,(p.id+1)+'P',x,y-44,h.light)
    rect(c,ink,x-14,y-36,28,4)
    rect(c,h.color,x-13,y-35,p.hp/p.max*26,2)
  } else if (s.time<190) {
    rect(c,h.color,x-4,y-42,9,2)
    rect(c,h.color,x-2,y-40,5,2)
    rect(c,cream,x,y-38,1,2)
  }
  c.restore()
}

const cameras=[{x:0,y:0},{x:0,y:0}]
const pen=field.getContext('2d',{alpha:false})!
let mapId=-1, divided=false

function drawView(s:Run,targets:Player[],index:number,left:number,top:number,w:number,h:number,reset:boolean,local:boolean) {
  const c=pen
  c.save()
  c.beginPath()
  c.rect(left,top,w,h)
  c.clip()
  c.translate(left,top)
  const touch=settings.touch && !divided
  const follow=targets.filter(living)
  if(!local && !follow.length) {
    const watching=s.players.find(living)
    if(watching) follow.push(watching)
  }
  const party=follow.length?follow:targets
  const cam=cameras[index]
  const centerX=party.reduce((n,p)=>n+p.x+p.vx*.12,0)/party.length
  const centerY=party.reduce((n,p)=>n+p.y,0)/party.length
  const tx=clamp(centerX-w*.46,0,s.stage.width-w)
  const ty=clamp(centerY-h*(touch && w>h?.53:.67),0,568-h)
  const smooth=settings.reduced?.22:.128
  cam.x+= (tx-cam.x) * (reset || Math.abs(tx-cam.x)>w*.7?1:smooth)
  cam.y+= (ty-cam.y) * (reset || Math.abs(ty-cam.y)>h*.88?1:smooth)
  const shake=settings.shake && !settings.reduced && s.fx.some(f=>f.type==='down' && f.ttl>32 && Math.abs(f.x-centerX)<w/2)
  const x=Math.max(0,Math.round(cam.x+(shake?Math.sin(s.t*4)*3:0)))
  const y=Math.max(0,Math.round(cam.y+(shake?Math.cos(s.t*2)*2:0)))
  const t=settings.reduced?Math.floor(s.t/5)*5:s.t
  background(c,s,x,y,w,h,settings.reduced)
  c.save()
  c.translate(-x,-y)
  if(s.phase!=='boss') tramArt(c,s,x,w,t)
  const vault=s.stage.vault
  if(vault && vault.x>x-100 && vault.x<x+w+100) vaultArt(c,s,t)
  for (const [i,o] of s.stage.sites.entries()) {
    const reach=i===s.station.active?112:55
    if(o.x<x-reach || o.x>x+w+reach || o.y<y-33 || o.y>y+h+100) continue
    if(s.phase==='boss' && o.kind!=='gate') continue
    if(o.kind==='lamp' && !s.vaultSeen) continue
    if(o.kind==='cache' && !party.some(p=>near(p,o,104,93))) continue
    siteArt(c,s,o,t,s.found.includes(i))
  }
  if(s.express) {
    const marks=s.stage.express!.rings
    const next=s.express.next
    for(let i=next;i<Math.min(next+2,marks.length);i++) {
      const a=marks[i],u=a.x,v=a.y-22
      const active=i===next
      const color=active?'#ffdb55':mint
      const radius=active?19:12
      c.globalAlpha=active?1:.6
      glow(c,u,v,34,color,.48)
      ring(c,ink,u,v,radius+1,0,Math.PI*2,3)
      ring(c,color,u,v,radius+1,0,Math.PI*2,2)
      ring(c,cream,u,v,radius-2,t*.09,t*.09+1.8)
      label(c,String(i+1),u,v,color,active?16:12)
      if(active) {
        for(let a=t*.052;a<t*.052+6;a+=Math.PI*.5) glint(c,cream,u+radius*Math.cos(a),v+radius*Math.sin(a),2)
      }
      c.globalAlpha=1
    }
  }
  for(const mark of s.station.marks) {
    const yy=mark.y+Math.sin(t*.09)*2
    glow(c,mark.x,yy,21,gold,.72)
    rect(c,ink,mark.x-7,yy-8,15,17)
    rect(c,cream,mark.x-6,yy-7,13,15)
    rect(c,'#e37832',mark.x-5,yy-6,11,12)
    glint(c,cream,mark.x,yy,3)
    ring(c,gold,mark.x,yy,12,t*.05,t*.05+4)
  }
  for(const a of s.drops) {
    const v=a.y+Math.sin(a.age*.14)*2
    if(a.type==='hp') glint(c,mint,a.x,v,4)
    else {
      oval(c,ink,a.x,v,4,4)
      oval(c,gold,a.x,v,3,3)
      rect(c,cream,a.x-1,v-2,2,3)
    }
  }
  warnings(c,s,t)
  for(const e of s.foes) if(e.x>x-78 && e.x<x+w+78) {
    enemyArt(c,e,t)
    if(e.id===s.station.target) {
      const yy=e.y-e.size*2-27
      rect(c,ink,e.x-9,yy-1,18,12)
      rect(c,gold,e.x-8,yy,16,10)
      line(c,ink,e.x-8,yy,e.x,yy+6)
      line(c,ink,e.x,yy+6,e.x+7,yy)
    }
  }
  for(const p of s.players) actor(c,s,p,t)
  projectiles(c,s,t)
  fx(c,s)
  c.restore()
  particles(c,s,x,y,w,h,settings.reduced)
  drawGuidance(c,s,targets,party[0],local,x,y,w,h,t)
  c.restore()
}

// 镜头可以跟随仍在战斗的队友，但只有本机实际操控的信使才显示按键。
function drawGuidance(c:Pen,s:Run,targets:Player[],watch:Player,local:boolean,x:number,y:number,w:number,h:number,t:number) {
  c.font='12px '+font
  // 同屏共用一套位置。交互提示先占位，队友标记和方向牌避开已有文字。
  const labels:{x:number,y:number,width:number}[]=[]
  function place(u:number,v:number,width:number,direction=1) {
    while(labels.some(a=>Math.abs(a.x-u)<(a.width+width)/2+2 && Math.abs(a.y-v)<22)) v+=direction*23
    labels.push({x:u,y:v,width})
    return v
  }

  const prompts=new Map<Point,{text:string,keys:string[],height:number}>()
  for(const p of targets) {
    if(!living(p)) continue
    const slot=local?p.id:0
    const touch=settings.touch && slot===0
    const cue=interaction(s,p)
    if(!cue) {
      const vault=s.stage.vault
      if(vault && !s.vaultSeen && settings.hints && Math.abs(p.x-vault.x)<60 && p.y===vault.y-76) {
        label(c,'['+(touch?'下落':hintKey(slot,3))+'] 岛下有微光',vault.x-x,vault.y-y-33,mint)
      }
      continue
    }
    let prompt=prompts.get(cue.target)
    if(!prompt) {
      prompt={text:cue.text,keys:[],height:cue.height}
      prompts.set(cue.target,prompt)
    }
    if(cue.action) {
      const key=touch?cue.action:hintKey(slot,8)
      prompt.keys.push((local && s.players.length>1?(p.id+1)+'P ':'')+'['+key+']')
    }
  }
  for(const [at,prompt] of prompts) {
    const keys=prompt.keys.join('  ')
    const kw=keys?Math.ceil(c.measureText(keys).width)+9:0
    const width=kw+Math.ceil(c.measureText(prompt.text).width)+14
    const fit=Math.min(w-6,width)
    const u=clamp(at.x-x,fit/2+3,w-fit/2-3)
    const v=place(u,clamp(at.y-y-prompt.height,31,h-28),fit,-1)
    c.save()
    c.translate(Math.round(u),Math.round(v))
    c.scale(fit/width,1)
    rect(c,ink+'f2',-width/2,-10,width,21)
    rect(c,keys?mint:gold,-width/2,10,width)
    if(keys) label(c,keys,(kw-width)/2+3,0,mint)
    label(c,prompt.text,kw/2,0,cream)
    c.restore()
  }

  function edge(at:Point,name:string,color:string) {
    const side=edgeDirection(at,x,y,w,h)
    if(!side) return false
    const text=name+' '+Math.ceil(distance(at,watch)/10)+'m'
    const width=Math.ceil(c.measureText(text).width)+23
    const dx=side==='left'?-1:side==='right'?1:0
    const dy=side==='up'?-1:side==='down'?1:0
    const u=dx<0?width/2:dx>0?w-width/2:clamp(at.x-x,w*.3,w*.7)
    const v=place(u,h*(dy<0?.19:dy>0?.78:.42),width,dy>0?-1:1)
    rect(c,ink+'eb',u-width/2,v-10,width,19)
    const sign=dx||dy
    const ax=u+sign*(width/2-8)
    for(const d of [-1,1]) line(c,color,ax+3*dx,v+3*dy,ax-2*dx+4*dy*d,v-2*dy+4*dx*d,2)
    label(c,text,u-sign*6,v,color)
    return true
  }

  if(!living(watch)) {
    const ally=s.players.find(living)
    if(ally) edge(ally,(ally.id+1)+'P',heroes[ally.hero].light)
    return
  }
  if(s.phase==='boss') {
    for(const e of s.foes) if(e.boss) {
      const move=e.move===7?signatures[e.kind]:bossMoves[e.move]
      edge(e,e.wind?move:'守卫',e.wind?'#ff9094':'#ffccae')
    }
  } else {
    const {aim,name,active}=routeTarget(s,watch)
    if(active && s.express) edge(s.stage.express!.rings[s.express.next],'金环',gold)
    if(!edge(aim,name,gold) && !active && !near(aim,watch,35,35)) {
      const u=aim.x-x
      const v=clamp(aim.y-y-('kind' in aim && aim.kind==='gate'?101:s.express?56:67)+Math.sin(t*.09)*2,10,h-12)
      for(const d of [-1,1]) {
        line(c,ink,u+d*5-1,v-1,u-1,v+4,4)
        line(c,gold,u+d*5,v,u,v+5,2)
      }
    }
  }
  for(const ally of s.players) {
    if(!ally.online) continue
    const who=(ally.id+1)+'P'
    if(!ally.hp) {
      edge(ally,who+' 待救','#ff9197')
    } else if(ally.mark) {
      const color=heroes[ally.hero].light
      const at=ally.mark
      const text=who+' '+at.title
      if(edge(at,text,color)) continue
      const width=Math.ceil(c.measureText(text).width)+10
      const u=clamp(at.x-x,width/2,w-width/2)
      const v=place(u,Math.min(h-17,at.y-y+20),width)
      rect(c,ink+'e8',u-width/2,v-8,width,16)
      label(c,text,u,v,color)
      glint(c,color,at.x-x,at.y-y,4)
    }
  }
}

export function drawPractice(c:Pen,s:Run) {
  c.save()
  c.imageSmoothingEnabled=false
  background(c,s,0,296,c.canvas.width,c.canvas.height,true)
  c.translate(0,-296)
  for(const e of s.foes) enemyArt(c,e,s.t)
  actor(c,s,s.players[0],s.t)
  projectiles(c,s,s.t)
  fx(c,s)
  c.restore()
}

export function drawRun(s:Run,local:boolean,id:number) {
  const ratio=innerWidth/innerHeight
  const h=ratio<1?Math.round(355/Math.max(.65,ratio)):Math.max(284,Math.round(322*Math.min(1.27,1.77/ratio)))
  const w=Math.round(h*ratio)
  if(field.width!==w||field.height!==h) {
    field.width=w
    field.height=h
    pen.imageSmoothingEnabled=false
  }
  const first=s.players.find(p=>p.id===id)??s.players[0]
  const other=s.players[1]
  const previous=divided
  divided=local && !!other && (Math.abs(first.x-other.x)>w*(divided?.48:.61) || Math.abs(first.y-other.y)>h*(divided?.32:.41))
  const reset=mapId!==s.stage.seed || previous!==divided || s.time<=2
  mapId=s.stage.seed
  if(divided) {
    const landscape=ratio>1.25
    const cutW=landscape?Math.floor(w/2):w, cutH=landscape?h:Math.floor(h/2)
    drawView(s,[first],0,0,0,cutW,cutH,reset,local)
    drawView(s,[other],1,landscape?cutW:0,landscape?0:cutH,cutW,cutH,reset,local)
    if (landscape) rect(pen,ink,cutW-1,0,3,h)
    else rect(pen,ink,0,cutH-1,w,3)
  } else {
    const focus=local?s.players:[first]
    drawView(s,focus,0,0,0,w,h,reset,local)
  }
}
