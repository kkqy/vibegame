import { floorX, floorY, offsets, TICK, W, type Game, type Player } from '../shared/world.ts'
import { dashPath, driveTime, walkable } from '../shared/combat.ts'
import type { Action } from '../shared/protocol.ts'
import { pose, type Pose } from './motion.ts'

type Input = { seq: number, dir: number, time: number, action?: Action, defer?: boolean }
type Preview = { pendingDash?: number, dashTo?: number, placed?: number[], preparing?: 'bomb' | 'dash' }
export type LocalPose = Pose & Preview
type MapState = Pick<Game, 'now' | 'phase' | 'grid' | 'gates' | 'bombs' | 'vehicles' | 'fires'>
const ms = 1000 / TICK

// 在玩家副本上按输入次序推演。炸弹只显示落点，拾取、传送、破箱和伤害仍等服务端确认。
function predict(g: MapState, player: Player, pending: Input[], origin: number, tick: number): LocalPose {
  if (!pending.length && player.dir === -1 && player.queued === -1) return pose(player, tick)
  const p = { ...player }
  const preview: Preview = {}
  let boarding: Pose | undefined
  let changingRide = false, atGate = false, waitingForDash = false
  function occupied(c: number) {
    return g.bombs.some(b => b.cell === c) || !!preview.placed?.includes(c)
  }
  function canEnter(c: number) {
    return walkable(g.grid[c]) && !occupied(c)
  }
  function canDrive(c: number) {
    return canEnter(c) || p.vehicle === 'skiff' && g.grid[c] === '~'
  }
  // 与 Go turnHere 一致。刚离开路口的前三分之一格，还能转进脚下这条支路。
  function turnHere(dir: number, now: number) {
    if (p.cell === p.to || dir % 2 === p.face % 2 || (now - p.start) * 3 > p.until - p.start || g.gates.includes(p.to)) return false
    const side = offsets[dir], block = p.to + side
    if (walkable(g.grid[block]) || canDrive(block) || !canDrive(p.cell + side)) return false
    const ahead = p.to + offsets[p.face]
    return !canDrive(ahead) || !canDrive(ahead + side)
  }
  let next = 0, pendingTurn = false
  for (let i = g.now + 1; i <= tick; i++) {
    if (!p.vehicle && !changingRide && (i - 1) * 2 >= p.start + p.until) {
      changingRide = g.vehicles.some(v => v.cell === p.to)
    }
    while (next < pending.length && Math.round((pending[next].time - origin) / ms) <= i) {
      const input = pending[next++]
      const { dir, action, seq } = input
      if (dir !== p.dir && dir !== -1 && action !== 'hold') {
        // 在路口前后两帧转向，先到还是晚到一帧可能决定走哪条路。
        if (!action && p.cell !== p.to && dir !== p.face && (i <= p.start + 2 || i >= p.until - 1)) pendingTurn = true
        p.queued = dir
        if (!action && turnHere(dir, i - 1)) {
          pendingTurn = true
          p.to = p.cell
          p.start = p.until = 0
        }
      }
      p.dir = dir
      if (!action || action === 'hold' || waitingForDash) continue
      if (action === 'ride') {
        changingRide = true
        continue
      }
      if (pendingTurn || boarding) {
        // 转向或登艇还未确认，先保留按键反馈。
        preview.preparing = action
        if (action === 'dash') waitingForDash = true
        continue
      }
      // Go 在收到输入时执行动作，下一帧才推进移动。半格时落在前方。
      const offset = 2 * (i - 1) - p.start - p.until
      const cell = offset >= 0 ? p.to : p.cell
      // 除了模拟帧，还看按键离半格的实际时间，留出一帧传输浮动和半帧取整误差。
      const half = origin + ((p.start + p.until) / 2 + 1) * ms
      const nearHalf = Math.abs(offset) <= 2 || Math.round(Math.abs(input.time - half)) < 1.5 * ms
      input.defer ??= (p.cell !== p.to && (nearHalf || g.gates.includes(p.to) || dir !== -1 && dir !== p.face)) ||
        (action === 'dash' && changingRide)
      if (action === 'bomb' && canEnter(cell)) {
        const used = g.bombs.filter(b => b.owner === p.id).length + (preview.placed?.length ?? 0)
        if (used >= p.capacity) continue
        preview.preparing = 'bomb'
        if (!input.defer && !g.fires.some(f => f.cells.includes(cell))) (preview.placed ??= []).push(cell)
      }
      if (action === 'dash' && !preview.pendingDash) {
        if (input.defer || p.dash > g.now) {
          // 按下时尚在冷却，送达时可能已就绪。后续炸弹要等这次闪避的落点。
          waitingForDash = true
          if (p.dash <= g.now) preview.preparing = 'dash'
          continue
        }
        if (dir !== -1) p.face = dir
        p.cell = p.to = dashPath(g.grid, p.vehicle, cell, p.face, occupied).dest
        p.start = p.until = 0
        p.queued = -1
        preview.pendingDash = seq
        preview.dashTo = p.to
      }
    }
    if (atGate || boarding || p.until > i) continue
    const gate = g.gates.indexOf(p.to)
    if (gate >= 0 && p.to !== p.cell && canEnter(g.gates[1 - gate])) {
      // 等待出口确认期间仍处理按键反馈。
      atGate = true
      continue
    }
    p.cell = p.to
    let dir = p.queued === -1 ? p.dir : p.queued
    p.queued = -1
    if (dir === -1) continue
    let dest = p.cell + offsets[dir]
    const tile = g.grid[dest]
    // 走到艇上接着往水里开时，先向岸边迈出不到半格。艇归谁、能否下水等服务器确认。
    if (tile === '~' && changingRide && !p.vehicle &&
      g.vehicles.some(v => v.cell === p.cell && v.kind === 'skiff') &&
      !g.fires.some(f => f.cells.includes(p.cell))) {
      const ahead = .45 * (1 - Math.exp((i - tick) / 2))
      const x = floorX(p.cell), y = floorY(p.cell)
      boarding = { x: x + (floorX(dest) - x) * ahead, y: y + (floorY(dest) - y) * ahead, face: dir, walking: true }
      continue
    }
    // 与 Go movePlayers 一致，提前转弯遇到路口前的石柱时再沿原方向走一格。
    if (p.until === i && dir === p.dir && dir % 2 !== p.face % 2 &&
      (tile === '#' || tile === '_' || tile === '~' && !canDrive(dest))) {
      const ahead = p.cell + offsets[p.face]
      if (canDrive(ahead) && canDrive(ahead + offsets[dir])) {
        dir = p.face
        dest = ahead
      }
    }
    p.face = dir
    if (!canDrive(dest)) continue
    p.to = dest
    p.start = i
    p.until = i + driveTime(p, g.grid[dest])
  }
  return { ...(boarding ?? pose(p, tick)), ...preview }
}

// 快速转向时两条平行路上的位置可能恰好相差一格。从目标路段两端反向找路，
// 还在半格上就先走到相连的格心。
function nextCorner(g: MapState, p: Player, from: Pose, to: Pose) {
  const ends = ({ x, y }: Pose) => [Math.floor(y) * W + Math.floor(x), Math.ceil(y) * W + Math.ceil(x)]
  const [a, b] = ends(from)
  const [low, high] = ends(to)
  const near = Math.round(to.y) * W + Math.round(to.x)
  const open = (c: number) => walkable(g.grid[c]) || p.vehicle === 'skiff' && g.grid[c] === '~'
  const other = near === low ? high : low
  const queue = [near]
  // 登艇时另一端是水格，步行纠正路线不能从那一端抄近道。
  if (low !== high && open(other)) queue.push(other)
  const toward = new Int16Array(g.grid.length).fill(-1)
  toward[low] = low
  toward[high] = high
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i]
    if (cell === a || cell === b) return a === b ? toward[cell] : cell
    for (const d of offsets) {
      const c = cell + d
      if (toward[c] !== -1) continue
      if (!open(c)) continue
      toward[c] = cell
      queue.push(c)
    }
  }
}

export function localMotion(g: MapState, p: Player, time: number) {
  const pending: Input[] = []
  let origin = time - g.now * ms, warningTick = g.now
  let shown: LocalPose = pose(p, g.now), last = time

  // 服务端在收到输入后的下一帧起步。用按键时刻对齐这一帧，不随回包间隔重置进度。
  function startAtRest() {
    if (pending.length && p.until <= g.now && p.queued === -1) {
      origin = pending[0].time - (g.now + 1) * ms
    }
  }
  return {
    input(seq: number, dir: number, time: number, action?: Action) {
      if (g.phase === 'count') action = 'hold'
      pending.push({ seq, dir, time, action, defer: action === 'dash' && p.dash > g.now ? true : undefined })
      startAtRest()
    },
    snapshot(state: MapState, player: Player, time: number) {
      const ack = pending.findIndex(input => input.seq === player.ack)
      if (ack >= 0) {
        const observed = pending[ack].time - (player.ackTick + 1) * ms
        if (p.until <= g.now || p.dashFx !== player.dashFx) {
          origin = observed
        } else if (player.dir !== -1 && p.dir !== player.dir) {
          // 连续转弯时每次只校准最多十分之一帧，直行放弹和松键保持起步时钟。
          origin += Math.max(-ms / 10, Math.min(ms / 10, (observed - origin) * .3))
        }
        pending.splice(0, ack + 1)
      }
      if (g.phase === 'count') {
        origin = time - state.now * ms
        for (const input of pending) input.time = time
      }
      // 传送门也会触发冲刺特效。落点不同时直接接回真实位置，不能走着穿过两端之间的墙。
      if (p.dashFx !== player.dashFx && (p.dash === player.dash || shown.dashTo !== player.cell)) {
        shown = pose(player, state.now)
      }
      g = state
      p = player
      origin = Math.min(origin, time - g.now * ms)
      startAtRest()
    },
    get warningTick() { return warningTick },
    frame(time: number): LocalPose {
      // 覆盖约 350 毫秒往返和一次同等长度的收包空档，之后停在可预测的范围内。
      const tick = Math.min(g.now + 24, Math.max(g.now, (time - origin) / ms))
      // 按玩家此刻转弯能赶上的帧亮起预警。静止后重新起步会重算时钟，已变红的格子不要退回橙色。
      warningTick = Math.max(warningTick, tick)
      const target = predict(g, p, pending, origin, tick)
      const elapsed = Math.max(0, time - last)
      last = time
      if (target.dashTo !== undefined && target.pendingDash !== shown.pendingDash) {
        // 转向确认时可能已经开始下一步，冲刺首帧仍要落在技能的终点。
        return shown = { ...target, x: floorX(target.dashTo), y: floorY(target.dashTo) }
      }
      let dx = target.x - shown.x, dy = target.y - shown.y
      const gap = Math.abs(dx) + Math.abs(dy)
      // 较大的偏差用两倍步速追赶。气垫艇在水上最快，每帧也要限制位移。
      const step = Math.min(.72, (gap > .5 && target.walking ? 2 : 1.45) / driveTime(p, '~')) * elapsed / ms
      if (gap <= step) return shown = target
      if (gap >= 1) {
        const next = nextCorner(g, p, shown, target)
        if (next === undefined) return shown = target
        dx = floorX(next) - shown.x
        dy = floorY(next) - shown.y
      }
      // 先沿正在走的轴到格心，剩下的步长再用于转弯。
      const xFirst = !Number.isInteger(shown.x)
      const x = Math.sign(dx) * Math.min(Math.abs(dx), xFirst ? step : Math.max(0, step - Math.abs(dy)))
      const y = Math.sign(dy) * Math.min(Math.abs(dy), step - Math.abs(x))
      return shown = { ...target, x: shown.x + x, y: shown.y + y, walking: true }
    },
  }
}
