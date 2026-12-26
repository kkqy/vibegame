import { useState } from 'react'
import { Minus, Plus, ChartCandlestick } from 'lucide-react'
import { development, holdings, priceText, type Game, type Action } from '../shared/game.ts'
import { shareCount, shareLimit } from '../shared/encounters.ts'
import { maps, districts } from '../shared/world.ts'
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
  const name = maps[g.map].streets[zone]
  const history = g.market[zone]
  const price = history.at(-1)!
  const owned = p.shares[zone],
    available = shareLimit - shareCount(p)
  const buy = Math.min(available, Math.floor(p.cash / price))
  const max = Math.max(1, owned, buy)
  const total = qty * price
  return (
    <Modal title="海岛股市" onClose={close} kind="market">
      <div className="pad stack">
        <div className="row wallet">
          <span>
            <Art i={12} />
            {priceText(p.cash)}
          </span>
          <span>
            <ChartCandlestick />
            市值 {priceText(holdings(g, seat))}
          </span>
          <b>
            {shareCount(p)} / {shareLimit} 股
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
            <span>每股分红 {5 + development(g, zone)} 金币</span>
          </div>
          <Chart history={history} />
        </div>
        <p>每回合结束时更新股价，每 4 回合分红。对应街区的房产等级越高，分红越多。每人最多持有 8 股。</p>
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
              <b>合计 {priceText(total)} 金币</b>
            </div>
            <div className="row equal">
              <button
                className="soft"
                disabled={qty > owned}
                onClick={() => send({ type: 'trade', index: zone, target: -qty })}
              >
                卖出 {qty} 股
              </button>
              <button
                className="btn gold"
                disabled={qty > buy}
                onClick={() => send({ type: 'trade', index: zone, target: qty })}
              >
                买入 {qty} 股
              </button>
            </div>
          </>
        ) : (
          <div className="rule">
            {g.traded && canTrade ? '本回合已交易' : '轮到你掷骰前，可买入或卖出一次'}
          </div>
        )}
      </div>
    </Modal>
  )
}
