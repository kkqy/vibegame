import assert from 'node:assert/strict'
import test from 'node:test'
import { frameReader } from '../shared/protocol.ts'
import type { Enemy, Event, Game, Player } from '../shared/world.ts'

test('炸弹消失后不改写上一帧，换局不继承练习状态', () => {
  const read = frameReader()
  const start = { now: 10, tutorial: 'practice', bombs: [{ cell: 48 }], grid: ['+'] } as Game
  read({ type: 'game', state: start })
  const blast = read({ type: 'frame', state: { now: 12, bombs: [], grid: ['.'] } })
  read({ type: 'info', message: '干得漂亮！' })
  const next = read({ type: 'frame', state: { now: 14 } })
  assert.deepEqual(start.bombs, [{ cell: 48 }])
  assert.deepEqual(blast, { type: 'game', state: { now: 12, tutorial: 'practice', bombs: [], grid: ['.'] } })
  assert.deepEqual(next, { type: 'game', state: { now: 14, tutorial: 'practice', bombs: [], grid: ['.'] } })
  read({ type: 'game', state: { now: 0, mode: 'story' } as Game })
  assert.deepEqual(read({ type: 'frame', state: { now: 2 } }), { type: 'game', state: { now: 2, mode: 'story' } })
})

test('连续移动只合并变化的字段，零值生效，完整换人会清掉旧的陪练标记', () => {
  const read = frameReader()
  const walker = { id: 1, cell: 48, to: 49, dir: 1, shield: 1, vehicle: 'skiff' } as Player
  const bot = { id: -1, bot: true, cell: 31 } as Player
  read({ type: 'game', state: { players: [walker, bot] } as Game })
  const step = read({ type: 'frame', state: { players: [{ cell: 49, dir: 0, shield: 0 }, null] } })
  const next = { ...walker, cell: 49, dir: 0, shield: 0 }
  const guest = { id: 2, cell: 31 } as Player
  const joined = read({ type: 'frame', state: { players: [{ vehicle: '', ack: 9 }, guest] } })
  assert.deepEqual(joined, { type: 'game', state: { players: [{ ...next, vehicle: '', ack: 9 }, guest] } })
  assert.deepEqual(step, { type: 'game', state: { players: [next, bot] } })
  assert.equal(walker.shield, 1)
})

test('同时推进角色和爆风时，复用未动的队友，移除旧特效，不重放仍在场的特效', () => {
  const read = frameReader()
  const idle = { id: 2, cell: 17 } as Player
  const walking = { id: 1, cell: 16 } as Player
  const frozen = { id: 8, cell: 20 } as Enemy
  const events = [1, 2, 3, 4].map(id => ({ id }) as Event)
  const start = { players: [walking, idle], enemies: [frozen], events: events.slice(0, 3) } as Game
  read({ type: 'game', state: start })
  const moved = { ...walking, cell: 31 }
  const frame = read({ type: 'frame', keepEvents: 2, state: { players: [moved, null], enemies: [null], events: [events[3]] } })
  assert.deepEqual(frame, { type: 'game', state: { players: [moved, idle], enemies: [frozen], events: events.slice(1) } })
  const end = read({ type: 'frame', keepEvents: 1, state: { enemies: [], events: [] } })
  assert.deepEqual(end, { type: 'game', state: { players: [moved, idle], enemies: [], events: events.slice(3) } })
  assert.equal(start.players[0].cell, 16)
  assert.deepEqual(start.events, events.slice(0, 3))
})
