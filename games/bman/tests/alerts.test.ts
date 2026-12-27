import assert from 'node:assert/strict'
import test from 'node:test'
import { alerts, battleFeedback, bombStock, contactRisk, echoTime, gateApproachRisk, gateBlastRisk, gateContactRisk, gateExit, nextContact, vehicleTarget } from '../shared/combat.ts'
import type { Enemy, Game } from '../shared/world.ts'

const game: Pick<Game, 'mode' | 'now' | 'bombs' | 'warnings'> = {
  mode: 'story', now: 100,
  bombs: [
    { cell: 16, owner: 2, time: 115, cells: [16, 17] },
    { cell: 17, owner: 1, time: 166, trigger: 115, cells: [17, 18] },
    { cell: 19, owner: 1, time: 160 },
  ],
  warnings: [{ kind: 'echo', owner: 2, time: 111, cells: [17, 18, 19] }],
}

test('弹仓补充保留剩余帧数，按连锁提前引爆和封圈清弹中较早的时刻计算', () => {
  const g = { ...game, phase: 'play' as const, fires: [], grid: Array(195).fill('.') }
  const me = { id: 1, hp: 1, capacity: 2 }
  assert.equal(bombStock(g, me, 16, true).refillTicks, 15)
  g.warnings = [{ kind: 'seal', time: 104, owner: -1, cells: [19] }]
  assert.equal(bombStock(g, me, 16, true).refillTicks, 4)
  assert.equal(bombStock({ ...g, now: 103 }, me, 16, false).refillTicks, 1)
  assert.equal(bombStock(g, { ...me, capacity: 3 }, 16, true).refillTicks, 0)
})

test('队友的青色余火仍会点燃新弹，最后一帧或不能放弹时不误报', () => {
  const me = { id: 1, hp: 1, capacity: 3 }
  const fire = { owner: 2, start: 89, end: 102, damage: 1, cells: [17, 18, 20] }
  const g = { ...game, phase: 'play' as const, fires: [fire], grid: Array(195).fill('.'), warnings: [] }
  g.grid[20] = '~'
  assert.equal(bombStock(g, me, 18, false).risk, '放下即炸')
  assert.equal(bombStock({ ...g, now: 101 }, me, 18, true).risk, '')
  assert.equal(bombStock(g, me, 17, true).risk, '')
  assert.equal(bombStock(g, me, 20, true).risk, '')
  assert.equal(bombStock(g, { ...me, capacity: 2 }, 18, true).risk, '')
})

test('区分队友回音和炸弹连锁，按提前引爆的时刻预警', () => {
  const me = { id: 1, hp: 3, capacity: 3 }
  const g = { ...game, phase: 'play' as const, fires: [], grid: Array(195).fill('.') }
  assert.equal(bombStock(g, me, 18, false).risk, '放弹连爆')
  const bomb = { cell: 16, owner: 2, cells: [16, 17, 18], time: 158, trigger: 112 }
  const near = { ...g, bombs: [bomb], warnings: [] }
  assert.equal(bombStock(near, me, 18, true).risk, '放弹连爆')
  assert.equal(bombStock(near, me, 18, false).risk, '')
  assert.equal(bombStock({ ...near, now: 99 }, me, 18, true).risk, '')
  assert.equal(bombStock({ ...near, now: 99 }, me, 18, true, 104).risk, '放弹连爆')
  assert.equal(bombStock({ ...near, mode: 'pvp' }, me, 18, true).risk, '')
})

test('高延迟时提前显示对手的爆风，实际弹仓仍按收到的战局补充', () => {
  const g = { ...game, mode: 'pvp' as const, phase: 'play' as const, warnings: [], fires: [], grid: Array(195).fill('.'),
    bombs: [{ cell: 16, owner: 2, cells: [16, 17], time: 139 }] }
  assert.equal(alerts(g, 1, true).size, 0)
  assert.equal(alerts(g, 1, true, 106).get(17)?.time, 139)
  assert.equal(alerts(g, 1, false, 106).size, 0)
  assert.equal(bombStock(g, { id: 2, hp: 1, capacity: 1 }, 17, true, 106).refillTicks, 39)
})

test('首爆后立即提醒脚下余震，队友回音、落星和猫爪的短暂保护不应遮住提醒', () => {
  const me = { id: 1, inv: 118 }
  const g = { ...game, warnings: [...game.warnings,
    { kind: 'fire' as const, owner: -1, time: 112, cells: [17] },
    { kind: 'echo' as const, owner: 1, time: 127, cells: [17] },
    { kind: 'echo' as const, owner: 1, time: 118, cells: [17] },
  ] }
  assert.equal(echoTime(g, me, 17, 18), 118)
  assert.equal(echoTime(g, me, 18, 17), 118)
  assert.equal(echoTime(g, me, 18, 19), Infinity)
  assert.equal(echoTime(g, { ...me, inv: 129 }, 17, 17), 127)
  assert.equal(echoTime(g, { ...me, inv: 138 }, 17, 17), Infinity)
})

test('迎面过半格显示爪痕，错开身位或在保护期内穿过则不提示', () => {
  const me = { cell: 16, to: 17, start: 100, until: 107, inv: 0 }
  const enemy = { cell: 17, to: 16, start: 97, until: 111, frozen: 0 } as Enemy
  const g = { now: 100, phase: 'play' as const, enemies: [enemy], gates: [], bombs: [] }
  assert.ok(contactRisk(g, me))
  assert.equal(contactRisk(g, { ...me, inv: 105 }), false)
  assert.equal(contactRisk({ ...g, enemies: [{ ...enemy, to: 18 }] }, me), false)
})

test('角色和怪物重叠时，在无敌和冻结都将结束前提示，离开后取消', () => {
  const me = { cell: 16, to: 16, start: 0, until: 0, inv: 109 }
  const enemy = { ...me, frozen: 111 } as Enemy
  const g = { now: 100, phase: 'play' as const, enemies: [enemy], gates: [], bombs: [] }
  assert.equal(contactRisk(g, me), false)
  assert.ok(contactRisk({ ...g, now: 101 }, me))
  assert.equal(contactRisk({ ...g, now: 101 }, { ...me, start: 101, until: 108, to: 17 }), false)
})

test('按住方向时提前标出下一格的怪物，松手、改向、遇到炸弹或传送时取消', () => {
  const me = { cell: 16, to: 17, start: 100, until: 107, inv: 0, speed: 0, vehicle: '' as const, dir: 1, queued: -1 }
  const enemy = { cell: 18, to: 18, start: 0, until: 0, frozen: 0 } as Enemy
  const g = { now: 102, phase: 'play' as const, enemies: [enemy], gates: [], bombs: [], grid: Array(195).fill('.') }
  assert.equal(contactRisk(g, me), false)
  assert.equal(nextContact(g, me), 18)
  assert.equal(nextContact(g, { ...me, dir: -1 }), undefined)
  assert.equal(nextContact(g, { ...me, queued: 2 }), undefined)
  assert.equal(nextContact({ ...g, bombs: [{ cell: 18, time: 135, owner: 3 }] }, me), undefined)
  assert.equal(nextContact({ ...g, gates: [17, 114] }, me), undefined)
})

test('预看碰撞按过半格的时刻计算，摩托和气垫艇能赶在怪物解冻前通过中线', () => {
  const me = { cell: 16, to: 17, start: 100, until: 107, inv: 0, speed: 0, vehicle: '' as const, dir: 1, queued: -1 }
  const enemy = { cell: 18, to: 18, start: 0, until: 0, frozen: 111 } as Enemy
  const g = { now: 102, phase: 'play' as const, enemies: [enemy], gates: [], bombs: [], grid: Array(195).fill('.') }
  assert.equal(nextContact(g, me), 18)
  assert.equal(nextContact(g, { ...me, vehicle: 'bike' }), undefined)
  assert.equal(nextContact(g, { ...me, inv: 112 }), undefined)
  g.grid[18] = '~'
  assert.equal(nextContact(g, me), undefined)
  assert.equal(nextContact(g, { ...me, vehicle: 'skiff' }), undefined)
  enemy.frozen = 110
  assert.equal(nextContact(g, { ...me, vehicle: 'skiff' }), 18)
})

test('走进潮汐门途中仍看入口，传送当帧只检查出口的怪物', () => {
  const me = { cell: 34, to: 49, start: 100, until: 106, inv: 0 }
  const enemy = { cell: 144, to: 145, start: 100, until: 112, frozen: 0 } as Enemy
  const g = { now: 100, phase: 'play' as const, enemies: [enemy], gates: [49, 145], bombs: [] }
  assert.ok(gateContactRisk(g, me))
  assert.equal(gateContactRisk({ ...g, bombs: [{ cell: 145, owner: 2, time: 106 }] }, me), false)
  assert.ok(contactRisk(g, me))
  assert.equal(contactRisk(g, { ...me, inv: 107 }), false)
  enemy.frozen = 107
  assert.equal(contactRisk(g, me), false)
  enemy.frozen = 0
  enemy.cell = 48
  enemy.to = 49
  assert.equal(contactRisk(g, me), false)
  enemy.start = 98
  assert.ok(contactRisk(g, me))
  assert.equal(gateContactRisk(g, me), false)
})

test('潮汐门先传送再引爆，出口同帧爆炸挡路，提前连爆留下的火仍有危险', () => {
  const me = { id: 1, cell: 34, to: 49, start: 100, until: 106, inv: 0 }
  const bomb = { cell: 145, owner: 1, time: 130, trigger: 106, cells: [145, 144] }
  const g = { ...game, phase: 'play' as const, gates: [49, 145], bombs: [bomb], warnings: [], fires: [] }
  assert.equal(gateExit(g, me), undefined)
  assert.equal(gateBlastRisk(g, me, true), false)
  const adjacent = { ...g, bombs: [{ ...bomb, cell: 144 }] }
  assert.ok(gateBlastRisk(adjacent, me, true))
  assert.equal(gateBlastRisk(adjacent, { ...me, inv: 107 }, true), false)
  bomb.trigger--
  assert.equal(gateExit(g, me), 145)
  assert.ok(gateBlastRisk(g, me, true))
  assert.equal(gateBlastRisk(g, me, false), false)
  bomb.owner = 2
  assert.equal(gateBlastRisk(g, me, true), false)
  const fire = { cells: [145], owner: 1, start: 93, end: 106, damage: 1 }
  assert.equal(gateBlastRisk({ ...g, fires: [fire] }, me, true), false)
  fire.end++
  assert.ok(gateBlastRisk({ ...g, fires: [fire] }, me, true))
  const warning = { kind: 'fire' as const, owner: -1, time: 106, cells: [145] }
  assert.ok(gateBlastRisk({ ...g, warnings: [warning] }, me, false))
})

test('还可在门前转弯时，按步速预告落地时的怪物和爆风', () => {
  const me = { id: 1, cell: 70, to: 55, start: 100, until: 105, inv: 0, vehicle: 'bike' as const, speed: 1 }
  const enemy = { cell: 169, to: 154, start: 100, until: 114, frozen: 110 } as Enemy
  const g = { ...game, phase: 'play' as const, gates: [40, 154], enemies: [enemy], warnings: [], fires: [] }
  // 105 帧到门边，110 帧传送。再快一级就能赶在解冻前通过。
  assert.ok(gateApproachRisk(g, me, 40, true))
  assert.equal(gateApproachRisk(g, { ...me, speed: 2 }, 40, true), false)
  assert.equal(gateApproachRisk(g, { ...me, inv: 111 }, 40, true), false)
  assert.equal(gateApproachRisk({ ...g, bombs: [{ cell: 154, owner: 1, time: 112 }] }, me, 40, true), false)
  const wave = { kind: 'fire' as const, owner: -1, time: 101, cells: [154] }
  const near = { ...g, enemies: [], warnings: [wave] }
  assert.ok(gateApproachRisk(near, me, 40, false))
  assert.equal(gateApproachRisk(near, { ...me, vehicle: '', speed: 0 }, 40, false), false)
})

test('同帧连锁只响一次，附近爆炸才震动，自己受击优先且旧事件不重播', () => {
  const p = { id: 2, hp: 2, start: 90, until: 96, cell: 16, to: 17 }
  const events: Game['events'] = [
    { id: 1, cell: 17, tick: 80, type: 'pickup' },
    { id: 2, cell: 25, tick: 92, type: 'blast' },
    { id: 3, cell: 19, tick: 92, type: 'chain' },
    { id: 4, cell: 19, tick: 92, type: 'hurt', player: 1 },
    { id: 5, cell: 16, tick: 92, type: 'warn' },
  ]
  assert.deepEqual(battleFeedback({ now: 92, events }, p, 0), { sounds: new Set(['blast', 'warn']), impact: 0 })
  assert.equal(battleFeedback({ now: 93, events }, p, 0).impact, 1)
  events.push({ id: 6, cell: 17, tick: 94, type: 'hurt', player: p.id })
  assert.deepEqual(battleFeedback({ now: 94, events }, p, 5), { sounds: new Set(['hurt']), impact: 2 })
  assert.deepEqual(battleFeedback({ now: 94, events }, p, 6), { sounds: new Set(), impact: 0 })
})

test('同格拾取和上车只提示本人，观战能听见队友操作，受击与震屏仍分开', () => {
  const p = { id: 1, hp: 2, cell: 16, to: 16, start: 0, until: 0 }
  const events: Game['events'] = [
    { id: 1, cell: 16, tick: 30, type: 'pickup', player: 2 },
    { id: 2, cell: 16, tick: 30, type: 'ride', player: 1 },
    { id: 3, cell: 17, tick: 30, type: 'hurt', player: 2 },
    { id: 4, cell: 17, tick: 30, type: 'blast' },
  ]
  const game = { now: 30, events }
  assert.deepEqual(battleFeedback(game, p, 0), { sounds: new Set(['ride', 'blast']), impact: 1 })
  assert.deepEqual(battleFeedback(game, { ...p, id: 2 }, 0), { sounds: new Set(['pickup', 'hurt', 'blast']), impact: 2 })
  assert.deepEqual(battleFeedback(game, { ...p, hp: 0 }, 0), { sounds: new Set(['pickup', 'ride', 'blast']), impact: 1 })
})

test('合作时按各自视角标记连锁，队友的早期余震不遮挡自己的危险格', () => {
  const mine = alerts(game, 1, true)
  assert.equal(mine.get(16)?.danger, false)
  assert.deepEqual(mine.get(17), { kind: 'bomb', time: 115, danger: true })
  assert.equal(mine.get(18)?.time, 115)
  assert.equal(alerts(game, 2, true).get(17)?.time, 111)
  assert.equal(alerts({ ...game, mode: 'pvp' }, 1, true).get(16)?.danger, true)
})

test('二次爆风从实际引爆时刻算，先到的爆风优先，合作队友和关闭预警时不显示虚线', () => {
  const g = { ...game, warnings: [], bombs: [
    { cell: 20, owner: 1, time: 165, trigger: 125, cells: [20, 21], secondary: [22, 23] },
    { cell: 24, owner: 1, time: 131, cells: [24, 23] },
  ] }
  const mine = alerts(g, 1, true)
  assert.deepEqual(mine.get(22), { kind: 'secondary', time: 148, danger: true })
  assert.equal(mine.get(23)?.kind, 'bomb')
  assert.equal(alerts(g, 2, true).has(22), false)
  assert.equal(alerts({ ...g, mode: 'pvp' }, 2, true).get(22)?.kind, 'secondary')
  assert.equal(alerts({ ...g, now: 91 }, 1, true).has(22), false)
  assert.equal(alerts(g, 1, false).has(22), false)
})

test('放弹就能看见自己的范围，已有警示和其他队员即将爆炸的区域仍优先', () => {
  const g = { ...game, bombs: [
    { cell: 20, owner: 1, time: 166, cells: [16, 18, 19, 20] },
    { cell: 16, owner: 2, time: 120, cells: [16, 17] },
    { cell: 22, owner: 2, time: 159, cells: [22, 23] },
  ] }
  const zones = alerts(g, 1, true)
  assert.equal(zones.get(20)?.kind, 'range')
  assert.equal(zones.get(19)?.kind, 'echo')
  assert.equal(zones.get(16)?.kind, 'bomb')
  assert.equal(zones.has(22), false)
  assert.equal(alerts(g, 1, false).has(20), false)
  assert.equal(alerts({ ...g, now: 133 }, 1, true).get(20)?.danger, true)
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

test('交错的地形连锁沿各自的起点提示，优先显示会伤到自己的那一波', () => {
  const zones = alerts({ ...game, warnings: [
    { kind: 'barrel', owner: 2, time: 108, cells: [18, 17, 19] },
    { kind: 'barrel', owner: -1, time: 121, cells: [32, 17, 47] },
    { kind: 'barrel', owner: 1, time: 113, cells: [48, 47, 49] },
  ] }, 1, false)
  assert.equal(zones.get(19)?.danger, false)
  assert.equal(zones.get(17)?.source, 32)
  assert.equal(zones.get(47)?.source, 48)
  assert.equal(zones.get(48)?.source, 48)
})

test('气垫艇跨崖需要可落脚的对岸，钻头车只能破木箱', () => {
  const g: Parameters<typeof vehicleTarget>[0] = { phase: 'play', now: 90, grid: [], bombs: [] }
  const p: Parameters<typeof vehicleTarget>[1] = { vehicle: 'skiff', to: 16, face: 1, until: 90, dash: 90 }
  g.grid[17] = '_'
  g.grid[18] = 's'
  assert.equal(vehicleTarget(g, p), 18)
  assert.equal(vehicleTarget(g, { ...p, dash: 91 }), undefined)
  assert.equal(vehicleTarget(g, { ...p, vehicle: '' }), undefined)
  g.bombs = [{ cell: 18, owner: 2, time: 120 }]
  assert.equal(vehicleTarget(g, p), undefined)
  g.bombs = []
  p.vehicle = 'drill'
  g.grid[17] = '.'
  g.grid[18] = '+'
  assert.equal(vehicleTarget(g, p), 18)
  g.grid[17] = '!'
  assert.equal(vehicleTarget(g, p), undefined)
})

test('摩托越过炸弹后标记最远可停格，不能停在第二枚炸弹上', () => {
  const g: Parameters<typeof vehicleTarget>[0] = { phase: 'play', now: 90, grid: Array(21).fill('.'), bombs: [] }
  const p: Parameters<typeof vehicleTarget>[1] = { vehicle: 'bike', to: 16, face: 1, until: 0, dash: 0 }
  assert.equal(vehicleTarget(g, p), undefined)
  g.bombs = [17, 20].map(cell => ({ cell, owner: 2, time: 120 }))
  assert.equal(vehicleTarget(g, p), 19)
  g.grid[18] = '#'
  assert.equal(vehicleTarget(g, p), undefined)
})
