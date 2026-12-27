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
    id: 1, speed: 0, capacity: 2, vehicle: '', ack: 0, ackTick: 0, dash: 0, dashFx: 0,
  } as Player
  const g: Parameters<typeof localMotion>[0] = { now: 90, phase: 'play', grid: Array(W * H).fill('.'), gates: [], bombs: [], vehicles: [], fires: [] }
  return { g, p }
}

test('爆风预警跟随输入回执，停下后再次起步也不推迟已亮起的预警', () => {
  const { g, p } = setup()
  const motion = localMotion(g, p, 0)
  motion.input(1, -1, 0, 'bomb')
  motion.snapshot({ ...g, now: 96 }, { ...p, ack: 1, ackTick: 95 }, 6 * ms)
  motion.frame(6 * ms)
  assert.equal(Math.round(motion.warningTick), 102)
  motion.input(2, 1, 6 * ms)
  motion.frame(7 * ms)
  assert.equal(Math.round(motion.warningTick), 102)
  motion.frame(100 * ms)
  assert.equal(motion.warningTick, 96 + 24)
})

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

test('重连后续按原方向，落地前松键不会多走一格，新点按仍会排队', () => {
  const { g, p } = setup()
  const moving = { ...p, to: start + W, start: 86, until: 93 }
  const held = localMotion(g, moving, 0)
  held.input(1, 2, 0, 'hold')
  held.input(2, -1, 2 * ms)
  assert.equal(held.frame(400).y, 2)
  const tap = localMotion(g, moving, 0)
  tap.input(1, 2, 0)
  tap.input(2, -1, 2 * ms)
  assert.equal(tap.frame(400).y, 3)
  const walking = localMotion(g, moving, 0)
  walking.input(1, 2, 0, 'hold')
  assert.ok(walking.frame(400).y > 3)
})

test('倒计时提前按键不会把等待时间算进行程，长时间没有回包时限制预测距离', () => {
  const { g, p } = setup()
  const released = localMotion({ ...g, phase: 'count' }, p, 0)
  released.input(1, 1, 100)
  released.input(2, -1, 150)
  released.snapshot({ ...g, now: 150 }, p, 2000)
  assert.equal(released.frame(2180).x, 1)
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

test('放弹先显示一次落点，旧回包不撤销，确认后只留下真实炸弹', () => {
  const { g, p } = setup()
  const motion = localMotion(g, p, 0)
  motion.input(1, -1, 0, 'bomb')
  assert.deepEqual(motion.frame(16).placed, [start])
  motion.input(2, -1, 20, 'bomb')
  motion.snapshot({ ...g, now: 92 }, p, 90)
  assert.deepEqual(motion.frame(100).placed, [start])
  assert.deepEqual(g.bombs, [])
  const bombs = [{ cell: start, owner: p.id, time: 160 }]
  motion.snapshot({ ...g, now: 96, bombs }, { ...p, ack: 1, ackTick: 94 }, 200)
  assert.equal(motion.frame(205).placed, undefined)
})

test('临到路口才转弯时，先等转向回执，不能提前把气垫艇和炸弹画到另一条路', () => {
  const { g, p } = setup()
  const corner = start + 1
  g.grid[corner + W] = '_'
  g.grid[corner + W + 1] = '+'
  Object.assign(p, { vehicle: 'skiff', dir: 1, face: 1, speed: 1, to: corner, start: 85, until: 91 })
  const m = localMotion(g, p, 0)
  m.input(1, 2, ms)
  m.input(2, 2, ms * 7, 'bomb')
  m.input(3, 2, ms * 7, 'dash')
  const pending = m.frame(ms * 7.25)
  assert.equal(pending.placed, undefined)
  assert.equal(pending.preparing, 'dash')
  assert.equal(cellAt(pending), corner)
  // 转向实际晚一帧，玩家先向右走了一格，正对木箱，不能向下跨崖。
  m.snapshot({ ...g, now: 92 }, { ...p, ack: 1, ackTick: 91, dir: 2, cell: corner, to: corner + 1, start: 91, until: 97 }, ms * 7.5)
  assert.equal(m.frame(ms * 8).pendingDash, undefined)
})

test('放弹按下时接近半格，即使取整后落点明确也只给出按键反馈', () => {
  const { g, p } = setup()
  const m = localMotion(g, { ...p, speed: 2, dir: 1, face: 1, start: 90, until: 95, to: start + 1 }, 0)
  m.input(1, 1, ms * 4.65, 'bomb')
  const frame = m.frame(ms * 5.2)
  assert.equal(frame.placed, undefined)
  assert.equal(frame.preparing, 'bomb')
})

test('连续走向艇和水道，确认前只走到岸边，队友拿走艇后仍在陆地', () => {
  const { g, p } = setup()
  const bank = start + 1
  g.grid[bank + 1] = '~'
  g.vehicles.push({ cell: bank, kind: 'skiff' })
  Object.assign(p, { to: bank, face: 1, dir: 1, start: 87, until: 94 })
  const motion = localMotion(g, p, 0)
  const near = motion.frame(5 * ms)
  assert.ok(near.x > 2 && near.walking)
  const waiting = motion.frame(8 * ms)
  assert.ok(waiting.x > near.x && waiting.x < 2.5)
  assert.equal(cellAt(waiting), bank)
  motion.snapshot({ ...g, now: 94, vehicles: [] }, { ...p, cell: bank }, 8 * ms)
  for (let t = 8.5; t <= 13; t += .5) assert.equal(cellAt(motion.frame(t * ms)), bank)
  assert.equal(motion.frame(14 * ms).x, 2)
})

test('岸边转向回包改道时，步行不能经过艇旁的水格', () => {
  const { g, p } = setup()
  const bank = start + 1 + W
  g.grid[bank + 1] = '~'
  g.vehicles.push({ cell: bank, kind: 'skiff' })
  const motion = localMotion(g, { ...p, cell: start + 2, to: start + 2 }, 0)
  motion.frame(6 * ms)
  motion.snapshot({ ...g, now: 91 }, { ...p, cell: start + 1, to: bank, start: 88, until: 95, dir: 1 }, 6 * ms)
  for (let t = 6.5; t <= 18; t += .5) {
    const at = motion.frame(t * ms)
    assert.equal(g.grid[cellAt(at)], '.')
    assert.ok(at.y === 1 || at.x === 2 || at.y === 2 && at.x < 2.5)
  }
})

test('气垫艇越崖后松键和放弹，闪避回执不让角色重跳或把炸弹放在起点', () => {
  const { g, p } = setup()
  p.vehicle = 'skiff'
  g.grid[start + 1] = '_'
  const motion = localMotion(g, p, 0)
  motion.input(1, 1, 0, 'dash')
  motion.input(2, -1, 5)
  motion.input(3, -1, 35, 'bomb')
  const dest = start + 2
  assert.equal(motion.frame(16).dashTo, dest)
  assert.deepEqual(motion.frame(55).placed, [dest])
  motion.snapshot({ ...g, now: 96 }, { ...p, cell: dest, to: dest, face: 1, dashFx: 104,
    dash: 245, ack: 2, ackTick: 95 }, 195)
  const confirmed = motion.frame(200)
  assert.equal(cellAt(confirmed), dest)
  assert.equal(confirmed.pendingDash, undefined)
  assert.deepEqual(confirmed.placed, [dest])
})

test('冷却刚结束或换乘还未确认，紧接的放弹等待真实冲刺落点', () => {
  for (const change of [true, false]) {
    const { g, p } = setup()
    p.vehicle = 'bike'
    if (change) g.vehicles.push({ kind: 'skiff', cell: start })
    else p.dash = 92
    const motion = localMotion(g, p, 0)
    if (change) motion.input(1, -1, 0, 'ride')
    motion.input(2, -1, 4, 'dash')
    motion.input(3, -1, 45, 'bomb')
    assert.equal(motion.frame(70).pendingDash, undefined)
    motion.snapshot({ ...g, now: 92 }, p, 115)
    const frame = motion.frame(120)
    assert.equal(frame.pendingDash, undefined)
    assert.equal(frame.placed, undefined)
    assert.equal(frame.preparing, 'dash')
  }
})

test('传送门等待出口时保留按键反馈，收到出口位置后不穿墙滑回去', () => {
  const { g, p } = setup()
  const exit = start + 5 * W
  g.gates = [start + 1, exit]
  const motion = localMotion(g, p, 0)
  motion.input(1, 1, 0)
  motion.input(2, -1, 50)
  motion.input(3, -1, 300, 'bomb')
  const frame = motion.frame(335)
  assert.equal(frame.preparing, 'bomb')
  assert.equal(frame.placed, undefined)
  motion.snapshot({ ...g, now: 102 }, { ...p, cell: exit, to: exit, dashFx: 109, ack: 2, ackTick: 95 }, 350)
  assert.equal(cellAt(motion.frame(352)), exit)
})

test('回包把转弯点提前一格时，从平行小路回到正确路口，不穿过路末木箱', () => {
  const { g, p } = setup()
  g.grid[start + 3 + 2 * W] = '+'
  const motion = localMotion(g, p, 0)
  motion.input(1, 1, 0)
  motion.input(2, 2, 490)
  const before = motion.frame(726)
  assert.ok(before.x === 4 && before.y > 1)
  const dest = start + 2 + 2 * W
  motion.snapshot({ ...g, now: 112 }, { ...p, cell: dest - W, to: dest, face: 2,
    start: 112, until: 119, ack: 2, ackTick: 104 }, 730)
  for (let t = 742; t <= 1400; t += 16) {
    const at = motion.frame(t)
    assert.ok(Number.isInteger(at.x) || Number.isInteger(at.y))
    assert.equal(g.grid[cellAt(at)], '.')
  }
  assert.equal(cellAt(motion.frame(1420)), dest)
})

test('两条平行路上都走到半格，纠正位置时先回到路口', () => {
  const { g, p } = setup()
  p.speed = 3
  const motion = localMotion(g, p, 0)
  motion.input(1, 1, 0)
  motion.input(2, 2, 4 * ms)
  const before = motion.frame(6 * ms)
  assert.deepEqual([before.x, before.y], [2, 1.5])
  // 服务端收到转向时已多向右走了一格，下一帧正好在另一条路的中点。
  motion.snapshot({ ...g, now: 99 }, { ...p, cell: start + 2, to: start + 2 + W,
    face: 2, dir: 2, start: 99, until: 103, ack: 2, ackTick: 97 }, 6.5 * ms)
  const at = motion.frame(7 * ms)
  assert.equal(at.x, before.x)
  assert.ok(Number.isInteger(at.y))
})

test('摩托连续转两次弯，回包在石柱另一边时沿通路追回', () => {
  const { g, p } = setup()
  p.vehicle = 'bike'
  p.speed = 3
  g.grid[start + 3] = g.grid[start + 2 + W] = '#'
  const motion = localMotion(g, p, 0)
  motion.input(1, 1, 0)
  // 已经驶过路口三分之二格，越过了补转范围。
  motion.input(2, 2, 6 * ms)
  motion.input(3, 1, 246)
  motion.input(4, -1, 285)
  const before = motion.frame(336)
  assert.equal(cellAt(before), start + 2)
  const dest = start + 2 + 2 * W
  motion.snapshot({ ...g, now: 101 }, { ...p, cell: dest - 1, to: dest, face: 1,
    start: 100, until: 103, ack: 4, ackTick: 100 }, 352)
  let last = before
  for (let t = 352; t <= 864; t += 16) {
    const at = motion.frame(t)
    assert.equal(g.grid[cellAt(at)], '.')
    assert.ok(Math.abs(at.x - last.x) + Math.abs(at.y - last.y) < .35)
    last = at
  }
  assert.equal(cellAt(last), dest)
})

test('摩托刚经过唯一的路口时补按转向，先回到格心再拐进支路', () => {
  const { g, p } = setup()
  p.vehicle = 'bike'
  p.speed = 3
  g.grid[start + 3] = g.grid[start + 2 + W] = '#'
  for (const turn of [126, 5 * ms]) {
    const motion = localMotion(g, p, 0)
    motion.input(1, 1, 0)
    motion.input(2, 2, turn)
    motion.input(3, -1, turn + 10)
    for (let t = 0; t <= 420; t += 16) {
      const at = motion.frame(t)
      assert.ok(at.y === 1 || at.x === 2)
      assert.equal(g.grid[cellAt(at)], '.')
    }
    assert.equal(cellAt(motion.frame(440)), start + 1 + W)
  }
})
