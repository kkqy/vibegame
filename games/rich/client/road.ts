import * as T from 'three'
import { boards, colors, districts } from '../shared/world.ts'
import { cost, rent, type Game } from '../shared/game.ts'

export const routeColors = ['#087bf4', '#ff7034']
const palette = {
  start: '#ee643e',
  gold: '#ffb32f',
  event: '#8763d5',
  visit: '#ed5579',
  gift: '#eb689a',
  shop: '#13a289',
  tax: '#527dad',
  portal: '#635bc9',
  land: '#ffefd0',
  fork: '#185398',
}
const paper = ['#fff3d9', '#fff5e7', '#e5f6ff', '#fff1dd', '#ffebb7', '#dee2ff', '#fff3ce', '#e6e2ff']
export const cells = 8,
  side = 192

export function paint(ctx: CanvasRenderingContext2D, g: Game, i: number, me: number, angle: number) {
  const tiles = boards[g.map],
    t = tiles[i],
    kind = t.kind,
    l = g.lots[i]
  const s = side
  ctx.save()
  ctx.translate((i % cells) * s, Math.floor(i / cells) * s)
  const base = l.owner >= 0 ? colors[l.owner] : kind === 'land' ? paper[g.map] : palette[kind]
  ctx.fillStyle = paper[g.map]
  ctx.fillRect(0, 0, s, s)
  const grad = ctx.createLinearGradient(0, 0, 0, s)
  grad.addColorStop(
    0,
    '#' + new T.Color(base).lerp(new T.Color('#fff'), kind === 'land' ? 0.18 : 0.21).getHexString(),
  )
  grad.addColorStop(0.62, base)
  grad.addColorStop(1, '#' + new T.Color(base).multiplyScalar(0.72).getHexString())
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(96, 96, kind === 'land' && l.owner < 0 ? 92 : 84, 0, Math.PI * 2)
  ctx.fill()
  ctx.lineJoin = ctx.lineCap = 'round'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  function box(color: string, x: number, y: number, w: number, h: number, r = 0) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fill()
  }
  function circle(color: string, x: number, y: number, r: number) {
    ctx.beginPath()
    ctx.fillStyle = color
    ctx.arc(x, y, r, 0, 2 * Math.PI)
    ctx.fill()
  }
  function line(color: string, width: number, ...points: number[]) {
    ctx.beginPath()
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.moveTo(points[0], points[1])
    for (let n = 2; n < points.length; n += 2) ctx.lineTo(points[n], points[n + 1])
    ctx.stroke()
  }
  function star(color: string, x: number, y: number, r: number) {
    ctx.fillStyle = color
    ctx.beginPath()
    for (let n = 0; n < 10; n++) {
      const a = (n * Math.PI) / 5,
        radius = n % 2 === 0 ? r : 0.5 * r
      ctx.lineTo(x + radius * Math.sin(a), y - radius * Math.cos(a))
    }
    ctx.closePath()
    ctx.fill()
  }
  function chevron(x: number, z: number, at: number, r: number, c: string) {
    ctx.save()
    ctx.translate(96, 96)
    ctx.rotate(Math.atan2(z, x))
    line(c, 0.563 * r, at - r, -r, at, 0, at - r, r)
    ctx.restore()
  }
  ctx.save()
  ctx.translate(96, 96)
  ctx.rotate(-angle)
  ctx.translate(-96, -96)
  ctx.fillStyle = '#fff'
  if (kind === 'land') {
    const owned = l.level !== 0
    const price = String(owned ? rent(g, i) : cost(g, i, g.players[me]))
    ctx.font = '900 74px sans-serif'
    if (owned) {
      ctx.shadowColor = '#20385b66'
      ctx.shadowBlur = 4
      ctx.shadowOffsetY = 4
      for (let j = 0; j < l.level; j++) star('#fff56c', 96 + 30 * (j - (l.level - 1) / 2), 51, 15.5)
      ctx.shadowColor = 'transparent'
      ctx.strokeStyle = '#172849'
      ctx.lineWidth = 12
      ctx.strokeText(price, 96, 111, 139)
    }
    ctx.fillStyle = owned ? '#ffffff' : '#263953'
    ctx.fillText(price, 96, owned ? 111 : 98, 139)
  } else if (kind === 'start') {
    for (let j = 0; j < 8; j++) box(j % 2 ? '#fffde1' : '#413b5e', 48 + j * 12, 41, 12, 14)
    ctx.font = '1000 55px sans-serif'
    ctx.fillText('起点', 96, 105)
  } else if (kind === 'shop') {
    box('#fdefc3', 47, 64, 98, 65, 9)
    box('#7a492b', 59, 80, 74, 29, 4)
    for (let j = 0; j < 5; j++) box(j % 2 ? '#fff' : '#ff5146', 36 + j * 24, 41, 24, 43, 9)
    box('#ffbd36', 49, 108, 94, 17, 4)
  } else if (kind === 'gift') {
    box('#ffbb30', 51, 67, 90, 68, 8)
    box('#fff8db', 43, 58, 106, 19, 3)
    box('#fb3946', 85, 58, 22, 78)
    ctx.strokeStyle = '#fff8da'
    ctx.lineWidth = 9
    for (const k of [-1, 1]) {
      ctx.beginPath()
      ctx.ellipse(96 + 18 * k, 48, 21, 14, k * -0.62, 0, Math.PI * 2)
      ctx.stroke()
    }
  } else if (kind === 'fork') {
    // 入口是白线，两支黄箭头与棋盘上真正的出口同向。
    ctx.translate(96, 96)
    ctx.rotate(angle)
    for (const j of t.back) {
      const q = tiles[j]
      line('#fff', 17, (q.x - t.x) * 71, (q.z - t.z) * 71, 0, 0)
    }
    for (const j of t.next) {
      const q = tiles[j]
      ctx.save()
      ctx.rotate(Math.atan2(q.z - t.z, q.x - t.x))
      line('#ffe954', 17, 0, 0, 66, 0)
      line('#ffe954', 15, 45, -21, 68, 0, 45, 21)
      ctx.restore()
    }
    circle('#fff', 0, 0, 24)
    circle('#ffc21e', 0, 0, 14)
  } else if (kind === 'gold') {
    circle('#ed7621', 96, 99, 56)
    circle('#ffd231', 96, 92, 55)
    circle('#ff9b11', 96, 92, 45)
    star('#fff584', 96, 92, 41)
  } else if (kind === 'tax') {
    line('#fff', 20, 63, 126, 117, 72)
    circle('#fff', 122, 67, 27)
    circle('#7eb0db', 133, 56, 19)
    circle('#fff', 62, 127, 15)
    circle('#6c9ec6', 62, 127, 6)
  } else if (kind === 'portal') {
    for (let j = 0; j < 3; j++) {
      ctx.strokeStyle = j === 1 ? '#ffeb7c' : '#9affff'
      ctx.lineWidth = 8
      ctx.beginPath()
      ctx.ellipse(96, 96, 60 - j * 16, 40 - j * 11, -0.541, 0, Math.PI * 2)
      ctx.stroke()
    }
  } else {
    ctx.font = '1000 113px sans-serif'
    ctx.fillText(kind === 'visit' ? '♥' : '?', 96, 96)
  }
  ctx.restore()
  if (t.plot) {
    ctx.save()
    ctx.translate(96, 96)
    ctx.rotate(Math.atan2(t.plot.z - t.z, t.plot.x - t.x))
    ctx.beginPath()
    ctx.strokeStyle = districts[t.zone]
    ctx.lineWidth = 15
    ctx.arc(0, 0, 83, -0.6, 0.6)
    ctx.stroke()
    ctx.restore()
  }
  const q = tiles[t.next[0]]
  if (kind !== 'fork' && (kind === 'start' || t.back.some(j => tiles[j].x !== q.x && tiles[j].z !== q.z)))
    chevron(q.x - t.x, q.z - t.z, 84, 13, kind === 'land' && l.owner < 0 ? '#908467' : '#fffcec')
  ctx.restore()
}
