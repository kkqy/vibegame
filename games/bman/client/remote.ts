import { TICK, type Actor, type Enemy, type Game, type Player } from '../shared/world.ts'
import { pose, type Pose } from './motion.ts'

type Track = { tick: number, route: Actor[], dashFx?: number }

export function remoteMotion(initial: Game, id: number, time: number) {
  const players = new Map<number, Track>(), enemies = new Map<number, Track>()
  let latest = initial.now, received = time
  let rate = initial.speed ?? 1

  function record(tracks: Map<number, Track>, a: Player | Enemy, dashFx?: number) {
    const track = tracks.get(a.id)
    const last = track?.route.at(-1)
    const same = last?.cell === a.cell && last.to === a.to && last.start === a.start
    // 补按转向会改写从同一路口出发的最后一段。若已迈出几步，先沿原路回到格心。
    if (track && last && dashFx !== undefined && track.dashFx === dashFx && last.cell === a.cell &&
        last.start < a.start && a.start < last.until && a.cell !== a.to) {
      if (track.tick <= last.start) {
        track.route[track.route.length - 1] = a
      } else {
        const duration = last.until - last.start
        track.tick = a.start - Math.min(duration, track.tick - last.start)
        track.route[track.route.length - 1] = {
          ...last, cell: last.to, to: last.cell, face: (last.face + 2) % 4, start: a.start - duration, until: a.start,
        }
        track.route.push(a)
      }
      return
    }
    // 冲刺、传送、途中被冻结或缺失中间路段时，直接从权威位置重新播放。
    const frozen = !same && 'frozen' in a && a.frozen > latest
    if (!track || frozen || track.dashFx !== dashFx || (!same && last?.to !== a.cell)) {
      tracks.set(a.id, { tick: latest, route: [a], dashFx })
    } else if (same) {
      track.route[track.route.length - 1] = a
    } else {
      track.route.push(a)
    }
  }

  function frame(now: number) {
    if (now <= time) return
    const elapsed = (now - time) * TICK * rate / 1000
    // 平时留一包余量，按偏差逐渐调速。断流时各角色可以走完自己的已知路段。
    const age = (time - received) * TICK * rate / 1000
    const interval = rate === 1 ? 2 : rate
    const target = latest + age - interval
    for (const tracks of [players, enemies]) {
      for (const track of tracks.values()) {
        let speed = 1 + Math.max(-.15, Math.min(.6, (target - track.tick) / 6))
        const route = track.route
        const end = Math.max(latest, route.at(-1)!.until)
        // 下一包迟到，靠近已知路段末端时逐渐减速，不猜测路口的方向。
        if (age > interval && end > latest) speed = Math.min(speed, Math.max(.35, (end - track.tick) / 4))
        // 积压超过 400 毫秒时，丢掉更早的画面，避免长时间落后战况。
        track.tick = Math.max(latest - 12, Math.min(end, track.tick + elapsed * speed))
        while (route.length > 1) {
          // 停下时服务端保留上一段的 start 和 until。
          const next = route[1]
          if (track.tick < (next.cell === next.to ? route[0].until : next.start)) break
          route.shift()
        }
      }
    }
    time = now
  }

  function snapshot(g: Game, now: number) {
    frame(now)
    latest = g.now
    rate = g.speed ?? 1
    received = now
    for (const p of g.players) {
      if (p.id === id) continue
      // 封圈截断了还在播放的路段时，直接接回圈内，避免角色从新岩石里走出来。
      if (g.ring && p.hp && players.get(p.id)?.route.some(a => g.grid[a.cell] === '#' || g.grid[a.to] === '#')) {
        players.delete(p.id)
      }
      record(players, p, p.dashFx)
    }
    for (const e of g.enemies) record(enemies, e)
  }

  function sample(track: Track) {
    return pose(track.route[0], track.tick)
  }
  snapshot(initial, time)
  return {
    snapshot, frame,
    player: (p: Player): Pose => p.id === id ? pose(p, latest) : sample(players.get(p.id)!),
    enemy: (e: Enemy): Pose => sample(enemies.get(e.id)!),
  }
}
