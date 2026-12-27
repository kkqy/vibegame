import { useState, type CSSProperties, type PointerEvent } from 'react'
import { Home } from 'lucide-react'
import { boards, colors, districts, maps, cards, type Card } from '../shared/world.ts'
import { landPrice, rent, type Game } from '../shared/game.ts'
import { cardEffect, landing, landmarkHint, rewardHint, trapLanding } from './forecast.ts'
import { channels, landmarks } from './geography.ts'
import { arrivalRoute, followsRoute, itineraries, lapRoutes, placementRoutes, portalArrival, routeLimit } from './itinerary.ts'
import './route.css'

const icons = {
  mine: '雷',
  stop: '停',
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
  mine: '#c32c41',
  stop: '#a45308',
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
  visit: '两份礼物任选一份',
  fork: '',
}
type Aim = { card: Card; sites: number[]; confirm: (target: number, steps: number[]) => void }
type Props = {
  map: number
  hero?: number
  game?: Game
  seat?: number
  inspect?: (i: number) => void
  initial?: number
  aim?: Aim
  marked?: number[]
  mark?: (steps: number[]) => void
}

export function RouteMap({ map, hero: selectedHero, game: g, seat = 0, inspect, aim, initial, marked = [], mark }: Props) {
  const tiles = boards[map]
  const hero = g ? g.players[seat].hero : selectedHero!
  const from = g?.players[seat].pos ?? 0
  const [target, select] = useState(
    aim?.sites.find((i) => i === marked.at(-1)) ??
      aim?.sites[0] ??
      initial ??
      marked.at(-1) ??
      (g ? undefined : tiles.findIndex((t) => t.kind === 'fork')),
  )
  // 初次打开只看脚下。主动点起点或查看已经标好的环线时，再显示全程。
  const selected = target ?? from
  const [route, choose] = useState<number | null>(null)
  const moving = (g?.phase === 'fork' || g?.phase === 'move') && g.turn === seat
  const reverse = moving && g.reverse
  const steer = aim?.card === 'steer'
  const placing = aim?.card === 'mine' || aim?.card === 'stop' ? aim.card : undefined
  const firstStep = moving && g.phase === 'move' ? g.path[0] : undefined
  const gate = g && (steer || (moving && !aim)) ? portalArrival(g, steer) : undefined
  const lap = from === 0 && target === 0 && !aim && !reverse
  const routes = lap ? lapRoutes(map) : placing
    ? placementRoutes(g!, selected)
    : itineraries(map, from, selected, reverse, firstStep).filter(
        ({ steps }) => !steer || (steps.length <= 7 && !steps.slice(1, -1).some((i) => g!.traps[i])),
      )
  if (gate?.exit === selected) routes.unshift(gate.route)
  const matching = routes.findIndex(
    ({ steps }) => (steer || steps.length === marked.length) && followsRoute(steps, marked),
  )
  const initialRoute = moving && g.phase === 'fork' && !aim && matching < 0
    ? arrivalRoute(g, routes)
    : Math.max(0, matching)
  const index = (route ?? initialRoute) % routes.length
  const plan = routes[index]
  const distance = plan.steps.length - 1
  const end = plan.steps[distance]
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
  // 放置道具可以越过障碍。只在规划行走路线时标出会停下的位置。
  const reach = g && !aim ? routeLimit(g, plan.steps, seat) : distance
  const blocked = !aim && reach > 0 && g?.traps[plan.steps[reach]]
  // 已掷骰时，只有走完剩余步数或遇到障碍才会结算。点到虚线段也要按实线终点试算。
  const stop = moving && !aim && reach > 0 && (blocked || reach === g.remaining)
    ? landing(g, plan.steps.slice(1, reach + 1))
    : null
  let quote = reach === distance ? stop : null
  if (steer) quote = landing(g!, plan.steps.slice(1), 'steer')
  if (placing) quote = trapLanding(g!, plan.steps.slice(1), placing)
  const passing = moving && !aim && distance > 0 && reach === distance && !stop
  const arrival = quote?.arrival ?? stop?.arrival
  const entry = plan.steps[reach]
  const jump = arrival !== undefined && arrival !== entry ? arrival
    : info.kind === 'portal' && reach === distance && !moving && !aim ? 1 : undefined
  let hint = '点按或滑动选格，点「起」看一圈的走法。'
  if (steer) hint = matching === index && routes.length > 1
    ? '沿用已标记的走法，点「换路线」可改道。'
    : '可滑动选格。确认后有金色箭头引路，岔路口能改道。'
  else if (placing) hint = quote ? '' : '可以隔着障碍放置，这条路会先被拦下。'
  else if (aim) hint = '点按或滑到亮起的格子，确认后用卡。'
  else if (stop) hint = reach === distance ? '' : '本次停在' + tiles[plan.steps[reach]].name + ' · ' + stop.detail
  else if (blocked)
    hint = '第 ' + reach + ' 步停在' + tiles[plan.steps[reach]].name + (blocked === 'mine' ? ' · 地雷 −400' : ' · 路障')
  else if (moving && distance) hint = '这里只是路过，还要走 ' + (g.remaining - distance) + ' 步。'
  else if (g && from === 0 && !reverse && target === undefined)
    hint = '点「起」看一圈的走法。圆点是玩家，数字是房产等级。'
  else if (g)
    hint = distance && mark
      ? '开启引导后，沿金色箭头前进。改道后会重新规划。'
      : '点按或滑动选格。圆点代表玩家，数字是房产等级。'
  const handReward = info.kind === 'gift' || info.kind === 'shop' || info.kind === 'start'
  let desc = g
    ? (!(placing && handReward) && landmarkHint(g, seat, selected)) || hints[info.kind]
    : rewardHint(map, hero, info.kind) || hints[info.kind]
  if (!g && info.kind === 'portal')
    desc = `到${tiles[1].name} · 售价 ${landPrice(map, 1, hero)}，照常算租金`
  if (passing && info.kind === 'portal') desc = '停在这里才会跃迁。'
  if (info.kind === 'fork')
    desc = reverse ? info.entries.join(' / ') || '倒退到这里无需选路' : info.exits.join(' / ')
  if (info.kind === 'land') {
    const price = landPrice(map, selected, hero)
    desc =
      owner < 0
        ? (!g && hero === 1 ? '桃桃折后价 ' : '售价 ') + price + ' 金币'
        : g!.players[owner].name + ' · ' + home!.level + ' 级 · 租金 ' + rent(g!, selected)
  }
  if (aim?.card === 'build' || aim?.card === 'break')
    desc = g!.players[owner].name + ' · ' + cardEffect(g!, selected, aim.card)
  function pick(i: number) {
    if (i === target) return
    select(i)
    choose(null)
  }
  function slide(e: PointerEvent<HTMLDivElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLButtonElement>('button[data-site]:enabled')
    if (cell) pick(Number(cell.dataset.site))
  }
  return (
    <div className="atlasBody">
      <div
        className="streetPlan"
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          e.currentTarget.setPointerCapture(e.pointerId)
          slide(e)
        }}
        onPointerMove={slide}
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
                const step = plan.steps.findIndex((tile, k) => tile === i && plan.steps[k + 1] === n)
                const chosen = step >= 0
                const later = chosen && step >= reach
                return (
                  <g key={j} transform={'rotate(' + (Math.atan2(dz, dx) * 180) / Math.PI + ')'}>
                    <path
                      d="M0 0H1"
                      stroke={later ? '#fff1a8' : chosen ? '#ffe34a' : '#f3fbff'}
                      strokeDasharray={later ? '.15 .12' : undefined}
                      strokeWidth={chosen && !later ? 0.39 : 0.26}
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
        {jump !== undefined && (
          <svg viewBox={'0 0 ' + width + ' ' + height} aria-hidden>
            {/* 弧线穿过星环港湾两条支路的空隙，不覆盖房屋和格子。 */}
            <path
              d={`M${tiles[entry].x + width / 2} ${tiles[entry].z + height / 2}
                 C7.4 1.75 -1 .25 ${tiles[jump].x + width / 2} ${tiles[jump].z + height / 2}`}
              stroke="#cafbff"
              strokeWidth=".1"
              strokeLinecap="round"
              strokeDasharray=".11 .21"
              fill="none"
            />
          </svg>
        )}
        {tiles.map((t, i) => {
          const l = g?.lots[i]
          const color = l?.level ? colors[l.owner] : t.kind === 'land' ? districts[t.zone] : tones[t.kind]
          const x = t.x + (width + 1) / 2,
            y = t.z + (height + 1) / 2
          const here = g?.players.filter((p) => !p.out && p.pos === i) ?? []
          const step = plan.steps.indexOf(i)
          const trap = g?.traps[i]
          const eligible = aim && (aim.sites.includes(i) || gate?.exit === i)
          return (
            <button
              type="button"
              key={i}
              data-site={i}
              data-warp={jump === i ? 'exit' : undefined}
              aria-pressed={selected === i}
              aria-label={t.name + '，第 ' + (i + 1) + ' 格' + (trap ? '，' + cards[trap].name : '')}
              className={distance && step >= 0 ? (step <= reach ? 'along' : 'later') : eligible ? 'eligible' : ''}
              disabled={aim && !eligible}
              style={{ gridColumn: x, gridRow: y }}
              onClick={(e) => {
                // 触屏松手后浏览器可能又点击起始格。只在键盘等直接激活按钮时补选。
                if (e.detail === 0) pick(i)
              }}
            >
              <b
                className={t.kind === 'land' ? 'land' : undefined}
                style={{ background: trap ? tones[trap] : color }}
              >
                {trap ? icons[trap] : l?.level || icons[t.kind]}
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
            <span>
              <strong>{info.name}</strong> {info.lane && <small>{info.lane}</small>}
              {selected !== end ? <small> · 经{tiles[end].name}</small>
                : g?.traps[end] && <small> · {cards[g.traps[end]].name}</small>}
            </span>
            <p>
              {placing && quote && '若你先到，'}
              {quote?.detail ?? desc}
              {quote?.warning && <strong className="risk"> {quote.warning}</strong>}
              {quote && quote.owner >= 0 && ' · 房主 ' + g!.players[quote.owner].name}
              {stop && quote && quote.owner >= 0 && info.kind === 'land' && ' · ' + home!.level + ' 级'}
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
                {lap ? '绕岛一圈' : g ? '距目标' : '从起点'} {distance} 步
                {moving && ' · ' + (reverse ? '倒退剩' : '还剩') + g.remaining + '步'}
              </b>
              <small>{plan.turns.join(' → ') || '沿路直行'}</small>
            </div>
            {routes.length > 1 && (
              <button type="button" className="soft" onClick={() => choose((index + 1) % routes.length)}>
                换路线 {index + 1}/{routes.length}
              </button>
            )}
          </div>
        )}
        {hint && (
          <p className={'routeHint' + (!blocked && !placing && !(moving && distance) ? ' tip' : '')}>
            {blocked ? <strong className="warning">{hint}</strong> : hint}
            {stop?.warning && <strong className="risk"> {stop.warning}</strong>}
          </p>
        )}
      </div>
    </div>
  )
}
