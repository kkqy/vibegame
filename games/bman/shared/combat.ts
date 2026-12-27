import { distance, floorX, floorY, H, offsets, TERRAIN_FUSE, W, type Actor, type Effect, type Event, type Game, type Player, type Warning } from './world.ts'

export function walkable(tile: string) {
  return '.=gvs'.includes(tile)
}

export function driveTime(p: Pick<Player, 'speed' | 'vehicle'>, tile: string) {
  const boost = p.vehicle === 'bike' ? 1 : p.vehicle === 'skiff' && tile === '~' ? 2 : 0
  return 7 - p.speed - boost
}

// 竞技按出生朝向取车，闯关每章的第一张地图随开局翻转。
export function openingRide(g: Game, p: Player) {
  if (g.mode === 'pvp') return g.vehicles.find(v => v.cell === p.cell + 3 * offsets[p.face])
  if (g.mode === 'story' && g.floor > 1 && g.floor % 3 === 1) {
    return g.vehicles.find(v => distance(p.cell, v.cell) === 3)
  }
}

// 提示和本地闪避推演共用服务端 dash 的落脚规则。能越过的格子不一定能停下。
export function dashPath(grid: string[], vehicle: Player['vehicle'], from: number, face: number, occupied: (c: number) => boolean) {
  let crossed = false, special = false, dest = from
  const range = vehicle === 'bike' ? 4 : 2
  for (let i = 1; i <= range; i++) {
    const c = from + offsets[face] * i
    const x = floorX(c), y = floorY(c)
    if (x === 0 || x === W - 1 || y === 0 || y === H - 1) break
    const tile = grid[c]
    if (tile === '+' && vehicle === 'drill') return { dest: c, special: true }
    if (tile === '_' && vehicle === 'skiff' && i === 1) {
      crossed = true
      continue
    }
    if (!walkable(tile) && !(tile === '~' && vehicle === 'skiff')) break
    if (occupied(c)) crossed = true
    else {
      dest = c
      special = crossed
    }
  }
  return { dest, special }
}

export function vehicleTarget(g: Pick<Game, 'phase' | 'now' | 'grid' | 'bombs'>,
  p: Pick<Player, 'vehicle' | 'face' | 'to' | 'until' | 'dash'>) {
  if (!p.vehicle || g.phase !== 'play' || p.dash > g.now || p.until > g.now) return
  const { dest, special } = dashPath(g.grid, p.vehicle, p.to, p.face, c => g.bombs.some(b => b.cell === c))
  if (special) return dest
}

export function exchangeAt(g: Game, p: Player) {
  if (!p.hp || !p.vehicle || p.until > g.now || g.fires.some(f => f.cells.includes(p.to))) return
  return g.vehicles.find(v => v.cell === p.to && v.kind !== p.vehicle)
}

export function dangerous(mode: Game['mode'], id: number, owner: number) {
  return mode === 'pvp' || owner === id || owner === -1
}

// 同一格可能先落星、再迎来余震。单独找脚下最早的余震，不让前一道预警盖掉它。
export function echoTime(g: Pick<Game, 'mode' | 'warnings'>, p: Pick<Player, 'id' | 'inv'>, cell: number, shown: number) {
  let first = Infinity
  for (const w of g.warnings) {
    if (w.kind !== 'echo' || !dangerous(g.mode, p.id, w.owner)) continue
    // 余震会燃烧 11 帧，猫爪的保护可能在这期间结束。
    if (p.inv < w.time + 11 && (w.cells.includes(cell) || w.cells.includes(shown))) first = Math.min(first, w.time)
  }
  return first
}

export function bombStock(g: Pick<Game, 'bombs' | 'fires' | 'warnings' | 'now' | 'mode' | 'grid' | 'phase'>,
  p: Pick<Player, 'id' | 'capacity' | 'hp'>, cell: number, preview: boolean, warningTick = g.now) {
  const bombs = g.bombs.filter(b => b.owner === p.id)
  const available = p.capacity - bombs.length
  // 连锁和封圈都可能提前空出弹仓。
  const seal = g.warnings.find(w => w.kind === 'seal')
  const refillTicks = available || !bombs.length ? 0 : Math.min(...bombs.map(b => {
    const tick = b.trigger ?? b.time
    return seal?.cells.includes(b.cell) ? Math.min(tick, seal.time) : tick
  })) - g.now

  let risk = ''
  if (available > 0 && p.hp && g.phase === 'play' && walkable(g.grid[cell]) && !g.bombs.some(b => b.cell === cell)) {
    // 余火在下一帧先熄灭再判定引爆。青色火焰对人无伤，仍能点燃自己的炸弹。
    if (g.fires.some(f => f.end > g.now + 1 && f.cells.includes(cell))) risk = '放下即炸'
    else if (g.mode !== 'pvp') {
      const soon = (owner: number, time: number) => !dangerous(g.mode, p.id, owner) && time - warningTick <= 12
      if (g.warnings.some(w => soon(w.owner, w.time) && w.cells.includes(cell)) ||
        preview && g.bombs.some(b => soon(b.owner, b.trigger ?? b.time) && b.cells?.includes(cell))) risk = '放弹连爆'
    }
  }
  return { available, refillTicks, risk, seal }
}

type Step = Pick<Actor, 'cell' | 'to' | 'start' | 'until'>

export function actorCell(a: Step, tick: number) {
  return tick * 2 >= a.start + a.until ? a.to : a.cell
}

type GateState = Pick<Game, 'phase' | 'now' | 'gates' | 'bombs'>
type GateBlasts = GateState & Pick<Game, 'mode' | 'fires' | 'warnings'>

// 先移动再引爆。出口的炸弹若恰在走完这步时爆炸，仍会挡住传送。
export function gateExit(g: GateState, p: Step) {
  if (g.phase !== 'play' || p.cell === p.to || p.until <= g.now) return
  const gate = g.gates.indexOf(p.to)
  if (gate < 0) return
  const exit = g.gates[1 - gate]
  if (!g.bombs.some(b => b.cell === exit && (b.trigger ?? b.time) >= p.until)) return exit
}

export function gateBlastRisk(g: GateBlasts, p: Step & Pick<Player, 'id' | 'inv'>, preview: boolean,
  exit = gateExit(g, p), arrival = p.until) {
  if (exit === undefined || p.inv > arrival) return false
  // 隔一格预看时，机关或炸弹的爆风可能在传送之前就已熄灭。
  const hits = (owner: number) => dangerous(g.mode, p.id, owner)
  return g.fires.some(f => f.end > arrival && hits(f.owner) && f.cells.includes(exit)) ||
    g.warnings.some(w => w.time <= arrival && arrival < w.time + 11 && hits(w.owner) && w.cells.includes(exit)) ||
    preview && g.bombs.some(b => {
      const time = b.trigger ?? b.time
      return time <= arrival && arrival < time + 13 && hits(b.owner) && b.cells?.includes(exit)
    })
}

// 传送重置步行路段，落地当帧只看出口是否与怪物同格。
export function gateContactRisk(g: GateState & Pick<Game, 'enemies'>, p: Step & Pick<Player, 'inv'>,
  exit = gateExit(g, p), arrival = p.until) {
  return exit !== undefined && p.inv <= arrival &&
    g.enemies.some(e => e.frozen <= arrival && actorCell(e, arrival) === exit)
}

// 在门边仍能转向，按下一步直接进门预看。门格一定是陆地，只有摩托额外加速。
export function gateApproachRisk(g: GateBlasts & Pick<Game, 'enemies'>,
  p: Step & Pick<Player, 'id' | 'inv' | 'vehicle' | 'speed'>, entry: number, preview: boolean) {
  if (g.phase !== 'play' || distance(p.to, entry) !== 1) return false
  const gate = g.gates.indexOf(entry)
  if (gate < 0 || g.bombs.some(b => g.gates.includes(b.cell))) return false
  const exit = g.gates[1 - gate]
  const arrival = Math.max(g.now + 1, p.until) + driveTime(p, '.')
  return gateContactRisk(g, p, exit, arrival) || gateBlastRisk(g, p, preview, exit, arrival)
}

// 只预看玩家已经按下的方向。走过下一格的中线才算进入，不猜怪物下一次转向。
export function nextContact(g: GateState & Pick<Game, 'enemies' | 'grid'>,
  p: Step & Pick<Player, 'dir' | 'queued' | 'inv' | 'vehicle' | 'speed'>) {
  const dir = p.queued === -1 ? p.dir : p.queued
  if (dir === -1 || g.phase !== 'play' || gateExit(g, p) !== undefined) return
  const cell = p.to + offsets[dir], tile = g.grid[cell]
  if (!walkable(tile) && !(tile === '~' && p.vehicle === 'skiff') || g.bombs.some(b => b.cell === cell)) return
  const mid = Math.max(g.now + 1, p.until) + Math.ceil(driveTime(p, tile) / 2)
  if (p.inv <= mid && g.enemies.some(e => e.frozen <= mid && actorCell(e, mid) === cell)) return cell
}

// 只看已经迈出的这一步。与服务端一样，迎面交换格子也算碰到怪物。
export function contactRisk(g: GateState & Pick<Game, 'enemies'>, p: Step & Pick<Player, 'inv'>) {
  if (g.phase !== 'play') return false
  const exit = gateExit(g, p)
  if (exit !== undefined && gateContactRisk(g, p, exit)) return true
  const end = exit === undefined ? g.now + 10 : p.until - 1
  for (const e of g.enemies) {
    for (let t = Math.max(g.now + 1, p.inv, e.frozen); t <= end; t++) {
      const here = actorCell(p, t), there = actorCell(e, t)
      if (here === there || here === actorCell(e, t - 1) && there === actorCell(p, t - 1)) return true
    }
  }
  return false
}

export function playerHit(e: Event) {
  return e.type === 'hurt' || e.type === 'guard'
}

// 合作时只提示自己的操作。倒下观战后重新听见队友的操作，受击提示仍跟随本人。
export function eventForPlayer(e: Event, p?: Pick<Player, 'id' | 'hp'>) {
  return e.player === undefined || e.player === p?.id || !p?.hp && !playerHit(e)
}

// 同时爆开的炸弹共用一次音效。只对身边的爆炸和自己受击震屏，恢复时旧事件只补画面。
export function battleFeedback(g: Pick<Game, 'events' | 'now'>, p: Pick<Player, 'id' | 'hp' | 'start' | 'until' | 'cell' | 'to'>, last: number) {
  const sounds = new Set<Effect>()
  const cell = actorCell(p, g.now)
  let impact = 0
  for (const e of g.events) {
    if (e.id <= last || g.now - e.tick > 2 || !eventForPlayer(e, p)) continue
    const cue = e.type === 'chain' ? 'blast' : e.type
    sounds.add(cue)
    if (cue === 'hurt') impact = 2
    else if (!impact && cue === 'blast' && distance(e.cell, cell) <= 2) impact = 1
  }
  return { sounds, impact }
}

// 每格只画一次，队友的安全爆风不能盖住危险区。
export function alerts(g: Pick<Game, 'mode' | 'now' | 'warnings' | 'bombs'>, id: number, preview: boolean, warningTick = g.now) {
  type Alert = { time: number, danger: boolean, kind: Warning['kind'] | 'bomb' | 'range' | 'secondary', source?: number }
  const cells = new Map<number, Alert>()
  function add(area: number[], owner: number, time: number, kind: Alert['kind']) {
    const danger = dangerous(g.mode, id, owner)
    const alert: Alert = { time, danger, kind }
    // 喷口和火药箱点燃后从地图上消失，连锁预警的第一格才是起点。
    if (kind === 'barrel') alert.source = area[0]
    for (const c of area) {
      const prev = cells.get(c)
      if (!prev || (danger !== prev.danger ? danger : time < prev.time)) cells.set(c, alert)
    }
  }
  for (const w of g.warnings) add(w.cells, w.owner, w.time, w.kind)
  if (preview) for (const b of g.bombs) {
    if (!b.cells) continue
    const time = b.trigger ?? b.time
    if (time - warningTick <= 33) {
      add(b.cells, b.owner, time, 'bomb')
      if (b.secondary && dangerous(g.mode, id, b.owner)) add(b.secondary, b.owner, time + TERRAIN_FUSE, 'secondary')
    } else if (b.owner === id) {
      // 放弹后的前半段只描出自己的范围，不抢占已有预警，也不提前亮起头顶感叹号。
      const range: Alert = { time, danger: false, kind: 'range' }
      for (const c of b.cells) if (!cells.has(c)) cells.set(c, range)
    }
  }
  return cells
}
