import { regions } from '../shared/catalog.ts'
import { gems, relics, type Relic } from '../shared/relics.ts'
import { sounds, trackHeight, type Site } from '../shared/world.ts'
import { living, near, type Run } from '../shared/state.ts'
import { signalKeeper } from '../shared/stations.ts'
import { cream, glint, glow, gold, ink, label, line, mint, oval, rect, red, ring, sprite, type Pen } from './pixel.ts'

const pictograms=[
  ['..ww...', '.wxxw..','.xxxx..','.bbxx..','.bxxx..','.xxxx..','wwwwww.','.bbbb..'],
  ['....w...','...ww...','..wxxw..','..wxxxw.','.wxxxxxw','.wxxxxxb','..bxxxb.','...bbb..'],
  ['..wwww..','.wxxxxw.','wxxwbbbw','wxwbbbbw','wxxbbbbw','.wxxxxw.','..wwwxx.','......xx'],
  ['.ww..ww.','wxxwwxxw','wxxxxxxw','wxxxxxsb','.wxxxsb.','..wssb..','...bb...'],
  ['..wwww..','..xxxw..','..sxxb..','w.xxxb..','wwxxxb..','xxxxxxw.','ssssssxw','wwwwwwww'],
  ['wwwwww..','....xx..','..xx....','wwwwww..','....xx..','..xx....','wwwwww..'],
  ['....w.w.','..w.w...','...w....','wwwwwww.','wxxxxxbw','wxxxxxbw','.sxxssb.','wwwwwww.'],
  ['ww....ww','xx....xx','xx....xx','xx....xx','xx....xx','.xx..xx.','..xxxx..'],
  ['....www.','...wx.xw','...wx.xw','...bwww.','..xx....','.xx.....','wwx.....','x..x....'],
  ['..wwww..','.wxxxxw.','wxxwwxxw','wxwxwxxw','wxxxwxxw','wxxwwwxb','.sxxxxb.','..bbbb..'],
  ['...ww...','.w.xx.w.','..wxxw..','xxw..wxx','xxw..wxx','..wxxw..','.b.xx.b.','...bb...'],
  ['..wwww..','wwxxxxww','wxwsxxxw','wxwsxxxb','.xwxxsb.','.xxxxxb.','..sxxb..','...bb...'],
  ['..wwww..','.wxxxxw.','.wxxxxb.','.wwwwwb.','.sxxwsb.','.sxwxsb.','.sxxxsb.','..bbbb..'],
  ['......ww','....wwxw','...wxxx.','..wxxwx.','.wxxxw..','.wxbx...','.xbb....','x.......'],
  ['wwwwwwww','wxxxxxxw','wwxxxxww','wxwxxwxw','wxxwwxxw','wxxxxxxw','bbbbbbbb'],
  ['......ww','.....wxw','....wxw.','...wxw..','x.wxw...','.xxw....','.xxx....','x...x...'],
  ['...ww...','..wxxw..','.wxxxxw.','wxxxxxxw','wxxwwxxw','wxxxxxxw','.bbbbbb.'],
  ['....w...','...ww...','.w.xxw..','.wxxxww.','wxxxwxxw','wxxwwxxw','.xwwwxb.','..bbbb..'],
  ['..w..w..','.wxwwxw.','wxxxxxxw','.xxwwxx.','.wxwwxw.','wxxxxxxw','.wxwwxw.','..w..w..'],
  ['..wwww..','.wwxxxw.','wwxxxxxw','wxxxxxxw','wxxxxxxb','wxxxxxbb','.wxxsbb.','..bbbb..'],
  ['...w....','...x....','..wwww..','wwxxxxww','wxwxxwxw','.bxxxxb.','..bbbb..','...ww...'],
  ['......ww','.....xxw','...wwxxw','w.wxxxxw','wxxxxxsw','wxxxxbsw','...b..bb','...b....'],
  ['.....ww.','....x..x','...xx...','..wwww..','.wxxsxb.','wxxsxxxb','wxxxxxxb','.bbbbbb.'],
  ['...www..','..wxxxw.','.wxxxxxw','..bxxxb.','...xbb..','..x.....','.x......','x.......'],
  ['...ww...','...ww...','..wxxw..','wwxxxxww','.xxxxxx.','..xxxx..','.xx..xx.','.w....w.'],
  ['x..ww..x','x..xx..x','wwxxxxww','wxxxxxxw','.xwxxwx.','.xxxxxx.','.bbbbbb.'],
  ['..wwww..','.wxxxxw.','wxxbbxxw','wxbssbxw','wxbssbxw','wxxbbxxw','.wxxxxw.','..bbbb..'],
  ['.wwwwww.','wxxwwxxw','.xssssx.','.xswwsx.','.xssssx.','.xxxxxx.','wxbxxbxw','.bbbbbb.'],
  ['...ww...','.wxxxxw.','.x.ww.x.','wx.ww.xw','wx....xw','.x.ww.x.','.wxxxxw.','...ww...'],
  ['...ww...','..wxxw..','.x..w.x.','x..ww..x','x..sb..x','.x.b..x.','..xxxx..','...bb...'],
  ['....ww..','.w.wxxw.','..wxxxxw','...bxxxb','..ss.bb.','.ss..w..','ss..w...','s.......'],
  ['.wwwwww.','.xbbbbx.','..wxxx..','..xwww..','..wwxx..','..xxxx..','.wssssw.','.bbbbbb.'],
  ['...ww...','.wxxxxw.','.x.ww.x.','wxxwwxxw','wxxwwxxw','.x.ww.x.','.bxxxxb.','...bb...'],
  ['..wwww..','.wxxxsw.','wxxxsssw','xwxssxxb','.xssxxb.','..xxxb..','..bxb...','...b....'],
  ['.....www','....wxxw','...wxxsw','....x.bs','...x....','w.x.....','.xb.....','b..b....'],
  ['..ww....','.wxxw.w.','wxxswwxw','wssxxxxw','.bxxssb.','..bxbb..','..bsb...','.bb.....'],
  ['........','...www..','w.wxxxx.','xxxsxbww','xxxsxxxw','b.bsssb.','...bbb..','........'],
  ['.w..w..w','ww.ww.wx','xw.wx.xx','xxwwxsxs','xxwxxssb','sxxxbsb.','bssb.b..','.bb.....']
]

export function relicIcon(c:Pen,item:Relic,x:number,y:number) {
  const r=relics[item]
  sprite(c,pictograms[r[3]],Math.round(x)-4,Math.round(y)-4,{w:cream,x:gems[r[2]],s:'#67b3b1',b:'#457489'})
}

export function vaultArt(c:Pen,s:Run,t:number) {
  const {x,y}=s.stage.vault!
  c.save()
  c.translate(x,y)
  if (!s.vaultSeen) {
    // 未探索的舱室只露出一条透光的门缝和四个铆钉。
    rect(c,ink,-20,-67,40,9)
    for(let i=0;i<4;i++) {
      const lamp=s.lights & 1<<i?mint:'#437480'
      rect(c,lamp,-15+i*9,-65,4,4)
    }
    const tick=Math.floor(t/10)%5
    for(let i=0;i<3;i++) rect(c,mint+'98',-4+i*2,-57+tick*2+i,9-i*4)
    if(tick<2) glint(c,cream,18,-65,2)
    glow(c,0,-65,21,mint,.32)
  } else {
    rect(c,ink,-80,-68,160,74)
    rect(c,'#214057',-77,-64,154,63)
    for(let i=-74;i<76;i+=11) {
      rect(c,'#102b40',i,-60,9,56)
      rect(c,'#071a30',i+3,-55,4,54)
    }
    for(const side of [-1,1]) {
      rect(c,'#a55d42',side*81-2,-60,4,61)
      for(let j=-55;j<-3;j+=13) rect(c,gold,side*81-2,j,4,4)
    }
    rect(c,ink,-82,-3,164,10)
    rect(c,'#ab8155',-79,-2,158,6)
    rect(c,'#ffe9ac',-79,-2,158,2)
    for(let i=-76;i<78;i+=8) rect(c,ink,i,1,1,3)
    if (s.lights===15) for(let j=0;j<8;j++) glint(c,mint,-72+j*20,-(t/3+9*j)%45,1)
  }
  c.restore()
}

export function tramArt(c:Pen,s:Run,x:number,w:number,t:number) {
  const {track,parcels}=s.stage
  const [a,b]=track
  if(x+w<a.x || x>b.x) return
  for(let u=Math.max(x,a.x);u<=Math.min(x+w,b.x);u++) {
    const v=trackHeight(track,u)-37
    rect(c,ink,u,v,1,4)
    rect(c,(u+Math.floor(t/3))%67<7?cream:'#59b6e8',u,v+1)
    if(u%84===0) {
      rect(c,ink,u-2,v-1,5,6)
      rect(c,'#c1faff',u-1,v,3,4)
    }
  }
  for(const [i,u] of parcels.entries()) {
    if(s.airmail.includes(i) || u<x-24 || u>x+w+24) continue
    const v=trackHeight(track,u)-18
    const pulse=Math.sin(t*.11+i)
    rect(c,ink,u-1,v-19,3,18)
    rect(c,cream,u,v-18,1,18)
    glow(c,u,v,38,gold,.6+pulse*.17)
    ring(c,gold,u,v,18+2*pulse,t*.053,t*.053+4.7)
    rect(c,ink,u-11,v-9,22,18)
    rect(c,'#d8702a',u-9,v-7,18,14)
    rect(c,gold,u-9,v-7,18,11)
    rect(c,cream,u-2,v-7,4,14)
    rect(c,cream,u-9,v-2,18,3)
    rect(c,'#dc5041',u-2,v-2,4,4)
    glint(c,cream,u+8,v-6,2)
  }
}

export function siteArt(c:Pen,s:Run,o:Site,t:number,used:boolean) {
  const wave=Math.sin(t*.061+o.x)
  const hover=Math.round(wave*2)
  const color=used?'#657981':mint
  // 靠近后改看交互提示，设施名让出头顶的队伍编号。大钟的字牌比其他设施高一截。
  const showName=!s.players.some(p=>living(p) && (near(p,o,34,29) ||
    o.kind==='gate' && Math.abs(p.x-o.x)<64 && Math.abs(p.y-o.y+40)<16))
  c.save()
  c.translate(o.x,o.y)
  rect(c,'#0c162565',-14,-2,28,3)
  switch(o.kind) {
    case 'express': {
      const lit=used?'#7e8990':gold
      rect(c,ink,-13,-5,24,6)
      rect(c,lit,-10,-4,18,2)
      rect(c,ink,-10,-40,5,38)
      rect(c,'#a46648',-9,-38,3,34)
      rect(c,cream,-9,-40,1,35)
      for(let u=0;u<26;u++) {
        const v=-36+Math.round(Math.sin(t*.09-u*.24)*u*.09)
        const height=15-Math.max(0,u-19)*2
        rect(c,ink,u-5,v-1,1,height+2)
        rect(c,used?'#38505b':'#0c7d71',u-5,v,1,height)
        rect(c,lit,u-5,v,1,2)
      }
      sprite(c,['wwwwwwwwww','bwwwwwwwwb','wbbwwwwbbw','wwwbbbbwww','wwwwwwwwww','wwwwwwwwww'],-1,-32,{b:ink,w:cream})
      if(!used) {
        glow(c,-8,-41,21,gold,.43)
        glint(c,cream,-8,-41,3)
        for(let i=0;i<6;i++) {
          const a=t*.042+i*2.4
          glint(c,lit,17*Math.cos(a),-20+Math.sin(a*1.25)*16,1)
        }
        if(showName) label(c,'萤火专递',0,-53+hover,'#fff49f')
      }
      break
    }
    case 'chest': {
      const main=used?'#826954':o.value===2?'#e6a1ff':gold
      if (!used) glow(c,0,-9,29,main,.47+wave*.15)
      rect(c,ink,-12,-13,24,14)
      rect(c,ink,-10,-16,20,4)
      rect(c,'#a55333',-10,-11,20,10)
      rect(c,main,-10,-13,20,4)
      rect(c,cream,-9,-14,18)
      rect(c,ink,-11,-8,22,2)
      for(const i of [-8,6]) rect(c,main,i,-12,2,11)
      rect(c,ink,-4,-9,8,6)
      rect(c,used?'#6d625c':cream,-2,-8,4,4)
      if(used) rect(c,ink,-10,-15,20,8)
      else glint(c,cream,4,-21+hover,2)
      break
    }
    case 'well':
      rect(c,ink,-12,-7,24,7)
      rect(c,'#487085',-10,-5,20,4)
      rect(c,color,-9,-7,18,2)
      oval(c,'#113849',0,-18+hover,8)
      rect(c,color,-6,-20+hover,13,5)
      rect(c,color,-2,-24+hover,5,13)
      if (!used) glow(c,0,-16,20,mint,.43)
      break
    case 'shop':
      rect(c,ink,-18,-34,36,34)
      rect(c,'#794749',-16,-32,32,30)
      rect(c,ink,-14,-27,28,15)
      rect(c,'#edac6d',-17,-12,34,3)
      for(let i=0;i<7;i++) {
        rect(c,i%2?red:cream,-21+i*6,-35,6,7)
        rect(c,i%2?'#bb4a45':'#dec891',-20+i*6,-28,4,3)
      }
      rect(c,ink,-6,-7,12,4)
      rect(c,gold,-3,-6,6,2)
      if(!used) {
        relicIcon(c,o.item!,0,-19+hover)
        glow(c,0,-19,13,gold,.38)
        if(showName) label(c,'商店',0,-45,cream)
      }
      break
    case 'spring':
      rect(c,ink,-17,-6,34,6)
      rect(c,mint,-13,-4,26,2)
      for(let i=0;i<3;i++) {
        c.globalAlpha=.78-i*.17
        const y=-9-(t/3+i*10)%32
        line(c,mint,-9,y,0,y-6,2)
        line(c,mint,0,y-6,9,y,2)
      }
      break
    case 'lamp': {
      const lit=!!(s.lights & 1<<o.value)
      const light=lit?mint:'#a38882'
      if(o.value<3) {
        rect(c,ink,7,-21,31,5)
        rect(c,'#b28355',7,-20,31,2)
      }
      rect(c,ink,-7,-9,14,9)
      rect(c,light,-5,-8,10,4)
      oval(c,ink,0,-20,12,13)
      ring(c,light,0,-20,10,0,Math.PI*2,2)
      oval(c,lit?'#217379':'#593f46',0,-20,7)
      if (lit) {
        glow(c,0,-20,23,mint)
        glint(c,cream,0,-20,5)
        rect(c,cream,-1,-21,3,3)
      } else rect(c,'#d6afa3',-4,-20,9,2)
      if(!used) label(c,String(o.value+1),0,-41,light)
      break
    }
    case 'tram': {
      const color='#93e1ff'
      for(const d of [-1,1]) {
        line(c,ink,0,-34,d*12,-1,4)
        line(c,'#77949f',1,-32,d*12+1,-2,2)
        rect(c,ink,d*12-5,-5,12,6)
        rect(c,color,d*12-4,-4,10,2)
      }
      oval(c,ink,0,-36,10)
      oval(c,color,0,-36,8)
      oval(c,ink,0,-36,6)
      glint(c,cream,0,-36,3)
      rect(c,ink,-12,-25,25,13)
      for(let i=-1;i<=1;i++) {
        const u=i*6*o.value
        line(c,color,u-2*o.value,-22,u+o.value,-19,2)
        line(c,color,u+o.value,-19,u-2*o.value,-16,2)
      }
      if(showName) label(c,'空中邮路',0,-57+hover,color)
      break
    }
    case 'sail': {
      if(s.phase!=='clear') break
      const silk='#d1a2ff'
      glow(c,0,-25,32,silk,.44)
      rect(c,ink,-2,-50,4,49)
      rect(c,gold,-1,-49,1,47)
      rect(c,ink,-12,-3,25,4)
      rect(c,silk,-9,-3,19,1)
      for(let i=0;i<28;i++) {
        const v=Math.round(2*Math.sin(t*.067-i*.23))
        rect(c,ink,2+i,-46+v,1,21-Math.max(0,i-17))
        rect(c,silk,2+i,-46+v,1)
        if (i>5 && i<17) rect(c,silk,2+i,-39+v,1,Math.min(4,6-Math.abs(i-11)))
      }
      glint(c,cream,0,-50,3)
      if(showName) label(c,'黑帆 · '+regions[o.value].name,4,-65+hover,silk)
      break
    }
    case 'station': {
      const active=s.stage.sites[s.station.active]===o
      const lamp=used?mint:active?gold:'#eba4ff'
      if(active && o.value===0) {
        const keeper=signalKeeper(s.players,o)
        const signal=keeper?mint:gold
        rect(c,signal+'22',-111,-100,222,102)
        for(const x of [-111,111]) for(let i=0;i<12;i++) rect(c,signal,x,-i*8-(keeper?t%8:4),1,4)
        rect(c,signal,-111,0,222,2)
        rect(c,ink,-34,-54,68,6)
        rect(c,signal,-33,-53,s.station.signal*66/600,4)
      }
      const base=used?'#218781':'#c44140'
      const front=used?'#42bb9c':'#f16751'
      rect(c,ink,-15,-4,30,5)
      rect(c,ink,-13,-33,26,33)
      rect(c,ink,-10,-37,20,5)
      rect(c,base,-11,-32,22,29)
      rect(c,front,-10,-32,15,28)
      rect(c,front,-8,-35,16,3)
      rect(c,'#ffcc94',-9,-32,2,27)
      rect(c,ink,-10,-28,20,5)
      rect(c,cream,-9,-28,18)
      rect(c,ink,-14,-22,28,2)
      rect(c,cream,-7,-17,14,10)
      line(c,base,-7,-16,0,-11)
      line(c,base,0,-11,6,-16)
      rect(c,ink,12,-41,3,30)
      rect(c,ink,14,-40,13,10)
      rect(c,lamp,14,-39,12,8)
      rect(c,cream,15,-38,4,6)
      glow(c,0,-38,27,lamp,.46+wave*.1)
      oval(c,ink,0,-38,5)
      oval(c,lamp,0,-38,3)
      glint(c,cream,-1,-39)
      if (!active && showName) label(c,used?'已接通':'邮站',0,-51+hover,lamp)
      break
    }
    case 'gate':case 'bell': {
      const end=o.kind==='gate'
      const lit=end?s.phase==='clear':s.solved||s.stage.puzzle.slice(0,s.progress).includes(o.value)
      const light=lit?mint:gold
      const scale=end?2:1
      if(end) glow(c,0,-53,66,light,.44+wave*.13)
      c.scale(scale,scale)
      rect(c,ink,-16,-3,32,4)
      for (const x of [-13,10]) {
        rect(c,ink,x,-31,4,30)
        rect(c,'#84514a',x+1,-31,2,29)
        rect(c,light,x,-24,4,2)
        rect(c,'#b46b42',x-1,-7,6,6)
        rect(c,'#e4a762',x-1,-7,6,1)
      }
      rect(c,ink,-17,-34,35,5)
      rect(c,light,-16,-33,33,2)
      rect(c,ink,-10,-36,21,3)
      rect(c,ink,-2,-31,4,8)
      rect(c,ink,-6,-26,13,15)
      rect(c,ink,-8,-16,17,5)
      rect(c,'#ab5942',-5,-25,11,12)
      rect(c,light,-4,-24,8,10)
      rect(c,light,-7,-15,15,3)
      rect(c,cream,-4,-22,2,6)
      rect(c,ink,-2,-11,5,4)
      rect(c,light,-1,-11,3,3)
      if (lit) ring(c,mint,0,-20,13+wave*2)
      c.scale(1/scale,1/scale)
      if(showName) label(c,end?(s.phase==='clear'?(s.depth===5 && s.mode==='story'?'投递':'启程 · '+regions[o.value].name):s.phase==='boss'?'':'渡口大钟'):sounds[o.value],0,-42*scale+hover,light)
      break
    }
    case 'diary': {
      rect(c,ink,-10,-6,20,6)
      rect(c,'#b4895c',-9,-6,18,2)
      if(used) break
      const y=-23+hover
      glow(c,0,y,19,gold)
      rect(c,ink,-11,y-2,23,16)
      rect(c,cream,-10,y-1,21,14)
      for(const d of [-1,1]) line(c,'#af7748',d*10,y,0,y+7)
      rect(c,red,5,y,4,4)
      glint(c,gold,-4,y-8,3)
      if(showName) label(c,'来信',0,y-17,gold)
      break
    }
    case 'note':case 'lens': {
      rect(c,ink,-3,-26,6,26)
      rect(c,'#b48c5c',-2,-23,3,21)
      rect(c,ink,-12,-28,24,17)
      rect(c,'#794638',-10,-26,20,13)
      if(o.kind==='lens' && o.value) label(c,sounds[s.lens[o.value-1]],0,-20,mint)
      else {
        rect(c,'#f5dba2',-8,-25,16,10)
        rect(c,'#935746',-5,-23,9)
        rect(c,'#935746',-5,-21,6)
        rect(c,'#935746',-5,-19,4)
        if(!used && showName) label(c,o.kind==='note'?'谱':'?',0,-36+hover,gold)
      }
      break
    }
    case 'secret':case 'relay':case 'altar':case 'shrine':case 'trial': {
      const active=o.kind==='secret'||o.kind==='altar'?s.solved:o.kind==='relay'?s.relay:!used
      const light=active?(o.kind==='trial'||o.kind==='shrine'?red:o.kind==='relay'?mint:'#bf95ff'):'#73647e'
      const r=o.kind==='secret'?22:13
      rect(c,ink,-r,-6,2*r,6)
      rect(c,light,-r+2,-4,2*r-4,2)
      oval(c,ink,0,-r-8,r+2)
      ring(c,light,0,-r-8,r)
      ring(c,light,0,-r-8,r-3,t/28,t/28+3.6,2)
      if(active) {
        glow(c,0,-r-8,37,light,.54)
        glint(c,cream,0,-r-8+hover,5)
      }
      if (showName && (active || (o.kind!=='secret' && o.kind!=='trial'))) label(c,({relay:'引路灯',shrine:'祭坛',trial:'挑战',altar:'回信匣',secret:'暗潮之门'})[o.kind],0,-r*2-21,light)
      break
    }
    case 'cache':
      sprite(c,['...wwww...','....aa....','..#wwww#..','.#aaaaaa#.','#aaawwaaa#','#aaawwaaa#','#aaaaaaaa#','.########.'],-5,-12,{w:cream,a:used?'#857378':gold,'#':ink})
      if(!used) glint(c,gold,1,-21+hover,2)
  }
  c.restore()
}
