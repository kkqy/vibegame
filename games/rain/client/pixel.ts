export type Pen = CanvasRenderingContext2D
export const ink = '#0c1423'
export const cream = '#fff4d6'
export const gold = '#ffbc4f'
export const mint = '#79f5db'
export const red = '#ff6179'
export const font = '"Fusion Pixel 12px Proportional SC", monospace'

export function rect(c: Pen, color: string, x: number, y: number, w=1, h=1) {
  c.fillStyle=color
  c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))
}

export function line(c: Pen, color: string, x: number, y: number, tx: number, ty: number, size=1) {
  const n=Math.max(1,Math.ceil(Math.max(Math.abs(tx-x),Math.abs(ty-y))))
  c.fillStyle=color
  for(let i=0;i<=n;i++) c.fillRect(Math.round(x+(tx-x)*i/n),Math.round(y+(ty-y)*i/n),size,size)
}

export function oval(c: Pen, color: string, x: number, y: number, rx: number, ry=rx) {
  ry=Math.max(1,Math.round(ry))
  c.fillStyle=color
  for (let i=-ry;i<=ry;i++) {
    const w=Math.round(Math.sqrt(1-i*i/((ry+0.35)**2))*rx)
    c.fillRect(Math.round(x)-w,Math.round(y)+i,2*w+1,1)
  }
}

export function ring(c: Pen, color: string, x: number, y: number, r: number, start=0, end=Math.PI*2, size=1) {
  c.fillStyle=color
  for(let i=start;i<end;i+=0.84/Math.max(1,r)) c.fillRect(Math.round(x+Math.cos(i)*r),Math.round(y+Math.sin(i)*r),size,size)
}

export function glint(c: Pen, color: string, x: number, y: number, r=2) {
  rect(c,color,x-r,y,r*2+1)
  rect(c,color,x,y-r,1,r*2+1)
}

export function label(c: Pen, text: string, x: number, y: number, color=cream, size=12, align: CanvasTextAlign='center') {
  c.font=size+'px '+font
  c.textAlign=align
  c.textBaseline='middle'
  c.lineJoin='round'
  c.strokeStyle=ink
  c.lineWidth=2
  c.strokeText(text,Math.round(x),Math.round(y))
  c.fillStyle=color
  c.fillText(text,Math.round(x),Math.round(y))
}

export function glow(c: Pen, x: number, y: number, size: number, color: string, opacity=0.45) {
  const g=c.createRadialGradient(x,y,0,x,y,size)
  g.addColorStop(0,color)
  g.addColorStop(1,'transparent')
  c.save()
  c.globalAlpha*=opacity
  c.globalCompositeOperation='lighter'
  c.fillStyle=g
  c.fillRect(x-size,y-size,size*2,size*2)
  c.restore()
}

export function sprite(c: Pen, rows: string[], x: number, y: number, palette: Record<string,string>) {
  for(const [dy,row] of rows.entries()) for(let dx=0;dx<row.length;dx++) {
    const color=palette[row[dx]]
    if (color) rect(c,color,x+dx,y+dy)
  }
}

export function noise(n:number) {
  const v=Math.sin(n*318.31183+476.8771)*4797.381
  return v-Math.floor(v)
}
