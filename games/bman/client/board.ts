import { cats } from '../shared/content.ts'
import { W, H, floorX, floorY, type Game, type Enemy, type Player, type Event, type Fire } from '../shared/world.ts'
import { alerts, dangerous, exchangeAt } from '../shared/combat.ts'
import { trail, vehicle } from './vehicles.ts'
import { sprite } from './art.ts'
import { ambience, landscape, objects, tiles } from './terrain.ts'
import { prefs } from './sound.ts'
import { cellAt, pose, type Pose } from './motion.ts'
import type { remoteMotion } from './remote.ts'

const size = 32
const px = (c: number) => floorX(c) * size
const py = (c: number) => floorY(c) * size

type Context = CanvasRenderingContext2D
type RenderTime = { tick: number, cycle: number }
function block(ctx: Context, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), w, h)
}
function draw(ctx: Context, key: string, x: number, y: number, w: number, h = w) {
  ctx.drawImage(sprite(key), Math.round(x - w / 2), Math.round(y - h / 2), w, h)
}
function shade(ctx: Context, x: number, y: number, w: number) {
  block(ctx, x - w / 2, y - 2, w, 5, '#16133752')
  block(ctx, x - w / 2 + 3, y - 3, w - 6, 1, '#16133745')
  block(ctx, x - w / 2 + 3, y + 3, w - 6, 1, '#16133745')
}

function flame(ctx: Context, f: Fire, t: number, danger: boolean) {
  const [center] = f.cells
  const scale = Math.min(1, (t - f.start + 2) / 3, (f.end - t) / 4)
  if (scale <= 0) return
  const isEnemy = f.owner === -1
  const colors = !danger ? ['#136baf', '#23ece4', '#d3ffff'] :
    isEnemy ? ['#c32d77', '#fb77bf', '#fff0dd'] : ['#ef4925','#ffb831','#fff9a4']
  for (const c of f.cells) {
    const x = px(c) + 16, y = py(c) + 16
    for (let r = 0; r < 3; r++) {
      const w = Math.ceil((14 - r * 4) * scale)
      const fill = colors[r]
      const side = !isEnemy && floorY(center) === floorY(c)
      const vert = !isEnemy && floorX(center) === floorX(c)
      const dx = side ? 16 : w, dy = vert ? 16 : w
      block(ctx, x - dx, y - w, dx * 2, w * 2, fill)
      block(ctx, x - w, y - dy, w * 2, dy * 2, fill)
    }
    for (let i = 0; i < 6; i++) {
      const a = i + t * .77
      block(ctx, x + Math.sin(a) * 14, y + Math.cos(a) * 15, 3, 3, colors[i % 2 + 1])
    }
  }
}

function position(at: Pose) {
  return [Math.round(at.x * size) + 16, Math.round(at.y * size) + 16]
}

function player(ctx: Context, p: Player, at: Pose, time: RenderTime, me: boolean, count: boolean, danger = false) {
  const { tick: t, cycle } = time
  const [x, y] = position(at)
  const color = cats[p.cat].color
  const { walking, face } = at
  const frame = !walking ? 0 : 1 + Math.floor(cycle / 4) % 2
  const bob = walking ? Math.round(2 * Math.abs(Math.sin(cycle * .75))) : Math.round(Math.sin(cycle * .16))
  shade(ctx, x, y + 12, 25)
  if (!p.vehicle && p.dashFx > t) {
    ctx.globalAlpha = .5
    const dx = [0, 1, 0, -1][face], dy = [-1, 0, 1, 0][face]
    for (let i = 1; i <= 3; i++) block(ctx, x - dx * 9 * i, y - dy * 9 * i, 10, 8, '#c6ffff')
    ctx.globalAlpha = 1
  }
  if (p.inv > t && !count && Math.floor(cycle / 3) % 2 === 0) ctx.globalAlpha = .78
  if (p.vehicle) {
    ctx.save()
    ctx.translate(x, y + 3)
    if (walking || p.dashFx > t) trail(ctx, p.vehicle, face, cycle, p.dashFx > t)
    const rider = sprite('cat-' + p.cat + '-' + face + '-0')
    ctx.drawImage(rider, 0, 0, 80, 68, -12, -23 - bob, 24, 23)
    vehicle(ctx, p.vehicle, face, frame % 2)
    ctx.restore()
  } else draw(ctx, 'cat-' + p.cat + '-' + face + '-' + frame, x, y - 3 - bob, 32, 34)
  ctx.globalAlpha = 1
  if (p.shield) {
    ctx.beginPath()
    ctx.strokeStyle = '#a5fff9'
    ctx.lineWidth = 1.5
    ctx.arc(x, y - 2, 16.5, 0, 2 * Math.PI)
    ctx.stroke()
  }
  const dy = y - 31 + Math.round(Math.sin(cycle * .18))
  if (danger) {
    block(ctx, x - 7, dy - 10, 14, 15, '#27142d')
    block(ctx, x - 4, dy + 5, 8, 2, '#27142d')
    block(ctx, x - 2, dy + 7, 4, 2, '#27142d')
    block(ctx, x - 5, dy - 8, 10, 11, '#de243e')
    block(ctx, x - 2, dy + 3, 4, 2, '#de243e')
    block(ctx, x - 2, dy - 7, 4, 5, '#fff9aa')
    block(ctx, x - 2, dy, 4, 2, '#fff9aa')
    return
  }
  for (let i = 0; i < 7; i++) block(ctx, x - 6 + i, dy + i, 13 - i * 2, 2, '#191532')
  for (let i = 0; i < 5; i++) block(ctx, x - 4 + i, dy + 1 + i, 9 - i * 2, 1, me ? '#ffed51' : color)
  if (me) block(ctx, x - 3, dy + 1, 7, 1, '#fffedb')
}
function enemy(ctx: Context, e: Enemy, at: Pose, time: RenderTime, g: Game) {
  const { tick: t, cycle } = time
  const [x, y] = position(at)
  const boss = e.kind === 'boss'
  const flying = e.kind === 'bat' || e.kind === 'wisp' || e.kind === 'ghost'
  const bob = Math.round(Math.sin(cycle * (flying ? .37 : .21) + e.id) * (flying ? 3 : 2))
  const width = boss ? 44 : e.kind === 'bat' ? 34 : 26
  const height = boss ? 43 : e.kind === 'bat' ? 23 : 27
  shade(ctx, x, y + 11, boss ? 30 : 20)
  if (e.inv > t && Math.floor(cycle / 2) % 2 === 0) ctx.globalAlpha = .55
  draw(ctx, boss ? 'boss-' + g.chapter : e.kind, x, y + bob - (boss ? 7 : flying ? 5 : 1), width, height)
  ctx.globalAlpha = 1
  if (e.frozen > t) draw(ctx, 'ice', x, y, 16)
  if (boss && g.lamps.some(l => !l.lit)) {
    ctx.beginPath()
    ctx.arc(x, y - 6, 24 + Math.sin(cycle / 5), 0, 2 * Math.PI)
    ctx.lineWidth = 2
    ctx.strokeStyle = '#ffd976'
    ctx.stroke()
    draw(ctx, 'shield', x + 16, y + 6, 16)
  }
  if (e.maxHp > 1) {
    block(ctx, x - width / 2, y - height + 1, width, 5, '#191530')
    block(ctx, x - width / 2 + 1, y - height + 2, Math.ceil(e.hp / e.maxHp * (width - 2)), 3, '#fc5473')
  }
}
function effect(ctx: Context, e: Event, t: number) {
  const age = t - e.tick, x = px(e.cell) + 16, y = py(e.cell) + 16
  if (age < 15 && ['box','blast','chain','dash','ride','defeat','pickup','hit'].includes(e.type)) {
    const colors = e.type === 'box' ? ['#613f38','#ffcf64','#ed8b36']
      : e.type === 'ride' ? ['#97ffe5','#ffd269','#fffec9'] : e.type === 'dash' ? ['#4bebff','#e1f2ff'] : ['#fff3a1','#ff8448','#ffffff']
    for (let i = 0; i < 10; i++) {
      const a = i * 1.89 + e.cell, r = age * (1.4 + i % 3 * .48)
      block(ctx, x + Math.sin(a) * r, y + Math.cos(a) * r - 10 + age * age * .04,
        age < 8 ? 4 : 2, age < 9 ? 3 : 2, colors[i % colors.length])
    }
  }
  if (e.label && age < 28 && e.type !== 'warn') {
    ctx.globalAlpha = Math.min(1, (28 - age) / 9)
    ctx.font = '12px Fusion, sans-serif'
    ctx.textAlign = 'center'
    const dy = Math.round(y - 12 - age)
    ctx.fillStyle = '#161336'
    ctx.fillText(e.label, x + 1, dy + 1)
    ctx.fillStyle = e.type === 'hurt' ? '#ff879a' : '#fffbac'
    ctx.fillText(e.label, x, dy)
    ctx.globalAlpha = 1
  }
}

export function board(canvas: HTMLCanvasElement) {
  canvas.width = W * size * 2
  canvas.height = H * size * 2
  const ctx = canvas.getContext('2d', { alpha: false })!
  const terrain = document.createElement('canvas')
  terrain.width = canvas.width
  terrain.height = canvas.height
  const terrainCtx = terrain.getContext('2d')!
  terrainCtx.scale(2, 2)
  const island = terrain.cloneNode() as HTMLCanvasElement
  const islandCtx = island.getContext('2d')!
  islandCtx.scale(2, 2)
  ctx.scale(2, 2)
  let previous = '', shore = ''
  ctx.imageSmoothingEnabled = false

  return (g: Game, id: number, time: RenderTime, local?: Pose, remote?: ReturnType<typeof remoteMotion>) => {
    const { tick: t, cycle } = time
    const map = g.chapter + g.grid.join('')
    const terrainKey = tiles.naturalWidth + '-' + map
    if (terrainKey !== previous) {
      // 炸箱、烧草和喷口消失只更新上层物件，不重新计算岸线和地表光影。
      const key = map.replace(/[+!gv]/g, '.')
      if (key !== shore) {
        landscape(islandCtx, g)
        shore = key
      }
      terrainCtx.drawImage(island, 0, 0, W * size, H * size)
      objects(terrainCtx, g)
      previous = terrainKey
    }
    ctx.drawImage(terrain, 0, 0, W * size, H * size)
    ambience(ctx, g, cycle)
    for (const c of g.gates) {
      const x = px(c) + 16, y = py(c) + 16
      ctx.fillStyle = '#1a2e71'
      ctx.beginPath()
      ctx.ellipse(x, y, 14, 11, 0, 0, Math.PI * 2)
      ctx.fill()
      for (let i = 0; i < 36; i++) {
        const a = i * Math.PI / 8 + cycle / 9
        block(ctx, x - 1 + Math.sin(a) * (i < 16 ? 13 : 7), y - 1 + Math.cos(a) * (i < 16 ? 10 : 5),
          3, 3, i % 4 ? '#1ebfe6' : '#a6ffff')
      }
    }
    for (const ride of g.vehicles) {
      const x = px(ride.cell) + 16, y = py(ride.cell) + 16
      const color = ride.kind === 'bike' ? '#78ffcb' : ride.kind === 'drill' ? '#ffc04b' : '#81e9ff'
      const bob = Math.round(Math.sin(cycle * .16 + ride.cell) * 2)
      shade(ctx, x, y + 10, 28)
      ctx.lineWidth = 2
      ctx.strokeStyle = color
      ctx.beginPath()
      ctx.ellipse(x, y + 8, 14, 6, 0, 0, Math.PI * 2)
      ctx.stroke()
      // 停在车上时保留光圈，避免两辆车叠在同一个位置。
      if (g.players.some(p => p.hp && p.to === ride.cell && p.until <= g.now)) continue
      const light = ctx.createRadialGradient(x, y, 4, x, y, 17)
      light.addColorStop(0, color + 'cf')
      light.addColorStop(1, color + '00')
      ctx.fillStyle = light
      ctx.fillRect(x - 17, y - 17, 34, 34)
      draw(ctx, 'ride-' + ride.kind, x, y - 3 + bob, 30, 23)
      const u = x + 10, v = y - 12 + bob
      block(ctx, u - 3, v, 7, 1, '#fffaa3')
      block(ctx, u, v - 3, 1, 7, '#ffffff')
    }
    for (const d of g.drops) {
      const x = px(d.cell) + 16, y = py(d.cell) + 14 + Math.round(Math.sin(cycle * .15 + d.cell) * 1.5)
      shade(ctx, x, py(d.cell) + 25, 18)
      block(ctx, x - 11, y - 11, 22, 22, '#211942df')
      block(ctx, x - 10, y - 10, 20, 20, '#fff0a5')
      block(ctx, x - 9, y - 9, 18, 18, '#413469')
      draw(ctx, d.kind, x, y, 18)
    }
    for (const lamp of g.lamps) {
      const x = px(lamp.cell) + 16, y = py(lamp.cell) + 15
      const wave = Math.round(2 * Math.sin(cycle / 6))
      const glow = ctx.createRadialGradient(x, y, 6, x, y, 29 + wave)
      glow.addColorStop(0, lamp.lit ? '#ffbc39ed' : '#fff68ab0')
      glow.addColorStop(1, '#ffb32d00')
      ctx.fillStyle = glow
      ctx.fillRect(x - 32, y - 32, 64, 64)
      shade(ctx, x, y + 12, 26)
      draw(ctx, 'lamp', x, y, 29)
      if (lamp.lit) draw(ctx, 'flame', x, y + 1, 14, 15 + wave)
      else {
        for (const dx of [-15, 10]) for (const dy of [-15, 10]) block(ctx, x + dx, y + dy, 5, 5, '#ffffbb')
        draw(ctx, 'bomb', x, y - 19 + wave, 15)
      }
    }
    const zones = alerts(g, id, prefs.preview)
    for (const [c, zone] of zones) {
      const x = px(c), y = py(c)
      if (!zone.danger) {
        block(ctx, x + 1, y + 1, 30, 30, '#0fdcd457')
        block(ctx, x + 11, y + 15, 10, 2, '#b5fff5')
        continue
      }
      const urgent = zone.time - t < 14
      const marked = zone.kind !== 'bomb' && zone.kind !== 'echo'
      const accent = urgent ? '#fff9ce' : '#ffe896'
      block(ctx, x + 1, y + 1, 30, 30, urgent || marked ? '#e12a39aa' : '#fa792689')
      const len = urgent ? 10 + Math.round(3 * Math.sin(cycle * .65)) : 6
      for (const dx of [2,28]) for (const dy of [2,28]) {
        block(ctx, x + (dx === 2 ? 2 : 30 - len), y + dy, len, 2, accent)
        block(ctx, x + dx, y + (dy === 2 ? 2 : 30 - len), 2, len, accent)
      }
      if (marked) {
        block(ctx, x + 14, y + 6, 4, 13, accent)
        block(ctx, x + 14, y + 21, 4, 4, accent)
      } else block(ctx, x + 14, y + 14, 4, 4, accent)
    }
    for (const b of g.bombs) {
      const x = px(b.cell) + 16, y = py(b.cell) + 15
      const until = (b.trigger ?? b.time) - t
      const pulse = Math.floor(cycle / (until < 21 ? 2 : 5)) % 2
      shade(ctx, x, y + 12, 25)
      draw(ctx, b.charged || b.boosted ? 'gold' : pulse && until < 25 ? 'hot' : 'charge', x, y - 2, pulse ? 25 : 23, pulse ? 31 : 28)
      if (b.trigger) draw(ctx, 'bolt', x, y + 1, 16)
      const owner = g.players.find(p => p.id === b.owner)
      block(ctx, x - 12, y + 11, 24, 4, '#211937')
      block(ctx, x - 11, y + 12, Math.max(1, Math.ceil(22 * until / (g.modifier === 'dusk' ? 47 : 66))), 2, owner ? cats[owner.cat].color : '#ffdb36')
    }
    for (const danger of [false, true]) for (const f of g.fires) {
      if (dangerous(g.mode, id, f.owner) === danger) flame(ctx, f, t, danger)
    }
    for (const e of g.enemies) enemy(ctx, e, remote?.enemy(e) ?? pose(e, t), time, g)
    for (const p of g.players) if (p.hp && p.id !== id) player(ctx, p, remote?.player(p) ?? pose(p, t), time, false, g.phase === 'count')
    const me = g.players.find(p => p.id === id)
    if (me?.hp) {
      const cell = t * 2 >= me.start + me.until ? me.to : me.cell
      const at = local ?? pose(me, t)
      const danger = zones.get(cell)?.danger || zones.get(cellAt(at))?.danger
      player(ctx, me, at, time, true, g.phase === 'count', danger)
      const swap = exchangeAt(g, me)
      if (swap && !danger) {
        const x = px(cell) + 34, y = py(cell) - 10
        block(ctx, x - 11, y - 9, 22, 18, '#191537')
        block(ctx, x - 10, y + 8, 20, 2, '#ffe27d')
        draw(ctx, 'ride-' + swap.kind, x, y, 20, 16)
      }
    }
    for (const e of g.events) effect(ctx, e, t)
    const shake = prefs.shake && g.events.some(e => (e.type === 'blast' || e.type === 'chain' || e.type === 'hurt') && t - e.tick < 6)
    canvas.style.transform = shake ? 'translate(' + Math.round(Math.sin(t * 7) * 3) + 'px,' + Math.round(Math.cos(t * 5) * 2) + 'px)' : ''
  }
}
