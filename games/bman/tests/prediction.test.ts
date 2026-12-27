import assert from 'node:assert/strict'
import test from 'node:test'
import { cellAt } from '../client/motion.ts'
import { localMotion } from '../client/prediction.ts'
import { H, TICK, W, type Player } from '../shared/world.ts'

const start = W + 1
const ms = 1000 / TICK
function setup() {
  const p = {
    cell: start, to: start, start: 0, until: 0, face: 2, dir: -1, queued: -1,
    speed: 0, vehicle: '', ack: 0, ackTick: 0, dashFx: 0,
  } as Player
  const g: Parameters<typeof localMotion>[0] = { now: 90, phase: 'play', grid: Array(W * H).fill('.'), gates: [], bombs: [] }
  return { g, p }
}

test('高延迟下按键立即起步，旧快照和同帧五个回包都不打断行走，松键后停在第三格', () => {
  const { g, p } = setup()
  const motion = localMotion(g, p, 0)
  motion.input(1, 1, 0)
  function receive(now: number, time: number) {
    if (now <= 100) return motion.snapshot({ ...g, now }, p, time)
    const steps = Math.floor((now - 101) / 7)
    const from = start + steps, tick = 101 + steps * 7
    const held = now <= 117
    motion.snapshot({ ...g, now }, { ...p, cell: from, to: steps === 3 ? from : from + 1,
      start: tick, until: steps === 3 ? 0 : tick + 7, dir: held ? 1 : -1,
      ack: held ? 1 : 2, ackTick: held ? 100 : 117 }, time)
  }
  let x = 1
  for (let i = 1; i <= 64; i++) {
    const t = i * ms / 2
    if (i === 34) motion.input(2, -1, t)
    if (i === 45) for (let now = 104; now <= 112; now += 2) receive(now, t)
    if (i % 4 === 0 && (i <= 24 || i >= 48)) receive(90 + i / 2, t)
    const frame = motion.frame(t)
    if (i <= 42) assert.ok(frame.x > x && frame.x - x <= .1, '不应卡住、倒走或跳格')
    else assert.equal(frame.x, 4)
    x = frame.x
  }
  assert.equal(p.cell, start, '预测只改变画面')
  assert.equal(p.dir, -1)
})

test('同方向放弹的回执延迟变化时，直行不会倒滑', () => {
  const { g, p } = setup()
  const motion = localMotion(g, p, 0)
  motion.input(1, 1, 0)
  let x = 1
  for (let i = 1; i <= 110; i++) {
    const t = i * ms / 2
    if (i === 30) motion.input(2, 1, t)
    if (i === 72) motion.input(3, 1, t)
    if (i % 4 === 0 && i >= 12) {
      const now = 96 + i / 2
      const [ack, ackTick] = now >= 138 ? [3, 136] : now >= 122 ? [2, 121] : [1, 100]
      const n = Math.floor((now - 101) / 7), tick = 101 + n * 7
      motion.snapshot({ ...g, now }, { ...p, dir: 1, cell: start + n, to: start + n + 1,
        start: tick, until: tick + 7, ack, ackTick }, t)
    }
    const frame = motion.frame(t)
    assert.ok(frame.x > x)
    x = frame.x
  }
})

test('轻点保留一步，转向时沿原路绕过石柱，不斜穿墙角', () => {
  const { g, p } = setup()
  const tap = localMotion(g, p, 0)
  tap.input(1, 1, 0)
  tap.input(2, -1, 5)
  assert.equal(tap.frame(520).x, 2)
  g.grid[start + W + 1] = '#'
  const turn = localMotion(g, p, 0)
  turn.input(1, 1, 0)
  turn.input(2, 2, 100)
  for (let t = 100; t < 660; t += 16) {
    const at = turn.frame(t)
    assert.ok(at.x === 3 || at.y === 1)
  }
  assert.ok(turn.frame(665).y > 1.8)
})

test('倒计时提前按键不会把等待时间算进行程，长时间没有回包时限制预测距离', () => {
  const { g, p } = setup()
  const motion = localMotion({ ...g, phase: 'count' }, p, 0)
  motion.input(1, 1, 100)
  motion.snapshot({ ...g, now: 150 }, { ...p, dir: 1, to: start + 1, start: 150, until: 157, ack: 1, ackTick: 95 }, 2000)
  assert.equal(motion.frame(2000).x, 1)
  assert.ok(motion.frame(2020).x > 1)
  const limit = motion.frame(3000)
  assert.ok(limit.x > 4 && limit.x < 5)
  assert.equal(motion.frame(5500).x, limit.x)
})

test('水路和载具遵守通行与速度规则，传送门只在确认后切到出口', () => {
  const { g, p } = setup()
  function move() {
    const motion = localMotion(g, p, 0)
    motion.input(1, 1, 0)
    return motion
  }
  g.grid[start + 1] = '~'
  assert.equal(move().frame(300).x, 1)
  p.vehicle = 'skiff'
  assert.equal(move().frame(2.5 * ms).x, 1.5)
  const ashore = localMotion(g, { ...p, cell: start + 1, to: start, start: 90, until: 96, face: 3 }, 0)
  assert.equal(cellAt(ashore.frame(3 * ms)), start)
  g.grid[start + 1] = '='
  p.vehicle = 'bike'
  assert.equal(move().frame(3 * ms).x, 1.5)
  const exit = start + 5 * W
  g.gates = [start + 1, exit]
  const motion = move()
  assert.equal(motion.frame(390).x, 2)
  motion.snapshot({ ...g, now: 102 }, { ...p, cell: exit, to: exit, dashFx: 109, ack: 1, ackTick: 95 }, 400)
  assert.equal(motion.frame(401).y, 6)
})

test('预测后才获知前方有炸弹，逐帧退回确认位置，不再重放已确认的按键', () => {
  const { g, p } = setup()
  const motion = localMotion(g, p, 0)
  motion.input(1, 1, 0)
  const before = motion.frame(190)
  assert.ok(before.x > 1.8)
  motion.snapshot({ ...g, now: 96, bombs: [{ cell: start + 1, owner: 2, time: 160 }] },
    { ...p, face: 1, dir: 1, ack: 1, ackTick: 95 }, 200)
  const corrected = motion.frame(206)
  assert.ok(corrected.x < before.x && before.x - corrected.x < .11)
  assert.equal(motion.frame(380).x, 1)
  motion.snapshot({ ...g, now: 98 }, { ...p, ack: 1, ackTick: 95 }, 400)
  assert.equal(motion.frame(500).x, 1)
})
