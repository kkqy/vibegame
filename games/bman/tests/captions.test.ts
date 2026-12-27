import assert from 'node:assert/strict'
import test from 'node:test'
import { captions } from '../client/captions.ts'
import type { Event } from '../shared/world.ts'

test('同格放弹和触发护身分开提示，角色走到另一侧后文字不跳回去', () => {
  const labels = captions(480, 416)
  const bomb: Event = { id: 9, type: 'plant', tick: 31, cell: 114, label: '星纹扩散' }
  const charm: Event = { id: 10, type: 'pickup', tick: 31, cell: 114, label: '猫爪护身' }
  labels.frame(31)
  labels.avoid(304, 240, true)
  const a = labels.place(bomb, 304, 240, 26)
  const b = labels.place(charm, 304, 240, 26)
  assert.ok(Math.abs(a.x - b.x) >= 52 || Math.abs(a.top - b.top) >= 17)
  labels.frame(36)
  labels.avoid(a.x, 240, true)
  assert.deepEqual(labels.place(bomb, 304, 240, 26), { x: a.x, top: a.top - 4 })
  assert.deepEqual(labels.place(charm, 304, 240, 26), { x: b.x, top: b.top - 4 })
})

test('练习岛右侧拾车时整行文字留在画面内，避开角色和头顶提示', () => {
  const labels = captions(224, 160)
  const ride: Event = { id: 1, type: 'ride', tick: 1, cell: 20 }
  labels.frame(1)
  labels.avoid(176, 48, true)
  const { x, top } = labels.place(ride, 176, 48, 26)
  assert.ok(x - 26 >= 0 && x + 26 <= 176 - 13)
  assert.ok(top >= 0 && top + 17 <= 160)
})

test('首领伤害避开血条和玩家预警，怪物挤满画面时仍先让出玩家位置', () => {
  const hit: Event = { id: 3, type: 'hit', tick: 12, cell: 97, label: '−1' }
  for (const crowded of [false, true]) {
    const labels = captions(480, 416)
    labels.frame(12)
    labels.avoidEnemy(240, 208, 44, 163)
    labels.avoid(272, 208, true)
    if (crowded) {
      for (const y of [145, 190, 235]) labels.avoidEnemy(206, y, 44, y - 45)
    }
    const { x, top } = labels.place(hit, 240, 208, 8)
    assert.ok(x + 8 <= 259 || top + 17 <= 168 || top >= 218)
    if (!crowded) assert.ok(x + 8 <= 218 || top + 17 <= 163)
  }
})
