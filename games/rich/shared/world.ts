import { routes, trace } from './routes.ts'

// 同样格数的地图也会重排地皮。改变格号或地块用途时一并更新。
export const boardVersion = 1

export const heroes = [
  { name: '飞飞', skill: '顺风飞行', desc: '经过起点多领 300 金币' },
  { name: '桃桃', skill: '甜心折扣', desc: '购买地皮省 10%' },
  { name: '团子', skill: '竹林守护', desc: '开局自带一次免租护盾' },
  { name: '大锤', skill: '建造能手', desc: '自带建造锤，升级省 40%' },
  { name: '星喵', skill: '魔法口袋', desc: '开局和过起点多抽一张卡' },
  { name: '冰宝', skill: '小小富豪', desc: '开局多带 380 金币' },
]

export const colors = ['#fa5351', '#2686f8', '#18bb80', '#a267eb']
export const districts = ['#ff8975', '#52b6ff', '#5cce83', '#bd88fa']
export const maps = [
  {
    name: '椰风海岸',
    rule: '海港分红',
    desc: '经过起点多领 200 金币',
    sea: '#20c6e8',
    land: '#8cda54',
    rim: '#ffe199',
    streets: ['贝壳', '灯塔', '椰林', '珊瑚'],
  },
  {
    name: '樱花小町',
    rule: '春日特惠',
    desc: '全岛地皮售价降低 20%',
    sea: '#70cadd',
    land: '#aadd76',
    rim: '#f9b3bd',
    streets: ['花见', '月泉', '鸟居', '浅草'],
  },
  {
    name: '极光雪境',
    rule: '冰晶护盾',
    desc: '每次经过起点获得一次免租护盾',
    sea: '#6396de',
    land: '#edfcff',
    rim: '#97e6fc',
    streets: ['雪松', '冰川', '北极', '霜月'],
  },
  {
    name: '糖果乐园',
    rule: '甜蜜派对',
    desc: '每次抽卡多抽一张，最多持有 6 张',
    sea: '#fa96bd',
    land: '#ffdeb1',
    rim: '#d588ad',
    streets: ['奶油', '可可', '蜜糖', '布丁'],
  },
  {
    name: '流金沙漠',
    rule: '淘金热潮',
    desc: '宝藏格的金币翻倍',
    sea: '#efb55e',
    land: '#ffe298',
    rim: '#cc7d45',
    streets: ['绿洲', '金砂', '驼铃', '落日'],
  },
  {
    name: '霓虹都市',
    rule: '黄金地段',
    desc: '所有房产的租金提高 30%',
    sea: '#34357e',
    land: '#796fba',
    rim: '#59d4ef',
    streets: ['星光', '蓝调', '夜幕', '云端'],
  },
  {
    name: '蘑菇森林',
    rule: '精灵工坊',
    desc: '升级房产的费用降低 25%',
    sea: '#57c3a0',
    land: '#a5d64c',
    rim: '#b37c54',
    streets: ['松果', '橡木', '萤火', '蘑菇'],
  },
  {
    name: '星环港湾',
    rule: '跃迁虫洞',
    desc: '落在传送格，免费跃迁到对面的地皮',
    sea: '#252355',
    land: '#8d82cf',
    rim: '#52e6fa',
    streets: ['星环', '月球', '银河', '极昼'],
  },
]

export const cards = {
  steer: { name: '遥控骰子', desc: '指定本次前进的步数', price: 300, color: '#287bee', target: 'step' },
  boost: { name: '火箭背包', desc: '用卡时掷两颗骰子', price: 200, color: '#fc6b33', target: '' },
  build: { name: '建造锤', desc: '免费升级自己的一处房产', price: 400, color: '#14ae73', target: 'home' },
  shield: { name: '免租盾', desc: '免掉下一笔租金，可叠加', price: 350, color: '#3488ec', target: '' },
  stop: {
    name: '路障',
    desc: '在前方放置路障，拦停首位经过者',
    price: 160,
    color: '#f47c29',
    target: 'tile',
  },
  swap: {
    name: '换位手套',
    desc: '与一名对手交换位置，再掷骰子',
    price: 250,
    color: '#a164e5',
    target: 'rival',
  },
  break: { name: '拆迁炮', desc: '将对手的一处房产降低一级', price: 320, color: '#dc4e6a', target: 'enemy' },
  back: { name: '回头箭', desc: '用卡时倒退，不领起点奖励', price: 140, color: '#1887aa', target: '' },
  magnet: { name: '金币磁铁', desc: '向每位对手收取最多 150 金币', price: 300, color: '#e69216', target: '' },
  mine: {
    name: '弹跳地雷',
    desc: '前方埋雷，经过的人停下并损失 400 金币',
    price: 240,
    color: '#8b61db',
    target: 'tile',
  },
} as const
export type Card = keyof typeof cards
export const deck = Object.keys(cards) as Card[]
export const tileNames = {
  start: '起点',
  land: '地皮',
  shop: '道具店',
  gift: '幸运卡',
  event: '奇遇',
  visit: '岛民邀约',
  gold: '宝藏',
  tax: '维修站',
  portal: '传送门',
  fork: '岔路口',
}
export type Point = { x: number; z: number }
export type Tile = Point & {
  kind: keyof typeof tileNames
  name: string
  zone: number
  price: number
  plot?: Point
  row: number[]
  next: number[]
  back: number[]
  exits: string[]
  entries: string[]
  lane: string
}

const facilities: Record<string, Tile['kind']> = {
  起: 'start',
  卡: 'gift',
  店: 'shop',
  宝: 'gold',
  奇: 'event',
  修: 'tax',
  邀: 'visit',
  跃: 'portal',
  岔: 'fork',
}

export const boards: Tile[][] = routes.map(({ start, path, blocks, streets }, m) => {
  const main = trace(...start, path)
  main.unshift(main.pop()!)
  const tile = (p: Point, code: string, zone: number, lane = ''): Tile => ({
    ...p,
    kind: facilities[code] ?? 'land',
    plot: facilities[code]
      ? undefined
      : {
          x: p.x + Number(code === '东') - Number(code === '西'),
          z: p.z + Number(code === '南') - Number(code === '北'),
        },
    zone,
    lane,
    row: [],
    next: [],
    back: [],
    exits: [],
    entries: [],
    price: 0,
    name: '',
  })
  const tiles: Tile[] = []
  for (const [zone, block] of blocks.entries()) {
    for (const code of block) tiles.push(tile(main[tiles.length], code, zone))
  }
  function link(a: number, b: number) {
    tiles[a].next.push(b)
    tiles[b].back.push(a)
  }
  main.forEach((_, i) => link(i, (i + 1) % main.length))
  // 按连接顺序铺支路。后铺的路也可以汇入前一条支路，形成十字路口。
  for (const [x, z, path, straight, side, stops] of streets) {
    const points = trace(x, z, path)
    const end = points.pop()!
    const from = tiles.findIndex((p) => p.x === x && p.z === z)
    const to = tiles.findIndex((p) => p.x === end.x && p.z === end.z)
    tiles[from].exits = [straight, side]
    tiles[to].entries = [straight, side]
    let last = from
    for (const [k, p] of points.entries()) {
      const zone = k * 2 < points.length ? tiles[from].zone : tiles[to].zone
      tiles.push(tile(p, stops[k], zone, side))
      link(last, tiles.length - 1)
      last = tiles.length - 1
    }
    link(last, to)
  }
  const cx = Math.max(...tiles.map((p) => p.x)) / 2,
    cz = Math.max(...tiles.map((p) => p.z)) / 2
  const serial = [0, 0, 0, 0]
  for (const [i, t] of tiles.entries()) {
    t.x -= cx
    t.z -= cz
    t.name = tileNames[t.kind]
    if (!t.plot) continue
    t.plot.x -= cx
    t.plot.z -= cz
    t.name = maps[m].streets[t.zone] + '路街湾巷桥道里苑坊港园滩坡亭台'[serial[t.zone]++]
    t.price = 400 + t.zone * 100 + ((m + i) % 3) * 100
  }
  // 从排头沿顺行出口找同街区、同侧的房屋。支路汇入主路时，地号不一定相邻。
  for (const [i, t] of tiles.entries()) {
    if (!t.plot) continue
    const dx = t.plot.x - t.x,
      dz = t.plot.z - t.z
    const sameSide = (j: number) => {
      const v = tiles[j]
      return v.zone === t.zone && v.plot && v.plot.x - v.x === dx && v.plot.z - v.z === dz
    }
    if (t.back.some(sameSide)) continue
    const row: number[] = []
    let j: number | undefined = i
    while (j !== undefined) {
      row.push(j)
      tiles[j].row = row
      j = tiles[j].next.find(sameSide)
    }
  }
  return tiles
})
export const rounds = [12, 24, 40]
export type Settings = { map: number; rounds: number; bots: number; hero: number; difficulty?: number }
export type Result = {
  hero: number
  map: number
  rounds: number
  place: number
  total: number
  wealth: number
  ended: number
}
