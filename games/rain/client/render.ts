import { heroes } from '../shared/catalog.ts'
import { bossMoves, signatures } from '../shared/foes.ts'
import { reviveGoal } from '../shared/run.ts'
import { weaponFace } from '../shared/weapons.ts'
import type { Point } from '../shared/world.ts'
import { aboveGoal, edgeDirection, interaction, playerTags, routeTarget, sameMark, spectateTarget, stampLanding, trialDirections } from './guidance.ts'
import { B, clamp, distance, living, near, type Player, type Run } from '../shared/state.ts'
import { bot, courier } from './heroes.ts'
import { enemyArt } from './beasts.ts'
import { background, particles } from './landscape.ts'
import { siteArt, tramArt, vaultArt } from './objects.ts'
import { cream, font, glint, glow, gold, ink, label, line, mint, noise, oval, rect, red, ring, type Pen } from './pixel.ts'
import { hintKey, updateTouch } from './input.ts'
import { settings } from './profile.ts'
import { field } from './ui.ts'

function warnings(c:Pen,s:Run,t:number,left:number,top:number,w:number,h:number) {
  const bottom=Math.min(top+h,540)
  for(const a of s.dangers) {
    const {x,y,radius:r}=a
    // 分屏时只画当前镜头里的光柱、浪尖和地刺。
    if(a.shape==='pillar' && (x+r+4<left || x-r>left+w)) continue
    if(a.shape==='tide' && (y+r+2<top || y-r>top+h)) continue
    if(a.shape==='fire' && (x+r+4<left || x-r>left+w || y+r+4<top || y-r>top+h)) continue
    const color=a.owner>=0?mint:red
    const hot=a.time<=0
    if(a.shape==='turret'||a.shape==='beacon') {
      bot(c,x,y-15)
      rect(c,'#337389',x-5,y-5,10,4)
      continue
    }
    // 多人的白夜极光常会锁定同一处。虚线标出命中宽度，避免填色叠加盖住敌方光柱。
    if(a.shape==='pillar' && a.owner>=0) {
      for(let v=(Math.floor(top/24)-1)*24+(t*2)%24;v<bottom;v+=24) {
        rect(c,mint,x-r,v,1,6)
        rect(c,mint,x+r,v,1,6)
      }
      const head=y-12-a.time*10
      rect(c,mint,x,head-31,1,31)
      glint(c,cream,x,head,5)
      continue
    }
    c.globalAlpha=a.time>82?.35:a.time>52?.7:1
    // 分批落下的招式保留完整边界，最后 36 帧才开始蓄力，最后 18 帧变亮。
    const charge=clamp(1-a.time/36,0,1)
    const light=a.time<=18?cream:red
    if(a.shape==='tide') {
      const start=x-322
      const begin=Math.max(0,Math.floor((left-start)/3)*3)
      const end=Math.min(606,left+w-start)
      rect(c,hot?'#ff6f6999':charge?'#720d3b80':'#f3275e37',start,y-r,606,r*2)
      for(const side of [-1,1]) {
        rect(c,hot?cream:color,start,y+side*r,606,2)
        const wave=y+side*(r-6-(hot?0:(r-11)*charge))
        for(let i=begin;i<end;i+=3) {
          const yy=wave+Math.round(Math.sin((i-t)*.17)*2.5)
          if(!hot && charge) rect(c,ink,start+i,yy-1,3,5)
          rect(c,hot?gold:light,start+i,yy,3,3)
        }
      }
      if(hot) line(c,cream,start,y,start+606,y,3)
    } else if(a.shape==='pillar') {
      rect(c,hot?'#ffe289ad':'#f3275e42',x-r,top,r*2,bottom-top)
      rect(c,color,x-r,top,2,bottom-top)
      rect(c,color,x+r,top,2,bottom-top)
      if(hot) {
        for(let i=Math.floor(top/30);i*30<bottom;i++) line(c,cream,x+Math.cos(t+i)*r,i*30,x+Math.cos(t+i+1)*r,(i+1)*30,4)
      } else if(charge) {
        const width=Math.round(r*charge)
        rect(c,'#c7184c77',x-width,top,width*2,bottom-top)
        for(let i=Math.floor(top/56)-1;i*56<bottom;i++) {
          const u=x+(i%2?-1:1)*width*.3, v=(i+charge)*56
          if(v+5<top || v-19>top+h) continue
          rect(c,ink,u-1,v-19,3,18)
          rect(c,light,u,v-18,1,17)
          for(let j=-3;j<=3;j++) {
            const h=5-Math.abs(j)
            rect(c,ink,u+j,v-h,1,h*2+1)
            if(h>2) rect(c,light,u+j,v-h+2,1,h*2-3)
          }
        }
      }
    } else if(a.shape==='shock') {
      // 震地的中心常被信使挡住。整段地面一起蓄力，窄屏只看见一截也能判断时机。
      const rise=Math.round(12*charge)
      rect(c,'#460e32a3',x-r,y-22,r*2,22)
      rect(c,hot?'#ff3f4b':'#ff36597d',x-r,y-4-rise,r*2,4+rise)
      rect(c,ink,x-r,y-2,r*2,4)
      rect(c,hot?cream:red,x-r,y-1,r*2,2)
      for(const side of [-1,1]) {
        const end=x+side*r
        rect(c,ink,end-2,y-23,4,25)
        rect(c,hot?cream:red,end-1,y-22,2,23)
        rect(c,cream,end-(side>0?6:1),y-22,7,2)
      }
      const count=Math.round(r/12)
      for(let i=0;i<count;i++) {
        const u=x-r+(i+.5)*2*r/count
        if(u+8<left || u-8>left+w) continue
        if(hot) {
          for(let j=-7;j<=7;j++) {
            const height=22-Math.abs(j)*2
            rect(c,Math.abs(j)<3?cream:gold,u+j,y-height,1,height)
          }
        } else {
          const v=y-10-rise
          for(const d of [-1,1]) line(c,ink,u-2,v-1,u+5*d-2,v+3,4)
          for(const d of [-1,1]) line(c,light,u-1,v,u+5*d-1,v+4,2)
        }
      }
    } else if(a.shape==='fire' && hot) {
      // 爆开后火圈还会反复造成伤害。火苗留在下沿，空出信使和来弹的位置。
      oval(c,'#ed402b70',x,y,r)
      ring(c,ink,x,y,r,0,Math.PI*2,3)
      ring(c,'#ff7443',x,y,r,0,Math.PI*2,2)
      const tick=settings.reduced?0:Math.floor(t/5)
      for(let i=-3;i<=3;i++) {
        const u=x+Math.round(i*r*.28)
        const v=y+Math.round(r*(.86-.052*i*i))
        const rise=9+Math.round(4*Math.sin(tick+i*2.4))
        rect(c,'#f53321',u-4,v-rise+3,9,rise-2)
        rect(c,'#ff922e',u-2,v-rise,5,rise)
        rect(c,gold,u,v-rise-3,2,rise)
        rect(c,cream,u-1,v-4,3,4)
      }
    } else {
      oval(c,a.owner>=0?'#5affe328':hot?'#ff673871':'#ff416438',x,y,r)
      ring(c,color,x,y,r,0,Math.PI*2,2)
      if(hot) {
        for(let i=0;i<9;i++) {
          const a=t*.11+i*2.399
          rect(c,i%2?gold:cream,x+Math.cos(a)*r*.8,y+Math.sin(a)*r*.6,2,4)
        }
      } else {
        ring(c,cream,x,y,r*Math.min(1,a.time/40))
        if(a.shape==='fire') {
          // 落点常在角色脚下，最后一圈收进角色背后时，两侧仍可看见预警。
          const offset=r-3-(r-17)*charge
          for(const d of [-1,1]) for(const v of [-1,1]) {
            line(c,ink,x+offset*d-2,y-2,x+(offset+5)*d-2,y+5*v-2,4)
            line(c,light,x+offset*d-1,y-1,x+(offset+5)*d-1,y+5*v-1,2)
          }
        } else if(a.owner<0 && a.time<=82) label(c,'!',x,y-22+(t%20<10?0:1),color)
      }
    }
    c.globalAlpha=1
  }
  for(const e of s.foes) if(e.wind) {
    if(e.boss) label(c,e.move===7?signatures[e.kind]:bossMoves[e.move],e.x,e.y+18,'#ffbe96')
    if (e.boss && e.move!==0 && e.move!==2) continue
    const length=Math.hypot(e.x-e.tx,e.y-e.ty)
    const startY=e.y-e.size
    for(let i=0;i<length;i+=7) {
      const f=i/length
      const x=e.x+(e.tx-e.x)*f, y=startY+(e.ty-startY)*f
      if(e.boss) rect(c,ink,x-1,y-1,5,3)
      rect(c,i%2?red:'#ffadb9',x,y,3,1)
    }
    // 锁定点通常落在信使身上。四角随蓄力合拢，躲开后仍留在原位。
    if(e.boss) {
      const r=17+Math.round(e.wind/5)
      for(const dx of [-1,1]) for(const dy of [-1,1]) {
        const x=e.tx+dx*r, y=e.ty+dy*r
        const color=e.wind<=18?cream:red
        rect(c,ink,x-2-(dx>0?5:0),y-2,9,4)
        rect(c,ink,x-2,y-2-(dy>0?5:0),4,9)
        rect(c,color,x-1-(dx>0?5:0),y-1,7,2)
        rect(c,color,x-1,y-1-(dy>0?5:0),2,7)
      }
    }
    ring(c,red,e.tx,e.ty,8)
    glint(c,cream,e.tx,e.ty,4)
  }
}

function friendlyShots(c:Pen,s:Run,t:number,left=0,w=c.canvas.width) {
  for(const a of s.bullets) {
    if(a.owner<0) continue
    // 给弹尾留出余量。钩索连着信使，钩头离屏时绳子仍可能穿过画面。
    if(a.style!=='hook' && (a.x<left-48 || a.x>left+w+48)) continue
    const {x,y,vx,vy,size:r,color}=a
    if(a.style==='disc') {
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

function enemyShots(c:Pen,s:Run,t:number) {
  for(const a of s.bullets) {
    if(a.owner>=0) continue
    const {x,y,size:r,color}=a
    oval(c,ink,x,y,r+1)
    oval(c,color,x,y,r)
    oval(c,cream,x,y,r-2)
    ring(c,color,x,y,r+3,t/8,t/8+2)
  }
}

// 四人同时施放绝技时，逐点画电光和爆炸波纹会卡顿。每条只描边一次。
function ripple(c:Pen,color:string,x:number,y:number,r:number,width=1) {
  c.beginPath()
  c.arc(x,y,r,0,Math.PI*2)
  c.strokeStyle=color
  c.lineWidth=width
  c.stroke()
}

function fx(c:Pen,s:Run,left=0,top=0,w=c.canvas.width) {
  const bosses=s.phase==='boss'?s.foes.filter(e=>e.boss):[]
  const headroom=field.width<field.height?146:114
  const hits:Point[]=[]
  const captions:{x:number,y:number,label:string}[]=[]
  for(const f of s.fx) {
    const {x,y,color,dx,dy,type}=f
    const u=1-f.ttl/(f.label?42:19)
    const opacity=Math.min(1,f.ttl/11)
    c.globalAlpha=opacity
    const hit=type==='hit'||type==='crit'
    if (type==='line') {
      const midX=(x+dx)/2+noise(f.id)*21-11
      const midY=(y+dy)/2-13
      c.beginPath()
      c.moveTo(x,y-12)
      c.lineTo(midX,midY)
      c.lineTo(dx,dy-12)
      c.lineWidth=2
      c.strokeStyle=color
      c.stroke()
    } else if (type==='blast'||type==='ring') {
      const r=2+Math.max(9,dx)*(1-(1-u)**3)
      c.globalAlpha=opacity*.84
      if (!settings.reduced) {
        if(u<.26 && type==='blast') oval(c,color+'44',x,y-6,r)
        ripple(c,color,x,y-6,r,u<.5?2:1)
        if(u<.6) ripple(c,cream,x,y-6,r*.74)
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
        // 竖屏的血条在地点下方。给两行血条留空，让双守卫的伤害从各自身侧升起。
        const yy=s.phase==='boss'?Math.max(top+headroom,y-18)-u*57:y-18-u*44
        const boss=bosses.findIndex(e=>e.id===f.target)
        let xx=x+lane*27
        if(boss>=0) {
          const right=x<left+80 || (boss===1 && x<left+w-80)
          xx=x+(right?56:-56)
          const other=hits.find(p=>near(p,{x:xx,y:yy},36,14))
          if(other) xx=other.x+(xx<other.x?-38:38)
          hits.push({x:xx,y:yy})
        }
        label(c,f.label,xx,yy,color,type==='crit'?16:12)
      } else if(type==='text' && f.label.endsWith('P 落水')) {
        // 一起回岸时只在身侧写一行，给头顶的编号和设施提示留空。
        const group=s.fx.filter(g=>g.label?.endsWith('P 落水') && near(f,g,40,23))
        if(group.at(-1)===f && x>=left && x<=left+w) {
          const people=group.map(g=>g.label.split(' ')[0]).sort().join(' ')
          const right=x<left+Math.min(130,w/2)
          label(c,people+' 落水',x+(right?50:-38),y-15-u*12,color,12,right?'left':'right')
        }
      } else if(type==='revive') {
        // 复苏时亮起十字，留出头顶的编号和设施提示。
        for(const side of [-1,1]) {
          const xx=x+side*19,yy=y-12-(settings.reduced?6:u*16)
          rect(c,ink,xx-5,yy-2,11,5)
          rect(c,ink,xx-2,yy-5,5,11)
          rect(c,color,xx-4,yy-1,9,3)
          rect(c,color,xx-1,yy-4,3,9)
        }
      } else if(type==='loot' || s.players.length>1) {
        // 共享遗物只写一次，同时领取的奖励和近距离释放的绝技分行显示。
        const side=type==='down' || type==='heal'
        const xx=side?x+(x<left+70?54:-54):x
        let v=y-(side?18:s.players.length>1?60:40)-u*19
        if(type!=='loot' || !captions.some(a=>a.label===f.label && near(a,{x:xx,y:v},70,38))) {
          while(captions.some(a=>near(a,{x:xx,y:v},type==='text'?50:70,15))) v-=16
          captions.push({x:xx,y:v,label:f.label})
          label(c,f.label,xx,v,color)
        }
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
  const face=weaponFace(s,p)
  courier(c,p.hero,x,y,t,face,Math.abs(p.vx)>12,p.floor<0,!!p.anim,!!p.dash,!p.hp,p.alt)
  if(p.hp && (p.id===0||s.bag.gun)) {
    const bx=x-face*22,by=y-29+Math.sin(t*.091)*2
    bot(c,bx,by,face)
    glow(c,bx,by+8,7,mint)
  }
  if (s.players.length===1 && s.time<190) {
    rect(c,h.color,x-4,y-42,9,2)
    rect(c,h.color,x-2,y-40,5,2)
    rect(c,cream,x,y-38,1,2)
  }
  c.restore()
}

const cameras=[{x:0,y:0},{x:0,y:0}]
const pen=field.getContext('2d',{alpha:false})!
let mapId=-1, divided=false
let watching:number|undefined

function drawView(s:Run,targets:Player[],index:number,left:number,top:number,w:number,h:number,reset:boolean,local:boolean) {
  const c=pen
  c.save()
  c.beginPath()
  c.rect(left,top,w,h)
  c.clip()
  c.translate(left,top)
  // 分屏触键和竖屏的 2P 技能栏会挡住低处的灯阵，镜头允许多露出一段海面。
  const portrait=settings.touch && w<h
  const touch=settings.touch && (divided ? top>0 || h===field.height : w>h || portrait && innerHeight<=760)
  const compact=divided?touch:portrait && (touch || targets.length>1)
  const spectator=!local && !targets[0].hp?spectateTarget(s,targets[0],reset?undefined:watching):undefined
  watching=spectator?.id
  const follow=spectator?[spectator]:targets.filter(living)
  const party=follow.length?follow:targets
  const cam=cameras[index]
  const centerX=party.reduce((n,p)=>n+p.x+p.vx*.12,0)/party.length
  const centerY=party.reduce((n,p)=>n+p.y,0)/party.length
  const tx=clamp(centerX-w*.46,0,s.stage.width-w)
  // 高台和滑索紧贴画面顶端，向上多看一段天空，让交互键避开体力栏和地点牌。
  const topLimit=s.phase==='boss'?0:clamp(centerY-210,-128,0)
  // 视野较矮的横屏多露出守卫蓄力的位置，同时把信使留在触键上方。
  const shortFight=s.phase==='boss' && h<=350 && field.width>field.height
  const focusY=!touch ? .67 : shortFight ? .59 : .53
  const ty=clamp(centerY-h*focusY,topLimit,(compact?676:568)-h)
  const smooth=settings.reduced?.22:.128
  cam.x+= (tx-cam.x) * (reset || Math.abs(tx-cam.x)>w*.7?1:smooth)
  cam.y+= (ty-cam.y) * (reset || Math.abs(ty-cam.y)>h*.88?1:smooth)
  const shake=settings.shake && !settings.reduced && s.fx.some(f=>f.type==='down' && f.ttl>32 && Math.abs(f.x-centerX)<w/2)
  const x=Math.max(0,Math.round(cam.x+(shake?Math.sin(s.t*4)*3:0)))
  const y=Math.round(cam.y+(shake?Math.cos(s.t*2)*2:0))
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
  const landing=settings.hints && stampLanding(s,targets)
  if(landing) {
    const u=landing.x,v=landing.y
    rect(c,ink,u-12,v-2,25,6)
    rect(c,gold,u-11,v,23,2)
    const lift=v-5+Math.sin(t*.09)
    for(const d of [-1,1]) {
      line(c,ink,u+d*5-2,lift-2,u-2,lift-7,5)
      line(c,gold,u+d*5-1,lift-1,u-1,lift-6,3)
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
  warnings(c,s,t,x,y,w,h)
  for(const e of s.foes) if(e.x>x-78 && e.x<x+w+78) {
    enemyArt(c,e,t)
    if(e.id===s.station.target) {
      const yy=e.y-e.size*2-27
      rect(c,ink,e.x-9,yy-1,18,12)
      rect(c,gold,e.x-8,yy,16,10)
      line(c,ink,e.x-8,yy,e.x,yy+6)
      line(c,ink,e.x,yy+6,e.x+7,yy)
    } else if(s.trial>0 && e.elite && e.hp>0) {
      const yy=e.y-e.size*2-19
      for(let i=-5;i<=5;i++) {
        const r=5-Math.abs(i)
        rect(c,ink,e.x+i,yy-r,1,2*r+1)
        if(r>1) rect(c,'#ff9cae',e.x+i,yy-r+2,1,2*r-3)
      }
    }
  }
  // 信使站在友方弹幕与特效前，飞近的敌弹最后绘制，保留完整的外圈。
  friendlyShots(c,s,t,x,w)
  fx(c,s,x,y,w)
  const focus=party[0]
  for(const p of s.players) if(p!==focus && p.x>x-78 && p.x<x+w+78) actor(c,s,p,t)
  actor(c,s,focus,t)
  enemyShots(c,s,t)
  c.restore()
  particles(c,s,x,y,w,h,settings.reduced)
  drawGuidance(c,s,targets,focus,local,x,y,w,h,t)
  c.restore()
  return spectator
}

// 镜头可以跟随仍在战斗的队友，但只有本机实际操控的信使才显示按键。
function drawGuidance(c:Pen,s:Run,targets:Player[],watch:Player,local:boolean,x:number,y:number,w:number,h:number,t:number) {
  c.font='12px '+font
  // 同屏共用一套位置。交互提示先占位，队友标记和方向牌避开已有文字。
  const labels:{x:number,y:number,width:number}[]=[]
  function place(u:number,v:number,width:number,direction=1,extra=0) {
    for(;;) {
      const hit=labels.find(a=>Math.abs(a.x-u)<(a.width+width)/2+2 && a.y>v-22 && a.y<v+extra+22)
      if(!hit) break
      v=direction>0?hit.y+23:hit.y-23-extra
    }
    labels.push({x:u,y:v,width})
    return v
  }

  if(s.players.length>1) {
    for(const {p,x:u,width} of playerTags(s.players,x,w)) {
      const v=p.y-y
      const name=(p.id+1)+'P'
      if(!living(p)) {
        const status=!p.online?'离线':p.revive && !s.waiting?'救援中':'待救'
        label(c,name+' '+status,u,v+19,red)
        rect(c,ink,u-18,v+7,36,5)
        rect(c,mint,u-17,v+8,p.revive*34/reviveGoal,3)
        labels.push({x:u,y:v+19,width})
      } else {
        const hero=heroes[p.hero]
        rect(c,ink+'d9',u-11,v-51,22,15)
        label(c,name,u,v-44,hero.light)
        rect(c,ink,u-11,v-36,22,4)
        rect(c,hero.color,u-10,v-35,p.hp/p.max*20,2)
        labels.push({x:u,y:v-42,width})
      }
    }
    if(!local && living(targets[0])) {
      const u=watch.x-x,v=watch.y-y+2
      for(let i=0;i<3;i++) rect(c,ink,u-i*2-2,v+i-1,i*4+5,3)
      for(let i=0;i<3;i++) rect(c,cream,u-i*2,v+i,i*4+1)
    }
  }

  const prompts=new Map<Point,{text:string,detail?:string,note?:string,keys:string[],height:number}>()
  const first=targets[0]
  // 在同一座岛收集邮戳时先指路向上，收齐后恢复向下探索的提示。
  const collecting=s.station.marks.length && s.stage.sites[s.station.active].x===s.stage.vault?.x
  const vault=settings.hints && !collecting && !s.vaultSeen && s.phase!=='boss' && s.stage.vault
  const descend:string[]=[]
  for(const p of targets) {
    const slot=local?p.id:0
    const touch=settings.touch && slot===0
    const cue=interaction(s,p)
    if(touch) updateTouch(s,p,cue?.action??'')
    if(!living(p)) continue
    // 舱门和邮站、音钟可能在同一处。合并两人的下落键，岛下的微光提示避开岛上的设施操作。
    if(vault && (!cue || 'kind' in cue.target) && Math.abs(p.x-vault.x)<60 && p.y===vault.y-76) {
      descend.push((targets.length>1?(p.id+1)+'P ':'')+'['+(touch?'下落':hintKey(slot,3))+']')
    }
    if(!cue) continue
    // 两人并排滑行时合并同一条提示。仅一人够得着邮包时仍分别显示。
    const together=p.ride && first.ride && near(p,first,64,30) && prompts.get(first)?.text===cue.text
    const target=together?first:cue.target
    let prompt=prompts.get(target)
    // 同屏两人站在同一座祭坛时，只有生命足够的人能献祭。
    if(!prompt || (cue.action && !prompt.keys.length)) {
      prompt={...cue,keys:[]}
      prompts.set(target,prompt)
    }
    if(cue.action) {
      const key=touch?cue.action:hintKey(slot,8)
      if(touch && key==='投递') prompt.text=cue.text.slice(key.length)
      if(targets.length>1 && 'kind' in target && target.kind==='shrine') {
        prompt.detail=(prompt.keys.length?prompt.detail+'  ':'')+(p.id+1)+'P '+cue.detail
      }
      prompt.keys.push((local && s.players.length>1?(p.id+1)+'P ':'')+'['+key+']')
    }
  }
  const side=divided && settings.touch && h===field.height
  for(const [at,prompt] of prompts) {
    const keys=prompt.keys.join('  ')
    const kw=keys?Math.ceil(c.measureText(keys).width)+9:0
    let {text,detail}=prompt
    // 组合或件数接在短的一行后面，给双人按键留出空间。
    if(prompt.note && detail) {
      if(kw+c.measureText(text).width<c.measureText(detail).width) text+=' · '+prompt.note
      else detail+=' · '+prompt.note
    }
    const title=kw+Math.ceil(c.measureText(text).width)
    const width=Math.max(title,detail?Math.ceil(c.measureText(detail).width):0)+14
    // 分屏时两侧上方是体力栏和任务，触屏提示放在脚下，短提示向外靠，给中间的通知留位。
    const gate='kind' in at && at.kind==='gate'
    const fit=Math.min(w-6,width)
    const anchor=side?(first.id ? .7 : .3)*w:at.x-x
    // 联机横屏贴边施救时，两侧的队友栏和任务栏会盖住按键与进度。
    const inset=!local && w>h && 'revive' in at ? Math.min(w*.27,(w-fit)/2) : 3
    const u=clamp(anchor,fit/2+inset,w-fit/2-inset)
    const below=divided ? side || first.id===0 && (settings.touch || detail && h<field.height) :
      detail && !gate && s.players.length>1 && settings.touch && w>h
    const feet=divided?Math.max(at.y,first.y):at.y
    const extra=detail?16:0
    const v=place(u,below?feet-y+13:clamp(at.y-y-prompt.height,31,h-28),fit,below?1:-1,extra)
    if(extra) labels.push({x:u,y:v+extra,width:fit})
    c.save()
    c.translate(Math.round(u),Math.round(v))
    c.scale(fit/width,1)
    rect(c,ink+'f2',-width/2,-10,width,21+extra)
    rect(c,keys?mint:gold,-width/2,10+extra,width)
    if(keys) label(c,keys,(kw-title)/2-4,0,mint)
    label(c,text,kw/2,0,cream)
    if(detail) label(c,detail,0,extra,gold)
    c.restore()
  }
  if(vault && descend.length) {
    const text=descend.join('  ')+' 岛下有微光'
    const width=c.measureText(text).width
    // 下半屏脚下是触屏按键，提示放在信使旁边。
    const lower=divided && settings.touch && h<field.height && first.id===1
    const anchor=lower?first.x-x+width/2+24:vault.x-x
    const u=side?(first.id ? .24 : .76)*w:clamp(anchor,width/2+3,w-width/2-3)
    const v=place(u,lower?first.y-y-29:vault.y-y-(w<h?53:33),width)
    label(c,text,u,v,mint)
  }

  function edge(at:Point,name:string,color:string) {
    const side=edgeDirection(at,x,y,w,h)
    if(!side) return false
    const text=name+' '+Math.ceil(distance(at,watch)/10)+'m'
    const width=Math.ceil(c.measureText(text).width)+23
    const dx=side==='left'?-1:side==='right'?1:0
    const dy=side==='up'?-1:side==='down'?1:0
    const u=dx<0?width/2:dx>0?w-width/2:clamp(at.x-x,w*.3,w*.7)
    const stacked=divided && h<field.height && (s.phase==='boss' || s.trial>0)
    const v=place(u,h*(dy<0?.19:dy>0?.78:stacked?.5:.42),width,dy>0?-1:1)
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
    const above=settings.hints && targets.filter(p=>aboveGoal(s,p,aim))
    if(above && above.length) {
      const keys=above.map(p=>{
        const slot=local?p.id:0
        const key=settings.touch && !slot?'下落':hintKey(slot,3)
        // 按住只会穿过一层。落在中间的平台后，松开再按才能继续下落。
        return (targets.length>1?(p.id+1)+'P ':'')+(p.input&B.down?'再按':'')+'['+key+']'
      })
      const text=keys.join(' ')+' '+(name==='渡口大钟'?'大钟':name)
      const width=Math.ceil(c.measureText(text).width)+22
      const leader=above[0]
      let left=leader.x-x,right=left
      for(const p of s.players) if(Math.abs(p.x-leader.x)<width+50 && Math.abs(p.y-leader.y)<49) {
        left=Math.min(left,p.x-x)
        right=Math.max(right,p.x-x)
      }
      // 两人并排时优先放在外侧。窄竖屏放在脚下，上下分屏时避开左上角的体力栏。
      const narrow=Math.max(left,w-right)<width+36
      const center=h<field.height?w*.58:w/2
      const u=narrow?center:w-right>=width+36?right+width/2+31:left-width/2-31
      const rows=settings.touch && local && s.players.length===2 && innerWidth<=540 && innerWidth>innerHeight
      const height=narrow?leader.y-y+(!divided && h>w?18:-68):Math.min(leader.y-y-20,rows?h*.35:h*.4)
      const v=place(u,height,width,-1)
      rect(c,ink+'ec',u-width/2,v-10,width,19)
      const arrow=u-width/2+9
      for(const d of [-1,1]) line(c,gold,arrow+d*4,v-2,arrow,v+3,2)
      label(c,text,u+6,v,gold)
    } else if(!edge(aim,name,gold) && !active && !near(aim,watch,35,35)) {
      const u=aim.x-x
      const v=place(u,clamp(aim.y-y-('kind' in aim && aim.kind==='gate'?101:s.express?56:67)+Math.sin(t*.09)*2,10,h-12),12,-1)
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
      const at=ally.mark
      const group=sameMark(s.players,at)
      if(group[0]!==ally) continue
      const text=group.map(p=>(p.id+1)+'P').join(' ')+' '+at.title
      const color=group.length>1?cream:heroes[ally.hero].light
      if(edge(at,text,color)) continue
      const width=Math.ceil(c.measureText(text).width)+10
      const u=clamp(at.x-x,width/2,w-width/2)
      const v=place(u,Math.min(h-17,at.y-y+20),width)
      rect(c,ink+'e8',u-width/2,v-8,width,16)
      label(c,text,u,v,color)
      glint(c,color,at.x-x,at.y-y,4)
    }
  }
  if(s.trial>0) {
    for(const e of trialDirections(s,watch,x,y,w,h)) edge(e,'精英','#ff9cae')
  }
}

export function drawPractice(c:Pen,s:Run) {
  c.save()
  c.imageSmoothingEnabled=false
  background(c,s,0,296,c.canvas.width,c.canvas.height,true)
  c.translate(0,-296)
  for(const e of s.foes) enemyArt(c,e,s.t)
  friendlyShots(c,s,s.t)
  fx(c,s)
  actor(c,s,s.players[0],s.t)
  enemyShots(c,s,s.t)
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
  const landscape=ratio>1.25
  field.classList.toggle('stacked',settings.touch && divided && !landscape)
  const reset=mapId!==s.stage.seed || previous!==divided || s.time<=2
  mapId=s.stage.seed
  if(divided) {
    const cutW=landscape?Math.floor(w/2):w, cutH=landscape?h:Math.floor(h/2)
    drawView(s,[first],0,0,0,cutW,cutH,reset,local)
    drawView(s,[other],1,landscape?cutW:0,landscape?0:cutH,cutW,cutH,reset,local)
    if (landscape) rect(pen,ink,cutW-1,0,3,h)
    else rect(pen,ink,0,cutH-1,w,3)
  } else {
    const focus=local?s.players:[first]
    return drawView(s,focus,0,0,0,w,h,reset,local)
  }
}
