import { boards, type Card, type Tile } from '../shared/world.ts'
import { encounters, giftsFor, shareCount } from '../shared/encounters.ts'
import { assets, cost, dividends, lapReward, paths, pay, priceText, rent, rentPlace, rentRow, resale, stormCost, type Game } from '../shared/game.ts'

// 最后一回合仍按座次行动。先掷完的玩家没有下一次用卡、交易或卖房的机会。
export function pastLastRoll(g: Game, seat: number) {
  return g.round === g.limit && (seat < g.turn || (seat === g.turn && g.phase !== 'roll'))
}

// 房客破产时可能一枚金币也付不出。仅用紧邻落地前后的两份记录核对本次实收。
export function collectedRent(g: Game, before: Game | undefined, owner: number) {
  if (before?.phase !== 'move' || before.seq + 1 !== g.seq) return
  return g.players[owner].report.collected - before.players[owner].report.collected
}

export function rentLabel(g: Game, i: number, seat = g.turn) {
  const count = rentRow(g, i, seat).length
  return count > 1 ? count + ' 栋总租金' : '租金'
}

// 交租或免租的同一步还可能经过起点、踩到地雷。只给落地的人补充这几笔收支。
export function rentBanner(g: Game, seat: number) {
  const last = g.events[0]
  if (g.phase !== 'next' || last.seq !== g.seq) return
  const { pos, hero } = g.players[g.turn]
  const shield = last.kind === 'shield' && g.lots[pos].owner >= 0
  if (!shield && last.recipient === undefined) return
  const action = shield ? '护盾免租 ' : last.recipient === seat ? '收租 +' : g.turn === seat ? '租金 −' : '交租 '
  const text = rentPlace(g, pos) + ' · ' + action + priceText(rent(g, pos))
  if (g.turn !== seat) return { text }
  const events = g.events.filter((e) => e.seq === g.seq)
  const extra = []
  if (!g.reverse && g.path.includes(0)) {
    extra.push('起点 +' + priceText(lapReward(g.map, hero)))
    // 最新的记录在前。起点奖励紧接着抽卡，手牌满时这条抽卡记录会变成金币。
    if (events.at(-2)?.kind === 'coin') extra.push('满手牌 +200')
  }
  if (events.some((e) => e.kind === 'pay' && e.recipient === undefined)) extra.push('地雷 −400')
  return { text, extra: extra.join(' · ') }
}

// 只有随结算一起到账的分红才能用最终持股核对。早先的记录保留当时的原文。
export function resultLog(g: Game) {
  const signed = (n: number) => n > 0 ? '+' + n : String(n)
  return g.events.flatMap((event) => {
    if (event.kind !== 'dividend' || event.seq !== g.seq) return event
    return g.players.flatMap((p, actor) => {
      const income = dividends(g, p)
      if (!income) return []
      const delta = p.shares.reduce((total, count, zone) => {
        const prices = g.market[zone]
        return total + count * (prices.at(-1)! - prices.at(-2)!)
      }, 0)
      const text = `${p.name} 收盘 ${signed(delta + income)}（股票市值 ${signed(delta)}，分红 +${income}）`
      return [{ ...event, actor, text }]
    })
  })
}

// 沿用已经排好的名次，零资产也可能是唯一未破产的玩家。
export function victoryReason(g: Game, second: number) {
  const other = g.players[second]
  if (other.out) return '第 ' + g.round + ' 回合 · 其余玩家均已破产'
  const end = g.round + ' 回合结束 · '
  if (assets(g, g.turn) > assets(g, second)) return end + '总资产最高'
  if (g.players[g.turn].cash > other.cash) return end + '总资产相同，现金更多'
  return end + '总资产和现金相同，先出发者胜'
}

// 只解释这次实际发生的折现。手牌已满时，折成金币的卡片不再提示末轮用不了。
export function visitOffer(g: Game) {
  const event = encounters[g.map]
  const gifts = giftsFor(g)
  const hints = []
  if (g.round === g.limit) {
    const unused = []
    if (gifts.some((v) => v.hand.length)) unused.push('卡片')
    if (gifts.some((v) => v.shields)) unused.push('护盾')
    if (unused.length) hints.push('最后一回合，领到的' + unused.join('和') + '用不上了。')
  }
  if (gifts.some((v, i) => v.hand.length < (event.gifts[i].cards?.length ?? 0))) {
    hints.push('装不下的卡已折成金币。')
  }
  if (gifts.some((v, i) => v.shares < (event.gifts[i].shares ?? 0))) {
    hints.push('多出的股份按市价折现。')
  }
  return { gifts, line: hints.join('') || event.line }
}

// 拆迁不动现金。只还原本次降级的房子，即使刚读档也不会把别的收支算进去。
export function demolitionLoss(g: Game, seat: number) {
  const site = g.events.find((e) => e.seq === g.seq && e.played?.key === 'break')?.played?.target
  if (site === undefined || g.lots[site].owner !== seat) return
  const before = { ...g, lots: g.lots.slice() }
  before.lots[site] = { owner: seat, level: g.lots[site].level + 1 }
  return {
    name: rentPlace(g, site),
    loss: assets(before, seat) - assets(g, seat),
    oldRent: rent(before, site),
    newRent: rent(g, site),
  }
}

// 变卖后的现金可能反而增加。只比较本人落地前后的连续两步，重连时不合并多轮收支。
export function forcedSale(before: Game, g: Game, seat: number) {
  if (before.phase !== 'move' || before.turn !== seat || before.seq + 1 !== g.seq) return null
  const p = g.players[seat]
  const shares = shareCount(before.players[seat]) - shareCount(p)
  const homes = before.lots.flatMap((lot, i) => lot.owner === seat && g.lots[i].owner !== seat ? [i] : [])
  if (!shares && !homes.length) return null
  const sold = [shares && shares + ' 股', homes.length && homes.length + ' 处房产'].filter(Boolean).join('、')
  const events = g.events.filter((e) => e.seq === g.seq).reverse()
  const mine = before.traps[before.path.at(-1)!] === 'mine'
  const reasons = events.filter((e) => e.kind === 'pay').map((e, i) => {
    if (e.recipient !== undefined) return rentLabel(g, p.pos)
    return mine && !i ? '地雷' : '维修'
  })
  return {
    seq: g.seq,
    reason: reasons.join('、'),
    sold,
    discount: homes.reduce((sum, i) => sum - propertyChange(before, i, seat, true).gain, 0),
    change: assets(g, seat) - assets(before, seat),
    cash: before.players[seat].cash,
    balance: p.cash,
    events,
  }
}

// 开局前显示抽卡上限。开局后按手牌余量显示实际张数，满手牌折为金币。
export function rewardHint(map: number, hero: number, kind: Tile['kind'], held?: number) {
  if (kind === 'event') return '有 1/6 的概率遇暴雨，维修费 ' + stormCost + ' 金币。其余可得金币、护盾、卡片或免费升级。'
  if (kind === 'gold') return map === 4 ? '宝藏 +700～1600' : '宝藏 +350～800'
  if (kind !== 'start' && kind !== 'gift') return ''
  const max = 1 + Number(kind === 'start' && hero === 4) + Number(map === 3)
  const draw = held === undefined ? max : Math.min(6 - held, max)
  const reward = draw ? (held === undefined ? '最多抽 ' : '抽 ') + draw + ' 张卡' : '满手牌 +200'
  if (kind === 'gift') return reward
  return '顺行 +' + lapReward(map, hero) + (map === 2 ? ' · 护盾 +1' : '') + ' · ' + reward
}

// 自由查看时按查看者的角色、手牌和当前房主报价，不假定已经走完某条路线。
export function landmarkHint(g: Game, seat: number, i: number) {
  const kind = boards[g.map][i].kind
  const p = g.players[seat]
  if (kind === 'fork') return '经过时按剩余步数选路。刚好停在这里可得 150 金币，下回合掷骰后选路。'
  if (kind === 'tax') return '支付 250 金币维修费。'
  if (kind === 'shop') return p.hand.length === 6 ? '满手牌 +200' : '可选购一张卡。'
  if (kind === 'portal') {
    const exit = boards[g.map][1].name
    const owner = g.lots[1].owner
    if (owner < 0) return '跃迁至' + exit + ' · 售价 ' + cost(g, 1, p)
    const name = owner === seat ? '自己' : g.players[owner].name
    const shield = owner !== seat && p.shields ? ' · 有盾免租' : ''
    return '跃迁至' + exit + ' · ' + rentLabel(g, 1) + ' ' + rent(g, 1) + shield + ' · 房主 ' + name
  }
  return rewardHint(g.map, p.hero, kind, p.hand.length)
}

// 路径不含出发格。出发前用卡会腾出一格手牌，岔路选择时卡片已经扣掉。
export function landing(g: Game, path: number[], card?: 'steer' | 'mine' | 'stop' | 'boost' | 'back' | 'swap') {
  const board = boards[g.map]
  const end = path.at(-1)!
  const placing = card === 'mine' || card === 'stop' ? card : undefined
  const trap = placing ?? g.traps[end]
  const p = g.players[g.turn]
  const reverse = card === 'back' || g.reverse
  const crossed = !reverse && path.includes(0)
  const free = 6 - p.hand.length + Number(!!card)
  let drawn = crossed ? Math.min(free, 1 + Number(p.hero === 4) + Number(g.map === 3)) : 0
  let exchanged = crossed && !free ? 200 : 0
  const full = free === drawn
  let cash = p.cash
  const details: string[] = []
  let warning = ''
  let rentDue = 0
  if (crossed) {
    const reward = lapReward(g.map, p.hero)
    cash += reward + exchanged
    details.push('起点 +' + reward)
    if (g.map === 2) details.push('护盾 +1')
  }
  // 先抽起点奖励，再触发落点。只有整次抽卡一张也拿不到时才折现。
  function quote(owner: number, arrival: number) {
    if (drawn) details.push('抽 ' + drawn + ' 张卡')
    if (exchanged) details.push('满手牌 +' + exchanged)
    return { detail: details.join(' · '), warning, owner, rentDue, arrival }
  }
  // 现金不足时用实际扣款顺序试算。地雷可能先卖掉脚下的房子，再触发落地事件。
  function charge(amount: number, possible = false) {
    if (cash >= amount) {
      cash -= amount
      return
    }
    const before = g
    g = structuredClone(g)
    const player = g.players[g.turn]
    player.cash = cash
    pay(g, amount)
    cash = player.cash
    const result = player.out
      ? '破产'
      : before.lots.some((lot, i) => lot.owner === g.turn && g.lots[i].owner < 0)
        ? '卖房'
        : '卖股'
    if (!possible) warning = (player.out ? '会' : '需') + result
    else if (!warning.endsWith(result)) warning += (warning ? ' · ' : '') + '可能' + result
  }
  if (trap === 'mine') {
    details.push('地雷 −400')
    charge(400)
    if (g.players[g.turn].out) return quote(-1, end)
  } else if (trap) details.push('路障拦停')
  const i = board[end].kind === 'portal' ? 1 : end
  if (i !== end) details.push('跃迁至' + board[i].name)
  const lot = g.lots[i]
  switch (board[i].kind) {
    case 'land':
      if (lot.owner >= 0 && lot.owner !== g.turn) {
        const amount = rent(g, i)
        if (p.shields || (crossed && g.map === 2)) {
          const count = rentRow(g, i).length
          details.push(count > 1 ? '护盾免付 ' + count + ' 栋租金 ' + amount : '护盾免租 ' + amount)
        } else {
          rentDue = amount
          details.push(rentLabel(g, i) + ' −' + amount)
          charge(amount)
        }
      } else if (lot.level === 4) details.push('满级酒店')
      else {
        const price = cost(g, i)
        details.push((lot.level ? '升级 ' : '售价 ') + price)
        if (cash >= price) details.push(rentLabel(g, i) + ' ' + rent(g, i, lot.level + 1))
        else if (!card || card === 'steer') warning += (warning ? ' · ' : '') + '还差 ' + (price - cash)
      }
      break
    case 'tax':
      details.push('维修 −250')
      charge(250)
      break
    case 'fork':
      details.push('补给 +150')
      break
    case 'gift':
      if (full) exchanged += 200
      else if (crossed || g.map === 3) drawn += Math.min(1 + Number(g.map === 3), free - drawn)
      else details.push('免费抽卡')
      break
    case 'event': {
      details.push('奇遇', '1/6 暴雨 −' + stormCost)
      // 暴雨只是一种可能。先保留地雷引发的必然变卖，再按剩余现金试算维修费。
      if (cash < stormCost) charge(stormCost, true)
      break
    }
    case 'gold':
      details.push(landmarkHint(g, g.turn, i))
      break
    case 'visit':
      details.push(encounters[g.map].name)
      break
    case 'shop':
      if (full) exchanged += 200
      else details.push('选购道具')
      break
    case 'start':
      if (reverse) details.push('逆行无奖励')
  }
  // 先结算地雷和跃迁，再看实际落点的房主。脚下的房产可能已被自动变卖。
  return quote(lot.owner, i)
}

// 前面还要选路时，只提前说所有后续走法都绕不开的后果。
export function branchCost(g: Game, ways: { path: number[] }[]) {
  const quotes = ways.map(({ path }) => landing(g, path))
  const risks = [...new Set(quotes.map(({ warning }) => warning.split(' · ')[0]))]
  if (risks.every((s) => s === '会破产' || s === '需卖房' || s === '需卖股')) {
    return { warning: risks.length === 1 ? risks[0] : risks.map((s) => s.slice(1)).join('或') }
  }
  const dues = quotes.map(({ rentDue }) => rentDue)
  const low = Math.min(...dues), high = Math.max(...dues)
  if (low) return { detail: low === high ? '租金 −' + low : '租金 ' + low + '～' + high }
}

// 本轮只能用一张卡。只看普通骰子的所有走法，扣除现有护盾和过起点送的护盾。
export function shieldHint(g: Game, waiting = false) {
  const count = g.players[g.turn].shields
  const last = g.round === g.limit
  if (count) return `已有 ${count} 次免租，` + (last ? '最后一回合够用' : `用后共 ${count + 1} 次`)
  const dues: number[] = []
  for (let n = 1; n <= 6; n++)
    for (const path of paths(g, n)) dues.push(landing(g, path).rentDue)
  const low = Math.min(...dues), high = Math.max(...dues)
  const when = waiting ? '下次' : '本次'
  if (!high) return (last ? '最后一回合' : when + '掷骰') + '没有可免的租金'
  if (!low) return when + '最多可免租 ' + priceText(high) + ' 金币'
  return when + '可免租 ' + (low === high ? '' : priceText(low) + '～') + priceText(high) + ' 金币'
}

// 路障和地雷放好后自己先走。前面已有障碍时可放置，但这条路本次走不到目标格。
export function trapLanding(g: Game, path: number[], card: 'mine' | 'stop') {
  if (path.slice(0, -1).some((i) => g.traps[i])) return null
  return landing(g, path, card)
}

// 点数未知，只提示所有走法都绕不开的后果。换位后从对方所在格出发，仍用自己的钱和盾试算。
export function rollCardHint(g: Game, card: 'boost' | 'back' | 'swap', from?: number) {
  const dice = card === 'boost' ? 2 : 1
  const risks = new Map<string, number[]>()
  for (let n = dice; n <= 6 * dice; n++) {
    const ways = paths(g, n, card === 'back', false, from)
    const path = ways[0]
    const end = path.at(-1)!
    const quote = landing(g, path, card)
    if (n === dice && ways.length === 1 && g.traps[end]) {
      const stop = (card === 'swap' ? '必停' : '只能走 ' + path.length + ' 步到') + boards[g.map][end].name
      return { stop, text: quote.detail, warning: quote.warning }
    }
    const risk = quote.warning.split(' · ')[0]
    if (risk && ways.slice(1).every((way) => landing(g, way, card).warning.split(' · ')[0] === risk)) {
      if (!risks.has(risk)) risks.set(risk, [])
      risks.get(risk)!.push(n)
    }
  }
  for (const risk of ['会破产', '需卖房', '需卖股']) {
    const points = risks.get(risk)
    if (points) return { text: (dice === 2 ? '合计 ' : '掷到 ') + points.join('、') + ' 点', warning: risk }
  }
}

export function cardEffect(g: Game, i: number, card: Card) {
  const lot = g.lots[i]
  if (card === 'build' || card === 'break') {
    const next = lot.level + (card === 'build' ? 1 : -1)
    return rentLabel(g, i) + ' ' + rent(g, i) + ' → ' + rent(g, i, next)
  }
  if (lot.owner >= 0) return g.players[lot.owner].name + ' · ' + rentLabel(g, i) + ' ' + rent(g, i)
  return boards[g.map][i].kind === 'land' ? '售价 ' + cost(g, i) : ''
}

// 房产按原价计入总资产，折扣购买、升级和折价出售都可能改变排名。
export function propertyChange(g: Game, i: number, seat: number, sell = false) {
  const lot = g.lots[i]
  const cash = sell ? resale(g, i) : -cost(g, i, g.players[seat])
  const after = { ...g, lots: g.lots.slice() }
  after.lots[i] = sell ? { owner: -1, level: 0 } : { owner: seat, level: lot.level + 1 }
  const row = rentRow(g, i, seat)
  // 卖掉中间一栋后两边各自收租。每段从紧邻卖出位置的一栋查一次，避免整排重复相加。
  const at = row.indexOf(i)
  const remaining = sell
    ? row.filter((_, j) => Math.abs(j - at) === 1).map((index) => ({ index, rent: rent(after, index) }))
    : []
  return {
    cash: g.players[seat].cash + cash,
    gain: assets(after, seat) - assets(g, seat) + cash,
    row,
    remaining,
  }
}
