import { eliteColors, flying } from '../shared/foes.ts'
import { regions } from '../shared/catalog.ts'
import type { Enemy } from '../shared/state.ts'
import { cream, glint, gold, ink, line, mint, oval, rect, red, ring, type Pen } from './pixel.ts'

const bodies = ['#ed7956','#a485f1','#c86d54','#d2b15b','#9b76cc','#5abfc7','#77ab71','#ff8450',
  '#e9959f','#9d82a5','#7299ba','#72aeab','#af79ce','#e29f5b','#82b6ee','#d9c6a6']

export function creature(c:Pen,kind:number,t:number,wind=0,flash=false) {
  const main=flash?'#fff':bodies[kind]
  const shade=flash?'#e7faff':'#4a3857'
  const edge=flash?'#fff':'#151428'
  const eye=wind?'#fff4ad':'#ff536e'
  const cycle=Math.sin(t*.14)
  const move=Math.round(cycle*2)
  function shell(x:number,y:number,w:number,h:number) {
    oval(c,edge,x,y,w,h)
    oval(c,shade,x,y-1,w-1,h-1)
    oval(c,main,x,y-2,w-2,h-3)
    rect(c,cream,x-3,y-h+1,4)
  }
  function eyes(x:number,y:number) {
    rect(c,edge,x-5,y-3,11,6)
    rect(c,eye,x-3,y-2,2,3)
    rect(c,eye,x+2,y-2,2,3)
    rect(c,cream,x+2,y-2)
  }
  function leg(x:number,y:number,tx:number,ty:number) {
    line(c,edge,x,y,tx,ty,3)
    line(c,main,x+1,y+1,tx+1,ty+1)
  }
  if(wind) {
    for(let i=0;i<4;i++) {
      const a=t*.09+i*1.57
      const r=11+wind*.23
      glint(c,red,Math.cos(a)*r,-8+Math.sin(a)*r,1)
    }
  }
  switch(kind) {
    case 0:case 9:
      for (let i=-1;i<=1;i++) leg(i*5,-7,i*7+(i?move:-move),-2)
      if (kind===9) {
        shell(-6,-13,8,9)
        for(const v of [-1,1]) oval(c,cream,-6+v*3,-14,2)
      }
      leg(4,-9,11,-14+move)
      shell(0,-8,9,6)
      rect(c,shade,-6,-12,2,6)
      rect(c,shade,-3,-13,2,5)
      eyes(4,-7)
      break
    case 1:case 8:
      for(let i=-2;i<=2;i++) leg(i*3-1,-9,i*3+Math.round(Math.sin(t*.12+i)*2),i%2?-1:1)
      if(kind===8) {
        for(let i=0;i<6;i++) {
          const a=i*Math.PI/3+cycle/4
          oval(c,edge,Math.cos(a)*9,-12+Math.sin(a)*9,4)
          oval(c,main,Math.cos(a)*9,-12+Math.sin(a)*9,3)
        }
      }
      shell(0,-11,9,7+Math.round(cycle))
      eyes(2,-10)
      for(const i of [-1,0,1]) rect(c,'#fcd2ef',i*6,-6,3,2)
      if(kind===8) glint(c,mint,1,-12,3)
      break
    case 2:case 10:case 15:
      if (kind===2) {
        leg(-3,-8,-8,-2)
        leg(4,-8,7,-2)
        rect(c,edge,-4,-21,1,9)
        rect(c,red,-5,-23,3,3)
      } else {
        for (const i of [-1,1]) {
          rect(c,edge,i*9-3,-13,7,8)
          rect(c,main,i*9-2,-12,5,4)
          rect(c,gold,i*9-1,-5,3,4+move)
          rect(c,cream,i*9,-4,1,3)
        }
      }
      rect(c,edge,-9,-17,19,13)
      rect(c,main,-8,-16,17,10)
      rect(c,shade,-8,-9,17,3)
      rect(c,cream,-7,-15,13)
      eyes(3,-12)
      if(kind===15) {
        rect(c,edge,-6,-6,12,8)
        rect(c,gold,-5,-5,10,5)
        rect(c,red,-1,-4,3,3)
      } else {
        rect(c,edge,6,-10,8,5)
        rect(c,main,7,-9,6,2)
        rect(c,red,14,-10,1,4)
      }
      break
    case 3:case 11:
      for(let j=0;j<5;j++) {
        const x=Math.sin(t/14+j*.91)*3-3
        oval(c,edge,x,-2-j*3,5,2)
        rect(c,main,x-4,-2-j*3,8)
      }
      shell(2,-15,8,7)
      eyes(5,-14)
      if(kind===3) ring(c,shade,0,-17,4,.5,5.3)
      else leg(5,-18,11,-24)
      break
    case 4:case 5:
      for (let i=0;i<13;i++) {
        const y=Math.round(-10-i*(.4+cycle*.57))
        rect(c,edge,-i-4,y,2,12-Math.floor(i*.8))
        rect(c,main,-i-4,y+1,1,9-Math.floor(i*.7))
        rect(c,edge,i+3,y,2,10-Math.floor(i*.7))
        rect(c,main,i+3,y+1,1,8-Math.floor(i*.62))
      }
      if (kind===5) leg(-3,-5,-16,move+4)
      shell(0,-8,7,6)
      eyes(2,-7)
      rect(c,cream,0,-5,1,3)
      rect(c,cream,5,-5,1,3)
      break
    case 6:case 13:
      for(const v of [-1,1]) {
        rect(c,edge,v*5-3,-10,8,10)
        rect(c,shade,v*5-2,-10,6,7)
        shell(v*10,-12+move*v,6,8)
      }
      rect(c,edge,-10,-24,20,16)
      rect(c,main,-8,-22,16,12)
      rect(c,shade,-2,-17,6,6)
      rect(c,gold,0,-16,2,4)
      shell(0,-23,9,7)
      eyes(3,-21)
      if(kind===13) {
        rect(c,edge,8,-23,7,20)
        rect(c,main,9,-21,5,15)
        rect(c,cream,10,-19,1,11)
        line(c,red,-7,-26,-12,-34,3)
      } else {
        rect(c,'#b4c866',-6,-29,9,3)
        rect(c,'#62a477',-10,-27,6,6)
      }
      break
    case 7:
      leg(-5,-8,-12,-14+move)
      leg(-5,-8,-12,-4+move)
      shell(0,-11,9,8)
      oval(c,edge,4,-10,5)
      oval(c,wind?cream:red,4,-10,3)
      for(let j=-1;j<=1;j++) rect(c,gold,j*4-2,-20+Math.abs(j),2,4)
      break
    case 12:
      for(let i=0;i<7;i++) {
        const h=Math.round(Math.cos(t*.13+i)*3)
        rect(c,shade,-7+i*2,-11,2,11+h)
        rect(c,main,-6+i*2,-6+h,1,3)
      }
      shell(0,-14,8,8)
      oval(c,edge,2,-12,6)
      eyes(2,-13)
      break
    case 14:
      for(let i=0;i<6;i++) {
        const a=i*Math.PI/3+t*.04
        leg(-1,-8,Math.cos(a)*13,Math.sin(a)*13-8)
        glint(c,cream,Math.cos(a)*13+1,Math.sin(a)*13-7,2)
      }
      shell(0,-8,7,6)
      oval(c,edge,2,-9,4)
      oval(c,red,2,-9,2)
  }
}

export const guardNotes=[
  '双钳先砸两侧。站在大钟前，等冲击退去，马上离开中线。',
  '第一道浪贴地，第二道浪悬空。跳过第一道，落回甲板。',
  '孢子从中央向两侧依次落下。跳到大钟正上方的高台避开火区。',
  '两列光柱从外向内靠拢。先靠中间，等外侧熄灭再向外冲刺。',
  '火线从左向右扫过甲板。跳上高台，等火焰熄灭再落地。',
  '奇数和偶数列冰柱交错升起。先找空隙，再移到刚消退的冰柱上。',
  '钟声依次震动甲板、中层和高台。跳过第一次震动，落在甲板上。',
  '三道潮带自下而上扫过渡口。跳到中层，趁第二道浪到来前下穿。',
  '灯光从一侧扫向另一侧。逆着灯光冲过第一束，再跳过最后的低浪。',
  '第一封退信追着脚下的红圈，第二封落在大钟对面。先离开红圈，别急着穿过大钟。',
  '上下两列车厢同时驶来。留在中层，等它们过去再跳下。'
]

export function guardian(c:Pen,e:Pick<Enemy,'kind'|'hit'|'wind'|'phase'>,t:number) {
  const a=regions[e.kind]
  const white=e.hit>3
  const metal=white?'#c4dedc':a.stone[1]
  const shell=white?'#ffffff':a.accent
  const glow=e.wind?'#ffffb9':e.phase===2?'#ff2745':'#ff7a69'
  const dark=white?'#87aaba':'#1c1930'
  const phase=t*.067
  const bob=Math.round(Math.sin(phase)*3)
  function plate(x:number,y:number,rx:number,ry:number) {
    oval(c,ink,x,y,rx+1,ry+2)
    oval(c,dark,x,y,rx,ry)
    oval(c,metal,x-1,y-2,rx-2,ry-2)
    oval(c,shell,x-1,y-4,rx-3,ry-4)
  }
  function core(x:number,y:number,r:number) {
    oval(c,ink,x,y,r+1)
    ring(c,metal,x,y,r-1)
    oval(c,glow,x,y,r*.62)
    rect(c,cream,x-1,y-r*.5,2,r)
    ring(c,cream,x,y,r+1,phase,phase+1.3)
  }
  for(let i=0;i<6;i++) {
    const angle=i*Math.PI/3+phase*.44
    const r=33+Math.sin(phase+i)*4
    glint(c,glow,Math.cos(angle)*r,-23+Math.sin(angle)*r,1)
  }
  switch(e.kind) {
    case 0:
      for(const d of [-1,1]) {
        for(let i=0;i<3;i++) {
          line(c,ink,13*d,-21,(i*7+24)*d,-15-i*4,6)
          line(c,ink,(i*7+24)*d,-15-i*4,(i*5+31)*d,-3-i*2+bob,5)
          line(c,metal,(i*7+24)*d,-15-i*4,(i*5+31)*d,-3-i*2+bob,3)
        }
        const y=-33+d*bob
        line(c,ink,14*d,-26,40*d,y,7)
        plate(41*d,y,12,11)
        plate(44*d,y-13-bob,7,9)
        plate(34*d,y-8,5,8)
      }
      plate(0,-22,28,18)
      for(let i=-1;i<=1;i++) core(12*i,-21,i?5:9)
      break
    case 1:
      for(let i=0;i<6;i++) plate(-i*7,-24+Math.cos(phase+i*.3)*5,11-i,19-i*2)
      plate(-49,-26+bob,11,7)
      plate(-46,-11+bob,8,9)
      plate(10,-23,29,23)
      oval(c,dark,14,-16,24,11)
      for(let i=0;i<8;i++) rect(c,cream,i*4,-20-i%3,2,10+i%3*2)
      core(22,-29,9)
      break
    case 2:case 3:case 5:
      for(let i=0;i<10;i++) {
        const angle=phase*.42+Math.PI*i/5
        const x=Math.cos(angle)*25,y=-23+Math.sin(angle)*23
        plate(x,y,8,12)
        if(e.kind===3) core(x,y,5)
        if(e.kind===5) line(c,cream,x,y,x*1.47,y*1.5+10,3)
        if(e.kind===2) line(c,metal,x,y,x+Math.sin(i+phase)*8,y+29,3)
      }
      plate(0,-23,23,21)
      core(2,-23,15)
      break
    case 4:case 10:
      for(const d of [-1,1]) {
        rect(c,ink,d*19-6,-56,12,45)
        rect(c,metal,d*19-4,-55,8,33)
        rect(c,shell,d*19-7,-56,14,4)
        rect(c,glow,d*19-4,-60,8,3)
        for(let i=0;i<4;i++) oval(c,'#463249',d*19+d*i*2,-65-i*5+bob,4+i)
      }
      rect(c,ink,-31,-36,62,33)
      rect(c,metal,-29,-34,58,25)
      for(let j=-2;j<=2;j++) rect(c,glow,j*10-4,-31,6,12)
      if (e.kind===4) {
        plate(0,-21,24,24)
        core(0,-20,18)
      } else {
        for(let j=-1;j<=1;j++) core(j*20,-7,10)
        core(25,-27,9)
      }
      break
    case 6:case 7:case 8:case 9:
      for(const d of [-1,1]) {
        const y=-21+d*bob
        line(c,ink,d*9,-39,d*32,y-12,9)
        line(c,metal,d*9,-39,d*32,y-12,6)
        plate(d*31,y,10,13)
        if(e.kind===7) line(c,cream,d*32,y,d*49,y-32,4)
        if(e.kind===9) {
          rect(c,ink,d*31-8,y-5,16,10)
          rect(c,cream,d*31-7,y-4,14,8)
          rect(c,red,d*31-3,y-2,6,4)
        }
      }
      for(let j=0;j<7;j++) {
        const x=j*6-19
        rect(c,dark,x,-35,7,28+Math.sin(phase+j)*4)
        rect(c,metal,x,-32,3,24+Math.sin(phase+j)*3)
      }
      plate(0,-36,21,20)
      oval(c,dark,2,-34,16,10)
      core(4,-34,10)
      if(e.kind===6) {
        rect(c,ink,-24,-28,49,6)
        rect(c,gold,-24,-28,49,3)
        ring(c,shell,0,-57,6,0,Math.PI*2,2)
      } else if(e.kind===7) {
        rect(c,ink,-27,-48,54,7)
        rect(c,dark,-17,-57,34,13)
        rect(c,gold,-26,-44,52,2)
      } else if (e.kind===8) {
        for(let i=0;i<7;i++) rect(c,shell,-17+i*5,-50-5*(i%2),3,9)
        core(0,-55,8)
        ring(c,gold,0,-35,37,phase,phase+4)
      } else {
        rect(c,dark,-22,-54,45,9)
        rect(c,cream,-6,-52,13,6)
      }
      break
  }
}

export function enemyArt(c:Pen,e:Enemy,t:number) {
  c.save()
  c.translate(Math.round(e.x),Math.round(e.y))
  c.scale(e.face,1)
  if(e.wind || e.elite) {
    const color=e.wind?red:eliteColors[e.elite]
    ring(c,color,0,-e.size,e.size+5,t/11,t/11+1.9)
    ring(c,color,0,-e.size,e.size+5,t/11+Math.PI,t/11+Math.PI+1.9)
  }
  if (e.boss) guardian(c,e,t)
  else {
    if(e.elite) c.scale(1.25,1.25)
    if (flying.has(e.kind)) c.translate(0,Math.round(Math.sin(t*.094)*2))
    creature(c,e.kind,t+e.id,e.wind,e.hit>=3)
  }
  c.restore()
  if(!e.boss && (e.hp<e.max || e.elite)) {
    const w=e.elite?33:22
    const y=e.y-e.size*2-10
    rect(c,ink,e.x-w/2-1,y-1,w+2,5)
    rect(c,e.elite?eliteColors[e.elite]:red,e.x-w/2,y,w*e.hp/e.max,3)
    if (e.elite) glint(c,eliteColors[e.elite],e.x-w/2-4,y+1,2)
  }
  if(e.stun) glint(c,gold,e.x+Math.sin(t/6)*5,e.y-28,2)
  if(e.burn) for (let i=0;i<6;i++) rect(c,i%2?gold:red,e.x-6+i*2,e.y-(i*7+t*.7)%23,2,4)
  if(e.slow && !e.boss) rect(c,mint,e.x-e.size,e.y-1,e.size*2,2)
}
