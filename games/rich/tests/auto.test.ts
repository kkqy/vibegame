import assert from 'node:assert/strict'
import { test } from 'node:test'
import { act, assets, autoAction, createGame, trapSites } from '../shared/game.ts'
import { boards } from '../shared/world.ts'

const seats = [
  { id: -1, name: '一号', hero: 0 },
  { id: -2, name: '二号', hero: 1 },
]

test('各档电脑在对手前方且离自己较远的格子埋雷，玩家仍可手动选择近处', () => {
  for (const [difficulty, minSteps] of [4, 5, 6].entries()) {
    const g = createGame(2, 12, seats, difficulty)
    g.traded = true
    // 固定到选中最近候选格的序列，休闲档还要先决定是否出牌。
    g.seed = difficulty === 0 ? 681 : 1972
    g.players[0].hand = ['mine']
    g.players[1].pos = 3
    const a = autoAction(g)
    assert.equal(a.type, 'card')
    assert.equal(trapSites(g).get(a.target!)?.steps, minSteps)
    g.players[0].cash = 399
    assert.equal(autoAction(g).type, 'roll')
    assert.ok(act(g, { type: 'card', index: 0, target: 1 }))
  }
})

test('对手受阻、正在路口或已走完最后一轮时，不为他埋雷', () => {
  const g = createGame(2, 12, seats)
  g.turn = 1
  g.players[1].hand = ['mine']
  g.players[0].pos = 3
  g.traps[4] = 'stop'
  assert.equal(autoAction(g).type, 'roll')
  delete g.traps[4]
  g.players[0].pos = 6
  assert.equal(autoAction(g).type, 'roll')
  g.players[0].pos = 3
  g.round = g.limit
  assert.equal(autoAction(g).type, 'roll')
  g.players[0].pos = 0
  g.players[1].hand.push('swap')
  assert.equal(autoAction(g).type, 'roll')
})

test('唯一出口被拦时保留遥控骰子和火箭背包，可倒退、走支路或手动用卡', () => {
  for (const difficulty of [1, 2]) {
    const g = createGame(0, 12, seats, difficulty)
    g.round = 2
    g.traded = true
    const p = g.players[0]
    p.hand = ['steer', 'boost']
    g.traps[1] = 'stop'
    assert.equal(autoAction(g).type, 'roll')
    g.traps[1] = 'mine'
    p.hand.push('back')
    assert.equal(autoAction(g).index, 2)
    assert.ok(act(structuredClone(g), { type: 'card', index: 0, target: 6 }))
    p.pos = 4
    p.hand = ['boost']
    g.traps[5] = 'mine'
    assert.equal(autoAction(g).type, 'card')
  }
})

test('必停在高租金地块时先用盾，地雷仍先扣钱，另有支路时照常用卡', () => {
  for (const difficulty of [1, 2]) {
    const g = createGame(3, 40, seats, difficulty)
    g.traded = true
    const p = g.players[0]
    p.hand = ['magnet', 'shield']
    g.lots[1] = { owner: 1, level: 4 }
    g.lots[7] = { owner: 1, level: 4 }
    g.traps[1] = 'mine'
    g.traps[7] = 'stop'
    p.pos = 6
    assert.equal(autoAction(g).index, 0)
    p.pos = 0
    p.cash = 399
    assert.equal(autoAction(g).index, 0)
    p.cash = 400
    assert.ok(act(structuredClone(g), { type: 'card', index: 0 }))
    assert.deepEqual(autoAction(g), { type: 'card', index: 1 })
    for (let i = 0; i < 3; i++) assert.ok(act(g, autoAction(g)))
    assert.equal(p.cash, 0)
    assert.equal(p.report.shielded, 1)
    assert.equal(p.out, false)
  }
})

test('标准档末轮不把买地、加盖的本金当收益，遥控骰和岔路都能选宝藏', () => {
  const g = createGame(0, 12, [seats[1], seats[0]], 1)
  g.traded = true
  const p = g.players[0]
  p.pos = 2
  p.hand = ['steer']
  g.lots[7] = { owner: 0, level: 1 }
  g.round = 11
  g.seed = 0
  assert.equal(autoAction(g).target, 5)
  g.round = 12
  g.seed = 0
  const before = assets(g, 0)
  const a = autoAction(g)
  assert.equal(a.target, 4)
  assert.ok(act(g, a))
  while (g.phase === 'move' || g.phase === 'fork') assert.ok(act(g, autoAction(g)))
  assert.equal(p.pos, 6)
  assert.ok(assets(g, 0) >= before + 350)

  // 走主路能以九折买下珊瑚街区地皮，增值 80；另一条路能拿到至少 350。
  p.pos = 56
  g.phase = 'fork'
  g.remaining = 2
  assert.equal(autoAction(g).index, 1)
})

test('末轮遥控骰按出牌后空位区分用不上的卡和能折现的邀约', () => {
  for (const difficulty of [1, 2]) {
    // 奶油路走 5 步能领 150，走 4 步可抽卡。可可湾附近的邀约会给两张卡。
    for (const [pos, held, steps, coins] of [[1, 6, 5, 150], [15, 5, 6, 150], [15, 6, 3, 160]]) {
      const g = createGame(3, 40, seats, difficulty)
      g.traded = true
      g.round = g.limit
      g.seed = 2
      const p = g.players[0]
      p.pos = pos
      p.cash = 100
      p.hand = Array(held).fill('steer')
      const a = autoAction(g)
      assert.equal(a.target, steps)
      assert.ok(act(g, a))
      assert.ok(act(g, { type: 'settle' }))
      if (g.phase === 'visit') assert.ok(act(g, autoAction(g)))
      assert.equal(p.cash, 100 + coins)
    }
  }
})

test('有把握过起点时不掉头，过圈后仍可能破产才用回头箭', () => {
  for (const difficulty of [1, 2]) {
    const g = createGame(3, 12, [seats[1], seats[0]], difficulty)
    const p = g.players[0]
    p.pos = boards[3][0].back[0]
    p.cash = 5000
    p.hand = ['back']
    g.traded = true
    for (const i of [1, 2, 4]) g.lots[i] = { owner: 1, level: 4 }
    const seed = g.seed
    assert.equal(autoAction(g).type, 'roll')
    assert.equal(g.seed, seed)
    p.cash = 1000
    assert.equal(autoAction(g).type, 'card')
  }
})

test('正反支出相同且倒退碰不到起点时，末轮前保留回头箭', () => {
  for (const level of [1, 2]) {
    const g = createGame(3, 12, seats, level)
    g.traded = true
    const p = g.players[0]
    p.hand = ['back']
    p.shields = 1
    p.pos = 56
    g.round = 11
    assert.equal(autoAction(g).type, 'roll')
    g.round = 12
    assert.equal(autoAction(g).type, 'card')
  }
})

test('换位前按卖股和卖房可得金额判断破产风险，能付租时避开必踩的雷', () => {
  for (const difficulty of [1, 2]) {
    const g = createGame(0, 12, seats, difficulty)
    g.traded = true
    const p = g.players[0]
    p.pos = 6
    p.cash = 400
    p.hand = ['swap']
    g.players[1].pos = 7
    g.lots[5] = { owner: 0, level: 1 }
    g.lots[7] = { owner: 1, level: 4 }
    g.traps[8] = 'mine'
    // 面对 1250 租金，可变现的金币从 1160 增至 1260。
    p.shares[0] = 4
    assert.deepEqual(autoAction(g), { type: 'card', index: 0, target: 1 })
    p.shares[0]++
    assert.equal(autoAction(g).type, 'roll')
    assert.ok(act(g, { type: 'card', index: 0, target: 1 }))
  }
})

test('电脑放路障避开维修站、对手房产和会把自己送去交租的传送门', () => {
  for (const difficulty of [0, 1, 2]) {
    const g = createGame(7, 40, seats, difficulty)
    g.traded = true
    const p = g.players[0]
    p.pos = 15
    p.hand = ['stop']
    p.shields = 1
    for (const i of [1, 17]) g.lots[i] = { owner: 1, level: 3 }
    for (const i of trapSites(g).keys()) {
      if (![16, 17, 91].includes(i)) g.traps[i] = 'stop'
    }
    // 固定休闲电脑本回合愿意用卡，避免因随机留牌而误判。
    g.seed = 681
    assert.equal(autoAction(g).type, 'roll')
    delete g.traps[88]
    g.seed = 681
    assert.deepEqual(autoAction(g), { type: 'card', index: 0, target: 88 })
    assert.ok(act(g, { type: 'card', index: 0, target: 16 }))
  }
})

test('末轮电脑不再花钱买用不了的牌，玩家仍可选择购买', () => {
  const g = createGame(0, 12, seats)
  g.phase = 'shop'
  g.sale = ['steer']
  g.players[0].hand = []
  for (const difficulty of [0, 1, 2]) {
    g.round = g.limit - 1
    assert.equal(autoAction(g, difficulty).type, 'shop')
    g.round++
    assert.equal(autoAction(g, difficulty).type, 'pass')
  }
  g.players[0].cash = 300
  assert.ok(act(g, { type: 'shop', index: 0 }))
  assert.equal(g.events[0].text, '一号 买了遥控骰子，支付 300，剩余 0 金币')
})

test('商店首选已有足够张数时保留现金，计算免租盾时还要加上已生效的次数', () => {
  const g = createGame(0, 12, seats)
  g.phase = 'shop'
  g.round = 10
  g.sale = ['shield', 'steer']
  const p = g.players[0]
  p.hand = ['shield']
  assert.deepEqual(autoAction(g), { type: 'shop', index: 0 })
  p.shields = 1
  for (const level of [1, 2]) assert.equal(autoAction(g, level).type, 'pass')
  assert.equal(autoAction(g, 0).type, 'shop')
  g.sale = ['magnet', 'steer']
  p.hand = ['magnet', 'magnet']
  assert.equal(autoAction(g).type, 'pass')
  assert.ok(act(g, { type: 'shop', index: 0 }))
  assert.equal(p.hand.length, 3)
})

test('标准档只剩三次行动时不再买雷，也不换购其他卡，手上的雷仍可用', () => {
  const g = createGame(2, 12, seats)
  g.phase = 'shop'
  g.sale = ['mine', 'steer']
  g.players[0].hand = []
  g.round = 8
  assert.deepEqual(autoAction(g), { type: 'shop', index: 0 })
  g.round = 9
  assert.deepEqual(autoAction(g), { type: 'pass' })
  assert.deepEqual(autoAction(g, 0), { type: 'shop', index: 0 })
  assert.deepEqual(autoAction(g, 2), { type: 'shop', index: 1 })
  assert.ok(act(g, { type: 'shop', index: 0 }))
  g.phase = 'roll'
  g.traded = true
  g.seed = 1972
  g.players[1].pos = 3
  assert.deepEqual(autoAction(g), { type: 'card', index: 0, target: 5 })
})

test('星环港湾选路先看入口地雷，再算跃迁后的租金和护盾', () => {
  for (const difficulty of [1, 2]) {
    const g = createGame(7, 40, seats, difficulty)
    const p = g.players[0]
    p.pos = 15
    p.cash = 500
    g.phase = 'fork'
    g.remaining = 1
    g.lots[1] = { owner: 1, level: 4 }
    assert.equal(autoAction(g).index, 1)
    p.shields = 1
    g.traps[1] = 'mine'
    assert.equal(autoAction(g).index, 0)
    g.traps[16] = 'mine'
    assert.equal(autoAction(g).index, 1)
    delete g.traps[16]
    assert.ok(act(g, autoAction(g)) && act(g, autoAction(g)))
    assert.equal(p.pos, 1)
    assert.equal(p.cash, 500)
    assert.equal(p.shields, 0)
    assert.equal(g.traps[1], 'mine')
  }
})
