import { boards, cards, deck, heroes, maps, type Card, type Tile } from './world.ts'
import { encounters, giftsFor, shareCount, shareLimit } from './encounters.ts'

export type Seat = { id: number; name: string; hero: number }
export function newReport(cash: number) {
  return {
    collected: 0,
    paid: 0,
    dividends: 0,
    played: 0,
    forks: 0,
    values: [cash],
    laps: 0,
    shielded: 0,
    visits: 0,
    treasures: 0,
    portals: 0,
    cardTypes: [] as Card[],
  }
}
export type Player = Seat & {
  cash: number
  pos: number
  hand: Card[]
  shields: number
  out: boolean
  bot: boolean
  shares: number[]
  report: ReturnType<typeof newReport>
}
type Lot = { owner: number; level: number }
export type Game = {
  seed?: number
  map: number
  limit: number
  round: number
  turn: number
  seq: number
  difficulty: number
  players: Player[]
  lots: Lot[]
  traps: Record<number, 'stop' | 'mine'>
  market: number[][]
  traded: boolean
  remaining: number
  reverse: boolean
  flight: boolean
  phase: 'roll' | 'fork' | 'move' | 'land' | 'shop' | 'visit' | 'next' | 'over'
  used: boolean
  dice: number[]
  path: number[]
  sale: Card[]
  events: {
    text: string
    actor: number
    kind: string
    seq: number
    recipient?: number
    played?: { key: Card; target: number }
  }[]
}
export type Action = {
  type: 'roll' | 'fork' | 'pass' | 'buy' | 'settle' | 'next' | 'card' | 'sell' | 'shop' | 'trade' | 'visit'
  index?: number
  target?: number
}
export const priceText = (n: number) => n.toLocaleString('zh-CN')
export const moveDuration = (g: Game) => (g.dice.length ? 660 : 90) + 165 * g.path.length
// 单人局沿用对战回放的随机序列，存档时连同下一次掷骰、抽牌和电脑决策一起保留。
function random(g: Game) {
  g.seed = (Math.imul(1664525, g.seed!) + 1013904223) >>> 0
  return g.seed / 4294967296
}
function pick<T>(arr: T[], g?: Game): T {
  return arr[Math.floor((g ? random(g) : Math.random()) * arr.length)]
}
function note(g: Game, text: string, kind = 'normal', recipient?: number) {
  g.events.unshift({ text, actor: g.turn, kind, seq: g.seq + 1, recipient })
  if (g.events.length > 45) g.events.pop()
}
export function bots(seats: Seat[], count: number) {
  const available = heroes.map((_, i) => i).filter((h) => !seats.some((s) => s.hero === h))
  return Array.from({ length: count }, (_, i) => {
    const hero = pick(available)
    available.splice(available.indexOf(hero), 1)
    return { id: -i - 1, name: heroes[hero].name, hero }
  })
}
export function createGame(map: number, limit: number, seats: Seat[], difficulty = 1): Game {
  return {
    map,
    limit,
    seed: Math.floor(Math.random() * 4294967296),
    round: 1,
    turn: 0,
    seq: 0,
    difficulty,
    market: [[100], [120], [140], [160]],
    traded: false,
    players: seats.map((p) => {
      const third = p.hero === 3 ? 'build' : pick<Card>(['build', 'stop', 'mine', 'boost'])
      const hand: Card[] = ['steer', 'shield', third]
      if (p.hero === 4) hand.push(pick<Card>(['steer', 'magnet', 'build', 'shield', 'boost', 'back']))
      const cash = p.hero === 5 ? 3580 : 3200
      return {
        ...p,
        cash,
        report: newReport(cash),
        shields: p.hero === 2 ? 1 : 0,
        pos: 0,
        shares: [0, 0, 0, 0],
        hand,
        bot: p.id < 0,
        out: false,
      }
    }),
    lots: boards[map].map(() => ({ owner: -1, level: 0 })),
    traps: {},
    phase: 'roll',
    remaining: 0,
    reverse: false,
    flight: false,
    used: false,
    dice: [],
    path: [],
    sale: [],
    events: [{ actor: 0, text: '出发啦！点地块查看价格与租金', kind: 'start', seq: 0 }],
  }
}
export function cost(g: Game, i: number, p = g.players[g.turn]) {
  const t = boards[g.map][i],
    level = g.lots[i].level
  if (level === 0) return Math.round(t.price * (p.hero === 1 ? 0.9 : 1) * (g.map === 1 ? 0.8 : 1))
  return Math.round(t.price * 0.6 * (p.hero === 3 ? 0.6 : 1) * (g.map === 6 ? 0.75 : 1))
}
function value(t: Tile, level: number) {
  return Math.round(t.price * (1 + (level - 1) * 0.6))
}
export function resale(g: Game, i: number) {
  return Math.round(value(boards[g.map][i], g.lots[i].level) * 0.6)
}
export function assets(g: Game, s: number) {
  return (
    g.players[s].cash +
    holdings(g, s) +
    g.lots.reduce((sum, l, i) => sum + (l.owner === s ? value(boards[g.map][i], l.level) : 0), 0)
  )
}

export function holdings(g: Game, s: number) {
  return g.players[s].shares.reduce((total, n, z) => total + n * g.market[z].at(-1)!, 0)
}
export function development(g: Game, zone: number) {
  return g.lots.reduce((total, l, i) => total + (boards[g.map][i].zone === zone ? l.level : 0), 0)
}
// 每个街区独立计价。房产的总等级决定价格中枢，交易本身不改变市价。
function baseline(g: Game, z: number) {
  return g.market[z][0] + development(g, z) * 9
}
function closingBell(g: Game) {
  for (const [z, history] of g.market.entries()) {
    const last = history.at(-1)!
    const price = last + Math.round((baseline(g, z) - last) * 0.24) + pick([-22, -12, -6, 4, 13, 21], g)
    history.push(Math.max(40, price))
  }
  if (g.round % 4 !== 0) return
  const paid: string[] = []
  for (const p of g.players) {
    const sum = p.shares.reduce((amount, n, z) => amount + n * (5 + development(g, z)), 0)
    if (!sum) continue
    p.cash += sum
    p.report.dividends += sum
    paid.push(p.name + ' +' + sum)
  }
  if (paid.length) note(g, '街区分红 · ' + paid.join('  '), 'dividend')
}
function trade(g: Game, z: number, count: number) {
  const p = g.players[g.turn]
  const amount = g.market[z].at(-1)! * count
  p.shares[z] += count
  p.cash -= amount
  note(
    g,
    p.name +
      (count > 0 ? ' 买入' : ' 卖出') +
      maps[g.map].streets[z] +
      ' ' +
      Math.abs(count) +
      ' 股，' +
      Math.abs(amount) +
      ' 金币',
    'trade',
  )
}
export function ranking(g: Game) {
  return g.players
    .map((_, s) => s)
    .sort(
      (a, b) =>
        Number(g.players[a].out) - Number(g.players[b].out) ||
        assets(g, b) - assets(g, a) ||
        g.players[b].cash - g.players[a].cash ||
        a - b,
    )
}
// 待售地皮按购买后的归属计算，让预览和买入后的实际租金一致。
export function bonus(g: Game, i: number, buyer = g.turn) {
  const tiles = boards[g.map],
    owner = g.lots[i].owner < 0 ? buyer : g.lots[i].owner
  const others = tiles.filter(
    (v, j) => j !== i && v.zone === tiles[i].zone && g.lots[j].owner === owner,
  ).length
  return others >= 2 ? 50 : others === 1 ? 20 : 0
}
export function rent(g: Game, i: number, level = g.lots[i].level, buyer = g.turn) {
  const factor = 1 + bonus(g, i, buyer) / 100
  return Math.round(
    boards[g.map][i].price * [0, 0.55, 1, 1.65, 2.5][level] * factor * (g.map === 5 ? 1.3 : 1),
  )
}
function draw(g: Game, n = 1) {
  const p = g.players[g.turn]
  const obtained: Card[] = []
  for (let j = 0; j < n + Number(g.map === 3) && p.hand.length < 6; j++) {
    const card = pick(deck, g)
    p.hand.push(card)
    obtained.push(card)
  }
  if (obtained.length) note(g, p.name + ' 获得 ' + obtained.map((k) => cards[k].name).join('、'), 'card')
  else {
    p.cash += 200
    note(g, '背包已满，折换 200 金币', 'coin')
  }
}
function sell(g: Game, i: number) {
  const p = g.players[g.turn],
    cash = resale(g, i)
  p.cash += cash
  g.lots[i] = { owner: -1, level: 0 }
  note(g, p.name + ' 出售' + boards[g.map][i].name + '，获得 ' + cash, 'coin')
}
export function pay(g: Game, sum: number, to?: Player) {
  const p = g.players[g.turn]
  // 先按最新成交价变现股票，再折价卖房。
  for (const [z, count] of p.shares.entries()) {
    if (p.cash >= sum) break
    if (count) trade(g, z, -Math.min(count, Math.ceil((sum - p.cash) / g.market[z].at(-1)!)))
  }
  const owned = g.lots
    .map((_, i) => i)
    .filter((i) => g.lots[i].owner === g.turn)
    .sort((a, b) => resale(g, a) - resale(g, b))
  while (p.cash < sum && owned.length) sell(g, owned.shift()!)
  const paid = Math.min(sum, p.cash)
  p.cash -= paid
  if (to) {
    to.cash += paid
    p.report.paid += paid
    to.report.collected += paid
  }
  note(
    g,
    p.name + (to ? ' 向 ' + to.name + ' 支付租金 ' : ' 支出 ') + paid,
    'pay',
    to ? g.players.indexOf(to) : undefined,
  )
  if (paid < sum) {
    p.out = true
    note(g, p.name + ' 破产了', 'out')
  }
}
// 一段动画只走到本次落点、第一个障碍或下一个需要选择的路口。
function segment(
  g: Game,
  from: number,
  steps: number,
  reverse: boolean,
  choice?: number,
  ignoreTraps = false,
) {
  const path: number[] = []
  const tiles = boards[g.map]
  let i = from
  while (path.length < steps) {
    const exits = reverse ? tiles[i].back : tiles[i].next
    if (exits.length > 1 && choice === undefined) break
    i = exits[choice ?? 0]
    choice = undefined
    path.push(i)
    if (!ignoreTraps && g.traps[i]) break
  }
  return path
}

// 遥控骰子、陷阱和电脑共用同一张路网。放置道具时可越过已有的障碍。
export function paths(g: Game, steps: number, reverse = false, ignoreTraps = false) {
  const tiles = boards[g.map],
    routes: number[][] = []
  function explore(from: number, walked: number[]) {
    const exits = reverse ? tiles[from].back : tiles[from].next
    for (let n = 0; n < exits.length; n++) {
      const path = walked.concat(segment(g, from, steps - walked.length, reverse, n, ignoreTraps))
      const end = path.at(-1)!
      if (path.length === steps || (!ignoreTraps && g.traps[end])) routes.push(path)
      else explore(end, path)
    }
  }
  explore(g.players[g.turn].pos, [])
  return routes
}
export function directions(g: Game) {
  const pos = g.players[g.turn].pos,
    t = boards[g.map][pos]
  const names = g.reverse ? t.entries : t.exits
  return names.map((name, index) => ({
    name,
    index,
    path: segment(g, pos, g.remaining, g.reverse, index),
  }))
}
export function trapSites(g: Game) {
  const choices = new Map<number, { steps: number; via: string }>()
  for (const path of paths(g, 6, false, true)) {
    let via = ''
    let prev = g.players[g.turn].pos
    path.forEach((index, i) => {
      const tile = boards[g.map][prev]
      if (tile.next.length > 1) via = tile.exits[tile.next.indexOf(index)]
      if (!g.traps[index] && (!choices.has(index) || choices.get(index)!.steps > i + 1)) {
        choices.set(index, { steps: i + 1, via })
      }
      prev = index
    })
  }
  return new Map([...choices.entries()].sort((a, b) => a[1].steps - b[1].steps))
}
function move(g: Game, dice: number[], reverse = false) {
  const p = g.players[g.turn]
  g.dice = dice
  g.flight = dice.length === 2
  g.reverse = reverse
  g.remaining = dice.reduce((a, b) => a + b, 0)
  g.path = segment(g, p.pos, g.remaining, reverse)
  g.phase = 'move'
  note(g, p.name + ' 掷出 ' + dice.join(' + ') + ' 点', 'roll')
}
export function lapReward(g: Game) {
  return 600 + (g.players[g.turn].hero === 0 ? 300 : 0) + (g.map === 0 ? 200 : 0)
}
function settle(g: Game) {
  const p = g.players[g.turn],
    tiles = boards[g.map]
  if (!g.reverse && g.path.includes(0)) {
    p.report.laps++
    const reward = lapReward(g)
    p.cash += reward
    if (g.map === 2) p.shields++
    note(g, '经过起点，领取 ' + reward + ' 金币' + (g.map === 2 ? '和护盾' : ''), 'coin')
    draw(g, p.hero === 4 ? 2 : 1)
  }
  if (g.path.length) p.pos = g.path.at(-1)!
  g.remaining -= g.path.length
  if (g.remaining && (!g.path.length || !g.traps[p.pos])) {
    g.phase = 'fork'
    note(g, p.name + ' 正在选择路线，还剩 ' + g.remaining + ' 步', 'fork')
    return
  }
  g.remaining = 0
  g.phase = 'next'
  if (g.traps[p.pos]) {
    const trap = g.traps[p.pos]
    delete g.traps[p.pos]
    note(g, p.name + (trap === 'mine' ? ' 踩到地雷' : ' 被路障拦停'), 'trap')
    if (trap === 'mine') {
      pay(g, 400)
      if (p.out) return
    }
  }
  if (tiles[p.pos].kind === 'portal') {
    p.pos = 1
    p.report.portals++
    note(g, p.name + ' 跃迁至' + tiles[p.pos].name, 'card')
  }
  const t = tiles[p.pos],
    lot = g.lots[p.pos]
  switch (t.kind) {
    case 'fork':
      p.cash += 150
      note(g, p.name + ' 停在岔路口，领取 150 金币', 'coin')
      break
    case 'land':
      if (lot.owner < 0 || lot.owner === g.turn) {
        if (lot.level === 4) note(g, '已是满级酒店')
        else if (p.cash >= cost(g, p.pos)) {
          g.phase = 'land'
          note(g, p.name + ' 到达' + t.name)
        } else note(g, '金币不足，错过了' + t.name)
      } else if (p.shields) {
        p.shields--
        p.report.shielded++
        note(g, p.name + ' 触发护盾，免付租金', 'shield')
      } else pay(g, rent(g, p.pos), g.players[lot.owner])
      break
    case 'shop':
      if (p.hand.length >= 6) {
        draw(g)
        break
      }
      g.sale = []
      while (g.sale.length < 3) g.sale.push(pick(deck.filter((k) => !g.sale.includes(k)), g))
      note(g, p.name + ' 来到道具店')
      g.phase = 'shop'
      break
    case 'gold': {
      p.report.treasures++
      const reward = pick([350, 500, 800], g) * (g.map === 4 ? 2 : 1)
      p.cash += reward
      note(g, p.name + ' 挖到 ' + reward + ' 金币', 'coin')
      break
    }
    case 'gift':
      draw(g)
      break
    case 'visit':
      note(g, p.name + ' 受邀参加' + encounters[g.map].name, 'card')
      g.phase = 'visit'
      break
    case 'tax':
      note(g, '修理旅行车')
      pay(g, 250)
      break
    case 'event': {
      switch (pick([0, 1, 2, 3, 4, 5], g)) {
        case 0:
          p.shields++
          note(g, '海岛精灵送来免租盾', 'shield')
          break
        case 1:
          note(g, '突遇暴雨，维修屋顶')
          pay(g, 350)
          break
        case 2:
          p.cash += 600
          note(g, '赢得美食大赛，奖金 600', 'coin')
          break
        case 3:
          draw(g, 2)
          break
        case 4: {
          const sum = g.lots.filter((l) => l.owner === g.turn).length * 100 + 200
          p.cash += sum
          note(g, '小店分红，收入 ' + sum, 'coin')
          break
        }
        case 5: {
          const lots = g.lots.filter((l) => l.owner === g.turn && l.level < 4)
          if (lots.length) {
            pick(lots, g).level++
            note(g, '工匠造访，一处房产免费升级', 'home')
          } else draw(g)
        }
      }
    }
  }
}
export function targets(g: Game, key: Card) {
  switch (cards[key].target) {
    case 'step':
      return [1, 2, 3, 4, 5, 6]
    case 'tile':
      return [...trapSites(g).keys()]
    case 'rival':
      return g.players.map((_, i) => i).filter((i) => i !== g.turn && !g.players[i].out)
    case 'home':
      return g.lots.map((_, i) => i).filter((i) => g.lots[i].owner === g.turn && g.lots[i].level < 4)
    case 'enemy':
      return g.lots
        .map((_, i) => i)
        .filter((i) => g.lots[i].owner >= 0 && g.lots[i].owner !== g.turn && g.lots[i].level > 1)
    default:
      return []
  }
}
const die = (g: Game) => 1 + Math.floor(random(g) * 6)
function playCard(g: Game, index: number, target: number) {
  const p = g.players[g.turn],
    key = p.hand[index]
  if (g.used || !key || (cards[key].target && !targets(g, key).includes(target))) return false
  g.used = true
  p.report.played++
  if (!p.report.cardTypes.includes(key)) p.report.cardTypes.push(key)
  p.hand.splice(index, 1)
  note(g, p.name + ' 使用了' + cards[key].name, 'card')
  g.events[0].played = { key, target }
  switch (key) {
    case 'steer':
      move(g, [target])
      break
    case 'boost':
      move(g, [die(g), die(g)])
      break
    case 'back':
      move(g, [die(g)], true)
      break
    case 'build':
      g.lots[target].level++
      note(g, p.name + ' 免费升级了' + boards[g.map][target].name, 'home')
      break
    case 'break':
      g.lots[target].level--
      note(g, boards[g.map][target].name + ' 被降为 ' + g.lots[target].level + ' 级', 'trap')
      break
    case 'shield':
      p.shields++
      break
    case 'mine':
    case 'stop': {
      const pos = target
      g.traps[pos] = key
      note(g, boards[g.map][pos].name + ' 放置了' + cards[key].name, 'card')
      break
    }
    case 'swap': {
      const q = g.players[target]
      ;[p.pos, q.pos] = [q.pos, p.pos]
      break
    }
    case 'magnet':
      for (const q of g.players)
        if (q !== p && !q.out) {
          const amount = Math.min(150, q.cash)
          q.cash -= amount
          p.cash += amount
        }
  }
  return true
}
function next(g: Game) {
  do {
    g.turn = (g.turn + 1) % g.players.length
    const won = g.players.filter((p) => !p.out).length <= 1
    // 先收盘分红再记录资产。提前分出胜负时也记下最后一笔。
    if (!g.turn) closingBell(g)
    if (!g.turn || won) g.players.forEach((p, i) => p.report.values.push(assets(g, i)))
    if (!g.turn && !won) g.round++
    if (g.round > g.limit || won) {
      g.round = Math.min(g.limit, g.round)
      g.phase = 'over'
      g.turn = ranking(g)[0]
      note(g, g.players[g.turn].name + ' 赢得本局！', 'win')
      return
    }
  } while (g.players[g.turn].out)
  g.reverse = false
  g.flight = false
  g.used = false
  g.traded = false
  g.phase = 'roll'
  g.dice = []
  g.path = []
  g.sale = []
}
// 调用方持有自己的对局副本，只有合法指令才推进序号。
export function act(g: Game, a: Action): boolean {
  const p = g.players[g.turn],
    i = a.index ?? -1
  switch (g.phase) {
    case 'roll':
      if (a.type === 'roll') move(g, [die(g)])
      else if (a.type === 'trade') {
        const count = a.target ?? 0
        if (
          g.traded ||
          !Number.isInteger(i) ||
          !g.market[i] ||
          !Number.isInteger(count) ||
          !count ||
          p.shares[i] + count < 0 ||
          shareCount(p) + count > shareLimit ||
          count * g.market[i].at(-1)! > p.cash
        )
          return false
        trade(g, i, count)
        g.traded = true
      } else if (a.type === 'sell' && Number.isInteger(i) && g.lots[i]?.owner === g.turn) sell(g, i)
      else if (a.type !== 'card' || !Number.isInteger(i) || !playCard(g, i, a.target ?? -1)) return false
      break
    case 'fork': {
      if (a.type !== 'fork' || (i !== 0 && i !== 1)) return false
      const way = directions(g)[i]
      p.report.forks++
      g.path = way.path
      g.dice = []
      g.phase = 'move'
      note(g, p.name + ' 选择了' + way.name, 'route')
      break
    }
    case 'move':
      if (a.type !== 'settle') return false
      settle(g)
      break
    case 'land':
      if (a.type === 'buy') {
        const lot = g.lots[p.pos]
        p.cash -= cost(g, p.pos)
        lot.owner = g.turn
        lot.level++
        note(
          g,
          p.name + (lot.level === 1 ? ' 买下' : ' 升级了') + boards[g.map][p.pos].name,
          lot.level === 1 ? 'buy' : 'home',
        )
      } else if (a.type !== 'pass') return false
      else note(g, p.name + ' 放弃投资')
      g.phase = 'next'
      break
    case 'visit': {
      if (a.type !== 'visit' || (i !== 0 && i !== 1)) return false
      const gift = giftsFor(g)[i]
      p.report.visits++
      p.cash += gift.coins
      p.shares[gift.zone] += gift.shares
      p.shields += gift.shields
      p.hand.push(...gift.hand)
      note(g, p.name + ' 选择了' + gift.name + '，获得 ' + gift.description, gift.coins ? 'coin' : 'card')
      g.phase = 'next'
      break
    }
    case 'shop':
      if (a.type === 'shop') {
        if (!Number.isInteger(i) || !g.sale[i] || p.cash < cards[g.sale[i]].price) return false
        p.cash -= cards[g.sale[i]].price
        p.hand.push(g.sale[i])
        note(g, p.name + ' 买了' + cards[g.sale[i]].name, 'card')
      } else if (a.type !== 'pass') return false
      else note(g, p.name + ' 离开道具店')
      g.phase = 'next'
      break
    case 'next':
      if (a.type !== 'next') return false
      next(g)
      break
    default:
      return false
  }
  g.seq++
  return true
}

// 三档电脑共用掷骰和结算规则，决策只读取自己的手牌和棋盘上的公开信息。
export function autoAction(g: Game, difficulty = g.difficulty): Action {
  const p = g.players[g.turn]
  const relaxed = difficulty === 0,
    expert = difficulty === 2
  const left = g.limit - g.round
  function score(path: number[]) {
    const end = path.at(-1)!
    const i = expert && boards[g.map][end].kind === 'portal' ? 1 : end
    const t = boards[g.map][i],
      l = g.lots[i]
    const value = (!g.reverse && path.includes(0) ? 780 : 0) - (g.traps[end] === 'mine' ? 400 : 0)
    if (t.kind === 'gold') return value + (p.cash < 1200 ? 1100 : 500) * (g.map === 4 ? 2 : 1)
    if (t.kind === 'visit') return value + 400
    if (t.kind === 'gift') return value + 210
    if (t.kind === 'tax') return value - 250
    if (t.kind === 'fork') return value + 150
    if (t.kind !== 'land') return value
    if (l.owner !== g.turn && l.owner !== -1) return value - (p.shields ? 120 : rent(g, i))
    if (cost(g, i) > p.cash - (left ? 250 : 0) || l.level === 4) return value
    if (expert) {
      // 临近收盘时看资产净增值，前期更重视未来多个回合里能收的租金。
      const upside = t.price * (l.level ? 0.6 : 1) - cost(g, i)
      const gain = rent(g, i, l.level + 1) - rent(g, i, l.level)
      return value + upside + gain * Math.min(1.6, left * 0.047 * (g.players.length - 1))
    }
    return value + t.price * (1 + l.level)
  }
  if (g.phase === 'fork') {
    if (relaxed && random(g) < 0.7) return { type: 'fork', index: pick([0, 1], g) }
    const best = paths(g, g.remaining, g.reverse).sort((a, b) => score(b) - score(a))[0]
    const tile = boards[g.map][p.pos]
    return { type: 'fork', index: (g.reverse ? tile.back : tile.next).indexOf(best[0]) }
  }
  if (g.phase === 'move') return { type: 'settle' }
  if (g.phase === 'next') return { type: 'next' }
  if (g.phase === 'land')
    return { type: p.cash - cost(g, p.pos) >= 250 || g.round === g.limit ? 'buy' : 'pass' }
  if (g.phase === 'visit') {
    const values = giftsFor(g).map(
      (gift) =>
        gift.coins * (p.cash < 600 ? 2 : 1) +
        gift.shares * g.market[gift.zone].at(-1)! +
        (g.round < g.limit ? gift.shields * 350 + gift.hand.reduce((v, k) => v + cards[k].price, 0) : 0),
    )
    return { type: 'visit', index: values[0] >= values[1] ? 0 : 1 }
  }
  if (g.phase === 'shop') {
    if (expert && !left) return { type: 'pass' }
    const index = g.sale.findIndex(
      (k) => p.cash > cards[k].price + 600 && (!expert || !['stop', 'mine', 'back', 'swap'].includes(k)),
    )
    return index < 0 ? { type: 'pass' } : { type: 'shop', index }
  }
  if (p.bot && !g.traded && !relaxed) {
    const prices = g.market.map((h) => h.at(-1)!)
    const edges = prices.map((price, z) => baseline(g, z) - price)
    if (expert) {
      // 计入下次分红和向街区基准价回归的预期差额，留出买地所需的现金。
      const payments = Math.floor(g.limit / 4) - Math.floor((g.round - 1) / 4)
      for (let z = 0; z < 4; z++) {
        edges[z] = edges[z] * (1 - 0.76 ** (left + 1)) + Math.min(payments, 2) * (5 + development(g, z))
      }
    }
    const sell = p.shares.findIndex((n, z) => n > 0 && (p.cash < 500 || edges[z] < (expert ? -5 : -24)))
    if (sell >= 0) return { type: 'trade', index: sell, target: -p.shares[sell] }
    const index = edges.indexOf(Math.max(...edges))
    const count = Math.min(
      expert ? 5 : 3,
      shareLimit - shareCount(p),
      Math.floor((p.cash - (left ? 900 : 0)) / prices[index]),
    )
    if (count > 0 && edges[index] >= (expert ? 4 : 9) && (expert || p.cash > 1500 + count * prices[index]))
      return { type: 'trade', index, target: count }
  }
  if (!g.used && (!relaxed || random(g) > 0.42)) {
    const order: Card[] = expert
      ? ['build', 'magnet', 'break', 'steer', 'shield', 'boost', 'stop', 'back', 'swap', 'mine']
      : ['build', 'magnet', 'break', 'steer', 'shield', 'mine', 'boost', 'stop', 'back', 'swap']
    for (const key of order) {
      const index = p.hand.indexOf(key)
      if (index < 0 || (key === 'shield' && p.shields > 0)) continue
      const opts = targets(g, key)
      if (cards[key].target && !opts.length) continue
      if (key === 'steer') {
        // 首轮有时留牌，估值接近时分散投资，避免每局都按座次抢同一排房子。
        if (!expert && g.round === 1 && random(g) < 0.4) continue
        const scores = opts.map(
          (step) => Math.max(...paths(g, step).map(score)) + random(g) * (expert ? 35 : 180),
        )
        if (expert && left > 2 && p.hand.length < 5 && Math.max(...scores) < 245) continue
        return { type: 'card', index, target: opts[scores.indexOf(Math.max(...scores))] }
      }
      if (expert && (key === 'build' || key === 'break')) {
        const change = key === 'build' ? 1 : -1
        const gains = opts.map(
          (i) => Math.abs(rent(g, i, g.lots[i].level + change) - rent(g, i)) + 0.6 * boards[g.map][i].price,
        )
        return { type: 'card', index, target: opts[gains.indexOf(Math.max(...gains))] }
      }
      if (expert && key === 'stop') {
        const values = opts.map((i) => score([i]))
        if (Math.max(...values) < 380) continue
        return { type: 'card', index, target: opts[values.indexOf(Math.max(...values))] }
      }
      if (expert && key === 'mine') {
        // 只在自己要掷出较大的点数才会踩到的地方设伏。
        const sites = trapSites(g)
        const far = opts.filter((i) => sites.get(i)!.steps >= 5)
        if (!far.length) continue
        return { type: 'card', index, target: pick(far, g) }
      }
      return { type: 'card', index, target: pick(opts, g) }
    }
  }
  return { type: 'roll' }
}
