import { useState } from 'react'
import { Minus, Plus, ChartCandlestick } from 'lucide-react'
import { development, dividends, holdings, priceText, type Game, type Action } from '../shared/game.ts'
import { shareCount, shareLimit } from '../shared/encounters.ts'
import { maps, districts } from '../shared/world.ts'
import { pastLastRoll } from './forecast.ts'
import { Art, Modal } from './ui.tsx'

function Chart({ history }: { history: number[] }) {
  const current = history.at(-1)!
  const min = Math.min(...history) - 8,
    max = Math.max(...history) + 8
  const values = history.length > 1 ? history : [current, current]
  const points = values
    .map((v, i) => (i * 248) / (values.length - 1) + 2 + ',' + (70 - (64 * (v - min)) / (max - min)))
    .join(' ')
  const lastY = 70 - (64 * (current - min)) / (max - min)
  return (
    <svg
      viewBox="0 0 256 76"
      role="img"
      aria-label={'价格从 ' + history[0] + ' 变为 ' + current + '，最高 ' + (max - 8) + '，最低 ' + (min + 8)}
    >
      <defs>
        <linearGradient id="priceFill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#39bede" stopOpacity=".42" />
          <stop offset="1" stopColor="#39bede" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[12, 36, 60].map((y) => (
        <line key={y} x1="0" x2="256" y1={y} y2={y} stroke="#acddf3" strokeDasharray="3 3" />
      ))}
      <polygon points={'2,76 ' + points + ' 250,76'} fill="url(#priceFill)" />
      <polyline
        points={points}
        fill="none"
        stroke="#148edd"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={250} cy={lastY} r="4" stroke="#148edd" fill="#fff" strokeWidth="2.5" />
    </svg>
  )
}

export function Market({
  g,
  seat,
  close,
  send,
  canTrade,
}: {
  g: Game
  seat: number
  close: () => void
  send: (a: Action) => void
  canTrade: boolean
}) {
  const [zone, setZone] = useState(0)
  const [qty, setQty] = useState(1)
  const p = g.players[seat]
  const count = shareCount(p)
  const payout = dividends(g, p)
  const perShare = 5 + development(g, zone)
  const payday = g.round % 4 ? '第 ' + Math.ceil(g.round / 4) * 4 + ' 回合' : '本回合'
  const name = maps[g.map].streets[zone]
  const history = g.market[zone]
  const price = history.at(-1)!
  const owned = p.shares[zone],
    available = shareLimit - count
  const buy = Math.min(available, Math.floor(p.cash / price))
  const max = Math.max(1, owned, buy)
  const total = qty * price
  const trade = canTrade && g.traded && g.events.find((e) => e.actor === seat && e.kind === 'trade')
  let waiting = '轮到你时，可在掷骰前交易。'
  if (p.out) waiting = '已破产，只能查看行情。'
  else if (g.turn === seat && g.phase === 'fork') waiting = '请回棋盘选路，还剩 ' + g.remaining + ' 步。'
  else if (g.turn === seat && g.phase === 'land')
    waiting = '请回棋盘决定是否' + (g.lots[p.pos].level ? '升级' : '购地') + '。'
  else if (pastLastRoll(g, seat)) waiting = '最后一回合已掷骰，不能再交易。'
  else if (g.turn === seat && g.phase !== 'roll') waiting = '本回合已掷骰，只能查看行情。'
  let buyHint = '买后现金 ' + priceText(p.cash - total)
  if (!available) buyHint = '已持满 ' + shareLimit + ' 股'
  else if (qty > available) buyHint = total > p.cash ? '现金不足且持股超限' : '最多持有 ' + shareLimit + ' 股'
  else if (total > p.cash) buyHint = '还差 ' + priceText(total - p.cash) + ' 金币'
  let sellHint = '卖后现金 ' + priceText(p.cash + total)
  if (qty > owned) sellHint = owned ? '仅持有 ' + owned + ' 股' : '未持有'
  return (
    <Modal title="海岛股市" onClose={close} kind="market">
      <div className="pad stack">
        <div className="row wallet">
          <span>
            <Art i={12} />
            现金 {priceText(p.cash)}
          </span>
          <span>
            <ChartCandlestick />
            市值 {priceText(holdings(g, seat))}
          </span>
          <b>
            {count}/{shareLimit} 股
          </b>
        </div>
        <div className="listings">
          {g.market.map((h, i) => {
            const v = h.at(-1)!,
              delta = v - (h.at(-2) ?? v)
            return (
              <button
                key={i}
                aria-pressed={zone === i}
                onClick={() => {
                  if (i === zone) return
                  setZone(i)
                  setQty(1)
                }}
              >
                <span>
                  <i style={{ background: districts[i] }} />
                  {maps[g.map].streets[i]}
                </span>
                <b>{v}</b>
                <small className={delta > 0 ? 'gain' : delta < 0 ? 'loss' : ''}>
                  {delta > 0 ? '+' : ''}
                  {delta}
                </small>
                <small>持有 {p.shares[i]}</small>
              </button>
            )
          })}
        </div>
        <div className="priceChart">
          <div className="row">
            <b>{name} · 走势</b>
            <span>每股分红 {perShare} 金币</span>
          </div>
          <Chart history={history} />
        </div>
        <p>
          <b>{payday}收盘 · 当前预计分红 {payout}</b>
          <br />
          每回合限交易一次，收盘调价。每 4 回合按持股和房产等级分红。
        </p>
        {canTrade && !g.traded ? (
          <>
            <div className="row order">
              <button
                type="button"
                className="small"
                aria-label="减少股数"
                disabled={qty <= 1}
                onClick={() => setQty(qty - 1)}
              >
                <Minus />
              </button>
              <b>{qty} 股</b>
              <button
                type="button"
                className="small"
                aria-label="增加股数"
                disabled={qty >= max}
                onClick={() => setQty(qty + 1)}
              >
                <Plus />
              </button>
              <div>
                <b>合计 {priceText(total)} 金币</b>
                <small>最多可买 {buy} 股</small>
              </div>
            </div>
            <div className="row equal">
              <button
                className="soft"
                aria-label={'卖出 ' + qty + ' 股'}
                aria-describedby={qty <= owned ? 'sellHint sellPayout' : 'sellHint'}
                disabled={qty > owned}
                onClick={() => send({ type: 'trade', index: zone, target: -qty })}
              >
                卖出 {qty} 股
                <small id="sellHint">{sellHint}</small>
                {qty <= owned && <small id="sellPayout">预计分红 {payout - qty * perShare}</small>}
              </button>
              <button
                className="btn gold"
                aria-label={'买入 ' + qty + ' 股'}
                aria-describedby={qty <= buy ? 'buyHint buyPayout' : 'buyHint'}
                disabled={qty > buy}
                onClick={() => send({ type: 'trade', index: zone, target: qty })}
              >
                买入 {qty} 股
                <small id="buyHint">{buyHint}</small>
                {qty <= buy && <small id="buyPayout">预计分红 {payout + qty * perShare}</small>}
              </button>
            </div>
          </>
        ) : (
          <div className="rule">
            {canTrade && g.traded ? (
              <>
                <b>本回合已交易</b>
                {trade && <p>{trade.text}</p>}
              </>
            ) : waiting}
          </div>
        )}
      </div>
    </Modal>
  )
}
