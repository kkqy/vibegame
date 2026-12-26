import { boards } from '../shared/world.ts'
import { paths, targets, type Game } from '../shared/game.ts'

// 障碍后的点数共用同一段走法。遥控骰子仍可选其中任意点数，途中也能改道。
export function rollRoutes(g: Game) {
  const dice = targets(g, 'steer')
  const from = g.players[g.turn].pos
  return dice.flatMap((n) =>
    paths(g, n).flatMap((path) => {
      if (path.length < n) return []
      const end = path.at(-1)!
      const points = g.traps[end] ? dice.slice(n - 1) : [n]
      const steps = [from, ...path]
      const turns = path.flatMap((next, i) => {
        const tile = boards[g.map][steps[i]]
        return tile.exits.length ? [tile.exits[tile.next.indexOf(next)]] : []
      })
      return [{ path, steps, end, points, turns }]
    }),
  )
}

// 只列出中途不重复经过同一格的走法。跨越起点的路线同样可以选。
export function itineraries(map: number, from: number, to: number, reverse = false) {
  const tiles = boards[map]
  const found: { steps: number[]; turns: string[] }[] = []
  function visit(steps: number[], turns: string[]) {
    const current = steps.at(-1)!
    if (current === to) {
      found.push({ steps, turns })
      return
    }
    const t = tiles[current]
    const options = reverse ? t.back : t.next
    const labels = reverse ? t.entries : t.exits
    for (const [i, tile] of options.entries()) {
      if (steps.includes(tile)) continue
      visit([...steps, tile], options.length === 1 ? turns : [...turns, labels[i]])
    }
  }
  visit([from], [])
  return found.sort((a, b) => a.steps.length - b.steps.length)
}

// 保留玩家选定的支路。改道、换位或改变行走方向时，从新位置重算最短走法。
export function remainingRoute(
  map: number,
  steps: number[],
  from: number,
  reverse: boolean,
  walked: number[],
) {
  const destination = steps.at(-1)
  if (destination === undefined) return steps
  if (from === destination || walked.includes(destination)) return []
  const i = steps.indexOf(from)
  const exits = reverse ? boards[map][from].back : boards[map][from].next
  if (i >= 0 && exits.includes(steps[i + 1])) return i ? steps.slice(i) : steps
  return itineraries(map, from, destination, reverse)[0].steps
}
