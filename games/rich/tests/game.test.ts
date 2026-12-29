import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  act,
  assets,
  autoAction,
  bots,
  createGame,
  ranking,
  rent,
  magnetPayments,
  directions,
  moveDuration,
  targets,
  trapSites,
} from '../shared/game.ts'
import { routes, trace } from '../shared/routes.ts'
import { boards, maps, rounds } from '../shared/world.ts'
import { giftsFor } from '../shared/encounters.ts'
import { arrivalRoute, itineraries, lapRoutes, placementRoutes, portalArrival, remainingRoute, rollRoutes, routeLimit } from '../client/itinerary.ts'
import { branchCost, cardEffect, collectedRent, demolitionLoss, forcedSale, landing, landmarkHint, pastLastRoll, propertyChange, rentBanner, resultLog, rollCardHint, shieldHint, trapLanding, victoryReason, visitOffer } from '../client/forecast.ts'
import { progress } from '../client/challenge.ts'
import { elapsedAt, playback } from '../client/timing.ts'

const seats = [
  { id: 1, name: '一号', hero: 0 },
  { id: 2, name: '二号', hero: 3 },
]
const pier = boards[0].findIndex((t) => t.lane === '灯塔栈桥')

test('磁铁预览与入账都只收现有现金，同格换位仍由玩家决定', () => {
  const g = createGame(0, 24, [...seats, { id: 3, name: '三号', hero: 2 }, { id: 4, name: '四号', hero: 5 }])
  const [p, q, r, s] = g.players
  p.cash = 51
  p.hand = ['magnet']
  q.cash = 138
  s.out = true
  assert.deepEqual(magnetPayments(g), [0, 138, 150, 0])
  assert.ok(act(g, { type: 'card', index: 0 }))
  assert.deepEqual([p.cash, q.cash, r.cash, s.cash], [339, 0, 3050, 3580])
  assert.equal(g.events[0].text, '一号 使用了金币磁铁，收到 288 金币（二号 138、三号 150）')
  assert.ok(!q.out)
  g.used = false
  p.hand = ['swap']
  assert.ok(act(g, { type: 'card', index: 0, target: 1 }))
  assert.match(g.events[0].text, /与二号同格，位置不变/)
  assert.equal(p.hand.length, 0)
})

test('换位后从对手所在格出发，按自己的资产提示风险，有路能绕开就不报必踩雷', () => {
  const g = createGame(0, 12, seats)
  const [p, q] = g.players
  p.hand = ['swap']
  p.cash = 300
  q.pos = 4
  g.traps[5] = 'mine'
  assert.equal(rollCardHint(g, 'swap', q.pos), undefined)

  q.pos = 33
  g.traps[34] = 'mine'
  const before = structuredClone(g)
  assert.deepEqual(rollCardHint(g, 'swap', q.pos), { stop: '必停椰林桥', text: '地雷 −400', warning: '会破产' })
  assert.deepEqual(g, before)
  assert.ok(act(g, { type: 'card', index: 0, target: 1 }))
  assert.equal(p.pos, 33)
  assert.ok(act(g, { type: 'roll' }))
  assert.ok(act(g, { type: 'settle' }))
  assert.equal(p.pos, 34)
  assert.ok(p.out)
  assert.equal(q.cash, before.players[1].cash)
})

test('换位后必停对手地皮，提示同时计入障碍、租金和自己的护盾', () => {
  for (const shield of [0, 1]) {
    const g = createGame(0, 12, seats)
    const [p, q] = g.players
    p.hand = ['swap']
    p.shields = shield
    q.pos = 33
    g.lots[34] = { owner: 1, level: 2 }
    g.traps[34] = shield ? 'stop' : 'mine'
    const cash = p.cash
    assert.equal(
      rollCardHint(g, 'swap', q.pos)?.text,
      shield ? '路障拦停 · 护盾免租 700' : '地雷 −400 · 租金 −700',
    )
    assert.ok(act(g, { type: 'card', index: 0, target: 1 }))
    assert.ok(act(g, { type: 'roll' }))
    assert.ok(act(g, { type: 'settle' }))
    assert.equal(p.cash, shield ? cash : cash - 1100)
    assert.equal(p.shields, 0)
  }
})

test('移动中加速、减速、连续切速都保留走过的步数，只等待剩余时间', () => {
  const g = createGame(0, 12, seats)
  g.players[0].pos = 20
  act(g, { type: 'card', index: 0, target: 6 })
  assert.equal(g.path.length, 6)
  const start = playback(100, 1)
  const fast = playback(1000, 2, start)
  assert.equal(fast.elapsed, 900)
  assert.equal((moveDuration(g) - fast.elapsed) / fast.speed, 375)
  const faster = playback(1100, 3, fast)
  assert.equal(faster.elapsed, 1100)
  const normal = playback(1200, 1, faster)
  assert.equal(normal.elapsed, 1400)
  assert.equal(elapsedAt(normal, 1450), moveDuration(g))
  assert.equal(playback(1450, 1).elapsed, 0)
})
test('八张路网的正反向都能回到起点，所有房产紧邻道路且互不重叠', () => {
  assert.equal(boards.length, 8)
  for (const [map, tiles] of boards.entries()) {
    const { start, path, blocks, streets } = routes[map]
    assert.equal(trace(...start, path).length, blocks.join('').length)
    for (const [x, z, way, , , stops] of streets) {
      assert.equal(trace(x, z, way).length - 1, stops.length)
    }
    assert.equal(tiles[0].kind, 'start')
    for (let zone = 0; zone < 4; zone++) {
      const houses = tiles.filter((t) => t.zone === zone && t.plot)
      assert.ok(houses.length >= 6 && houses.length <= 11, '每个街区保留六到十一处房产')
    }
    const cells = new Set(tiles.map((t) => t.x + ',' + t.z))
    assert.equal(cells.size, tiles.length)
    assert.ok(tiles.length >= 75)
    assert.ok(tiles.filter((t) => t.next.length > 1).length >= 5)
    const names = new Set<string>()
    const distance = (p: { x: number; z: number }, q: { x: number; z: number }) =>
      Math.abs(p.x - q.x) + Math.abs(p.z - q.z)
    for (const [i, t] of tiles.entries()) {
      for (const [j, other] of tiles.entries()) {
        if (distance(t, other) === 1) {
          assert.ok(t.next.includes(j) || t.back.includes(j), '未相连的路段应留出间隔')
        }
      }
      for (const j of t.next) {
        assert.ok(tiles[j].back.includes(i))
        assert.equal(distance(t, tiles[j]), 1)
      }
      assert.equal(t.next.length === 2, t.kind === 'fork')
      assert.equal(t.next.length === 2, t.exits.length === 2)
      assert.equal(t.back.length === 2, t.entries.length === 2)
      if (t.kind === 'portal') assert.equal(tiles[1].kind, 'land')
      assert.ok(t.name && !t.name.includes('undefined'))
      if (t.kind === 'land') {
        assert.ok(!names.has(t.name))
        names.add(t.name)
        assert.ok(t.plot)
        assert.equal(distance(t, t.plot), 1)
        const key = t.plot.x + ',' + t.plot.z
        assert.ok(!cells.has(key))
        cells.add(key)
      }
    }
    for (const dir of ['next', 'back'] as const) {
      const visited = new Set<number>()
      function walk(i: number, road: number[]) {
        if (i === 0 && road.length) return
        assert.ok(!road.includes(i))
        const choices = tiles[i][dir]
        assert.ok(choices.length === 1 || choices.length === 2)
        visited.add(i)
        choices.forEach((j) => walk(j, road.concat(i)))
      }
      walk(0, [])
      assert.equal(visited.size, tiles.length)
    }
  }
})
test('八岛每个岔口的正反向六步预览都能按所选方向走完，途中经过传送门不跃迁', () => {
  for (const [map, board] of boards.entries()) {
    const g = createGame(map, 24, seats)
    g.phase = 'fork'
    g.remaining = 6
    for (const [pos, tile] of board.entries()) {
      g.players[0].pos = pos
      for (const reverse of [false, true]) {
        if ((reverse ? tile.back : tile.next).length < 2) continue
        g.reverse = reverse
        const routes = rollRoutes(g)
        assert.deepEqual([...new Set(routes.map((r) => r.choices[0]))], [0, 1])
        for (const { choices, path, end } of routes) {
          const play = structuredClone(g)
          const walked: number[] = []
          for (const index of choices) {
            assert.ok(act(play, { type: 'fork', index }))
            walked.push(...play.path)
            assert.ok(act(play, { type: 'settle' }))
          }
          assert.equal(walked.length, 6)
          assert.deepEqual(walked, path)
          assert.equal(play.remaining, 0)
          const portal = board[end].kind === 'portal'
          assert.equal(play.players[0].report.portals, Number(portal))
          assert.equal(play.players[0].pos, portal ? 1 : end)
        }
      }
    }
  }
})
test('掷骰后在岔路口选路，剩余点数与前进方向可保存，经过陷阱会立即停步', () => {
  const g = createGame(0, 24, seats)
  assert.ok(act(g, { type: 'card', index: 0, target: 6 }))
  assert.deepEqual(g.path, [1, 2, 3, 4])
  act(g, { type: 'settle' })
  assert.equal(g.phase, 'fork')
  assert.equal(g.remaining, 2)
  const side = JSON.parse(JSON.stringify(g))
  const choices = directions(g)
  assert.deepEqual(
    choices.map((c) => c.path),
    [
      [5, 6],
      [pier, pier + 1],
    ],
  )
  assert.ok(!act(g, { type: 'fork', index: 2 }))
  assert.ok(!act(g, { type: 'roll' }))
  assert.ok(act(g, { type: 'fork', index: 0 }))
  assert.equal(g.dice.length, 0)
  act(g, { type: 'settle' })
  assert.equal(g.players[0].pos, 6)
  assert.ok(g.players[0].cash > 3200)
  side.traps[pier] = 'mine'
  assert.ok(act(side, { type: 'fork', index: 1 }))
  act(side, { type: 'settle' })
  assert.equal(side.players[0].pos, pier)
  assert.equal(side.players[0].cash, 2800)
  assert.equal(side.phase, 'land')
  assert.equal(side.remaining, 0)
  assert.equal(side.traps[pier], undefined)
})
test('路线图按实际距离排列走法，倒退时经过相同路格，越过起点不重复绕圈', () => {
  const routes = itineraries(0, 0, 16)
  assert.deepEqual(
    routes.map((p) => p.steps.length - 1),
    [14, 16],
  )
  assert.deepEqual(routes[0].turns, ['灯塔栈桥', '渔港街'])
  assert.deepEqual(itineraries(0, 16, 0, true)[0].steps, [...routes[0].steps].reverse())
  assert.deepEqual(itineraries(0, 61, 2)[0].steps, [61, 0, 1, 2])
  assert.equal(itineraries(5, 0, 77).length, 20)
})
test('起点规划整圈时保留选好的支路，走回或经过起点才完成', () => {
  assert.deepEqual(lapRoutes(1).map(r => r.steps.length - 1), [28, 34, 62, 62, 66, 66, 68, 68, 72, 72])
  for (const [map, board] of boards.entries()) {
    for (const { steps } of lapRoutes(map)) {
      assert.equal(steps[0], 0)
      assert.equal(steps.at(-1), 0)
      let trail = remainingRoute(map, steps, 0, false, [])
      assert.deepEqual(trail, steps)
      for (const [i, next] of steps.slice(1).entries()) {
        assert.ok(board[steps[i]].next.includes(next))
        assert.deepEqual(remainingRoute(map, trail, steps[i], false, [], next), trail)
        trail = remainingRoute(map, trail, next, false, [next])
        assert.deepEqual(trail, next === 0 ? [] : steps.slice(i + 1))
      }
      assert.deepEqual(remainingRoute(map, steps.slice(-3), 1, false, [0, 1]), [])
    }
  }
})
test('岔路预览优先刚好停靠，避开提前拦停，也认得目标本身的路障', () => {
  const g = createGame(7, 40, seats)
  g.phase = 'fork'
  g.players[0].pos = 11
  g.remaining = 6
  const treasure = itineraries(7, 11, 88)
  assert.deepEqual(treasure.map(r => r.steps.length - 1), [2, 6])
  assert.equal(arrivalRoute(g, treasure), 1)
  g.traps[88] = 'stop'
  assert.equal(arrivalRoute(g, treasure), 0)

  const neon = createGame(5, 40, seats)
  neon.phase = 'fork'
  neon.players[0].pos = 80
  neon.remaining = 5
  neon.traps[20] = 'mine'
  const bay = itineraries(5, 80, 21)
  assert.deepEqual(bay[arrivalRoute(neon, bay)].turns, ['霓虹天桥'])
})
test('引路只标到途中第一个障碍，放置道具可越过障碍，倒退时不超出本次步数', () => {
  const g = createGame(0, 12, seats)
  const [a, b] = itineraries(0, 4, 12)
  g.players[0].pos = 4
  g.traps = { 4: 'mine', [pier + 1]: 'stop', [pier + 3]: 'mine' }
  assert.equal(routeLimit(g, a.steps, 0), 2)
  assert.equal(routeLimit(g, b.steps, 0), 8)
  assert.ok(targets(g, 'mine').includes(pier + 2))
  delete g.traps[pier + 1]
  assert.equal(routeLimit(g, a.steps, 0), 4)
  g.phase = 'fork'
  g.remaining = 1
  assert.equal(routeLimit(g, a.steps, 0), 1)
  assert.equal(routeLimit(g, a.steps, 1), 4)
  g.reverse = true
  g.players[0].pos = 12
  const back = itineraries(0, 12, 4, true)[0]
  assert.equal(routeLimit(g, back.steps, 0), 1)
  g.remaining = 3
  assert.equal(routeLimit(g, back.steps, 0), 2)
})
test('同一路障只列一条路线，选较大点数后在岔路改道仍走足点数', () => {
  const g = createGame(0, 12, seats)
  g.traps[pier] = 'stop'
  const routes = rollRoutes(g)
  const blocked = routes.filter((route) => route.end === pier)
  assert.equal(blocked.length, 1)
  assert.deepEqual(blocked[0].points, [5, 6])
  assert.deepEqual(blocked[0].turns, ['灯塔栈桥'])
  assert.ok(routes.some((route) => route.end === 6))
  act(g, { type: 'card', index: 0, target: blocked[0].points[1] })
  act(g, { type: 'settle' })
  assert.equal(g.remaining, 2)
  act(g, { type: 'fork', index: 0 })
  act(g, { type: 'settle' })
  assert.equal(g.players[0].pos, 6)
})
test('连续选路按剩余步数预览，保留提前踩雷的走法，标记后下一路口仍能改道', () => {
  const g = createGame(5, 24, seats)
  g.players[0].pos = 7
  g.players[0].cash = 200
  g.traps[81] = 'mine'
  act(g, { type: 'card', index: 0, target: 6 })
  act(g, { type: 'settle' })
  const routes = rollRoutes(g)
  assert.deepEqual(routes.map((r) => r.choices), [[0], [1, 0], [1, 1]])
  assert.deepEqual(routes[1].path, [78, 79, 80, 81])
  assert.equal(landing(g, routes[1].path).warning, '会破产')
  assert.deepEqual(routes[2].turns, ['地铁快线', '霓虹天桥'])
  act(g, { type: 'fork', index: 1 })
  act(g, { type: 'settle' })
  const marked = remainingRoute(g.map, routes[2].steps, g.players[0].pos, false, g.path)
  assert.deepEqual(marked, [80, 85, 86, 87])
  assert.deepEqual(rollRoutes(g).map((r) => r.path), [[81], [85, 86, 87]])
})
test('连续岔路先比较每条支路的后果，传送后有盾免租时不报必破产', () => {
  const g = createGame(7, 40, seats)
  const p = g.players[0]
  g.phase = 'fork'
  g.remaining = 5
  p.pos = 11
  p.cash = 236
  g.lots[1] = { owner: 1, level: 4 }
  const ways = rollRoutes(g).filter((r) => r.choices[0] === 0)
  // 星港街后续可传送到租金 1500 的星环路，或去维修站付 250。
  assert.deepEqual(branchCost(g, ways), { warning: '会破产' })
  g.lots[9] = { owner: 0, level: 1 }
  assert.deepEqual(branchCost(g, ways), { warning: '破产或卖房' })
  p.shields = 1
  assert.equal(branchCost(g, ways), undefined)
})
test('连续岔路只在后续都要付租金时提示租金范围', () => {
  const g = createGame(4, 40, seats)
  g.phase = 'fork'
  g.remaining = 7
  g.players[0].pos = 3
  for (const i of [7, 10, 83]) g.lots[i] = { owner: 1, level: 1 }
  const ways = rollRoutes(g).filter((r) => r.choices[0] === 0)
  assert.deepEqual(branchCost(g, ways), { detail: '租金 275～385' })
  g.lots[10].owner = 0
  assert.equal(branchCost(g, ways), undefined)
})
test('连续倒退按入口标出每次转向，同一落点的两种走法都能选择', () => {
  const g = createGame(5, 24, seats)
  g.players[0].pos = 21
  g.phase = 'fork'
  g.reverse = true
  g.remaining = 6
  const routes = rollRoutes(g).filter((r) => r.end === 84)
  assert.deepEqual(routes.map((r) => r.choices), [[0, 1, 1], [1, 1]])
  assert.deepEqual(routes[0].turns, ['星光大道', '地铁快线', '中央大道'])
  assert.deepEqual(routes[1].turns, ['霓虹天桥', '中央大道'])
})
test('踩雷又付租时现金可能增加，按总资产解释自动卖股卖房，重连不重报', () => {
  const g = createGame(0, 24, seats)
  g.players[0].cash = 150
  g.players[0].shares[0] = 2
  g.traps[1] = 'mine'
  g.lots[1] = { owner: 1, level: 2 }
  for (const i of [2, 5]) g.lots[i] = { owner: 0, level: 1 }
  act(g, { type: 'card', index: 0, target: 1 })
  const before = structuredClone(g)
  act(g, { type: 'settle' })
  const sale = forcedSale(before, g, 0)!
  assert.equal(sale.reason, '地雷、租金')
  assert.equal(sale.sold, '2 股、2 处房产')
  assert.equal(sale.discount, 480)
  assert.equal(sale.change, -1380)
  assert.equal(sale.balance - sale.cash, 20)
  assert.deepEqual(sale.events.map((e) => e.kind), ['trap', 'trade', 'coin', 'pay', 'coin', 'pay'])
  assert.equal(forcedSale(before, g, 1), null)
  assert.equal(forcedSale(g, g, 0), null)
  act(g, { type: 'next' })
  assert.equal(forcedSale(before, g, 0), null)
})
test('沿路引导记住指定支路，转向后按现位置重算，路过目的地后收起', () => {
  const [short, long] = itineraries(0, 0, 16)
  assert.equal(remainingRoute(0, long.steps, 4, false, [1, 2, 3, 4])[1], 5)
  assert.equal(remainingRoute(0, short.steps, 4, false, [1, 2, 3, 4])[1], pier)
  assert.equal(remainingRoute(0, short.steps, 5, false, [5]).length, 12)
  assert.deepEqual(remainingRoute(0, long.steps, 17, false, [15, 16, 17]), [])
  assert.deepEqual(remainingRoute(0, [1, 2, 3], 3, false, [3]), [])
  assert.deepEqual(remainingRoute(0, long.steps, 1, true, []), itineraries(0, 1, 16, true)[0].steps)
  const neon = itineraries(5, 7, 87)[0]
  assert.deepEqual(remainingRoute(5, neon.steps, 80, false, [78, 79, 80]), [80, 85, 86, 87])
})
test('岔路改道后，移动中的箭头和路线图立即沿用已选方向', () => {
  const g = createGame(0, 24, seats)
  g.players[0].pos = 4
  g.phase = 'fork'
  g.remaining = 11
  const bridge = itineraries(0, 4, pier + 3)[0].steps
  assert.deepEqual(bridge, [4, pier, pier + 1, pier + 2, pier + 3])
  assert.ok(act(g, { type: 'fork', index: 0 }))
  const trail = remainingRoute(0, bridge, 4, false, [], g.path[0])
  assert.deepEqual(trail.slice(1, 11), g.path)
  assert.deepEqual(trail.slice(-5), bridge)
  assert.equal(routeLimit(g, trail, 0), 11)
  const routes = itineraries(0, 4, pier + 3, false, g.path[0])
  assert.deepEqual(trail, routes[0].steps)
  assert.deepEqual(routes.map((r) => r.steps.length), [43, 43, 49, 49, 61, 61, 67, 67])
  assert.ok(routes.every((r) => r.turns[0] === '金砂长滩' && r.turns.at(-1) === '灯塔栈桥'))
  assert.ok(act(g, { type: 'settle' }))
  assert.equal(g.phase, 'fork')
  assert.equal(g.remaining, 1)
  const afterTurn = remainingRoute(0, trail, g.players[0].pos, false, g.path)
  assert.deepEqual(afterTurn, trail.slice(10))
  // 再次回到原路口时，应当走栈桥，不能继续沿着上次选的主路绕圈。
  assert.deepEqual(remainingRoute(0, afterTurn, 4, false, [1, 2, 3, 4]), bridge)
  // 倒退时两条路线同样能到达，保留后续路口的选择。
  const back = itineraries(5, 21, 84, true).find(r => r.steps[1] === 88)!
  assert.deepEqual(remainingRoute(5, back.steps, 21, true, [], 20), [21, 20, 19, 82, 81, 80, 84])
})
test('路口可以连选多次，回头箭从交汇处沿支路倒退，陷阱按实际地块放置', () => {
  const g = createGame(5, 24, seats)
  const p = g.players[0]
  p.pos = 7
  p.hand = ['steer']
  act(g, { type: 'card', index: 0, target: 6 })
  act(g, { type: 'settle' })
  assert.equal(g.remaining, 6)
  act(g, { type: 'fork', index: 1 })
  act(g, { type: 'settle' })
  assert.equal(g.phase, 'fork')
  assert.equal(g.remaining, 3)
  act(g, { type: 'fork', index: 1 })
  act(g, { type: 'settle' })
  assert.equal(p.pos, 87)
  p.pos = 19
  g.phase = 'roll'
  g.used = false
  p.hand = ['back']
  act(g, { type: 'card', index: 0 })
  act(g, { type: 'settle' })
  assert.equal(g.phase, 'fork')
  assert.ok(g.reverse)
  assert.ok(act(g, { type: 'fork', index: 1 }))
  assert.equal(g.path[0], 82)
  const a = createGame(0, 12, seats)
  a.players[0].hand = ['stop']
  assert.deepEqual(targets(a, 'stop'), [1, 2, 3, 4, 5, pier, 6, pier + 1])
  assert.ok(!act(a, { type: 'card', index: 0, target: pier + 2 }))
  assert.ok(act(a, { type: 'card', index: 0, target: pier + 1 }))
  assert.equal(a.traps[pier + 1], 'stop')
})
test('银河大道用剩余步数抵达虫洞，跃迁计入星章并在出口购房', () => {
  const g = createGame(7, 24, seats)
  const p = g.players[0]
  p.pos = 13
  assert.ok(act(g, { type: 'card', index: 0, target: 3 }))
  act(g, { type: 'settle' })
  assert.equal(g.remaining, 1)
  assert.equal(g.phase, 'fork')
  const galaxy = directions(g).find((r) => r.name === '银河大道')!
  assert.equal(boards[7][galaxy.path.at(-1)!].kind, 'portal')
  const occupied = structuredClone(g)
  occupied.lots[1] = { owner: 1, level: 2 }
  assert.equal(landing(occupied, galaxy.path).owner, 1)
  assert.ok(act(g, { type: 'fork', index: galaxy.index }))
  act(g, { type: 'settle' })
  assert.equal(p.pos, 1)
  assert.equal(p.report.laps, 0)
  assert.ok(progress(7, g)[1].met)
  assert.ok(act(g, { type: 'buy' }))
  assert.deepEqual(g.lots[1], { owner: 0, level: 1 })
})
test('奇遇只提示可能的维修风险，不能预知随机结果，也不覆盖先踩雷的确定支出', () => {
  const g = createGame(0, 24, seats)
  g.phase = 'move'
  g.players[0].pos = 28
  g.players[0].cash = 320
  g.path = [29]
  g.remaining = 1
  g.seed = 0
  const prize = structuredClone(g)
  prize.seed = 251
  const quote = landing(g, g.path)
  assert.match(quote.detail, /1\/6 暴雨 −350/)
  assert.equal(quote.warning, '可能破产')
  assert.deepEqual(landing(prize, prize.path), quote)
  assert.equal(branchCost(g, [{ path: g.path }]), undefined)
  const trapped = structuredClone(g)
  trapped.traps[29] = 'mine'
  trapped.players[0].shares[0] = 1
  assert.equal(landing(trapped, trapped.path).warning, '需卖股 · 可能破产')
  assert.equal(trapped.players[0].shares[0], 1)
  assert.ok(act(g, { type: 'settle' }))
  assert.ok(g.players[0].out)
  assert.ok(act(prize, { type: 'settle' }))
  assert.equal(prize.players[0].cash, 920)
})
test('路线图点出口按入口计步，只在本次能跃迁时连线，入口和出口的陷阱分别处理', () => {
  const g = createGame(7, 24, seats)
  const p = g.players[0]
  p.pos = 11
  g.traps[1] = 'mine'
  assert.deepEqual(portalArrival(g, true)?.route.steps, [11, 12, 13, 14, 15, 16])
  g.traps[14] = 'stop'
  assert.equal(portalArrival(g, true), undefined)
  p.pos = 15
  g.phase = 'fork'
  g.remaining = 2
  assert.equal(portalArrival(g, false), undefined)
  g.traps[16] = 'mine'
  p.cash = 399
  assert.equal(portalArrival(g, false), undefined)
  p.cash = 400
  const gate = portalArrival(g, false)!
  assert.deepEqual(gate.route.steps, [15, 16])
  assert.equal(gate.exit, 1)
  assert.ok(act(g, { type: 'fork', index: 0 }))
  assert.ok(act(g, { type: 'settle' }))
  assert.equal(p.pos, gate.exit)
  assert.equal(p.cash, 0)
  assert.equal(g.traps[1], 'mine')
})
test('双方现金都归零时，仍在场的玩家获胜', () => {
  const g = createGame(0, 12, seats)
  for (const p of g.players) p.cash = 0
  g.players[0].out = true
  g.phase = 'next'
  act(g, { type: 'next' })
  assert.equal(g.phase, 'over')
  assert.equal(g.turn, 1)
  assert.match(victoryReason(g, ranking(g)[1]), /其余玩家均已破产/)
})
test('总资产相同时按现金再按出发顺序决胜，结算解释与实际名次一致', () => {
  for (const tiedCash of [false, true]) {
    const g = createGame(0, 12, seats)
    if (!tiedCash) {
      g.lots[pier] = { owner: 0, level: 1 }
      g.players[0].cash -= boards[0][pier].price
    }
    g.turn = 1
    g.round = 12
    g.phase = 'next'
    act(g, { type: 'next' })
    assert.equal(g.turn, tiedCash ? 0 : 1)
    assert.match(victoryReason(g, ranking(g)[1]), tiedCash ? /先出发者胜/ : /现金更多/)
  }
})
test('路障中断移动，越过起点的奖励只结算一次，倒退不领', () => {
  const g = createGame(0, 12, seats)
  const p = g.players[0]
  p.pos = boards[0][0].back[0]
  g.traps[1] = 'stop'
  assert.ok(act(g, { type: 'card', index: 0, target: 4 }))
  assert.deepEqual(g.path, [0, 1])
  assert.ok(act(g, { type: 'settle' }))
  assert.equal(p.cash, 4300)
  assert.equal(g.traps[1], undefined)
  assert.equal(act(g, { type: 'settle' }), false)
  g.phase = 'move'
  g.path = [0, boards[0][0].back[0]]
  g.reverse = true
  g.remaining = 2
  act(g, { type: 'settle' })
  assert.equal(p.cash, 4300)
})
test('无效目标不消耗卡片，免租盾先于变卖房产和破产', () => {
  const g = createGame(0, 12, seats)
  g.lots[1] = { owner: 1, level: 4 }
  g.lots[2] = { owner: 0, level: 1 }
  const p = g.players[0]
  p.hand = ['build', 'shield']
  assert.equal(act(g, { type: 'card', index: 0, target: 1 }), false)
  assert.equal(p.hand.length, 2)
  act(g, { type: 'card', index: 1 })
  assert.equal(act(g, { type: 'card', index: 0, target: 2 }), false)
  p.cash = 5
  g.phase = 'move'
  g.path = [1]
  g.remaining = 1
  act(g, { type: 'settle' })
  assert.equal(p.cash, 5)
  assert.equal(p.shields, 0)
  assert.equal(g.events[0].text, '贝壳路 · 一号 用护盾免付租金 1250')
  assert.ok(rent(g, 1) > assets(g, 0))
  g.phase = 'move'
  g.remaining = 1
  act(g, { type: 'settle' })
  assert.equal(p.out, true)
  assert.equal(g.lots[2].owner, -1)
  assert.equal(g.players[1].cash, 3200 + 5 + 360)
  assert.equal(g.events[1].text, '贝壳路 · 一号 向 二号 支付租金 365（应付 1250）')
  act(g, { type: 'next' })
  assert.equal(g.phase, 'over')
  assert.equal(g.turn, 1)
})
test('买下隔壁后两处都收整排房租，变卖一处后另一处只收自己的租金', () => {
  const g = createGame(0, 12, seats)
  g.lots[1] = { owner: 0, level: 1 }
  g.players[0].pos = 2
  g.phase = 'land'
  const quote = rent(g, 2, 1)
  assert.equal(quote, 275 + 330)
  const buy = propertyChange(g, 2, 0)
  act(g, { type: 'buy' })
  assert.equal(rent(g, 2), quote)
  assert.equal(rent(g, 1), quote)
  assert.deepEqual(buy.row, [1, 2])
  assert.equal(buy.cash, g.players[0].cash)
  const sale = propertyChange(g, 1, 0, true)
  const total = assets(g, 0)
  g.phase = 'roll'
  act(g, { type: 'sell', index: 1 })
  assert.equal(rent(g, 2), 330)
  assert.deepEqual(sale.remaining, [{ index: 2, rent: rent(g, 2) }])
  assert.equal(sale.gain, assets(g, 0) - total)
})
test('火箭背包至少两步，路障会拦停，五点有支路可避开的租金不报必破产', () => {
  const g = createGame(0, 12, seats)
  g.traps[2] = 'stop'
  assert.equal(rollCardHint(g, 'boost')?.stop, '只能走 2 步到贝壳街')
  delete g.traps[2]
  g.players[0].cash = 350
  g.lots[5] = { owner: 1, level: 4 }
  assert.equal(rollCardHint(g, 'boost'), undefined)
  g.lots[pier] = { owner: 1, level: 4 }
  assert.deepEqual(rollCardHint(g, 'boost'), { text: '合计 5 点', warning: '会破产' })
  g.players[0].shields = 1
  assert.equal(rollCardHint(g, 'boost'), undefined)
})
test('回头箭倒退过起点没有金币和免租盾，按身后实际地雷扣款', () => {
  const g = createGame(2, 12, seats)
  g.players[0].cash = 300
  g.players[0].pos = 1
  g.traps[0] = 'mine'
  assert.deepEqual(rollCardHint(g, 'back'), {
    stop: '只能走 1 步到起点',
    text: '地雷 −400',
    warning: '会破产',
  })
})
test('放障碍先腾手牌，自己踩雷可能在抽卡前破产，隔着障碍仍能放', () => {
  const g = createGame(0, 12, seats)
  const p = g.players[0]
  p.cash = 300
  p.pos = 2
  p.hand = ['mine', 'stop', 'shield', 'build', 'back', 'boost']
  const before = structuredClone(g)
  const path = trapSites(g).get(3)!.path
  assert.equal(trapLanding(g, path, 'stop')?.detail, '路障拦停 · 免费抽卡')
  assert.deepEqual(trapLanding(g, path, 'mine'), { detail: '地雷 −400', warning: '会破产', owner: -1, rentDue: 0, arrival: 3 })
  assert.deepEqual(g, before)
  for (const [i, game] of [g, before].entries()) {
    assert.ok(act(game, { type: 'card', index: i, target: 3 }))
    assert.ok(act(game, { type: 'roll' }))
    assert.ok(act(game, { type: 'settle' }))
  }
  assert.ok(p.out)
  assert.equal(p.hand.length, 5)
  assert.equal(before.players[0].cash, 300)
  assert.equal(before.players[0].hand.length, 6)
  const blocked = createGame(0, 12, seats)
  blocked.traps[2] = 'stop'
  assert.equal(trapLanding(blocked, trapSites(blocked).get(3)!.path, 'mine'), null)
})
test('放置地雷时近路被拦，先预览能绕过去的支路，仍能换回近路', () => {
  const g = createGame(7, 12, seats)
  g.players[0].pos = 11
  g.players[0].cash = 300
  g.traps[87] = 'stop'
  const [open, blocked] = placementRoutes(g, 88)
  assert.deepEqual(open.steps, [11, 12, 13, 14, 15, 91, 88])
  assert.equal(trapLanding(g, open.steps.slice(1), 'mine')?.warning, '会破产')
  assert.deepEqual(blocked.steps, [11, 87, 88])
  assert.equal(trapLanding(g, blocked.steps.slice(1), 'mine'), null)
  g.traps[12] = 'mine'
  assert.deepEqual(placementRoutes(g, 88)[0], blocked)
})
test('落点试算依次扣地雷和租金，区分卖股、卖房和破产，保留原局', () => {
  const g = createGame(0, 12, seats)
  const p = g.players[0]
  p.cash = 300
  p.shares[0] = 1
  g.traps[1] = 'mine'
  g.lots[1] = { owner: 1, level: 1 }
  g.lots[2] = { owner: 0, level: 1 }
  const before = structuredClone(g)
  assert.deepEqual(landing(g, [1]), { detail: '地雷 −400 · 租金 −275', warning: '需卖房', owner: 1, rentDue: 275, arrival: 1 })
  assert.deepEqual(g, before)
  g.lots[1].owner = 0
  p.shares[0] = 0
  assert.deepEqual(landing(g, [1]), { detail: '地雷 −400 · 售价 500', warning: '需卖房 · 还差 300', owner: -1, rentDue: 0, arrival: 1 })
  g.lots[1].owner = 1
  p.shares[0] = 1
  p.shields++
  assert.equal(landing(g, [1]).warning, '需卖股')
  p.shields--
  g.lots[1].level++
  assert.equal(landing(g, [1]).warning, '会破产')
  act(g, { type: 'card', index: 0, target: 1 })
  act(g, { type: 'settle' })
  assert.ok(p.out)
})
test('踩雷后破产时区分零收和部分收租，重连跳步不把旧收入算到本次', () => {
  for (const paid of [0, 1]) {
    const g = createGame(0, 12, seats)
    g.players[0].cash = 400 + paid
    g.players[1].report.collected = 275
    g.traps[1] = 'mine'
    g.lots[1] = { owner: 1, level: 1 }
    assert.ok(act(g, { type: 'card', index: 0, target: 1 }))
    const before = structuredClone(g)
    assert.ok(act(g, { type: 'settle' }))
    assert.ok(g.players[0].out)
    assert.equal(collectedRent(g, before, 1), paid)
    assert.equal(collectedRent(g, { ...before, seq: before.seq - 1 }, 1), undefined)
  }
})
test('交租和免租时只给本人补上同一步的起点奖励、满牌折现与地雷支出', () => {
  for (const shield of [0, 1]) {
    const g = createGame(0, 12, seats)
    const p = g.players[0]
    p.pos = boards[0][0].back[0]
    p.hand = Array(shield ? 5 : 6).fill('stop')
    p.shields = shield
    g.phase = 'move'
    g.path = [0, 1]
    g.remaining = 2
    g.lots[1] = { owner: 1, level: 1 }
    g.traps[1] = 'mine'
    const cash = p.cash
    assert.ok(act(g, { type: 'settle' }))
    assert.equal(p.cash - cash, shield ? 700 : 625)
    assert.equal(rentBanner(g, 0)?.extra, shield ? '起点 +1,100 · 地雷 −400' : '起点 +1,100 · 满手牌 +200 · 地雷 −400')
    assert.deepEqual(rentBanner(g, 1), { text: shield ? '贝壳路 · 护盾免租 275' : '贝壳路 · 收租 +275' })
    assert.ok(act(g, { type: 'next' }))
    assert.equal(rentBanner(g, 0), undefined)
  }
})
test('用盾前只计本次可能交的租金，过起点领盾或先踩雷破产时不计', () => {
  const g = createGame(0, 12, seats)
  g.lots[1] = { owner: 1, level: 1 }
  assert.equal(shieldHint(g), '本次最多可免租 275 金币')
  g.traps[1] = 'mine'
  assert.equal(shieldHint(g), '本次可免租 275 金币')
  g.players[0].cash = 300
  assert.equal(shieldHint(g), '本次掷骰没有可免的租金')
  const snow = createGame(2, 12, seats)
  snow.players[0].pos = boards[2][0].back[0]
  snow.lots[1] = { owner: 1, level: 2 }
  assert.equal(shieldHint(snow), '本次掷骰没有可免的租金')
  snow.round = snow.limit
  snow.players[0].shields = 1
  assert.equal(shieldHint(snow), '已有 1 次免租，最后一回合够用')
})
test('自由查看地点按查看者的起点奖励、手牌和护盾报价，不随当前玩家切换', () => {
  const g = createGame(0, 12, seats)
  g.turn = 1
  assert.equal(landmarkHint(g, 0, 0), '顺行 +1100 · 抽 1 张卡')
  g.players[0].hero = 4
  g.map = 3
  assert.match(landmarkHint(g, 0, 0), /抽 3 张卡/)
  g.players[0].hand.push('stop', 'steer')
  assert.match(landmarkHint(g, 0, 0), /抽 1 张卡/)
  g.players[0].hand.push('mine')
  assert.match(landmarkHint(g, 0, 0), /满手牌 \+200/)

  const space = createGame(7, 12, seats)
  space.turn = 1
  space.players[0].shields = 1
  space.lots[1] = { owner: 1, level: 4 }
  const portal = boards[7].findIndex(t => t.kind === 'portal')
  assert.match(landmarkHint(space, 0, portal), /星环路.*租金 1500.*有盾免租.*二号/)
})
test('过起点的护盾与逆行、遥控骰子腾出的空位都计入落点预览', () => {
  const g = createGame(2, 12, seats)
  g.lots[1] = { owner: 1, level: 3 }
  assert.equal(landing(g, [0, 1]).detail, '起点 +900 · 护盾 +1 · 护盾免租 660 · 抽 1 张卡')
  assert.equal(trapLanding(g, [0, 1], 'mine')!.detail, '起点 +900 · 护盾 +1 · 地雷 −400 · 护盾免租 660 · 抽 1 张卡')
  g.reverse = true
  assert.equal(landing(g, [0]).detail, '逆行无奖励')
  const a = createGame(0, 12, seats)
  a.players[0].hand = ['steer', 'boost', 'shield', 'swap', 'mine', 'stop']
  assert.equal(landing(a, [1, 2, 3]).detail, '满手牌 +200')
  assert.equal(landing(a, [1, 2, 3], 'steer').detail, '免费抽卡')
})
test('经过起点再到幸运卡，逐次计算实际能抽几张和满牌折现', () => {
  for (const [held, draw, coins] of [[0, 5, 0], [5, 1, 200], [6, 0, 400]]) {
    const g = createGame(3, 24, seats)
    const p = g.players[0]
    p.hero = 4
    p.hand = Array(held).fill('steer')
    p.pos = boards[3][0].back[0]
    g.phase = 'move'
    g.path = [0, 1, 2, 3, 4, 5]
    g.remaining = 6
    const cash = p.cash
    const detail = ['起点 +600', draw && '抽 ' + draw + ' 张卡', coins && '满手牌 +' + coins].filter(Boolean)
    assert.equal(landing(g, g.path).detail, detail.join(' · '))
    if (held === 6) assert.equal(landing(g, g.path, 'steer').detail, '起点 +600 · 抽 1 张卡 · 满手牌 +200')
    assert.ok(act(g, { type: 'settle' }))
    assert.equal(p.hand.length - held, draw)
    assert.equal(p.cash - cash, 600 + coins)
  }
})
test('折扣买房的净增值和免费升降级的租金与执行结果一致', () => {
  const g = createGame(1, 12, seats)
  const p = g.players[0]
  p.hero = 1
  g.phase = 'land'
  p.pos = 1
  const buy = propertyChange(g, 1, 0)
  const before = assets(g, 0)
  assert.equal(buy.gain, 168)
  act(g, { type: 'buy' })
  assert.equal(assets(g, 0), before + buy.gain)
  g.phase = 'roll'
  p.hand = ['build']
  const hammer = cardEffect(g, 1, 'build')
  act(g, { type: 'card', index: 0, target: 1 })
  assert.equal(hammer, '租金 330 → ' + rent(g, 1))
  g.turn = 1
  g.used = false
  g.players[1].hand = ['break']
  const cannon = cardEffect(g, 1, 'break')
  const built = structuredClone(g)
  act(g, { type: 'card', index: 0, target: 1 })
  assert.equal(cannon, '租金 600 → ' + rent(g, 1))
  assert.equal(p.cash, built.players[0].cash)
  assert.deepEqual(demolitionLoss(g, 0), {
    name: boards[1][1].name,
    loss: assets(built, 0) - assets(g, 0),
    oldRent: 600,
    newRent: 330,
  })
  assert.equal(demolitionLoss(g, 1), undefined)
  act(g, { type: 'roll' })
  assert.equal(demolitionLoss(g, 0), undefined)
})
test('每回合可交易一次和用卡一次，超额买卖不改变资产，现金不足先卖股', () => {
  const g = createGame(0, 12, seats)
  const p = g.players[0]
  g.lots[1] = { owner: 1, level: 1 }
  g.lots[2] = { owner: 0, level: 1 }
  p.cash = 800
  const trade = (index: number, target: number) => act(g, { type: 'trade', index, target })
  assert.ok(!trade(0, -1) && !trade(0, 9) && !trade(1, 8) && !trade(0, 1.5))
  const before = assets(g, 0)
  assert.ok(trade(0, 8))
  assert.equal(assets(g, 0), before)
  assert.ok(!trade(0, -1))
  assert.ok(act(g, { type: 'card', index: 0, target: 1 }))
  assert.ok(act(g, { type: 'settle' }))
  assert.equal(p.shares[0], 5)
  assert.equal(p.cash, 25)
  assert.equal(g.lots[2].owner, 0)
  assert.equal(g.events[0].recipient, 1)
  assert.equal(assets(g, 0), before - 275)
})
test('末轮掷骰提示按座次区分已行动、当前玩家和等待中的玩家', () => {
  const g = createGame(0, 12, [...seats, { id: 3, name: '末位', hero: 4 }])
  g.turn = 1
  const done = () => g.players.map((_, seat) => pastLastRoll(g, seat))
  assert.deepEqual(done(), [false, false, false])
  g.round = g.limit
  assert.deepEqual(done(), [true, false, false])
  act(g, { type: 'roll' })
  assert.deepEqual(done(), [true, true, false])
})
test('最后一轮正常分红并更新收盘价，跳过破产玩家不会多结算一次', () => {
  const g = createGame(0, 12, [...seats, { id: 3, name: '末位', hero: 4 }])
  g.players[0].shares[1] = 3
  g.lots[10] = { owner: 1, level: 2 }
  g.players[2].out = true
  g.phase = 'next'
  g.round = 12
  g.turn = 1
  act(g, { type: 'next' })
  assert.equal(g.phase, 'over')
  assert.equal(g.market[1].length, 2)
  assert.equal(g.players[0].cash, 3200 + 3 * 7)
})
test('结算只拆本次收盘的市值变化和分红，保留上次的持股记录', () => {
  const g = createGame(0, 12, seats)
  g.round = 8
  g.turn = 1
  g.phase = 'next'
  g.players[1].shares[0] = 1
  act(g, { type: 'next' })
  const earlier = g.events[0].text
  g.players[1].shares[0] = 0
  g.players[0].shares[0] = 2
  g.market[0] = [100, 100]
  g.seed = 1
  g.round = 12
  g.turn = 1
  g.phase = 'next'
  act(g, { type: 'next' })
  const log = resultLog(g)
  assert.equal(log[1].text, '一号 收盘 -14（股票市值 -24，分红 +10）')
  assert.equal(log[2].text, earlier)
})
test('岛民邀约按手牌与持股的剩余空间折现，奖励只能领取一次', () => {
  const g = createGame(1, 12, seats)
  const p = g.players[0]
  p.pos = 11
  p.shares[0] = 7
  p.hand = ['steer', 'shield', 'boost', 'back', 'magnet', 'swap']
  act(g, { type: 'card', index: 0, target: 1 })
  act(g, { type: 'settle' })
  assert.equal(g.phase, 'visit')
  assert.equal(giftsFor(g)[0].shares, 1)
  assert.equal(giftsFor(g)[0].coins, 240)
  g.round = g.limit
  assert.match(visitOffer(g).line, /最后一回合.*卡片.*按市价折现/)
  const filled = structuredClone(g)
  filled.players[0].hand.push('mine')
  assert.equal(giftsFor(filled)[1].coins, 330)
  assert.match(visitOffer(filled).line, /装不下的卡.*按市价折现/)
  assert.doesNotMatch(visitOffer(filled).line, /用不上/)
  const before = assets(g, 0)
  assert.ok(!act(g, { type: 'visit', index: 3 }))
  assert.ok(act(g, { type: 'visit', index: 0 }))
  assert.equal(assets(g, 0) - before, 360)
  assert.ok(!act(g, { type: 'visit', index: 0 }))
})
test('续玩时保留电脑决策、骰子和抽牌的随机序列', () => {
  const g = createGame(1, 12, bots([], 3))
  for (let i = 0; i < 15; i++) act(g, autoAction(g))
  const restored = JSON.parse(JSON.stringify(g))
  for (const game of [g, restored]) {
    while (game.phase !== 'over') act(game, autoAction(game))
  }
  assert.deepEqual(restored, g)
})
test('所有地图、难度、回合数及人数均能完成整局，不会卡在商店、破产或卡片选择', () => {
  maps.forEach((_, map) => {
    for (const limit of rounds)
      for (const difficulty of [0, 1, 2])
        for (let n = 1; n <= 3; n++) {
          const g = createGame(map, limit, [seats[0], ...bots([seats[0]], n)], difficulty)
          while (g.phase !== 'over') {
            assert.ok(g.seq < limit * 4 * 12)
            assert.ok(act(g, autoAction(g)))
            assert.ok(g.players.every((p) => p.cash >= 0 && p.hand.length <= 6))
            assert.ok(g.lots.every((l) => l.level <= 4 && (l.owner === -1 || !g.players[l.owner].out)))
          }
          assert.equal(g.turn, ranking(g)[0])
          assert.equal(
            g.players.reduce((n, p) => n + p.report.paid - p.report.collected, 0),
            0,
          )
          for (const [i, p] of g.players.entries()) {
            assert.equal(p.report.values.length, g.round + 1)
            assert.equal(p.report.values.at(-1), assets(g, i))
          }
        }
  })
})
