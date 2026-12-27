import { boards } from '../shared/world.ts'
import { paths, targets, type Game } from '../shared/game.ts'
import { landing } from './forecast.ts'

// 第 0 格是脚下，离开时不触发。轮到自己移动时只看本次剩下的步数。
export function routeLimit(g: Game, steps: number[], seat: number) {
  const distance = Math.max(0, steps.length - 1)
  const moving = g.turn === seat && (g.phase === 'move' || g.phase === 'fork')
  const limit = moving ? Math.min(distance, g.remaining) : distance
  const stopped = steps.findIndex((i, n) => n > 0 && n <= limit && g.traps[i])
  return stopped < 0 ? limit : stopped
}

// 岔路口点数已定。近路可能只是路过，或在到达前被拦下，先找能停在目标上的走法。
export function arrivalRoute(g: Game, routes: ReturnType<typeof itineraries>) {
  const index = routes.findIndex(({ steps }) => {
    const n = steps.length - 1
    return (n === g.remaining || g.traps[steps[n]]) && routeLimit(g, steps, g.turn) === n
  })
  return Math.max(0, index)
}

// 障碍后的点数共用同一段走法。遥控骰子仍可选其中任意点数，途中也能改道。
export function rollRoutes(g: Game) {
  // 岔路口点数已定，只看剩余步数。途中被拦下的走法也要保留。
  const fork = g.phase === 'fork'
  const dice = fork ? [g.remaining] : targets(g, 'steer')
  const from = g.players[g.turn].pos
  return dice.flatMap((n) =>
    paths(g, n, g.reverse).flatMap((path) => {
      if (!fork && path.length < n) return []
      const end = path.at(-1)!
      const points = !fork && g.traps[end] ? dice.slice(n - 1) : [n]
      const steps = [from, ...path]
      const turns: string[] = []
      const choices: number[] = []
      path.forEach((next, i) => {
        const tile = boards[g.map][steps[i]]
        const labels = g.reverse ? tile.entries : tile.exits
        if (!labels.length) return
        const index = (g.reverse ? tile.back : tile.next).indexOf(next)
        turns.push(labels[index])
        choices.push(index)
      })
      return [{ path, steps, end, points, turns, choices }]
    }),
  )
}

// 移动时第一步已定。若错过目标所在的支路，可能要绕回出发的路口才能到达。
export function itineraries(map: number, from: number, to: number, reverse = false, firstStep?: number) {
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
      if (steps.length === 1 && firstStep !== undefined && tile !== firstStep) continue
      if (steps.includes(tile, firstStep === undefined ? 0 : 1)) continue
      visit([...steps, tile], options.length === 1 ? turns : [...turns, labels[i]])
    }
  }
  visit([from], [])
  return found.sort((a, b) => a.steps.length - b.steps.length)
}

// 每座岛从起点出发都只有一个出口，离开一格后再按路网找回起点的走法。
export function lapRoutes(map: number) {
  const first = boards[map][0].next[0]
  return itineraries(map, first, 0).map(({ steps, turns }) => ({ steps: [0, ...steps], turns }))
}

// 遥控骰子可以只走引导路线的前一段。汇合格相同，也要逐格核对选择的支路。
export function followsRoute(steps: number[], marked: number[]) {
  return steps.every((step, i) => marked[i] === step)
}

// 点出口也能选中本次可用的传送门。引路和骰子只数到入口，经过或在入口破产都不会跃迁。
export function portalArrival(g: Game, steer: boolean) {
  const entry = boards[g.map].findIndex((t) => t.kind === 'portal')
  if (entry < 0) return
  const from = g.players[g.turn].pos
  const first = g.phase === 'move' ? g.path[0] : undefined
  for (const route of itineraries(g.map, from, entry, g.reverse, first)) {
    const n = route.steps.length - 1
    if (!n || n > (steer ? 6 : g.remaining)) continue
    if (!steer && n < g.remaining && !g.traps[entry]) continue
    if (routeLimit(g, route.steps, g.turn) < n) continue
    const { arrival } = landing(g, route.steps.slice(1), steer ? 'steer' : undefined)
    if (arrival !== entry) return { route, exit: arrival }
  }
}

// 两条支路可能又汇到同一格。放置时先看自己能走到的路线，仍可切换到被拦住的近路。
export function placementRoutes(g: Game, to: number) {
  const routes = itineraries(g.map, g.players[g.turn].pos, to).filter((r) => r.steps.length <= 7)
  const blocked = (steps: number[]) => steps.slice(1, -1).some((i) => g.traps[i])
  return routes.sort((a, b) => Number(blocked(a.steps)) - Number(blocked(b.steps)))
}

// 保留玩家选定的支路。改道、换位或改变行走方向时，从新位置重算最短走法。
export function remainingRoute(
  map: number,
  steps: number[],
  from: number,
  reverse: boolean,
  walked: number[],
  firstStep?: number,
) {
  const destination = steps.at(-1)
  if (destination === undefined) return steps
  // 绕岛引导的首尾都是起点。掷骰、用卡或等待别人行动时，仍站在起点不算走完一圈。
  if (walked.includes(destination) || (from === destination && steps[0] !== from)) return []
  const i = steps.indexOf(from)
  const exits = reverse ? boards[map][from].back : boards[map][from].next
  if (i >= 0 && (firstStep === undefined ? exits.includes(steps[i + 1]) : steps[i + 1] === firstStep))
    return i ? steps.slice(i) : steps
  return itineraries(map, from, destination, reverse, firstStep)[0].steps
}
