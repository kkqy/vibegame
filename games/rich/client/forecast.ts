import { boards, type Card } from '../shared/world.ts'
import { encounters } from '../shared/encounters.ts'
import { assets, cost, lapReward, pay, rent, resale, type Game } from '../shared/game.ts'

// 路径不含出发格。遥控骰子在出发前腾出一格手牌，岔路选择时卡片已经扣掉。
export function landing(g: Game, path: number[], steer = false) {
  const board = boards[g.map]
  const end = path.at(-1)!
  const p = g.players[g.turn]
  const crossed = !g.reverse && path.includes(0)
  const free = 6 - p.hand.length + Number(steer)
  const full = free <= (crossed ? 1 + Number(p.hero === 4) + Number(g.map === 3) : 0)
  let cash = p.cash
  const details: string[] = []
  let warning = ''
  if (crossed) {
    const reward = lapReward(g) + (free ? 0 : 200)
    cash += reward
    details.push('起点 +' + reward)
  }
  // 现金不足时用实际扣款顺序试算。地雷可能先卖掉脚下的房子，再触发落地事件。
  function charge(amount: number) {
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
    warning = player.out
      ? '会破产'
      : before.lots.some((lot, i) => lot.owner === g.turn && g.lots[i].owner < 0)
        ? '需卖房'
        : '需卖股'
  }
  if (g.traps[end] === 'mine') {
    details.push('地雷 −400')
    charge(400)
    if (g.players[g.turn].out) return { detail: details.join(' · '), warning }
  } else if (g.traps[end]) details.push('路障拦停')
  const i = board[end].kind === 'portal' ? 1 : end
  if (i !== end) details.push('跃迁至' + board[i].name)
  const lot = g.lots[i]
  switch (board[i].kind) {
    case 'land':
      if (lot.owner >= 0 && lot.owner !== g.turn) {
        const amount = rent(g, i)
        if (p.shields || (crossed && g.map === 2)) details.push('护盾免租 ' + amount)
        else {
          details.push('租金 −' + amount)
          charge(amount)
        }
      } else if (lot.level === 4) details.push('满级酒店')
      else {
        const price = cost(g, i)
        details.push((lot.level ? '升级 ' : '售价 ') + price)
        if (cash >= price) details.push('租金 ' + rent(g, i, lot.level + 1))
        else warning += (warning ? ' · ' : '') + '还差 ' + (price - cash)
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
      details.push(full ? '满手牌 +200' : g.map === 3 ? '最多抽两张卡' : '免费抽卡')
      break
    case 'event':
      details.push('随机奖惩')
      break
    case 'gold':
      details.push(g.map === 4 ? '宝藏 +700～1600' : '宝藏 +350～800')
      break
    case 'visit':
      details.push(encounters[g.map].name)
      break
    case 'shop':
      details.push(full ? '满手牌 +200' : '选购道具')
      break
    case 'start':
      details.push(g.reverse ? '逆行无奖励' : g.map === 2 ? '护盾 +1' : free ? '抽卡' : '含满手牌奖励')
  }
  return { detail: details.join(' · '), warning }
}

export function cardEffect(g: Game, i: number, card: Card) {
  const lot = g.lots[i]
  if (card === 'build' || card === 'break') {
    const next = lot.level + (card === 'build' ? 1 : -1)
    return '租金 ' + rent(g, i) + ' → ' + rent(g, i, next)
  }
  if (lot.owner >= 0) return g.players[lot.owner].name + ' · 租金 ' + rent(g, i)
  return boards[g.map][i].kind === 'land' ? '售价 ' + cost(g, i) : ''
}

// 房产按原价计入总资产，折扣购买、升级和折价出售都可能改变排名。
export function propertyChange(g: Game, i: number, seat: number, sell = false) {
  const lot = g.lots[i]
  const cash = sell ? resale(g, i) : -cost(g, i, g.players[seat])
  const after = { ...g, lots: g.lots.slice() }
  after.lots[i] = sell ? { owner: -1, level: 0 } : { owner: seat, level: lot.level + 1 }
  const zone = boards[g.map][i].zone
  const neighbors = g.lots.flatMap((l, j) => {
    if (j === i || l.owner !== seat || boards[g.map][j].zone !== zone) return []
    const delta = rent(after, j) - rent(g, j)
    return delta ? [delta] : []
  })
  return {
    cash: g.players[seat].cash + cash,
    gain: assets(after, seat) - assets(g, seat) + cash,
    neighbors: neighbors.length,
    extraRent: neighbors.reduce((total, n) => total + n, 0),
  }
}
