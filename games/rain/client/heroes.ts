import { heroes } from '../shared/catalog.ts'
import { cream, ink, line, mint, oval, rect, sprite, type Pen } from './pixel.ts'

const helmet = [
  '.....######.....',
  '...##wwwwww##...',
  '..#wwwwwwwwlw#..',
  '.#wwwhhhhhhlww#.',
  '.#whh##########.',
  '#wwh##00000000##',
  '#la##0b00000000#',
  '#ah##0000c000c0#',
  '#as##0000c000c0#',
  '.#as#00b000000b#',
  '.#laa#bbbbbbbb#.',
  '..#alla######s#.',
  '...##aaasssss#..',
  '.....########...'
]
const coats = [
  '....#######...',
  '...#hhlaall#..',
  '..#hlllaaaas#.',
  '..#laaaalsas#.',
  '.#laaaslalss#.',
  '.#lsaabsas0s#.',
  '#lsaass0asss#.',
  '#asasss#sass#.',
  '#ssas##.##ss#.',
  '.####.....##..'
]

export function courier(c:Pen,id:number,x:number,y:number,t:number,face=1,run=false,air=false,attack=false,dash=false,down=false,alt=false) {
  const h=heroes[id]
  const palette={'#':ink,w:'#feefcf',h:h.light,l:h.light,a:h.color,s:h.shade,b:'#254155',0:'#0b1b2a',c:'#8dfaff'}
  const stride = Math.round(Math.sin(t*0.32)*3)
  const bob = air ? -1 : run ? Math.round(Math.abs(stride)/2) : Number(Math.floor(t/32)%2)
  const flutter=Math.round(Math.sin(t/6)*1.3)
  c.save()
  c.translate(Math.round(x),Math.round(y))
  c.scale(face,1)
  if (down) {
    c.translate(-8,0)
    c.rotate(Math.PI/2)
  }
  const leg=(x:number,y:number,phase:number)=>{
    const dx=air?phase*2:run?phase*stride:phase
    const up=air?phase+1:run?Math.max(0,phase*stride):0
    line(c,ink,x,-10,x+dx,y-5-up,5)
    rect(c,ink,x+dx,y-4-up,6,4)
    rect(c,'#365465',x+dx+1,y-6-up,3,4)
    rect(c,'#ac8a67',x+dx+1,y-3-up,4)
  }
  leg(-5,0,-1)
  leg(0,0,1)
  c.translate(dash?4:0,bob)
  const tail=(run || dash)?-17:-12
  line(c,ink,-4,-15,tail,-13+flutter,3)
  line(c,h.color,-4,-15,tail,-13+flutter,2)
  line(c,h.shade,-5,-14,tail+3,-9+flutter,2)
  sprite(c,coats,-7,-16,palette)
  rect(c,ink,-10,-19,7,12)
  rect(c,'#79503f',-9,-18,5,10)
  rect(c,'#d18a56',-9,-15,5,4)
  rect(c,'#fedb8c',-8,-16,3,2)
  rect(c,ink,-9,-26,1,8)
  rect(c,'#ffd37d',-9,-26)
  if (id===1) {
    rect(c,ink,-11,-21,6,16)
    rect(c,h.shade,-10,-20,4,14)
    rect(c,h.light,-10,-18,4,3)
  }
  sprite(c,helmet,-7,-28,palette)
  if (id===1) {
    rect(c,ink,-7,-25,17,4)
    rect(c,h.color,-7,-25,16,3)
    rect(c,h.shade,0,-27,3,4)
    rect(c,h.light,-4,-26,4,2)
  } else if(id===2) {
    for (let i=0;i<5;i++) {
      line(c,ink,-10+i*2,-29+i,-4,-21,2)
      line(c,h.light,-10+i*2,-29+i,-4,-21)
    }
    rect(c,h.color,-6,-25,3,10)
  } else if(id===3) {
    for(const x of [-5,7]) {
      line(c,ink,x,-26,x+2,-31,3)
      line(c,h.color,x+1,-26,x+2,-30,2)
    }
    rect(c,h.shade,-6,-22,6,6)
    rect(c,h.light,-5,-21,4,4)
  } else if(id===4) {
    line(c,ink,-5,-24,0,-33,3)
    line(c,h.color,-4,-24,1,-32,2)
    rect(c,h.color,-7,-25,16,3)
    rect(c,h.shade,2,-19,6)
  } else if(id===5) {
    oval(c,ink,-6,-21,3)
    oval(c,h.light,-6,-21,2)
    rect(c,h.color,-4,-28,10,4)
    rect(c,ink,2,-29,5,5)
    rect(c,mint,3,-28,3,3)
  }
  rect(c,ink,-3,-15,10,3)
  rect(c,h.light,-3,-15,9)
  rect(c,h.color,-3,-14,9)
  c.translate(attack?-1:0,attack?-1:0)
  if(alt) {
    if(id===0) {
      oval(c,ink,10,-11,6)
      oval(c,h.color,10,-11,5)
      oval(c,ink,10,-11,3)
      rect(c,cream,9,-12,3,3)
    } else if(id===1) {
      line(c,ink,4,-10,17,-14,4)
      line(c,h.color,5,-9,18,-13,2)
      line(c,ink,15,-16,18,-10,3)
      rect(c,h.light,17,-13,3,2)
    } else if(id===2) {
      line(c,ink,8,-18,13,-13,2)
      line(c,ink,8,-6,13,-13,2)
      for(const d of [-3,0,3]) line(c,h.light,6,-12,15,-12+d)
    } else if(id===3) {
      rect(c,ink,9,-20,4,15)
      rect(c,h.color,10,-19,2,13)
      for(let i=7;i<16;i+=4) rect(c,h.light,i,-24,2,7)
    } else if(id===4) {
      for(const d of [-1,1]) {
        line(c,ink,6,-11,16,-11+d*7,3)
        line(c,h.light,7,-10,17,-10+d*7,2)
      }
    } else {
      rect(c,ink,6,-17,11,10)
      rect(c,'#36659c',7,-16,7,8)
      for(const v of [-16,-11]) rect(c,h.light,12,v,5,3)
    }
  } else switch(id) {
    case 2:
      line(c,ink,10,-20,13,-12,2)
      line(c,ink,10,-4,13,-12,2)
      line(c,h.light,10,-20,13,-12)
      line(c,h.color,10,-4,13,-12)
      line(c,cream,10,-19,10,-5)
      rect(c,cream,4,-12,13)
      break
    case 3:
      line(c,ink,8,-5,12,-19,2)
      line(c,h.color,9,-6,13,-18)
      oval(c,ink,13,-19,3)
      oval(c,h.light,13,-19,2)
      break
    case 4:
      line(c,ink,5,-9,18,attack?-18:-5,3)
      line(c,cream,6,-9,18,attack?-18:-5,2)
      rect(c,h.shade,7,-11,2,6)
      break
    default: {
      const w=id===0?13:11
      rect(c,ink,4,-14,w,5)
      rect(c,ink,6,-11,4,4)
      rect(c,'#547386',5,-13,w-2,2)
      rect(c,cream,7,-13,w-6)
      rect(c,h.color,8,-11,3)
      rect(c,ink,w+1,-15,3,6)
      rect(c,mint,w+2,-14,2,2)
      if(id===5) oval(c,'#306094',10,-10,3)
    }
  }
  rect(c,ink,1,-13,6,5)
  rect(c,h.color,1,-12,4,3)
  rect(c,'#e9d4a6',5,-12,2,2)
  c.restore()
}

export function bot(c:Pen,x:number,y:number,face=1) {
  c.save()
  c.translate(Math.round(x),Math.round(y))
  c.scale(face,1)
  oval(c,ink,0,0,6,5)
  oval(c,cream,0,-1,5,4)
  rect(c,ink,-3,-3,9,5)
  rect(c,mint,-1,-2,1,2)
  rect(c,mint,3,-2,1,2)
  rect(c,ink,-8,-1,4,2)
  rect(c,cream,-7,-1,3)
  rect(c,ink,-3,1,8,6)
  rect(c,'#efd6a7',-2,2,6,4)
  rect(c,'#bb674b',0,3,2,2)
  rect(c,mint,0,7,2,2)
  c.restore()
}
