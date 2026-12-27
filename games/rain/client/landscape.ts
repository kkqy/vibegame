import { regions, type Region } from '../shared/catalog.ts'
import type { Run } from '../shared/state.ts'
import type { Platform, Stage } from '../shared/world.ts'
import { glint, line, noise, rect, type Pen } from './pixel.ts'

const scenes=['shore','storm','beyond'].map(name=>{
  const img=new Image()
  img.decoding='async'
  img.src='art/'+name+'.png'
  return img
})

function cable(c:Pen,x:number,y:number,x2:number,y2:number,sag:number,color:string,width=x2) {
  // 从原端点计算弧度和灯泡位置，只画镜头内的一段。
  c.fillStyle=color
  for (let i=Math.max(-1,x);i<x2 && i<=width;i++) {
    const f=(i-x)/(x2-x)
    const height=y+(y2-y)*f+4*f*(1-f)*sag
    c.fillRect(Math.round(i),Math.round(height),1,1)
    if(i%41===0) {
      rect(c,color,i-1,height-1,3,4)
      rect(c,'#f4cb829e',i,height+2,1,2)
      c.fillStyle=color
    }
  }
}

function terrain(c:Pen,a:Region,o:Platform,seed:number) {
  const [rim,mid,side,dark]=a.stone
  const x=o.x,y=o.y,w=o.w
  const deep=o.kind==='ground'
  const plank=o.kind==='bridge'
  const earth=deep || o.kind==='cave'
  const rnd=(i:number)=>noise(i+seed)
  const base=deep?31:plank?5:12
  if (earth) {
    for(let j=0;j<w-20;j+=36) {
      const u=x+j+9
      const long=deep?102+Math.floor(rnd(j)*150):76
      rect(c,dark,u,y+3,16,long)
      rect(c,side,u+2,y+3,5,long)
      rect(c,'#0e192790',u+5,y+3,4,long)
      if(j+56<w && j%3===0) {
        line(c,dark,u+15,y+25,u+43,y+57,4)
        line(c,side,u+15,y+24,u+43,y+56,2)
      }
    }
  }
  if(deep && rnd(95)>.36) {
    const px=x+25+Math.round(rnd(96)*(w-65))
    const height=Math.round(37+rnd(60)*59)
    rect(c,dark,px,y-height,4,height)
    rect(c,side,px,y-height,1,height)
    rect(c,dark,px-3,y-height+2,10,4)
    rect(c,mid,px-2,y-height+1,8,2)
    for(let j=0;j<19;j++) {
      const v=y-height+8+Math.round(Math.sin(j*.4)*2)
      rect(c,j%3===0?mid:side,px-j,v,1,8-Math.floor(j*.28))
    }
    cable(c,px,y-height+8,x+w+38,y-16,26,dark)
  }
  if(!plank && rnd(74)>.35) {
    for(let j=0;j<w*0.53;j+=18) rect(c,side,x+8+j,y-13,2,13)
    rect(c,dark,x+6,y-15,w*.53,2)
    rect(c,mid,x+6,y-15,w*.53)
    rect(c,side,x+7,y-8,w*.53)
  }
  rect(c,dark,x-1,y,w+2,base)
  rect(c,side,x+1,y+3,w-2,base-6)
  if(!plank) {
    for(let j=0;j<w-5;j+=6) {
      const n=rnd(j+12)
      const h=base+Math.floor(n*(deep?26:8))
      rect(c,dark,x+j,y+4,6,h-5)
      rect(c,side,x+j,y+4,5,h*0.48)
      rect(c,mid,x+j,y+4,n>.5?5:3,1+n*4)
      if(n>.77) rect(c,'#162436',x+j,y+base,1,n*18)
      if(n<.29 && !earth) {
        rect(c,dark,x+j,y+base-1,3,n*95)
        rect(c,side,x+j,y+base+2,1,n*78)
        rect(c,mid,x+j-1,y+base+n*42,3,1)
      }
    }
    for(let j=3;j<w-11;j+=12) {
      rect(c,dark,x+j,y+9,10,4)
      rect(c,mid,x+j+1,y+9,2,2)
      rect(c,side,x+j+3,y+10,4,1)
      if(earth) {
        rect(c,side,x+j,y+17,8,6)
        rect(c,dark,x+j+1,y+18,7,4)
        if(rnd(145+j)>.6) rect(c,mid,x+j+3,y+18,2,2)
      }
    }
  }
  rect(c,dark,x-2,y-1,w+4,4)
  rect(c,rim,x,y,w,2)
  rect(c,mid,x,y+2,w,2)
  for(let j=0;j<w;j+=7) {
    rect(c,dark,x+j,y+1,1,2)
    if(plank) rect(c,side,x+j,y,2,2)
    else if(rnd(j)>.4) rect(c,rim,x+j,y+2,4)
  }
  if (o.kind==='ruin' || plank) {
    rect(c,rim,x+1,y-3,5,3)
    rect(c,rim,x+w-5,y-3,5,3)
    return
  }
  const natural=['forest','salt','pier','whale','post'].includes(a.theme)
  const grass = natural?'#376451':side
  const leaf = natural?'#7ca552':mid
  for(let j=0;j<w-12;j+=3) {
    const n=rnd(j+76)
    if(n<0.46) continue
    const l=Math.floor(n*n*9)
    const v=x+j+5
    line(c,grass,v-3,y-2,v-5,y-l,2)
    line(c,leaf,v,y-1,v+3,y-l,1)
    line(c,grass,v+1,y-2,v+6,y-4,2)
    rect(c,rim,v+2,y-l)
    if(n>0.91) {
      line(c,grass,v,y-1,v+4,y-l-5)
      rect(c,natural?'#ff9046':a.accent,v+3,y-l-7,4,3)
      rect(c,rim,v+4,y-l-6,2)
    }
  }
}

const tiles=document.createElement('canvas')
let lastSeed=-1
const spanWidth=512
const spans=new Set<number>()
function drawTiles(map:Stage,x:number,w:number) {
  if(map.seed!==lastSeed) {
    lastSeed=map.seed
    tiles.width=map.width
    tiles.height=676
    spans.clear()
  }
  // 只生成镜头第一次经过的区段。分界处沿用地图的绘制顺序，保留跨区的电缆。
  for(let left=Math.floor(x/spanWidth)*spanWidth;left<x+w;left+=spanWidth) {
    if(spans.has(left)) continue
    spans.add(left)
    const c=tiles.getContext('2d')!
    c.save()
    c.beginPath()
    c.rect(left,0,spanWidth,tiles.height)
    c.clip()
    for(const o of map.ground) {
      if(o.x+o.w+40<left || o.x-4>=left+spanWidth) continue
      if(o.kind==='cave' && map.vault && o.x+78===map.vault.x && o.y===map.vault.y) continue
      terrain(c,regions[map.region],o,o.x*2.341+map.seed%587)
    }
    c.restore()
  }
}

function skyline(c:Pen,s:Run,a:Region,x:number,y:number,w:number,h:number) {
  const offset=x*0.37
  const shade=a.sky[4]
  const y0=h*.88-(y-144)*.26
  c.globalAlpha=0.42
  for(let i=Math.floor(offset/167)-1;i<=(offset+w)/167+1;i++) {
    const r=noise(i+s.stage.region*18+26)
    const u=Math.round(i*167-offset)
    const v=Math.round(y0-r*h*.51)
    if(u+34>0 && u-3<w) {
      rect(c,shade,u,v,12,h)
      rect(c,shade,u+24,v+15,6,h)
      rect(c,shade,u-3,v+9,37,6)
      rect(c,shade,u-3,v+60,37,6)
      for(let k=1;k<4;k++) {
        line(c,shade,u+9,v+53*k-32,u+24,v+53*k-4,3)
        line(c,shade,u+24,v+53*k-32,u+9,v+53*k-4,3)
      }
      rect(c,shade,u+2,v-24,2,24)
    }
    if (a.theme==='forest' || a.theme==='post') {
      for(let j=0;j<23;j++) {
        const q=noise(j+i*7)
        rect(c,shade,u-29+j*3,v-35+q*20,4,20+noise(q)*93)
        rect(c,shade,u-18+j*3,v-12+q*14,7,36)
      }
    } else {
      const end=y0-noise(i+1+s.stage.region*18+26)*h*.51
      cable(c,u+5,v-16,u+172,end-16,34,shade,w)
      cable(c,u+5,v-11,u+172,end-11,51,shade,w)
      rect(c,a.accent,u+2,v-24,2,2)
    }
  }
  c.globalAlpha=1
}

export function background(c:Pen,s:Run,x:number,y:number,w:number,h:number,still:boolean) {
  const map=s.stage
  const biome=map.region
  const area=regions[biome]
  const img=scenes[Math.floor(biome/4)]
  const t=still?0:s.t
  rect(c,area.sky[3],0,0,w,h)
  if (img.complete && img.naturalWidth) {
    const sw=Math.floor(img.width/2), sh=Math.floor(img.height/2)
    const width=Math.max(w*1.29,h*1.94)
    const height=width*sh/sw
    const left=-(width-w)*(x/Math.max(1,map.width-w))
    const top=-(height-h)*(0.28+Math.max(0,Math.min(1,y/280))*.49)
    c.drawImage(img,(biome%2)*sw+4,(biome%4>=2?sh:0)+4,sw-8,sh-8,Math.round(left),Math.round(top),Math.ceil(width),Math.ceil(height))
  }
  rect(c,'#07182a24',0,0,w,h)
  skyline(c,s,area,x,y,w,h)
  const g=c.createLinearGradient(0,h*.4,0,h)
  g.addColorStop(0,'transparent');g.addColorStop(1,area.sky[5]+'b8')
  c.fillStyle=g
  c.fillRect(0,h*.4,w,h*.6)
  for(let i=0;i<25;i++) {
    const xx=(noise(i)*3000-x*.73+t*.12)%w
    const yy=(noise(i+619)*h + Math.sin(i+t/91)*8)
    c.globalAlpha=.7+Math.sin(t/32+i)*.29
    if(i%6===0) glint(c,area.accent,xx,yy,1)
    else rect(c,area.accent,xx,yy)
  }
  c.globalAlpha=1
  drawTiles(map,x,w)
  c.drawImage(tiles,x,y,w,h,0,0,w,h)
}

export function particles(c:Pen,s:Run,x:number,y:number,w:number,h:number,still:boolean) {
  const map=s.stage, t=still?0:s.t, sky=regions[map.region].sky
  const water=501-y
  if(water<h) {
    rect(c,sky[3]+'c9',0,water,w,h-water)
    rect(c,sky[2],0,water,w)
    for(let j=0;j<w;j+=4) {
      const height=Math.round(Math.sin(j*0.11+t/16)*2)
      rect(c,sky[3],j,water-2+height,4,4)
      rect(c,'#95e3e5',j,water-2+height,4)
      rect(c,sky[2]+'b0',j,water+5+noise(j)*34,noise(j+t*.002)*11)
    }
  }
  const rain=map.weather===4||map.weather===6
  const snow=map.region===5
  const count=rain?180:snow?90:36
  c.globalAlpha=rain?.42:.7
  for(let i=0;i<count;i++) {
    const xx=Math.round(((noise(i+71)*w-x*.25-t*(rain?1.45:0.33))%w+w)%w)
    const yy=Math.round(((noise(i+93)*h-y*.36+t*(rain?4.72:snow?0.47:-.26))%h+h)%h)
    if(rain) line(c,'#a8dcff',xx,yy,xx-2,yy+7)
    else rect(c,snow?'#fffdf1':map.weather===3?'#ffdb82':sky[2],xx,yy,i%4?1:2,1)
  }
  c.globalAlpha=1
}
