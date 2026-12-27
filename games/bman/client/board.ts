import { cats } from '../shared/content.ts'
import { W, H, TERRAIN_FUSE, floorX, floorY, type Game, type Enemy, type Player, type Event, type Fire } from '../shared/world.ts'
import {
  actorCell, alerts, contactRisk, dangerous, echoTime, eventForPlayer, exchangeAt, gateApproachRisk, gateBlastRisk, gateContactRisk, gateExit,
  nextContact, openingRide, playerHit, vehicleTarget,
} from '../shared/combat.ts'
import { landingCue, trail, vehicle } from './vehicles.ts'
import { sprite } from './art.ts'
import { ambience, landscape, objects } from './terrain.ts'
import { tiles } from './sheets.ts'
import { prefs } from './sound.ts'
import { captions } from './captions.ts'
import { cellAt, pose, type Pose } from './motion.ts'
import type { LocalPose } from './prediction.ts'
import type { remoteMotion } from './remote.ts'

const size = 32
const px = (c: number) => floorX(c) * size
const py = (c: number) => floorY(c) * size

type Context = CanvasRenderingContext2D
type RenderTime = { tick: number, warningTick: number, cycle: number, impact?: number, risk?: string, blocked: boolean }
type Group = { top: Player, at: Pose, behind: Player[] }
type Danger = 'blast' | 'echo' | 'contact' | undefined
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

function notice(ctx: Context, x: number, width: number, icon: string, text: string, color: string, fraction = 1) {
  const y = H * size - 16, left = x - width / 2
  block(ctx, left, y - 13, width, 27, '#31152f')
  block(ctx, left + 2, y + 10, Math.ceil((width - 4) * Math.max(0, fraction)), 3, color)
  draw(ctx, icon, left + 16, y - 2, 19)
  ctx.font = '18px Fusion, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fffbc0'
  ctx.fillText(text, x + 11, y + 5)
}

function warningCorners(ctx: Context, x: number, y: number, len: number, color: string, burning = false) {
  // 正在燃烧的格子会盖住下一轮余震，给亮色边角垫一圈暗红色。
  for (let pad = burning ? 1 : 0; pad >= 0; pad--) {
    ctx.fillStyle = pad ? '#6f132cca' : color
    for (const dx of [2, 28]) for (const dy of [2, 28]) {
      ctx.fillRect(x + (dx === 2 ? 2 : 30 - len) - pad, y + dy - pad, len + 2 * pad, 2 + 2 * pad)
      ctx.fillRect(x + dx - pad, y + (dy === 2 ? 2 : 30 - len) - pad, 2 + 2 * pad, len + 2 * pad)
    }
  }
}

function claw(ctx: Context, x: number, y: number) {
  for (const offset of [-4, 0, 4]) for (let i = 0; i < 3; i++)
    block(ctx, x + offset + 1 - i * 2, y + i * 3, 2, 3, '#fff9e0')
}

function lamps(ctx: Context, g: Game, cycle: number) {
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
    if (lamp.lit) {
      draw(ctx, 'flame', x, y, 15, 17 + wave)
    } else {
      for (const dx of [-15, 10]) for (const dy of [-15, 10]) block(ctx, x + dx, y + dy, 5, 5, '#ffffbb')
      // 只沿服务端确认的斜角爆风指向金灯。灯上放弹时保留炸弹本身的倒计时。
      const from = prefs.preview && g.bombs.find(b => b.cells?.includes(lamp.cell) &&
        Math.abs(floorX(b.cell) - floorX(lamp.cell)) === 1 && Math.abs(floorY(b.cell) - floorY(lamp.cell)) === 1)
      if (from) {
        const dx = px(from.cell) - px(lamp.cell), dy = py(from.cell) - py(lamp.cell)
        const r = .7 - cycle % 15 / 35
        for (let i = 2; i >= 0; i--) {
          const offset = r + i * .12
          block(ctx, x + dx * offset - 2, y + dy * offset - 2, 5 - i, 5 - i, i ? '#ffad39' : '#fffdd2')
        }
      } else if (g.tutorial !== 'lights') draw(ctx, 'bomb', x, y - 19 + wave, 15)
    }
  }
}

function flame(ctx: Context, f: Fire, t: number, danger: boolean) {
  const [center] = f.cells
  const scale = Math.min(1, (t - f.start + 2) / 3, (f.end - t) / 4)
  if (scale <= 0) return
  const isEnemy = f.owner === -1
  const colors = !danger ? ['#136baf', '#23ece4', '#d3ffff'] :
    isEnemy ? ['#c32d77', '#fb77bf', '#fff0dd'] : ['#ef4925','#ffb831','#fff9a4']
  // 同一道爆风的各格共用火星位置和三层宽度。只有弹心需要横竖各画一遍。
  const sparks = []
  for (let i = 0; i < 6; i++) {
    const a = i + t * .77
    sparks.push({ dx: Math.round(Math.sin(a) * 14), dy: Math.round(Math.cos(a) * 15) })
  }
  const sizes = [Math.ceil(14 * scale), Math.ceil(10 * scale), Math.ceil(6 * scale)]
  for (const c of f.cells) {
    const x = px(c) + 16, y = py(c) + 16
    const side = !isEnemy && floorY(center) === floorY(c)
    const vert = !isEnemy && floorX(center) === floorX(c)
    for (let r = 0; r < 3; r++) {
      const w = sizes[r]
      ctx.fillStyle = colors[r]
      if (side) ctx.fillRect(x - 16, y - w, 32, w * 2)
      if (vert) ctx.fillRect(x - w, y - 16, w * 2, 32)
      if (!side && !vert) ctx.fillRect(x - w, y - w, w * 2, w * 2)
    }
    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = colors[i + 1]
      for (let j = i; j < sparks.length; j += 2) ctx.fillRect(x + sparks[j].dx, y + sparks[j].dy, 3, 3)
    }
  }
}

function position(at: Pose) {
  return [Math.round(at.x * size) + 16, Math.round(at.y * size) + 16]
}

function player(ctx: Context, p: Player, at: Pose, time: RenderTime, count: boolean) {
  const { tick: t, cycle } = time
  const [x, y] = position(at)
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
}

function marker(ctx: Context, { top: p, at, behind }: Group, cycle: number, me: boolean, danger: Danger, side: number, hit?: Event, start = false) {
  const [cx, y] = position(at)
  if (p.shield) {
    ctx.beginPath()
    ctx.strokeStyle = '#a5fff9'
    ctx.lineWidth = 1.5
    ctx.arc(cx, y - 2, 16.5, 0, 2 * Math.PI)
    ctx.stroke()
  }
  if (start) return
  // 上一格站着人或放了炸弹时，把标记放在空一些的那一侧。
  const x = cx + side * 19
  const dy = y - (side ? 19 : 31) - (behind.length ? 6 : 0) + Math.round(Math.sin(cycle * .18))
  // 同格时被遮住的猫挤在箭头下方，颜色沿用队伍栏和引信。
  for (let i = 0; i < behind.length; i++) {
    const other = behind[i], left = x - behind.length * 5 + i * 10
    const top = y - (side ? 16 : 28)
    const color = cats[other.cat].color
    block(ctx, left, top + 2, 10, 7, '#191532')
    for (const ear of [0, 6]) {
      block(ctx, left + ear, top, 4, 3, '#191532')
      block(ctx, left + ear + 1, top + 1, 2, 3, color)
    }
    block(ctx, left + 1, top + 3, 8, 4, color)
    for (const eye of [2, 6]) block(ctx, left + eye, top + 4, 2, 2, '#191532')
    if (other.shield) block(ctx, left, top + 7, 10, 1, '#a5fff9')
    if (other.hp < other.maxHp) block(ctx, left + 1, top + 8, Math.ceil(8 * other.hp / other.maxHp), 1, '#fc6174')
  }
  if (danger) {
    const half = danger === 'echo' ? 10 : danger === 'contact' ? 9 : 7
    block(ctx, x - half, dy - 10, half * 2, 15, '#27142d')
    block(ctx, x - 4 - side * 2, dy + 5, 8, 2, '#27142d')
    block(ctx, x - 2 - side * 4, dy + 7, 4, 2, '#27142d')
    block(ctx, x - half + 2, dy - 8, half * 2 - 4, 11, '#de243e')
    block(ctx, x - 2 - side * 2, dy + 3, 4, 2, '#de243e')
    if (danger === 'contact') claw(ctx, x, dy - 7)
    else for (const dx of danger === 'echo' ? [-3, 3] : [0]) {
      block(ctx, x + dx - 2, dy - 7, 4, 5, '#fff9aa')
      block(ctx, x + dx - 2, dy, 4, 2, '#fff9aa')
    }
    return
  }
  // 手机战斗中没有常驻队伍栏，只给受伤的其他玩家标出剩余生命。
  if (!me && p.hp < p.maxHp) {
    block(ctx, x - 11, dy - 5, 22, 5, '#191532')
    block(ctx, x - 10, dy - 4, 20, 3, '#69394a')
    block(ctx, x - 10, dy - 4, Math.ceil(20 * p.hp / p.maxHp), 3, '#fc6174')
  }
  if (hit) {
    draw(ctx, hit.type === 'guard' ? 'shield' : 'heart', x, dy + 3, 12)
    return
  }
  for (let i = 0; i < 7; i++) block(ctx, x - 6 + i - side * i, dy + i, 13 - i * 2, 2, '#191532')
  for (let i = 0; i < 5; i++) block(ctx, x - 4 + i - side * (i + 1), dy + 1 + i, 9 - i * 2, 1, me ? '#ffed51' : cats[p.cat].color)
  if (me) block(ctx, x - 3, dy + 1, 7, 1, '#fffedb')
}
// 首领走完当前一步才会锁定目标。这里只预告招式，落点等红格出现再画。
function windup(ctx: Context, x: number, y: number, chapter: number, sequence: number, left: number) {
  const pattern = chapter === 3 ? sequence % 3 : chapter
  block(ctx, x - 10, y - 8, 20, 16, '#281337')
  block(ctx, x - 8, y - 10, 16, 20, '#281337')
  block(ctx, x - 8, y - 8, 16, 16, left > 5 ? '#b8123e' : '#ed3043')
  const light = '#fff8ad'
  if (pattern === 2) {
    block(ctx, x - 2, y - 6, 5, 5, light)
    block(ctx, x - 6, y + 1, 4, 4, light)
    block(ctx, x + 2, y + 2, 4, 4, light)
    return
  }
  const reach = left > 5 ? 6 : 7
  if (pattern === 0 || sequence % 2 === 0) block(ctx, x - reach, y - 2, reach * 2, 4, light)
  if (pattern === 0 || sequence % 2 === 1) block(ctx, x - 2, y - reach, 4, reach * 2, light)
}

function enemy(ctx: Context, e: Enemy, at: Pose, time: RenderTime, g: Game, labels: ReturnType<typeof captions>) {
  const { tick: t, cycle } = time
  const [x, y] = position(at)
  const boss = e.kind === 'boss'
  const flying = e.kind === 'bat' || e.kind === 'wisp' || e.kind === 'ghost'
  const bob = e.frozen > t ? 0 : Math.round(Math.sin(cycle * (flying ? .37 : .21) + e.id) * (flying ? 3 : 2))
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
    if (time.blocked) {
      ctx.fillStyle = '#ffcd5638'
      ctx.fill()
      ctx.lineWidth = 5
      ctx.strokeStyle = '#ffa929'
      ctx.stroke()
    }
    ctx.lineWidth = 2
    ctx.strokeStyle = time.blocked ? '#ffffd3' : '#ffd976'
    ctx.stroke()
    draw(ctx, 'shield', x + 16, y + 6, time.blocked ? 22 : 16)
  }
  if (e.maxHp > 1) {
    const left = x - width / 2, top = y - height + 1
    // 冰冻期间招式照常冷却，解冻当帧就可能出招。
    const ready = Math.max(e.move, e.until, e.frozen)
    if (boss && !g.tutorial && g.phase === 'play' && ready >= e.attack) {
      windup(ctx, left + 5, top + 14, g.chapter, e.sequence, ready - t)
    }
    block(ctx, left, top, width, 5, '#191530')
    block(ctx, left + 1, top + 1, Math.ceil(e.hp / e.maxHp * (width - 2)), 3, '#fc5473')
    labels.avoidEnemy(x, y, width, top - 3)
    // 受击保护持续 15 帧。黄线随战局时间消退，红色生命条始终可见。
    if (e.inv > t) {
      block(ctx, left, top - 3, width, 3, '#191530')
      block(ctx, left + 1, top - 2, Math.ceil((width - 2) * (e.inv - t) / 15), 2, '#fff592')
    }
  }
}
function effect(ctx: Context, e: Event, t: number, labels: ReturnType<typeof captions>, g: Game, me?: Player) {
  const age = t - e.tick, x = px(e.cell) + 16, y = py(e.cell) + 16
  if (age < 15 && ['box','blast','chain','dash','ride','defeat','pickup','hit'].includes(e.type)) {
    const owner = !g.solo && e.scoreOwner !== undefined && g.players.find(p => p.id === e.scoreOwner)
    const colors = owner ? [cats[owner.cat].color, '#fff', cats[owner.cat].color] :
      e.type === 'chain' && e.points ? ['#e2bcff','#fef8b2','#aa73ff'] : e.type === 'box' ? ['#613f38','#ffcf64','#ed8b36']
      : e.type === 'ride' ? ['#97ffe5','#ffd269','#fffec9'] : e.type === 'dash' ? ['#4bebff','#e1f2ff'] : ['#fff3a1','#ff8448','#ffffff']
    for (let i = 0; i < 10; i++) {
      const a = i * 1.89 + e.cell, r = age * (1.4 + i % 3 * .48)
      block(ctx, x + Math.sin(a) * r, y + Math.cos(a) * r - 10 + age * age * .04,
        age < 8 ? 4 : 2, age < 9 ? 3 : 2, colors[i % colors.length])
    }
  }
  if (g.tutorial === 'lights' && (e.type === 'plant' || e.type === 'revive')) return
  const label = g.solo && e.type === 'defeat' && e.points ? '+' + e.points : e.label
  if (!label || age >= 28 || e.type === 'warn' || !eventForPlayer(e, me)) return
  ctx.font = '12px Fusion, sans-serif'
  ctx.textAlign = 'center'
  const hit = playerHit(e), shield = e.type === 'guard'
  const half = hit ? shield ? 22 : 17 : Math.ceil(ctx.measureText(label).width / 2) + 2
  const { x: at, top } = labels.place(e, x, y, half)
  ctx.globalAlpha = Math.min(1, (28 - age) / 9)
  if (hit) {
    const color = shield ? '#91fbff' : '#ff859c'
    block(ctx, at - half, top, 2 * half, 17, '#17152e')
    block(ctx, at - half + 1, top + 16, 2 * half - 2, 1, color)
    draw(ctx, shield ? 'shield' : 'heart', at - half + 8, top + 8, 13)
    ctx.fillStyle = color
    ctx.fillText(label, at + 7, top + 12)
  } else {
    ctx.lineWidth = 2
    ctx.strokeStyle = '#161336'
    ctx.strokeText(label, at, top + 12)
    ctx.fillStyle = '#fffbac'
    ctx.fillText(label, at, top + 12)
  }
  ctx.globalAlpha = 1
}

export function board(canvas: HTMLCanvasElement, tutorial: boolean, signals: Map<number, { cell: number, until: number }>) {
  canvas.width = (tutorial ? 7 : W) * size * 2
  canvas.height = (tutorial ? 5 : H) * size * 2
  const ctx = canvas.getContext('2d', { alpha: false })!
  const terrain = document.createElement('canvas')
  terrain.width = W * size * 2
  terrain.height = H * size * 2
  const terrainCtx = terrain.getContext('2d')!
  terrainCtx.scale(2, 2)
  const island = terrain.cloneNode() as HTMLCanvasElement
  const islandCtx = island.getContext('2d')!
  islandCtx.scale(2, 2)
  ctx.scale(2, 2)
  let previous = '', shore = ''
  let impactAt = 0, power = 0
  const labels = captions(canvas.width / 2, canvas.height / 2)
  const awards = new Map<number, { id: number, tick: number, points: number, coil: boolean }>()
  ctx.imageSmoothingEnabled = false

  return (g: Game, id: number, time: RenderTime, local?: LocalPose, remote?: ReturnType<typeof remoteMotion>) => {
    const { tick: t, cycle } = time
    const map = g.chapter + g.grid.join('')
    const terrainKey = tiles.source.width + '-' + map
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
    const warningTick = Math.max(t, time.warningTick)
    const zones = alerts(g, id, prefs.preview, warningTick)
    const me = g.players.find(p => p.id === id)
    const at = me?.hp ? local ?? pose(me, t) : undefined
    if (me?.vehicle && at && !at.walking && !local?.pendingDash && me.face === at.face && cellAt(at) === me.to) {
      const target = vehicleTarget(g, me)
      if (target !== undefined && (!zones.has(target) || zones.get(target)?.kind === 'range') && !g.fires.some(f => f.cells.includes(target))) {
        landingCue(ctx, px(target) + 16, py(target) + 16, me.face, g.grid[target] === '+', cycle)
      }
    }
    const walker = at && !local?.pendingDash && g.gates.length ? me : undefined
    const entering = walker && walker.cell !== walker.to && walker.until > g.now && g.gates.includes(walker.to) ? walker : undefined
    const exit = entering && gateExit(g, entering)
    const gateFire = entering && exit !== undefined && gateBlastRisk(g, entering, prefs.preview, exit)
    const gateRisk = gateFire || entering && exit !== undefined && gateContactRisk(g, entering, exit)
    const approach = walker && !entering ? g.gates.find(c => gateApproachRisk(g, walker, c, prefs.preview)) : undefined
    for (const [i, c] of g.gates.entries()) {
      const x = px(c) + 16, y = py(c) + 16
      const blocked = c === entering?.to ? exit === undefined : g.bombs.some(b => b.cell === g.gates[1 - i])
      const risk = gateRisk || c === approach
      ctx.fillStyle = blocked ? '#353550' : risk ? '#711a3d' : '#1a2e71'
      ctx.beginPath()
      ctx.ellipse(x, y, 14, 11, 0, 0, Math.PI * 2)
      ctx.fill()
      if (blocked) {
        warningCorners(ctx, x - 16, y - 16, 7, '#a2a4bc')
        draw(ctx, 'lock', x, y - 1, 15, 18)
        continue
      }
      const rim = risk ? '#fd5a69' : '#1ebfe6', light = risk ? '#ffe597' : '#a6ffff'
      for (let i = 0; i < 36; i++) {
        const a = i * Math.PI / 8 + cycle / 9
        block(ctx, x - 1 + Math.sin(a) * (i < 16 ? 13 : 7), y - 1 + Math.cos(a) * (i < 16 ? 10 : 5),
          3, 3, i % 4 ? rim : light)
      }
    }
    const firstRide = g.phase === 'count' && me && openingRide(g, me)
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
      if (ride === firstRide) warningCorners(ctx, x - 16, y - 16, 8, '#ffde6e', true)
    }
    for (const d of g.drops) {
      const x = px(d.cell) + 16, y = py(d.cell) + 14 + Math.round(Math.sin(cycle * .15 + d.cell) * 1.5)
      shade(ctx, x, py(d.cell) + 25, 18)
      block(ctx, x - 11, y - 11, 22, 22, '#211942df')
      block(ctx, x - 10, y - 10, 20, 20, '#fff0a5')
      block(ctx, x - 9, y - 9, 18, 18, '#413469')
      draw(ctx, d.kind, x, y, 18)
    }
    if (g.tutorial !== 'lights') lamps(ctx, g, cycle)
    for (const [c, zone] of zones) {
      if (zone.kind === 'secondary') continue
      const x = px(c), y = py(c)
      if (zone.kind === 'range') {
        block(ctx, x + 1, y + 1, 30, 30, '#e5702361')
        warningCorners(ctx, x, y, 6, '#fff4b8')
        continue
      }
      if (!zone.danger) {
        block(ctx, x + 1, y + 1, 30, 30, '#0fdcd457')
        block(ctx, x + 11, y + 15, 10, 2, '#b5fff5')
        continue
      }
      const urgent = zone.time - warningTick < 14
      const marked = zone.kind !== 'bomb' && zone.kind !== 'echo'
      const tint = zone.kind === 'fire' ? (urgent ? '#ef173bca' : '#d7234984') :
        urgent || marked ? '#e12a39aa' : '#fa792689'
      block(ctx, x + 1, y + 1, 30, 30, tint)
      if (zone.kind === 'barrel') continue
      const accent = urgent ? '#fff9ce' : '#ffe896'
      if (marked) {
        block(ctx, x + 14, y + 6, 4, 13, accent)
        block(ctx, x + 14, y + 21, 4, 4, accent)
      } else block(ctx, x + 14, y + 14, 4, 4, accent)
    }
    // 半透明落点表示按键已收到，实体、引信和危险区跟随服务端。
    if (local?.placed) {
      ctx.globalAlpha = .65
      for (const c of local.placed) draw(ctx, 'charge', px(c) + 16, py(c) + 13, 23, 28)
      ctx.globalAlpha = 1
    }
    for (const b of g.bombs) {
      const x = px(b.cell) + 16, y = py(b.cell) + 15
      const until = (b.trigger ?? b.time) - t
      const pulse = Math.floor(cycle / (until < 21 ? 2 : 5)) % 2
      shade(ctx, x, y + 12, 25)
      draw(ctx, b.charged || b.boosted ? 'gold' : pulse && until < 25 ? 'hot' : 'charge', x, y - 2, pulse ? 25 : 23, pulse ? 31 : 28)
      if (b.trigger) draw(ctx, 'bolt', x, y + 1, 16)
    }
    for (const danger of [false, true]) for (const f of g.fires) {
      if (dangerous(g.mode, id, f.owner) === danger) flame(ctx, f, t, danger)
    }
    // 练习岛上的两盏灯隔着断崖，猫走不到。把点亮的灯画在爆风上，通关前就能看到灯火。
    if (g.tutorial === 'lights') lamps(ctx, g, cycle)
    // 爆风之上、角色之下标出下一次危险。火星沿实际会被点燃的格子向外跑。
    const pulse = 10 + Math.round(3 * Math.sin(cycle * .65))
    for (const [c, zone] of zones) {
      if (!zone.danger) continue
      const x = px(c), y = py(c), urgent = zone.time - warningTick < 14
      const accent = urgent ? '#fff9ce' : '#ffe896'
      if (zone.kind === 'secondary') {
        // 尚未点燃的连锁只描虚线，留出地形和道具。点燃后再切换成实心红区。
        for (const i of [5, 18]) for (const j of [2, 27]) {
          block(ctx, x + i, y + j, 9, 3, '#ffb43d')
          block(ctx, x + j, y + i, 3, 9, '#ffb43d')
        }
        continue
      }
      const igniting = (zone.kind === 'fire' || zone.kind === 'bomb') && (g.grid[c] === 'v' || g.grid[c] === '!')
      if (zone.source === c || igniting) {
        block(ctx, x + 5, y + 11, 22, 10, '#651833')
        block(ctx, x + 11, y + 5, 10, 22, '#651833')
        draw(ctx, 'flame', x + 16, y + 15, 16, 16 + Math.round(Math.sin(cycle * .5)))
      } else if (zone.source !== undefined) {
        const horizontal = floorY(zone.source) === floorY(c)
        const offset = Math.sign(c - zone.source) * (Math.floor(cycle * 2) % 24 - 12)
        block(ctx, x + (horizontal ? 0 : 14), y + (horizontal ? 14 : 0), horizontal ? 32 : 4, horizontal ? 4 : 32, '#ff821b')
        block(ctx, x + 13 + (horizontal ? offset : 0), y + 13 + (horizontal ? 0 : offset), 6, 6, accent)
      }
      // 首领、灯火灵和落星能同时瞄准不同的格子。每波按自己的落下时间合拢边框。
      const length = zone.kind === 'fire' ? 14 - Math.round(Math.max(0, zone.time - warningTick) / 5) : urgent ? pulse : 6
      warningCorners(ctx, x, y, length, accent, g.fires.some(f => f.cells.includes(c)))
    }
    // 旗子在地块左上角，空出格子中央的道具。玩家和头顶预警始终在旗子上方。
    for (const [cat, { cell, until }] of signals) {
      const left = until - t
      if (left <= 0) {
        signals.delete(cat)
        continue
      }
      const x = px(cell), y = py(cell), color = cats[cat].color
      const pulse = Math.round(2 + 2 * Math.cos(left * Math.PI / 10))
      ctx.globalAlpha = Math.min(1, left / 9)
      ctx.lineWidth = 4
      ctx.strokeStyle = '#191630'
      ctx.strokeRect(x - pulse, y - pulse, size + pulse * 2, size + pulse * 2)
      ctx.lineWidth = 2
      ctx.strokeStyle = color
      ctx.strokeRect(x - pulse, y - pulse, size + pulse * 2, size + pulse * 2)
      block(ctx, x - 2, y - 12, 6, 23, '#191630')
      block(ctx, x + 2, y - 11, 15, 12, '#191630')
      block(ctx, x, y - 10, 2, 19, '#ffffe8')
      block(ctx, x + 3, y - 9, 12, 8, color)
      block(ctx, x + 5, y - 8, 6, 2, '#ffffff')
      ctx.globalAlpha = 1
    }
    labels.frame(t)
    for (const e of g.enemies) enemy(ctx, e, remote?.enemy(e) ?? pose(e, t), time, g, labels)
    const groups = new Map<number, Group>()
    function showCat(p: Player, where: Pose) {
      player(ctx, p, where, time, g.phase === 'count')
      const [x, y] = position(where)
      labels.avoid(x, y, p.id === id)
      const cell = cellAt(where)
      const group = groups.get(cell)
      if (group) {
        group.behind.push(group.top)
        group.top = p
        group.at = where
      } else groups.set(cell, { top: p, at: where, behind: [] })
    }
    for (const p of g.players) if (p.hp && p.id !== id) showCat(p, remote?.player(p) ?? pose(p, t))
    if (me && at) showCat(local?.pendingDash ? { ...me, dashFx: t + 1 } : me, at)
    // 猫或载具站在炸弹上时，脚下仍能看到弹种、归属和剩余引信。
    for (const b of g.bombs) {
      const x = px(b.cell), y = py(b.cell)
      const owner = g.players.find(p => p.id === b.owner)
      const covered = groups.has(b.cell)
      const left = covered ? 10 : 4, width = covered ? 19 : 24
      const until = (b.trigger ?? b.time) - t
      block(ctx, x + left, y + 26, width, 4, '#211937')
      block(ctx, x + left + 1, y + 27, Math.max(1, Math.ceil((width - 2) * until / (g.modifier === 'dusk' ? 47 : 66))),
        2, owner ? cats[owner.cat].color : '#ffdb36')
      if (covered) draw(ctx, b.charged || b.boosted ? 'gold' : until < 21 ? 'hot' : 'charge', x + 6, y + 23, 12, 15)
    }
    // 喷口和火药箱连片点燃时，合并到岛外下沿，给角色和火线留出位置。
    let count = 0, first = Infinity
    for (const w of g.warnings) {
      if (w.kind !== 'barrel' || !dangerous(g.mode, id, w.owner)) continue
      count++
      first = Math.min(first, w.time)
    }
    const myCell = me && actorCell(me, t)
    const echo = me && at && myCell !== undefined ? echoTime(g, me, myCell, cellAt(at)) : Infinity
    const mid = W * size / 2
    const hasEcho = echo < Infinity
    if (count) {
      const x = mid + (hasEcho ? 144 : time.risk ? 65 : 0)
      notice(ctx, x, 152, 'flame', count === 1 ? '即将二次爆炸' : '二次爆炸 ×' + count, '#ffb43d', (first - t) / TERRAIN_FUSE)
    }
    if (time.risk) {
      const x = mid - (hasEcho ? 128 : count ? 82 : 0)
      notice(ctx, x, 118, 'hot', time.risk, '#ff6f64')
    }
    if (hasEcho) notice(ctx, mid, 120, 'wave', '躲开余震', '#73e5ff', (echo - t) / 27)
    // 单人击败在原地飘分。线圈奖励放到岛外，避免同格击败时两笔分数重叠。
    for (const e of g.events) {
      effect(ctx, e, t, labels, g, me)
      if (!e.points || e.scoreOwner === undefined || g.solo && e.type !== 'chain') continue
      const last = awards.get(e.scoreOwner)
      if (last && last.id >= e.id) continue
      const combo = last && e.tick - last.tick <= 10
      const points = combo ? last.points + e.points : e.points
      const coil = e.type === 'chain' || !!combo && last.coil
      awards.set(e.scoreOwner, { id: e.id, tick: e.tick, points, coil })
    }
    // 席位各占岛外的一角，给通道和火线让路。竞技换出生点时计分位置不变。
    if (awards.size) for (const [i, p] of g.players.entries()) {
      const award = awards.get(p.id)
      if (!award || t - award.tick >= 28) continue
      const age = t - award.tick
      const x = i === 0 || i === 3 ? 16 : W * size - 16
      const y = (i === 0 || i === 2 ? 85 : H * size - 85) - Math.round(age * .35)
      const color = g.solo ? '#ffdd75' : cats[p.cat].color
      ctx.globalAlpha = Math.min(1, (28 - age) / 9)
      block(ctx, x - 14, y - 24, 28, 46, '#191630')
      block(ctx, x - 16, y - 22, 32, 42, '#191630')
      block(ctx, x - 14, y + 20, 28, 2, color)
      if (g.solo) draw(ctx, 'coil', x, y - 12, 23)
      else {
        ctx.drawImage(sprite('cat-' + p.cat), 0, 0, 80, 60, x - 14, y - 23, 28, 21)
        if (award.coil) draw(ctx, 'coil', x + 9, y - 5, 14)
      }
      ctx.fillStyle = color
      ctx.font = '16px Fusion, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('+' + award.points, x, y + 15, 31)
      ctx.globalAlpha = 1
    }
    // 角色和怪物可能挡住光圈，进门的这一步再勾出两端的边角。
    if (entering && exit !== undefined) {
      const color = gateRisk ? '#fd5a69' : '#fff6a5'
      warningCorners(ctx, px(entering.to), py(entering.to), pulse, color, true)
      warningCorners(ctx, px(exit), py(exit), pulse, color, true)
    } else if (approach !== undefined) {
      warningCorners(ctx, px(approach), py(approach), pulse, '#fd5a69', true)
    }
    let danger: Danger
    if (me && at && myCell !== undefined) {
      const shown = cellAt(at)
      const here = zones.get(myCell), view = zones.get(shown)
      const blast = Math.min(here?.danger ? here.time : Infinity, view?.danger ? view.time : Infinity)
      const walking = !local?.pendingDash && (shown === me.cell || shown === me.to)
      // 很晚才引爆的炸弹仍在地上标范围，头顶先提醒当前这一步的碰撞。
      if (gateFire || blast <= warningTick + 10) danger = 'blast'
      else if (gateRisk || walking && contactRisk(g, me)) danger = 'contact'
      else if (blast < Infinity) danger = 'blast'
      if (danger === 'blast' && !gateFire && echo === blast && hasEcho) danger = 'echo'
      // 下一格尚能避开，只在那一格做记号，转向或松手就消失。
      if (walking && !danger && approach === undefined) {
        const ahead = nextContact(g, me)
        if (ahead !== undefined) {
          const x = px(ahead), y = py(ahead)
          warningCorners(ctx, x, y, 7, '#ff5679', true)
          block(ctx, x + 7, y + 20, 18, 13, '#27142d')
          block(ctx, x + 9, y + 21, 14, 11, '#bd1a43')
          claw(ctx, x + 16, y + 22)
        }
      }
    }
    for (const [cell, group] of groups) {
      const self = group.top.id === id
      const crowded = groups.has(cell - W) || g.bombs.some(b => b.cell === cell - W)
      const side = !crowded ? 0 : groups.has(cell - W - 1) || groups.has(cell - 1) ? 1 : -1
      const hit = self ? undefined : g.events.find(e => e.player === group.top.id && playerHit(e) && t - e.tick < 22)
      marker(ctx, group, cycle, self, self ? danger : undefined, side, hit, self && !g.solo && g.phase === 'count')
    }
    if (me && at && myCell !== undefined) {
      if (local?.preparing && !local.pendingDash) {
        // 动作还在路上时，角色两侧亮起火星，不抢占爆风预警的位置。
        const [x, y] = position(at)
        const color = local.preparing === 'bomb' ? '#ffb735' : '#62f5ff'
        const spread = 14 + Math.round(2 * Math.sin(cycle * .6))
        for (const side of [-1, 1]) {
          block(ctx, x + side * spread - 4, y, 9, 3, '#1b1539')
          block(ctx, x + side * spread - 1, y - 3, 3, 9, '#1b1539')
          block(ctx, x + side * spread - 3, y + 1, 7, 1, color)
          block(ctx, x + side * spread, y - 2, 1, 7, color)
          block(ctx, x + side * spread - 1, y, 3, 3, '#fffad5')
        }
      }
      const swap = !local?.pendingDash && exchangeAt(g, me)
      if (swap && !danger) {
        const x = px(myCell) + 34, y = py(myCell) - 10
        block(ctx, x - 11, y - 9, 22, 18, '#191537')
        block(ctx, x - 10, y + 8, 20, 2, '#ffe27d')
        draw(ctx, 'ride-' + swap.kind, x, y, 20, 16)
      }
    }
    // 用画面时间衰减，收包停顿也能回到原位。
    if (time.impact) {
      impactAt = cycle
      power = time.impact
    }
    const age = cycle - impactAt
    if (prefs.shake && local && power && age < 5) {
      const amplitude = power * (1 - age / 5)
      const x = Math.round(Math.cos(age * 1.4) * amplitude)
      const y = Math.round(-Math.sin(age * 1.4) * amplitude)
      canvas.style.transform = `translate(${x}px,${y}px)`
    } else if (canvas.style.transform) canvas.style.transform = ''
  }
}
