import { type Game, type Bomb, W, offsets } from './world.ts'

// 提前标出炸弹的爆风范围。
export function blastCells(g: Game, b: Bomb) {
  const cells = [b.cell]
  const cards = g.players.find(p => p.id === b.owner)?.cards
  const pierce = cards?.includes('pierce')
  for (const d of offsets) {
    let through = pierce
    for (let i = 1; i <= b.power; i++) {
      const c = b.cell + d * i
      if (g.grid[c] === '#') break
      cells.push(c)
      if (g.grid[c] === '!') break
      if (g.grid[c] === '+') {
        if (!through) break
        through = false
      }
    }
  }
  if (cards?.includes('bloom')) {
    for (const d of [-W-1, -W+1, W-1, W+1]) {
      if (g.grid[b.cell + d] !== '#') cells.push(b.cell + d)
    }
  }
  return cells
}
