import { glint, glow, line, noise, rect } from './pixel.ts'

// 四字标题按 24 格方块手绘，明面、侧面和压暗的底边分别着色。
export function wordmark(target:HTMLCanvasElement) {
  const glyph=document.createElement('canvas')
  glyph.width=102
  glyph.height=26
  const a=glyph.getContext('2d')!
  const bar=(x:number,y:number,w:number,h:number)=>rect(a,'#fff',x,y,w,h)
  const brush=(x:number,y:number,dx:number,dy:number,w:number)=>line(a,'#fff',x,y,dx,dy,w)
  bar(11,1,4,3)
  brush(10,2,3,7,3)
  brush(13,2,20,7,3)
  bar(1,8,4,3)
  bar(21,8,4,3)
  bar(6,8,14,3)
  bar(11,10,4,13)
  bar(2,13,22,3)
  bar(8,21,6,3)
  brush(6,17,2,21,3)
  brush(17,17,21,21,3)
  a.translate(26,0)
  brush(1,2,3,4,3)
  brush(0,9,2,10,3)
  brush(3,15,0,21,3)
  bar(9,1,3,6)
  bar(6,3,9,2)
  bar(6,7,9,10)
  bar(9,17,3,7)
  bar(5,18,10,3)
  a.clearRect(9,9,3,2)
  a.clearRect(9,13,3,2)
  bar(16,2,8,21)
  a.clearRect(19,5,2,3)
  a.clearRect(19,11,2,3)
  a.clearRect(19,17,2,5)
  bar(19,21,4,3)
  bar(15,18,3,4)
  bar(14,22,3,2)
  a.translate(26,0)
  brush(5,1,1,9,3)
  bar(0,10,3,3)
  bar(3,8,4,16)
  brush(13,1,15,3,3)
  bar(8,5,16,3)
  bar(10,9,12,2)
  bar(10,12,12,2)
  bar(9,15,14,9)
  a.clearRect(12,18,8,3)
  a.translate(26,0)
  brush(5,1,1,9,3)
  bar(0,10,3,3)
  bar(3,8,4,16)
  bar(8,3,16,3)
  bar(14,1,4,16)
  bar(9,8,14,7)
  a.clearRect(12,10,2,3)
  a.clearRect(18,10,2,3)
  brush(15,15,10,21,3)
  bar(8,21,4,3)
  brush(10,16,19,21,3)
  bar(19,21,5,3)
  const c=target.getContext('2d')!
  c.imageSmoothingEnabled=false
  const pixels=a.getImageData(0,0,glyph.width,glyph.height).data
  const draw=(offset:number,pad:number,color?:string)=>{
    for(let y=0;y<26;y++) for(let x=0;x<102;x++) {
      const at=(y*102+x)*4+3
      if(!pixels[at]) continue
      if (offset>0 && pad<2 && (pixels[at+408*2] || pixels[at+408*3])) continue
      const light=!pixels[at-408]
      const bottom = !pixels[at+408]
      const tint = light?'#fffce6':bottom?(y>16?'#ffb963':'#ffe0a0'):y<14?'#fff5d5':y<19?'#ffeab6':'#ffda8d'
      rect(c,color??tint,8+4*x-pad,4*y+offset+6-pad,4+pad*2,4+pad*2)
    }
  }
  draw(12,5,'#071526')
  draw(0,5,'#071526')
  draw(7,0,'#864330')
  draw(4,0,'#d88039')
  draw(0,0)
  glint(c,'#ffdf91',12,13,7)
  rect(c,'#fffbe2',11,11,3,4)
  glint(c,'#fff3c5',404,107,6)
  glint(c,'#fff',109,55,3)
}

export function drift(canvas: HTMLCanvasElement, seconds: number) {
  const c=canvas.getContext('2d')!
  const w=canvas.width, h=canvas.height
  c.clearRect(0,0,w,h)
  for(let i=0;i<64;i++) {
    const x=(noise(i)*w+seconds*(4+noise(i+1)*16))%w
    const y=(noise(i+65)*h+Math.sin(seconds+i*3)*4)
    c.globalAlpha=(0.44+Math.cos(i*9+seconds*1.6)*0.35)
    if (i%11===0) glint(c,'#ffdc86',x,y,1)
    else rect(c,i%4?'#ffe889':'#fff9df',x,y,i%3?1:2,1)
  }
  c.globalAlpha=1
  const ratio=Math.max(w/1672,h/941)
  const offsetX=(w-1672*ratio)*(w/h<1?0.73:0.5)
  const offsetY=(h-941*ratio)/2
  const x=(n:number)=>offsetX+n*ratio
  const y=(n:number)=>offsetY+n*ratio
  const blink=Math.sin(seconds*1.24)
  glow(c,x(1500),y(137),24+11*blink,'#ff8d19',0.68)
  glow(c,x(1132),y(542),7+2*Math.cos(seconds*4),'#1afde6',0.78)
  for(let i=1;i<=29;i++) {
    const u=967+noise(i+5)*91
    const v=514+noise(i)*150
    c.globalAlpha=Math.max(0,Math.sin(seconds*2.8+i*3.24))*0.81
    rect(c,'#ffefad',x(u)+Math.sin(seconds+i)*3,y(v),noise(i+11)*6+1,1)
  }
  c.globalAlpha=1
}
