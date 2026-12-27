import { floorX, floorY, W, type Actor } from '../shared/world.ts'

// 位置用格子坐标表示，交给画布时才取整到像素。
export type Pose = { x: number, y: number, face: number, walking: boolean }

export function cellAt({ x, y, face }: Pose) {
  // 恰好走到半格时与 Go 的 actor.at 一样，算作到达下一格。
  return (face === 0 ? Math.ceil(y - .5) : Math.round(y)) * W + (face === 3 ? Math.ceil(x - .5) : Math.round(x))
}

export function pose(a: Actor, tick: number): Pose {
  const f = a.until ? Math.max(0, Math.min(1, (tick - a.start) / (a.until - a.start))) : 1
  const x = floorX(a.cell), y = floorY(a.cell)
  return {
    x: x + (floorX(a.to) - x) * f,
    y: y + (floorY(a.to) - y) * f,
    face: a.face, walking: a.start <= tick && tick < a.until,
  }
}
