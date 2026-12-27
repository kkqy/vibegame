import { useEffect, useRef, useState } from 'react'
import type { Game } from '../shared/game.ts'
import { assets, holdings, priceText } from '../shared/game.ts'
import { colors } from '../shared/world.ts'
import { Avatar } from './ui.tsx'

export function FinalRanking({ g, seat, rank }: { g: Game; seat: number; rank: number[] }) {
  return (
    <div className="standings">
      {rank.map((s, i) => {
        const p = g.players[s]
        const total = assets(g, s)
        const stock = holdings(g, s)
        return (
          <div className={s === seat ? 'rank self' : 'rank'} key={s}>
            <b>{i + 1}</b>
            <Avatar hero={p.hero} />
            <div>
              <div className="finalSum">
                <strong>{p.name}</strong>
                {s === seat && <small>你</small>}
                {p.out && <small className="risk">已破产</small>}
                <b>总资产 {priceText(total)}</b>
              </div>
              <p>
                <span>现金 {priceText(p.cash)}</span>
                <span>房产 {priceText(total - p.cash - stock)}</span>
                <span>股票 {priceText(stock)}</span>
              </p>
            </div>
          </div>
        )
      })}
    </div>
  )
}

// 玩家可以逐回合拖动时间轴，比较每位玩家在同一时刻的资产。
export function Report({ g, focus, select }: { g: Game; focus: number; select: (seat: number) => void }) {
  const [cursor, seek] = useState<number>()
  const chart = useRef<SVGSVGElement>(null)
  useEffect(() => {
    // 图内滑动只拖时间轴。浏览器启动惯性滚动时，会把紧接着点头像当作停止滚动。
    const svg = chart.current!
    const start = (e: TouchEvent) => e.preventDefault()
    svg.addEventListener('touchstart', start, { passive: false })
    return () => svg.removeEventListener('touchstart', start)
  }, [])
  const over = g.phase === 'over'
  const data = g.players.map((p, i) => (over ? p.report.values : [...p.report.values, assets(g, i)]))
  const last = data[0].length - 1
  const step = cursor ?? last
  const end = step === last
  const origin = g.round - last
  const heading = end
    ? over
      ? '结算'
      : '当前'
    : step + origin === 0
      ? '开局'
      : '第 ' + (step + origin) + ' 回合'
  const min = Math.max(0, Math.floor((Math.min(...data.flat()) - 501) / 1000) * 1000)
  const max = Math.ceil((Math.max(...data.flat()) + 501) / 1000) * 1000
  const left = 48,
    span = 293,
    width = 358
  const x = (i: number) => left + (span * i) / last
  function scrub(svg: SVGSVGElement, clientX: number) {
    const rect = svg.getBoundingClientRect()
    const position = ((clientX - rect.left) / rect.width) * width
    const n = Math.round(((position - left) / span) * last)
    seek(n >= last ? undefined : Math.max(0, n))
  }
  const y = (v: number) => 141 - (120 * (v - min)) / (max - min)
  const p = g.players[focus],
    stats = p.report
  return (
    <section className="report stack">
      <div className="row">
        <strong>总资产走势</strong>
        <span>{heading}</span>
      </div>
      <div className="curve">
        <svg
          ref={chart}
          viewBox={`0 0 ${width} 158`}
          role="img"
          aria-label={p.name + heading + '的总资产 ' + priceText(data[focus][step])}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            scrub(e.currentTarget, e.clientX)
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) scrub(e.currentTarget, e.clientX)
          }}
        >
          {[max, (max + min) / 2, min].map((n) => (
            <g key={n}>
              <line x1="47" x2="345" y1={y(n)} y2={y(n)} stroke="#a3cfe9" strokeDasharray="3 3" />
              <text x="40" y={y(n) + 5} textAnchor="end" fill="#43698d" fontSize="12">
                {n}
              </text>
            </g>
          ))}
          {data.map((values, i) => (
            <polyline
              key={i}
              points={values.map((v, j) => x(j) + ',' + y(v)).join(' ')}
              stroke={colors[i]}
              strokeWidth={focus === i ? 4 : 2.5}
              opacity={focus === i ? 1 : 0.68}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          <line x1={x(step)} x2={x(step)} y1="7" y2="148" stroke="#3383ad" strokeDasharray="3 2" />
          {data.map((v, i) => (
            <circle
              key={i}
              cx={x(step)}
              cy={y(v[step])}
              r={i === focus ? 5.5 : 4}
              stroke="white"
              strokeWidth="1.8"
              fill={colors[i]}
            />
          ))}
        </svg>
        <input
          type="range"
          aria-label="回顾资产变化"
          aria-valuetext={heading}
          value={step}
          min={0}
          max={last}
          onChange={(e) => {
            const n = Number(e.target.value)
            seek(n === last ? undefined : n)
          }}
        />
      </div>
      <div className="row ledgerNav">
        {g.players.map((v, i) => (
          <button
            key={v.id}
            aria-label={'查看走势 ' + v.name}
            aria-pressed={focus === i}
            onClick={() => select(i)}
          >
            <Avatar hero={v.hero} />
            <span>{v.name}</span>
            <strong style={{ color: colors[i] }}>{priceText(data[i][step])}</strong>
          </button>
        ))}
      </div>
      <h3>
        {p.name} · 本局累计
        {end && p.out && <small className="risk">已破产</small>}
      </h3>
      <div className="reportTotals">
        <span>
          收租 <b>{priceText(stats.collected)}</b>
        </span>
        <span>
          付租 <b>{priceText(stats.paid)}</b>
        </span>
        <span>
          股息 <b>{priceText(stats.dividends)}</b>
        </span>
      </div>
      <p>
        使用卡片 {stats.played} 张 · 岔路选路 {stats.forks} 次
      </p>
    </section>
  )
}
