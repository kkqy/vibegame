import assert from 'node:assert/strict'
import test from 'node:test'
import { remoteMotion } from '../client/remote.ts'
import { H, TICK, W, type Enemy, type Game, type Player } from '../shared/world.ts'

function game(now: number, p: Partial<Player>) {
  return { now, players: [{ id: 2, dashFx: 0, ...p } as Player], enemies: [] as Enemy[] } as Game
}

test('陪练观战四倍快进时仍在两包之间连续移动，恢复原速后不再加速', () => {
  function moving(now: number, rate?: 4) {
    const start = now - now % 7, cell = W + 1 + start / 7
    const state = game(now, { bot: true, cell, to: cell + 1, start, until: start + 7, face: 1 })
    state.speed = rate
    return state
  }
  let g = moving(0)
  const motion = remoteMotion(g, 1, 0)
  let previous = 1
  for (let f = 1; f <= 60; f++) {
    const ms = f * 1000 / 60
    if (f % 2 === 0 && f <= 32) {
      g = moving(f * 2, f < 32 ? 4 : undefined)
      motion.snapshot(g, ms)
    } else if (f > 32 && f % 4 === 0) {
      g = moving(64 + (f - 32) / 2)
      motion.snapshot(g, ms)
    }
    motion.frame(ms)
    const x = motion.player(g.players[0]).x
    if (f >= 6 && f <= 32) assert.ok(x - previous > .22 && x - previous < .33)
    if (f >= 48) assert.ok(x - previous > .06 && x - previous < .1)
    previous = x
  }
})

test('提前收到拐弯和停步时，陪练先走到路口，转向后才停在终点', () => {
  const right = { bot: true, cell: W + 1, to: W + 2, face: 1, start: 0, until: 7 }
  const down = { bot: true, cell: right.to, to: 2 * W + 2, face: 2, start: 7, until: 14 }
  const motion = remoteMotion(game(0, right), 1, 0)
  motion.snapshot(game(6, right), 210)
  const turn = game(8, down)
  motion.snapshot(turn, 250)
  const before = motion.player(turn.players[0])
  assert.ok(before.x > 1 && before.x < 2)
  assert.equal(before.y, 1)
  assert.equal(before.face, 1)
  const stop = game(14, { ...down, cell: down.to })
  motion.snapshot(stop, 425)
  const after = motion.player(stop.players[0])
  assert.equal(after.x, 2)
  assert.ok(after.y > 1 && after.y < 2)
  assert.equal(after.face, 2)
  motion.frame(600)
  assert.deepEqual(motion.player(stop.players[0]), { x: 2, y: 2, face: 2, walking: false })
})

test('队友补转时更换同一路口的去向，已经迈出的距离沿原路收回', () => {
  const right = { cell: W + 2, to: W + 3, face: 1, start: 100, until: 106 }
  const down = { cell: W + 2, to: 2 * W + 2, face: 2, start: 102, until: 108 }
  const next = game(102, down)
  const motion = remoteMotion(game(100, right), 1, 0)
  motion.frame(120)
  const before = motion.player(next.players[0])
  assert.ok(before.x > 2.4)
  motion.snapshot(next, 120)
  const after = motion.player(next.players[0])
  assert.ok(Math.abs(after.x - before.x) < .0001)
  for (let t = 136; t <= 680; t += 16) {
    motion.frame(t)
    const at = motion.player(next.players[0])
    assert.ok(at.x === 2 || at.y === 1)
  }
  assert.equal(motion.player(next.players[0]).y, 2)
})

test('霜花命中后立即停在冻结格，不带着冰块继续走完旧路线', () => {
  const g = game(100, { cell: W + 5, to: W + 5, start: 0, until: 0, face: 2 })
  const walking = { id: 1, cell: W + 1, to: W + 2, face: 1, start: 98, until: 110, frozen: 0 } as Enemy
  g.enemies = [walking]
  const motion = remoteMotion(g, 1, 0)
  const frozen = { ...walking, cell: walking.to, start: 0, until: 0, frozen: 164 }
  motion.snapshot({ ...g, now: 104, enemies: [frozen] }, 140)
  for (const t of [140, 183, 245, 410]) {
    motion.frame(t)
    assert.deepEqual(motion.enemy(frozen), { x: 2, y: 1, face: 1, walking: false })
  }
})

test('封圈时立即丢弃岩石上的旧路线，圈内的其他玩家仍然平滑行走', () => {
  const edge = 11 * W + 11, safe = edge - W
  const g = game(1856, { hp: 2, cell: edge, to: safe, face: 0, start: 1856, until: 1863 })
  g.grid = Array(W * H).fill('.')
  g.mode = 'pvp'
  g.ring = 1
  g.players.push({ ...g.players[0], id: 3, cell: safe - 2, to: safe - 2 - W })
  const motion = remoteMotion(g, 1, 0)
  const stopped = { ...g.players[0], cell: safe, start: 0, until: 0 }
  const sealed = { ...g, now: 1860, grid: [...g.grid], players: [stopped, g.players[1]] }
  sealed.grid[edge] = '#'
  motion.snapshot(sealed, 65)
  assert.deepEqual(motion.player(sealed.players[0]), { x: 11, y: 10, face: 0, walking: false })
  const other = motion.player(sealed.players[1])
  assert.ok(other.y > 9.5 && other.y < 10)
})

test('断流 350 毫秒后同帧收到五包，人物沿已知路线限速追赶，同编号怪物独立行走', () => {
  function moving(now: number) {
    const start = now - now % 5, cell = W + 1 + start / 5
    const g = game(now, { cell, to: cell + 1, face: 1, start, until: start + 5 })
    g.enemies = [{ id: 2, cell: W + 1, to: 2 * W + 1, face: 2, start: 0, until: 21 } as Enemy]
    return g
  }
  let g = moving(0)
  const motion = remoteMotion(g, 1, 0)
  const x = () => motion.player(g.players[0]).x
  function receive(tick: number, time: number) {
    g = moving(tick)
    motion.snapshot(g, time)
  }
  receive(2, 96)
  motion.frame(111)
  const before = x()
  receive(4, 111)
  assert.equal(x(), before)
  receive(6, 200)
  motion.frame(550)
  assert.equal(x(), 3)
  const enemy = motion.enemy(g.enemies[0])
  assert.ok(enemy.y > 1.5 && enemy.y < 2)
  for (let tick = 8; tick <= 16; tick += 2) receive(tick, 550)
  assert.equal(x(), 3)
  assert.deepEqual(motion.enemy(g.enemies[0]), enemy)
  let previous = x()
  for (let tick = 17; tick <= 36; tick += .5) {
    const time = tick * 1000 / TICK
    if (tick % 2 === 0) receive(tick, time)
    motion.frame(time)
    assert.ok(x() > previous && x() - previous <= .17)
    previous = x()
  }
  assert.ok(Math.abs(x() - (1 + (g.now - 2) / 5)) < .1)
})

test('回包迟到时逐渐走完最后一段，不提前停住也不越过未知路口', () => {
  const g = game(0, { cell: W + 1, to: W + 2, face: 1, start: 0, until: 7 })
  const motion = remoteMotion(g, 1, 0)
  let x = 1
  for (let frame = 1; frame <= 21; frame++) {
    motion.frame(frame * 1000 / 60)
    const at = motion.player(g.players[0])
    assert.ok(at.x > x && at.x <= 2)
    x = at.x
  }
  motion.frame(500)
  assert.deepEqual(motion.player(g.players[0]), { x: 2, y: 1, face: 1, walking: false })
})

test('冲刺或传送立即切到落点，不重播之前的移动', () => {
  const motion = remoteMotion(game(0, { cell: W + 1, to: W + 2, face: 1, start: 0, until: 7 }), 1, 0)
  const dash = game(2, { cell: W + 5, to: W + 5, face: 1, start: 0, until: 0, dashFx: 11 })
  motion.snapshot(dash, 67)
  assert.equal(motion.player(dash.players[0]).x, 5)
  const gate = game(4, { cell: 6 * W + 5, to: 6 * W + 6, face: 1, start: 4, until: 11, dashFx: 12 })
  motion.snapshot(gate, 135)
  assert.deepEqual(motion.player(gate.players[0]), { x: 5, y: 6, face: 1, walking: true })
})
