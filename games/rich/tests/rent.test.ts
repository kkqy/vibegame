import assert from 'node:assert/strict'
import { test } from 'node:test'
import { act, baseRent, createGame, rent, rentRow } from '../shared/game.ts'

const seats = [
  { id: 1, name: '甲', hero: 0 },
  { id: 2, name: '乙', hero: 1 },
]

test('买下缺口才会连排，升级只替换一栋的租金，卖出后两侧各自计费', () => {
  const g = createGame(5, 12, seats)
  for (const i of [1, 3, 4, 8]) g.lots[i] = { owner: 1, level: 1 }
  assert.equal(rent(g, 1), 286)
  assert.equal(rent(g, 2), 0)
  assert.equal(rent(g, 2, 1), 358)
  assert.deepEqual(rentRow(g, 2, 1), [1, 2, 3, 4])
  const preview = rent(g, 2, 1, 1)
  assert.equal(preview, 286 + 358 + 429 + 286)
  assert.deepEqual(rentRow(g, 3), [3, 4])

  g.turn = 1
  g.players[1].pos = 2
  g.phase = 'land'
  assert.ok(act(g, { type: 'buy' }))
  for (const i of [1, 2, 3, 4]) assert.equal(rent(g, i), preview)
  assert.equal(rent(g, 2, 2), preview - 358 + 650)
  g.phase = 'roll'
  assert.ok(act(g, { type: 'sell', index: 2 }))
  assert.equal(rent(g, 1), 286)
  assert.equal(rent(g, 4), 429 + 286)
  g.lots[2] = { owner: 0, level: 4 }
  assert.deepEqual(rentRow(g, 3), [3, 4])
  assert.equal(rent(g, 1), 286)
})

test('霓虹都市逐栋取整，拐角另一街区和同区别排不计入，走过不扣款，整排只免一次', () => {
  const g = createGame(5, 12, seats)
  const [p, q] = g.players
  for (const i of [10, 14, 15, 16, 26]) g.lots[i] = { owner: 1, level: 1 }
  g.lots[14].level = 2
  assert.deepEqual([14, 15, 16].map((i) => baseRent(5, i, g.lots[i].level)), [780, 501, 358])
  for (const i of [14, 15, 16]) assert.equal(rent(g, i), 1639)
  function land(...path: number[]) {
    g.phase = 'move'
    g.path = path
    g.remaining = path.length
    assert.ok(act(g, { type: 'settle' }))
  }
  p.shields = 1
  land(14, 15, 16, 17)
  assert.equal(p.shields, 1)
  land(14, 15)
  assert.equal(g.events[0].text, '蓝调街（3 栋连排） · 甲 用护盾免付租金 1639')
  assert.equal(p.shields, 0)
  land(14, 15, 16)
  assert.deepEqual([p.cash, q.cash], [1561, 4839])
  land(14)
  assert.ok(p.out)
  assert.equal(g.events[1].text, '蓝调路（3 栋连排） · 甲 向 乙 支付租金 1561（应付 1639）')
  assert.deepEqual([p.report.paid, q.report.collected], [3200, 3200])
})
