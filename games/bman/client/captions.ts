import { playerHit } from '../shared/combat.ts'
import type { Event } from '../shared/world.ts'

type Space = { x: number, half: number, top: number, bottom: number }
type Anchor = { x: number, y: number, tick: number }

// 飘字只在出现时选位置。猫走过来或上一条文字消失时，已经可见的提示继续向上飘。
export function captions(width: number, height: number) {
  const anchors = new Map<number, Anchor>()
  const occupied: Space[] = [], enemies: Space[] = []
  let time = 0

  function frame(t: number) {
    time = t
    occupied.length = enemies.length = 0
    for (const [id, point] of anchors) if (time - point.tick >= 28) anchors.delete(id)
  }

  function avoid(x: number, y: number, self: boolean) {
    occupied.push({ x, half: 13, top: y - (self ? 40 : 19), bottom: y + 10 })
  }

  function avoidEnemy(x: number, y: number, width: number, top: number) {
    enemies.push({ x, half: width / 2, top, bottom: y + 10 })
  }

  function place(e: Event, x: number, y: number, half: number) {
    const rise = (time - e.tick) * .8
    let point = anchors.get(e.id)
    if (!point) {
      // 伤害从血条上方升起，得分从原地升起，操作提示从身旁升起。
      const damage = e.type === 'hit'
      const side = !damage && e.type !== 'defeat'
      const gap = damage ? 24 : 18
      const right = x + gap + half, left = x - gap - half
      const places = side ? [right, left] : [x, right, left]
      const lift = damage ? 46 : playerHit(e) ? 35 : side ? 16 : 21
      const start = Math.max(2, Math.round(y - lift - rise))
      search: for (const offset of [0, -17, 17, -34, 34]) {
        const top = Math.max(2, Math.min(height - 17, start + offset))
        for (const at of places) {
          if (at < half || at + half > width) continue
          const overlaps = (r: Space) => Math.abs(r.x - at) < half + r.half && top < r.bottom && top + 17 > r.top
          if (occupied.some(overlaps)) continue
          // 怪群挤满画面时，优先保留能避开玩家、危险标记和其他文字的位置。
          const crowded = enemies.some(overlaps)
          if (!point || !crowded) point = { x: at, y: top + rise, tick: e.tick }
          if (!crowded) break search
        }
      }
      point ??= { x, y: start + rise, tick: e.tick }
      anchors.set(e.id, point)
    }
    const top = Math.max(2, Math.round(point.y - rise))
    occupied.push({ x: point.x, half, top, bottom: top + 17 })
    return { x: point.x, top }
  }
  return { frame, avoid, avoidEnemy, place }
}
