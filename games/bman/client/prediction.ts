import { offsets, TICK, type Game, type Player } from '../shared/world.ts'
import { pose, type Pose } from './motion.ts'

type Input = { seq: number, dir: number, time: number }
type MapState = Pick<Game, 'now' | 'phase' | 'grid' | 'gates' | 'bombs'>
const ms = 1000 / TICK

function duration(p: Player, tile: string) {
  const boost = p.vehicle === 'bike' ? 1 : p.vehicle === 'skiff' && tile === '~' ? 2 : 0
  return 7 - p.speed - boost
}

// 只在玩家副本上推演步行。拾取、冲刺、传送和战斗结果都等服务端确认。
function predict(g: MapState, player: Player, pending: Input[], origin: number, time: number) {
  // 覆盖约 350 毫秒往返和一次同等长度的收包空档，之后停在可预测的范围内。
  const tick = Math.min(g.now + 24, Math.max(g.now, (time - origin) / ms))
  if (!pending.length && player.dir === -1 && player.queued === -1) return pose(player, tick)
  const p = { ...player }
  function canEnter(c: number) {
    return '.=gvs'.includes(g.grid[c]) && !g.bombs.some(b => b.cell === c)
  }
  function canDrive(c: number) {
    return canEnter(c) || p.vehicle === 'skiff' && g.grid[c] === '~'
  }
  let next = 0
  for (let i = g.now + 1; i <= tick; i++) {
    while (next < pending.length && Math.round((pending[next].time - origin) / ms) <= i) {
      const { dir } = pending[next++]
      if (dir !== p.dir && dir !== -1) p.queued = dir
      p.dir = dir
    }
    if (p.until > i) continue
    const gate = g.gates.indexOf(p.to)
    if (gate >= 0 && p.to !== p.cell && canEnter(g.gates[1 - gate])) break
    p.cell = p.to
    let dir = p.queued === -1 ? p.dir : p.queued
    p.queued = -1
    if (dir === -1) continue
    let dest = p.cell + offsets[dir]
    // 与 Go movePlayers 一致，提前转弯遇到路口前的石柱时再沿原方向走一格。
    const tile = g.grid[dest]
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
    p.until = i + duration(p, g.grid[dest])
  }
  return pose(p, tick)
}

export function localMotion(g: MapState, p: Player, time: number) {
  const pending: Input[] = []
  let origin = time - g.now * ms
  let shown = pose(p, g.now), last = time

  // 服务端在收到输入后的下一帧起步。用按键时刻对齐这一帧，不随回包间隔重置进度。
  function startAtRest() {
    if (pending.length && p.until <= g.now && p.queued === -1) {
      origin = pending[0].time - (g.now + 1) * ms
    }
  }
  return {
    input(seq: number, dir: number, time: number) {
      pending.push({ seq, dir, time })
      startAtRest()
    },
    snapshot(state: MapState, player: Player, time: number) {
      const ack = pending.findIndex(input => input.seq === player.ack)
      if (ack >= 0) {
        // 连续行走期间沿用起步时钟，转向、放弹或松键回执的抖动不应让人倒滑。
        if (p.until <= g.now || p.dashFx !== player.dashFx) {
          origin = pending[ack].time - (player.ackTick + 1) * ms
        }
        pending.splice(0, ack + 1)
      }
      if (g.phase === 'count') {
        origin = time - state.now * ms
        for (const input of pending) input.time = time
      }
      if (p.dashFx !== player.dashFx) shown = pose(player, state.now)
      g = state
      p = player
      origin = Math.min(origin, time - g.now * ms)
      startAtRest()
    },
    frame(time: number): Pose {
      const target = predict(g, p, pending, origin, time)
      const elapsed = Math.max(0, time - last)
      last = time
      // 小偏差用略快于步行的速度赶上，不让一批快照在同一帧里搬动角色。
      const dx = target.x - shown.x, dy = target.y - shown.y
      const distance = Math.abs(dx) + Math.abs(dy)
      const step = 1.45 * elapsed / ms / duration(p, '~')
      if (distance <= step) return shown = target
      // 转角先走到格心，避免斜穿障碍。
      const horizontal = !Number.isInteger(shown.x) || Number.isInteger(shown.y) && Number.isInteger(target.x)
      const x = horizontal ? Math.sign(dx) * Math.min(Math.abs(dx), step) : Math.sign(dx) * Math.max(0, step - Math.abs(dy))
      const y = Math.sign(dy) * (step - Math.abs(x))
      return shown = { x: shown.x + x, y: shown.y + y, face: target.face, walking: true }
    },
  }
}
