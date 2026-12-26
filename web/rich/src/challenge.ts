import { assets, type Game } from '../shared/game.ts'
import { boards } from '../shared/world.ts'

// 每张地图的前两枚星章鼓励不同玩法，第三枚奖励本岛获胜。
type Goal = [string, number, (g: Game) => number]
const goals: Goal[][] = [
  [
    ['顺行经过起点', 1, (g) => g.players[0].report.laps],
    ['结算时拥有 5 处房产', 5, (g) => g.lots.filter((l) => l.owner === 0).length],
  ],
  [
    ['接受岛民邀约', 1, (g) => g.players[0].report.visits],
    [
      '结算时拥有同街区 3 处房产',
      3,
      (g) => {
        const blocks = [0, 0, 0, 0]
        g.lots.forEach((l, i) => {
          if (l.owner === 0) blocks[boards[g.map][i].zone]++
        })
        return Math.max(...blocks)
      },
    ],
  ],
  [
    ['用护盾抵消一次租金', 1, (g) => g.players[0].report.shielded],
    ['结算时留下 2,500 金币', 2500, (g) => g.players[0].cash],
  ],
  [
    ['使用 4 种不同的卡片', 4, (g) => g.players[0].report.cardTypes.length],
    ['单局收取 60 金币股息', 60, (g) => g.players[0].report.dividends],
  ],
  [
    ['挖到一次沙漠宝藏', 1, (g) => g.players[0].report.treasures],
    ['结算时总资产达到 8,000', 8000, (g) => assets(g, 0)],
  ],
  [
    ['在岔路口选路 3 次', 3, (g) => g.players[0].report.forks],
    ['单局收租达到 1,800 金币', 1800, (g) => g.players[0].report.collected],
  ],
  [
    ['结算时持有 3 个街区的股票', 3, (g) => g.players[0].shares.filter((n) => n > 0).length],
    ['结算时拥有 3 级以上房产', 3, (g) => Math.max(...g.lots.map((l) => (l.owner === 0 ? l.level : 0)))],
  ],
  [
    ['一局使用 5 张卡片', 5, (g) => g.players[0].report.played],
    ['从虫洞跃迁一次', 1, (g) => g.players[0].report.portals],
  ],
]
const win: Goal = ['在本岛获胜', 1, (g) => Number(g.phase === 'over' && g.turn === 0)]
export function progress(map: number, g?: Game) {
  return [...goals[map], win].map(([label, target, count]) => {
    const value = g ? Math.min(count(g), target) : 0
    return { label, value, target, met: value === target }
  })
}
