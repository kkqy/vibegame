import test from 'node:test'
import assert from 'node:assert/strict'
import { type Relic, relics } from '../shared/content.ts'
import { remainingRolls, nextStats, type Player } from '../shared/world.ts'

test('倒下时先领取遗物再复活，下一关不会叠加两次恢复', () => {
  const p = { hp: 0, maxHp: 4, shield: 0, cards: ['bubble'] } as Player
  assert.deepEqual(nextStats(p), { hp: 2, maxHp: 4, shield: 1 })
  assert.deepEqual(nextStats(p, 'milk'), { hp: 2, maxHp: 5, shield: 1 })
  assert.deepEqual(nextStats(p, 'rest'), { hp: 4, maxHp: 4, shield: 2 })
  assert.deepEqual(nextStats(p, 'guard'), { hp: 2, maxHp: 4, shield: 3 })
})

test('无尽模式满血且铃铛能补满护盾时，刷新提示只看有收益的新选项', () => {
  const g = { mode: 'endless', floor: 30 } as const
  const cards = (Object.keys(relics) as Relic[]).filter(k => relics[k].tier > 0)
  const p = { fire: 7, speed: 3, capacity: 5, hp: 8, maxHp: 8, shield: 2, cards, options: ['charge'] } as Player
  assert.equal(remainingRolls(g, p), 0)
  p.hp--
  assert.equal(remainingRolls(g, p), 1)
  p.options.push('rest')
  assert.equal(remainingRolls(g, p), 0)
  p.shield--
  assert.equal(remainingRolls(g, p), 1)
})

test('刷新时按下一关判断罐头和铃铛是否在候选池中', () => {
  // 排除其它候选，单独检查这两件遗物对刷新提示的影响。
  const cards = (Object.keys(relics) as Relic[]).filter(k => relics[k].tier > 0)
  const p = { fire: 7, speed: 3, capacity: 5, hp: 8, maxHp: 8, shield: 3, cards, options: [] as Relic[] } as Player
  assert.equal(remainingRolls({ mode: 'story', floor: 1 }, p), 0)
  assert.equal(remainingRolls({ mode: 'story', floor: 2 }, p), 1)
  assert.equal(remainingRolls({ mode: 'endless', floor: 1 }, p), 1)
  p.cards = p.cards.filter(k => k !== 'bubble')
  p.options.push('charge')
  assert.equal(remainingRolls({ mode: 'story', floor: 11 }, p), 0)
  assert.equal(remainingRolls({ mode: 'story', floor: 10 }, p), 1)
  assert.equal(remainingRolls({ mode: 'endless', floor: 11 }, p), 1)
  p.shield--
  p.options.push('guard', 'rest')
  assert.equal(remainingRolls({ mode: 'story', floor: 11 }, p), 0)
  assert.equal(remainingRolls({ mode: 'story', floor: 10 }, p), 1)
})

test('满血且开场两层盾时，午睡和琥珀互换不值得刷新，受伤后午睡仍能回血', () => {
  const g = { mode: 'endless', floor: 32 } as const
  const cards = (Object.keys(relics) as Relic[]).filter(k => relics[k].tier > 0)
  const p = { fire: 7, speed: 3, capacity: 5, hp: 7, maxHp: 7, shield: 1, cards, options: ['rest','milk','charge'] } as Player
  assert.equal(remainingRolls(g, p), 0)
  p.options[0] = 'guard'
  assert.equal(remainingRolls(g, p), 0)
  p.hp--
  assert.equal(remainingRolls(g, p), 1)
})

test('最终战前的铃铛和满血午睡只补一层盾，琥珀能补更多时仍提供刷新', () => {
  const g = { mode: 'story', floor: 11 } as const
  const cards = (Object.keys(relics) as Relic[]).filter(k => relics[k].tier > 0 && k !== 'bubble')
  const p = { fire: 7, speed: 3, capacity: 5, hp: 8, maxHp: 8, shield: 0, cards, options: ['bubble','charge','guard'] } as Player
  assert.equal(remainingRolls(g, p), 0)
  p.options[0] = 'rest'
  assert.equal(remainingRolls(g, p), 0)
  p.options.pop()
  assert.equal(remainingRolls(g, p), 1)
})

test('新收益只够一组时不预告第二次刷新，午睡和琥珀同效只算一次', () => {
  const g = { mode: 'endless', floor: 32 } as const
  const cards = (Object.keys(relics) as Relic[]).filter(k => relics[k].tier > 0)
  const p = { fire: 6, speed: 2, capacity: 4, hp: 7, maxHp: 7, shield: 1, cards,
    options: ['milk','charge','pack'] } as Player
  assert.equal(remainingRolls(g, p), 1)
  p.hp--
  assert.equal(remainingRolls(g, p), 2)
})

test('第二次刷新要有本关没出现过的收益，用完两次不再显示刷新入口', () => {
  const g = { mode: 'endless', floor: 29 } as const
  const cards = (Object.keys(relics) as Relic[]).filter(k => relics[k].tier > 0)
  const p = { fire: 6, speed: 2, capacity: 4, hp: 7, maxHp: 7, shield: 1, cards,
    options: ['milk','charge','pack'], skipped: [['rest','sprint','fire']] } as Player
  assert.equal(remainingRolls(g, p), 0)
  p.hp--
  assert.equal(remainingRolls(g, p), 1)
  p.skipped!.push(p.options)
  p.options = ['guard','fire','charge']
  p.cards = []
  assert.equal(remainingRolls(g, p), 0)
})
