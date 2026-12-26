import { boards, cards, deck, maps, type Card } from './world.ts'
import type { Game } from './game.ts'

type Gift = {
  name: string
  coins?: number
  cards?: Card[]
  shields?: number
  shares?: number
}
type Encounter = { name: string; line: string; gifts: [Gift, Gift] }
export const encounters: Encounter[] = [
  {
    name: '灯塔庆典',
    line: '多亏你帮忙点亮了灯塔！船上的谢礼，挑一份带走吧。',
    gifts: [
      { name: '领取酬金', coins: 460 },
      { name: '准备远航', cards: ['steer', 'boost'] },
    ],
  },
  {
    name: '花见茶会',
    line: '新开的茶屋正缺一个合伙人。要不要一起经营这条街？',
    gifts: [
      { name: '入股茶屋', shares: 3 },
      { name: '收下伴手礼', cards: ['build'], coins: 170 },
    ],
  },
  {
    name: '雪原救援',
    line: '前方的雪道有点滑！你需要哪种装备？',
    gifts: [
      { name: '带上冰盾', shields: 1, coins: 90 },
      { name: '换乘雪橇', cards: ['boost', 'steer'] },
    ],
  },
  {
    name: '甜点大赛',
    line: '你的蛋糕拿了第一名！奖品想要哪个口味？',
    gifts: [
      { name: '焦糖脆脆', cards: ['magnet', 'shield'] },
      { name: '草莓奶霜', cards: ['build', 'steer'] },
    ],
  },
  {
    name: '绿洲宝库',
    line: '沙丘下藏着好大一座宝库！我们把宝物分了吧。',
    gifts: [
      { name: '拿走金币', coins: 620 },
      { name: '接手商队', shares: 4, coins: 80 },
    ],
  },
  {
    name: '天台派对',
    line: '今晚的舞台交给你了。来一段热场秀，还是办个露天演唱会？',
    gifts: [
      { name: '舞台热身', shields: 1, cards: ['swap'] },
      { name: '开场演出', coins: 320, cards: ['magnet'] },
    ],
  },
  {
    name: '蘑菇工坊',
    line: '欢迎光临！我刚做了两套工具，看看哪套更顺手。',
    gifts: [
      { name: '建造套装', cards: ['build', 'build'] },
      { name: '探险套装', cards: ['mine', 'steer'], coins: 100 },
    ],
  },
  {
    name: '星际来客',
    line: '我的飞船找到了回家的航线！你想学跃迁，还是带走星际护甲？',
    gifts: [
      { name: '交换星轨', cards: ['swap', 'steer'], coins: 140 },
      { name: '开启护甲', shields: 1, cards: ['shield'] },
    ],
  },
]

export const shareLimit = 8
export function shareCount(p: Game['players'][number]) {
  return p.shares.reduce((sum, n) => sum + n, 0)
}

// 预览、电脑选择和最终发放使用同一份奖励。装不下的卡片和股份折为金币。
export function giftsFor(g: Game) {
  const p = g.players[g.turn]
  const zone = boards[g.map][p.pos].zone,
    price = g.market[zone].at(-1)!
  return encounters[g.map].gifts.map((gift) => {
    const items = gift.cards ?? []
    const hand = items.slice(0, 6 - p.hand.length)
    const shields = gift.shields ?? 0
    const shares = Math.min(shareLimit - shareCount(p), gift.shares ?? 0)
    const coins =
      (gift.coins ?? 0) + (items.length - hand.length) * 160 + ((gift.shares ?? 0) - shares) * price
    const rewards: string[] = hand.map((key) => cards[key].name)
    if (coins) rewards.push(coins + ' 金币')
    if (shields) rewards.push('免租护盾 × ' + shields)
    if (shares) rewards.push(maps[g.map].streets[zone] + ' ' + shares + ' 股')
    const icon = hand.length ? deck.indexOf(hand[0]) : shields ? 3 : 12
    return { name: gift.name, hand, shields, shares, coins, zone, icon, description: rewards.join(' · ') }
  })
}
