import assert from 'node:assert/strict'
import test from 'node:test'
import { alerts } from '../shared/combat.ts'
import type { Game } from '../shared/world.ts'

const game: Pick<Game, 'mode' | 'now' | 'bombs' | 'warnings'> = {
  mode: 'story', now: 100,
  bombs: [
    { cell: 16, owner: 2, time: 115, cells: [16, 17] },
    { cell: 17, owner: 1, time: 166, trigger: 115, cells: [17, 18] },
    { cell: 19, owner: 1, time: 160 },
  ],
  warnings: [{ kind: 'echo', owner: 2, time: 111, cells: [17, 18, 19] }],
}

test('合作时按各自视角标记连锁，队友的早期余震不遮挡自己的危险格', () => {
  const mine = alerts(game, 1, true)
  assert.equal(mine.get(16)?.danger, false)
  assert.deepEqual(mine.get(17), { kind: 'bomb', time: 115, danger: true })
  assert.equal(mine.get(18)?.time, 115)
  assert.equal(alerts(game, 2, true).get(17)?.time, 111)
  assert.equal(alerts({ ...game, mode: 'pvp' }, 1, true).get(16)?.danger, true)
})

test('关闭爆风预警时仍保留余震、封圈和怪物警示', () => {
  const zones = alerts({ ...game, warnings: [
    ...game.warnings,
    { kind: 'fire', owner: -1, time: 130, cells: [17] },
    { kind: 'seal', owner: -1, time: 120, cells: [18] },
  ] }, 1, false)
  assert.equal(zones.has(16), false)
  assert.equal(zones.get(17)?.kind, 'fire')
  assert.equal(zones.get(18)?.kind, 'seal')
  assert.equal(zones.get(19)?.kind, 'echo')
})
