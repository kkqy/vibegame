import { act, assets, autoAction, bots, createGame } from '../shared/game.ts'
import { maps, rounds } from '../shared/world.ts'
import assert from 'node:assert/strict'

// 独立进程中的可重复对战，用于比较策略。三种难度同桌，轮换所有出发顺序。
let seed = 40306029
Math.random = () => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
  return seed / 4294967296
}
const names = ['休闲', '标准', '高手']
const stats = names.map((难度) => ({ 难度, 胜场: 0, 资产: 0, 破产: 0, 用卡: 0, 分红: 0, 收租: 0 }))
const wins = maps.map(() => [0, 0, 0])
const count = 100
for (let trial = 0; trial < count; trial++) {
  for (const [map] of maps.entries())
    for (const limit of rounds)
      for (let offset = 0; offset < 6; offset++) {
        const g = createGame(map, limit, bots([], 3))
        const levels = stats.map((_, i) => (i + offset) % 3)
        if (offset >= 3) levels.reverse()
        while (g.phase !== 'over') {
          assert.ok(g.seq < limit * 3 * 12)
          assert.ok(act(g, autoAction(g, levels[g.turn])))
        }
        for (const [i, p] of g.players.entries()) {
          const level = levels[i],
            stat = stats[level]
          stat.资产 += assets(g, i)
          stat.破产 += Number(p.out)
          stat.用卡 += p.report.played
          stat.分红 += p.report.dividends
          stat.收租 += p.report.collected
          if (i === g.turn) {
            stat.胜场++
            wins[map][level]++
          }
        }
      }
}
const games = count * maps.length * rounds.length * 6
console.log('同桌对战', games, '局，均值按每位电脑参与的局数计算')
console.table(
  stats.map((v) => ({
    难度: v.难度,
    胜场: v.胜场,
    胜率: ((100 * v.胜场) / games).toFixed(1) + '%',
    破产: v.破产,
    平均资产: Math.round(v.资产 / games),
    平均用卡: (v.用卡 / games).toFixed(1),
    平均股息: Math.round(v.分红 / games),
    平均收租: Math.round(v.收租 / games),
  })),
)
console.log('每张地图的获胜局数')
console.table(maps.map((m, i) => ({ 地图: m.name, 休闲: wins[i][0], 标准: wins[i][1], 高手: wins[i][2] })))
