import { useState, type CSSProperties } from 'react'
import { Home } from 'lucide-react'
import { boards, colors, districts, maps, cards, type Card } from '../shared/world.ts'
import { cost, rent, type Game } from '../shared/game.ts'
import { cardEffect, landing } from './forecast.ts'
import { channels, landmarks } from './geography.ts'
import { itineraries } from './itinerary.ts'
import './route.css'

const icons = {
  start: '起',
  land: <Home aria-hidden />,
  gift: '卡',
  event: '?',
  gold: '★',
  shop: '店',
  tax: '修',
  portal: '跃',
  visit: '♥',
  fork: '岔',
}
const tones = {
  start: '#ec6342',
  land: '#e4f1ff',
  gift: '#f15995',
  event: '#845ee2',
  gold: '#f4ab22',
  shop: '#11ae7c',
  tax: '#517a9e',
  portal: '#6a4ef0',
  visit: '#f1486d',
  fork: '#13468c',
}
const hints = {
  start: '顺行经过领取金币和卡片',
  land: '',
  gift: '抽取道具卡',
  event: '随机触发好事或坏事',
  gold: '挖掘宝藏',
  shop: '购买卡片',
  tax: '维修费用 250 金币',
  portal: '跃迁到起点旁的地皮',
  visit: '从岛民的两份礼物中选一份',
  fork: '',
}
type Aim = { card: Card; sites: number[]; confirm: (target: number, steps: number[]) => void }
type Props = {
  map: number
  game?: Game
  seat?: number
  inspect?: (i: number) => void
  initial?: number
  aim?: Aim
  marked?: number[]
  mark?: (steps: number[]) => void
}

export function RouteMap({ map, game: g, seat = 0, inspect, aim, initial, marked = [], mark }: Props) {
  const tiles = boards[map]
  const from = g?.players[seat].pos ?? 0
  const [selected, select] = useState(
    aim?.sites.find((i) => i === marked.at(-1)) ??
      aim?.sites[0] ??
      initial ??
      marked.at(-1) ??
      g?.players[seat].pos ??
      tiles.findIndex((t) => t.kind === 'fork'),
  )
  const [route, choose] = useState<number | null>(null)
  const reverse = (g?.phase === 'fork' || g?.phase === 'move') && g.turn === seat && g.reverse
  const steer = aim?.card === 'steer'
  const limited = aim && (steer || cards[aim.card].target === 'tile')
  const routes = itineraries(map, from, selected, reverse).filter(
    ({ steps }) =>
      (!limited || steps.length <= 7) && (!steer || !steps.slice(1, -1).some((i) => g!.traps[i])),
  )
  const matching = routes.findIndex(
    (r) => r.steps.length === marked.length && r.steps.every((s, i) => marked[i] === s),
  )
  const index = (route ?? Math.max(0, matching)) % routes.length
  const plan = routes[index]
  const distance = plan.steps.length - 1
  const info = tiles[selected]
  const home = g?.lots[selected]
  const width = Math.max(...tiles.map((t) => t.x)) * 2 + 1,
    height = Math.max(...tiles.map((t) => t.z)) * 2 + 1
  const [mx, mz, size] = landmarks[map]
  const coast = tiles
    .filter((t) => !t.lane)
    .map((t) => [t.x + width / 2, t.z + height / 2].join(','))
    .join(' ')
  const owner = home?.owner ?? -1
  const price = g ? cost(g, selected, g.players[seat]) : Math.round(info.price * (map === 1 ? 0.8 : 1))
  const danger = plan.steps.slice(1, -1).some((i) => g?.traps[i])
  const quote = steer ? landing(g!, plan.steps.slice(1), true) : null
  let desc = hints[info.kind]
  if (info.kind === 'fork') desc = info.exits.join(' / ')
  if (info.kind === 'land')
    desc =
      owner < 0
        ? '售价 ' + price + ' 金币'
        : g!.players[owner].name + ' · ' + home!.level + ' 级 · 租金 ' + rent(g!, selected)
  if (aim?.card === 'build' || aim?.card === 'break')
    desc = g!.players[owner].name + ' · ' + cardEffect(g!, selected, aim.card)
  return (
    <div className="atlasBody">
      <div
        className="streetPlan"
        style={
          {
            '--water': maps[map].sea,
            '--ratio': width / height,
            aspectRatio: width / height,
            gridTemplateColumns: 'repeat(' + width + ',1fr)',
            gridTemplateRows: 'repeat(' + height + ',1fr)',
          } as CSSProperties
        }
      >
        <svg viewBox={'0 0 ' + width + ' ' + height} aria-hidden>
          <polygon
            points={coast}
            stroke="#c4f4ed"
            strokeWidth="1.12"
            strokeLinejoin="round"
            fill="none"
            opacity=".32"
          />
          <polygon
            points={coast}
            stroke={maps[map].land}
            strokeWidth=".89"
            strokeLinejoin="round"
            fill={maps[map].land}
            opacity=".8"
          />
          {channels(map).map((stream, i) => (
            <polyline
              key={i}
              points={stream.map(([x, z]) => [x + 0.5, z + 0.5].join(',')).join(' ')}
              stroke={map === 4 ? '#24b9c8' : maps[map].sea}
              strokeWidth=".72"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          ))}
          {tiles.map((t, i) => (
            <g key={i} transform={'translate(' + (t.x + width / 2) + ' ' + (t.z + height / 2) + ')'}>
              {(reverse ? t.back : t.next).map((n, j) => {
                const q = tiles[n],
                  dx = q.x - t.x,
                  dz = q.z - t.z
                const chosen = plan.steps.includes(i) && plan.steps[plan.steps.indexOf(i) + 1] === n
                return (
                  <g key={j} transform={'rotate(' + (Math.atan2(dz, dx) * 180) / Math.PI + ')'}>
                    <path
                      d="M0 0H1"
                      stroke={chosen ? '#ffe34a' : '#f3fbff'}
                      strokeWidth={chosen ? 0.39 : 0.26}
                    />
                    <path
                      d="M.428 -.117 L.563 0 L.428 .117"
                      fill="none"
                      stroke="#195183"
                      strokeWidth=".078"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                )
              })}
            </g>
          ))}
        </svg>
        <span
          className="atlasLandmark"
          aria-hidden
          style={{
            left: ((mx + 0.5) * 100) / width + '%',
            top: ((mz + 0.5) * 100) / height + '%',
            width: (size * 415) / width + '%',
            backgroundPosition: (map % 2) * 100 + '% ' + (Math.floor(map / 2) * 100) / 3 + '%',
          }}
        />
        {tiles.map((t, i) => {
          const l = g?.lots[i]
          const color = l?.level ? colors[l.owner] : t.kind === 'land' ? districts[t.zone] : tones[t.kind]
          const x = t.x + (width + 1) / 2,
            y = t.z + (height + 1) / 2
          const here = g?.players.filter((p) => !p.out && p.pos === i) ?? []
          const along = distance && plan.steps.includes(i)
          const eligible = aim?.sites.includes(i)
          return (
            <button
              type="button"
              key={i}
              aria-pressed={selected === i}
              aria-label={t.name + '，第 ' + (i + 1) + ' 格'}
              className={along ? 'along' : eligible ? 'eligible' : ''}
              disabled={aim && !eligible}
              style={{ gridColumn: x, gridRow: y }}
              onClick={() => {
                select(i)
                choose(0)
              }}
            >
              <b className={t.kind === 'land' ? 'land' : undefined} style={{ background: color }}>
                {g?.traps[i] ? '!' : l?.level || icons[t.kind]}
              </b>
              {here.length > 0 && (
                <span className="pips">
                  {here.map((p) => (
                    <i key={p.id} style={{ background: colors[g!.players.indexOf(p)] }} />
                  ))}
                </span>
              )}
            </button>
          )
        })}
      </div>
      <div className="atlasAside">
        <div className="routeKey">
          {maps[map].streets.map((name, z) => (
            <span key={name}>
              <i style={{ background: districts[z] }} />
              {name}
            </span>
          ))}
        </div>
        <div className="tileHint">
          <div>
            <strong>{info.name}</strong> {info.lane && <small>{info.lane}</small>}
            {g?.traps[selected] && <small> · {cards[g.traps[selected]].name}</small>}
            <p>
              {quote?.detail ?? desc}
              {quote?.warning && <strong className="risk"> {quote.warning}</strong>}
            </p>
          </div>
          {inspect && (
            <button type="button" className="soft" onClick={() => inspect(selected)}>
              详情
            </button>
          )}
          {mark && distance > 0 && (
            <button
              type="button"
              className="soft setPath"
              aria-pressed={matching === index}
              onClick={() => mark(matching === index ? [] : plan.steps)}
            >
              {matching === index ? '取消引路' : '沿路引导'}
            </button>
          )}
          {aim && (
            <button
              type="button"
              className="btn gold"
              onClick={() => aim.confirm(steer ? distance : selected, plan.steps)}
            >
              {steer
                ? '用 ' + distance + ' 点'
                : aim.card === 'build'
                  ? '升级'
                  : aim.card === 'break'
                    ? '降级'
                    : '放置'}
            </button>
          )}
        </div>
        {distance > 0 && (
          <div className="trip">
            <div>
              <b>
                {reverse ? '倒退' : g ? '从你所在处' : '从起点'} {distance} 步
              </b>
              <small>{plan.turns.join(' → ') || '沿路直行'}</small>
              {danger && <small className="warning">途中有障碍，会被拦停</small>}
            </div>
            {routes.length > 1 && (
              <button type="button" className="soft" onClick={() => choose((index + 1) % routes.length)}>
                换路线 {index + 1}/{routes.length}
              </button>
            )}
          </div>
        )}
        <p className="routeHint">
          {aim
            ? steer
              ? '确认步数后，金色箭头会引路。岔路口可自由选路。'
              : '点亮起的格子选目标，确认后使用卡片。'
            : g
              ? distance && mark
                ? '开启引导后，沿金色箭头前进。改道后会重新规划。'
                : '点选目的地规划路线。圆点代表玩家，数字是房产等级。'
              : '点选目的地查看走法，经过岔路口时选择方向。'}
        </p>
      </div>
    </div>
  )
}
