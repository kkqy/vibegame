import { test } from 'node:test'
import assert from 'node:assert/strict'
import { landmarks } from '../client/geography.ts'
import { lapRoutes } from '../client/itinerary.ts'
import { boards, maps } from '../shared/world.ts'

test('每座岛都能走近路过起点，绕行能经过更多宝藏和地皮', () => {
  for (const [map, tiles] of boards.entries()) {
    const laps = lapRoutes(map)
    const short = laps[0].steps
    const long = laps.at(-1)!.steps
    const name = maps[map].name
    assert.ok(short.length - 1 <= 38, name + '的近路过长')
    assert.ok(new Set(laps.map((lap) => lap.steps.length)).size >= 3, name + '至少能选三种圈长')
    for (const kind of ['gold', 'land']) {
      const count = (steps: number[]) => steps.filter((i) => tiles[i].kind === kind).length
      assert.ok(count(long) > count(short), name + '的长路应有更多' + (kind === 'gold' ? '宝藏' : '地皮'))
    }
  }
})

test('路网留出景观空间，地标不压住道路和房屋', () => {
  for (const [map, tiles] of boards.entries()) {
    const name = maps[map].name
    const rx = Math.max(...tiles.map((t) => t.x))
    const rz = Math.max(...tiles.map((t) => t.z))
    assert.ok((2 * rx + 1) * (2 * rz + 1) >= 2 * tiles.length, name + '的路网过密')
    const [x, z, size] = landmarks[map]
    for (const tile of tiles) {
      for (const p of tile.plot ? [tile, tile.plot] : [tile]) {
        assert.ok(Math.hypot(p.x + rx - x, p.z + rz - z) >= size * 1.5, name + '的地标过于靠近' + tile.name)
      }
    }
  }
})

test('每岛至少九成地皮连排，同排房屋沿顺行道路排在同一侧，排与排之间留空', () => {
  for (const [map, tiles] of boards.entries()) {
    const land = tiles.filter((t) => t.plot)
    assert.ok(land.filter((t) => t.row.length >= 2).length >= land.length * 0.9, maps[map].name)
    for (const [i, t] of tiles.entries()) {
      if (!t.plot) {
        assert.deepEqual(t.row, [])
        continue
      }
      const at = t.row.indexOf(i)
      assert.ok(at >= 0 && t.row.length <= 5, t.name)
      assert.deepEqual(t.back.filter((j) => tiles[j].plot), at ? [t.row[at - 1]] : [], t.name)
      const nextIndex = t.row[at + 1]
      assert.deepEqual(t.next.filter((j) => tiles[j].plot), nextIndex === undefined ? [] : [nextIndex], t.name)
      if (nextIndex !== undefined) {
        const next = tiles[nextIndex]
        assert.deepEqual(next.row, t.row)
        assert.equal(next.zone, t.zone)
        assert.equal(next.plot!.x - next.x, t.plot.x - t.x)
        assert.equal(next.plot!.z - next.z, t.plot.z - t.z)
      }
      for (const other of land) {
        const distance = Math.abs(t.plot.x - other.plot!.x) + Math.abs(t.plot.z - other.plot!.z)
        if (distance === 1) assert.deepEqual(other.row, t.row, t.name + '与' + other.name + '两排房屋挤在一起')
      }
    }
  }
})
