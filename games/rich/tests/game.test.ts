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
  directions,
  targets,
} from '../shared/game.ts'
import { routes, trace } from '../shared/routes.ts'
import { boards, maps, rounds } from '../shared/world.ts'
import { giftsFor } from '../shared/encounters.ts'
import { itineraries, remainingRoute, rollRoutes } from '../client/itinerary.ts'
import { cardEffect, landing, propertyChange } from '../client/forecast.ts'
import { progress } from '../client/challenge.ts'

const seats = [
  { id: 1, name: '一号', hero: 0 },
  { id: 2, name: '二号', hero: 3 },
]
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
      assert.ok(houses.length >= 4 && houses.length <= 5, '每个街区保留四到五处房产')
    }
    const cells = new Set(tiles.map((t) => t.x + ',' + t.z))
    assert.equal(cells.size, tiles.length)
    assert.ok(tiles.filter((t) => t.next.length > 1).length >= 2)
    const names = new Set<string>()
    const distance = (p: { x: number; z: number }, q: { x: number; z: number }) =>
      Math.abs(p.x - q.x) + Math.abs(p.z - q.z)
    const plots = tiles.flatMap((t) => (t.plot ? [t.plot] : []))
    for (const p of plots) {
      assert.ok(plots.filter((q) => distance(p, q) === 1).length <= 1, '避免三栋房屋连成一片')
    }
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
      [32, 33],
    ],
  )
  assert.ok(!act(g, { type: 'fork', index: 2 }))
  assert.ok(!act(g, { type: 'roll' }))
  assert.ok(act(g, { type: 'fork', index: 0 }))
  assert.equal(g.dice.length, 0)
  act(g, { type: 'settle' })
  assert.equal(g.players[0].pos, 6)
  assert.ok(g.players[0].cash > 3200)
  side.traps[32] = 'mine'
  assert.ok(act(side, { type: 'fork', index: 1 }))
  act(side, { type: 'settle' })
  assert.equal(side.players[0].pos, 32)
  assert.equal(side.players[0].cash, 2800)
  assert.equal(side.phase, 'land')
  assert.equal(side.remaining, 0)
  assert.equal(side.traps[32], undefined)
})
test('路线图按实际距离排列走法，倒退时经过相同路格，越过起点不重复绕圈', () => {
  const routes = itineraries(0, 0, 28)
  assert.deepEqual(
    routes.map((p) => p.steps.length - 1),
    [26, 28],
  )
  assert.deepEqual(routes[0].turns, ['灯塔栈桥', '海风大道'])
  assert.deepEqual(itineraries(0, 28, 0, true)[0].steps, [...routes[0].steps].reverse())
  assert.deepEqual(itineraries(0, 31, 2)[0].steps, [31, 0, 1, 2])
  assert.equal(itineraries(5, 0, 31).length, 5)
})
test('同一路障只列一条路线，选较大点数后在岔路改道仍走足点数', () => {
  const g = createGame(0, 12, seats)
  g.traps[32] = 'stop'
  const routes = rollRoutes(g)
  const blocked = routes.filter((route) => route.end === 32)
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
test('沿路引导记住指定支路，转向后按现位置重算，路过目的地后收起', () => {
  const [short, long] = itineraries(0, 0, 28)
  assert.equal(remainingRoute(0, long.steps, 4, false, [1, 2, 3, 4])[1], 5)
  assert.equal(remainingRoute(0, short.steps, 4, false, [1, 2, 3, 4])[1], 32)
  assert.equal(remainingRoute(0, short.steps, 5, false, [5]).length, 24)
  assert.deepEqual(remainingRoute(0, long.steps, 29, false, [27, 28, 29]), [])
  assert.deepEqual(remainingRoute(0, [1, 2, 3], 3, false, [3]), [])
  assert.deepEqual(remainingRoute(0, long.steps, 1, true, []), itineraries(0, 1, 28, true)[0].steps)
  const neon = itineraries(5, 7, 41)[0]
  assert.deepEqual(remainingRoute(5, neon.steps, 34, false, [32, 33, 34]), [34, 39, 40, 41])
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
  assert.equal(p.pos, 41)
  p.pos = 19
  g.phase = 'roll'
  g.used = false
  p.hand = ['back']
  act(g, { type: 'card', index: 0 })
  act(g, { type: 'settle' })
  assert.equal(g.phase, 'fork')
  assert.ok(g.reverse)
  assert.ok(act(g, { type: 'fork', index: 1 }))
  assert.equal(g.path[0], 36)
  const a = createGame(0, 12, seats)
  a.players[0].hand = ['stop']
  assert.deepEqual(targets(a, 'stop'), [1, 2, 3, 4, 5, 32, 6, 33])
  assert.ok(!act(a, { type: 'card', index: 0, target: 34 }))
  assert.ok(act(a, { type: 'card', index: 0, target: 33 }))
  assert.equal(a.traps[33], 'stop')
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
  assert.ok(act(g, { type: 'fork', index: galaxy.index }))
  act(g, { type: 'settle' })
  assert.equal(p.pos, 1)
  assert.equal(p.report.laps, 0)
  assert.ok(progress(7, g)[1].met)
  assert.ok(act(g, { type: 'buy' }))
  assert.deepEqual(g.lots[1], { owner: 0, level: 1 })
})
test('双方现金都归零时，仍在场的玩家获胜', () => {
  const g = createGame(0, 12, seats)
  for (const p of g.players) p.cash = 0
  g.players[0].out = true
  g.phase = 'next'
  act(g, { type: 'next' })
  assert.equal(g.phase, 'over')
  assert.equal(g.turn, 1)
})
test('路障中断移动，越过起点的奖励只结算一次，倒退不领', () => {
  const g = createGame(0, 12, seats)
  const p = g.players[0]
  p.pos = 31
  g.traps[1] = 'stop'
  assert.ok(act(g, { type: 'card', index: 0, target: 4 }))
  assert.deepEqual(g.path, [0, 1])
  assert.ok(act(g, { type: 'settle' }))
  assert.equal(p.cash, 4300)
  assert.equal(g.traps[1], undefined)
  assert.equal(act(g, { type: 'settle' }), false)
  g.phase = 'move'
  g.path = [0, 31]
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
  assert.ok(rent(g, 1) > assets(g, 0))
  g.phase = 'move'
  g.remaining = 1
  act(g, { type: 'settle' })
  assert.equal(p.out, true)
  assert.equal(g.lots[2].owner, -1)
  assert.equal(g.players[1].cash, 3200 + 5 + 360)
  act(g, { type: 'next' })
  assert.equal(g.phase, 'over')
  assert.equal(g.turn, 1)
})
test('购地预览按同色地段加成报价，购买后和变卖后重新计算', () => {
  const g = createGame(0, 12, seats)
  g.lots[1] = { owner: 0, level: 1 }
  g.players[0].pos = 2
  g.phase = 'land'
  const quote = rent(g, 2, 1)
  assert.equal(quote, 396)
  const buy = propertyChange(g, 2, 0)
  const first = rent(g, 1)
  act(g, { type: 'buy' })
  assert.equal(rent(g, 2), quote)
  assert.equal(buy.neighbors, 1)
  assert.equal(buy.extraRent, rent(g, 1) - first)
  assert.equal(buy.cash, g.players[0].cash)
  const sale = propertyChange(g, 1, 0, true)
  const total = assets(g, 0)
  g.phase = 'roll'
  act(g, { type: 'sell', index: 1 })
  assert.equal(rent(g, 2), 330)
  assert.equal(sale.extraRent, rent(g, 2) - quote)
  assert.equal(sale.gain, assets(g, 0) - total)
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
  assert.deepEqual(landing(g, [1]), { detail: '地雷 −400 · 租金 −275', warning: '需卖房' })
  assert.deepEqual(g, before)
  g.lots[1].owner = 0
  p.shares[0] = 0
  assert.deepEqual(landing(g, [1]), { detail: '地雷 −400 · 售价 500', warning: '需卖房 · 还差 300' })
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
test('过起点的护盾与逆行、遥控骰子腾出的空位都计入落点预览', () => {
  const g = createGame(2, 12, seats)
  g.lots[1] = { owner: 1, level: 3 }
  assert.match(landing(g, [0, 1]).detail, /起点 \+900 · 护盾免租/)
  g.reverse = true
  assert.equal(landing(g, [0]).detail, '逆行无奖励')
  const a = createGame(0, 12, seats)
  a.players[0].hand = ['steer', 'boost', 'shield', 'swap', 'mine', 'stop']
  assert.equal(landing(a, [1, 2, 3]).detail, '满手牌 +200')
  assert.equal(landing(a, [1, 2, 3], true).detail, '免费抽卡')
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
  act(g, { type: 'card', index: 0, target: 1 })
  assert.equal(cannon, '租金 600 → ' + rent(g, 1))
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
  const filled = structuredClone(g)
  filled.players[0].hand.push('mine')
  assert.equal(giftsFor(filled)[1].coins, 330)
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
