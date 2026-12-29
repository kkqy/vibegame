import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { ChevronLeft, ChevronRight, MapPinned, ZoomIn, ZoomOut } from 'lucide-react'
import { boards, colors, districts, maps, cards, type Card } from '../shared/world.ts'
import { landPrice, rent, rentRow, type Game } from '../shared/game.ts'
import { cardEffect, landing, landmarkHint, rentLabel, rewardHint, trapLanding } from './forecast.ts'
import { channels, landmarks } from './geography.ts'
import { arrivalRoute, followsRoute, itineraries, lapRoutes, placementRoutes, portalArrival, routeLimit } from './itinerary.ts'
import { tileStyles } from './tileStyle.ts'
import { symbolURL } from './road.ts'
import './route.css'

// 两张图共用棋格中心坐标。翻路线、切回合时只更新路径和玩家，岛岸与水道保持不变。
const charts = boards.map((tiles, map) => {
  const width = Math.max(...tiles.map((t) => t.x)) * 2 + 1
  const height = Math.max(...tiles.map((t) => t.z)) * 2 + 1
  const points = tiles.map((t) => [t.x + width / 2, t.z + height / 2])
  const coast = points.filter((_, i) => !tiles[i].lane).join(' ')
  const streams = channels(map).map((line) => line.map(([x, z]) => [x + 0.5, z + 0.5]).join(' '))
  const streets = tiles.flatMap((t, i) => t.next.map((j) => 'M' + points[i] + 'L' + points[j])).join('')
  const forks = points.filter((_, i) => tiles[i].kind === 'fork')
  return { width, height, coast, streams, streets, points, forks }
})

export function MiniMap({ game: g, marked, open }: { game: Game; marked: number[]; open: () => void }) {
  const { width, height, coast, streams, streets, points, forks } = charts[g.map]
  const here = g.players[g.turn].pos
  const name = boards[g.map][here].name
  const [x, y] = points[here]
  const line = g.phase === 'move' ? [here, ...g.path] : marked
  return (
    <button className="miniMap" onClick={open} aria-label={'查看路线图，当前在' + name}>
      <svg aria-hidden viewBox={[-1.5, -1.5, width + 3, height + 3].join(' ')} strokeLinejoin="round">
        <polygon points={coast} fill={maps[g.map].land} stroke={maps[g.map].rim} strokeWidth="2.1" />
        {streams.map((stream, i) => (
          <polyline key={i} points={stream} fill="none" stroke="#1680ac" strokeWidth="1.2" strokeLinecap="round" />
        ))}
        <path d={streets} stroke="#225282" strokeWidth=".76" />
        <path d={streets} stroke="white" strokeWidth=".44" />
        {forks.map(([left, top], i) => (
          <circle key={i} cx={left} cy={top} r=".45" fill="#114572" stroke="white" strokeWidth=".17" />
        ))}
        {line.length > 1 && (
          <polyline points={line.map((i) => points[i]).join(' ')} fill="none" stroke="#ffcf18" strokeWidth=".55" />
        )}
        {g.players.map(({ pos, out }, i) => !out && pos !== here && (
          <circle key={i} cx={points[pos][0]} cy={points[pos][1]} r=".71" fill={colors[i]} stroke="white" strokeWidth=".23" />
        ))}
        <circle cx={x} cy={y} r="1.31" fill="#ffdb35" />
        <circle cx={x} cy={y} r=".85" fill={colors[g.turn]} stroke="white" strokeWidth=".3" />
      </svg>
      <span><MapPinned size={15} /> {name} <ChevronRight size={15} /></span>
    </button>
  )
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
  const { width, height, coast, streams } = charts[map]
  const [mx, mz, size] = landmarks[map]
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
  let hint = '点按或滑动选格，点方格旗看绕岛路线。'
  if (steer) hint = matching === index && routes.length > 1
    ? '沿用已标记的走法，点「换路线」可改道。'
    : '可滑动选格。确认后有金色箭头引路，岔路口能改道。'
  else if (placing) hint = quote ? '' : '可以隔着障碍放置，这条路会先被拦下。'
  else if (aim) hint = '点按或滑到亮起的格子，确认后用卡。'
  else if (stop) hint = reach === distance ? '' : '本次停在' + tiles[plan.steps[reach]].name + ' · ' + stop.detail
  else if (blocked)
    hint = '第 ' + reach + ' 步停在' + tiles[plan.steps[reach]].name + (blocked === 'mine' ? ' · 地雷 −400' : ' · 路障')
  else if (moving && distance) hint = '这里只是路过，还要走 ' + (g.remaining - distance) + ' 步。'
  else if (lap) hint = ''
  else if (g && from === 0 && !reverse && target === undefined)
    hint = '点方格旗看绕岛路线。圆点是玩家，金星是房产等级。'
  else if (g)
    hint = distance && mark
      ? '开启引导后，沿金色箭头前进。改道后会重新规划。'
      : '点按或滑动选格。圆点代表玩家，金星是房产等级。'
  const handReward = info.kind === 'gift' || info.kind === 'shop' || info.kind === 'start'
  const reward = g
    ? !(placing && handReward) && landmarkHint(g, seat, selected)
    : rewardHint(map, hero, info.kind)
  let desc = reward || tileStyles[info.kind].hint
  if (!g && info.kind === 'portal')
    desc = `到${tiles[1].name} · 售价 ${landPrice(map, 1, hero)}，照常算租金`
  if (passing && info.kind === 'portal') desc = '停在这里才会跃迁。'
  if (info.kind === 'fork')
    desc = reverse ? info.entries.join(' / ') || '倒退到这里无需选路' : info.exits.join(' / ')
  if (info.kind === 'land') {
    const price = landPrice(map, selected, hero)
    if (owner < 0) {
      desc = (!g && hero === 1 ? '桃桃折后价 ' : '售价 ') + price + ' 金币'
      const count = g && rentRow(g, selected, seat).length
      if (g && count && count > 1)
        desc += ' · 买后 ' + count + ' 栋共收 ' + rent(g, selected, 1, seat)
      else if (info.row.length > 1) desc += ' · 可连 ' + info.row.length + ' 栋'
    } else {
      desc = g!.players[owner].name + ' · ' + home!.level + ' 级 · ' + rentLabel(g!, selected) + ' ' + rent(g!, selected)
    }
  }
  if (aim?.card === 'build' || aim?.card === 'break')
    desc = g!.players[owner].name + ' · ' + cardEffect(g!, selected, aim.card)
  function pick(i: number) {
    if (i === target) return
    select(i)
    choose(null)
  }
  const [zoomed, zoom] = useState(false)
  const view = useRef<HTMLDivElement>(null)
  const pan = useRef<{ x: number; y: number } | null>(null)
  // 放大和横竖屏切换时对准选中格。连续滑选时，地图保持原位。
  useLayoutEffect(() => {
    if (!zoomed) return
    const frame = view.current!
    const observer = new ResizeObserver(() => {
      const cell = frame.querySelector<HTMLButtonElement>('[aria-pressed=true]')!
      frame.scrollLeft = cell.offsetLeft + (cell.offsetWidth - frame.clientWidth) / 2
      frame.scrollTop = cell.offsetTop + (cell.offsetHeight - frame.clientHeight) / 2
    })
    observer.observe(frame)
    return () => observer.disconnect()
  }, [zoomed])
  function slide(e: PointerEvent<HTMLDivElement>) {
    const frame = e.currentTarget
    if (!frame.hasPointerCapture(e.pointerId)) return
    if (pan.current) {
      frame.scrollLeft = pan.current.x - e.clientX
      frame.scrollTop = pan.current.y - e.clientY
      return
    }
    const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLButtonElement>('button[data-site]:enabled')
    if (cell) pick(Number(cell.dataset.site))
  }
  return (
    <div className="atlasBody">
      <div
        ref={view}
        className={'streetPlan' + (zoomed ? ' zoomed' : '')}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return
          const frame = e.currentTarget
          frame.setPointerCapture(e.pointerId)
          pan.current = zoomed && !(e.target as Element).closest('button:enabled')
            ? { x: frame.scrollLeft + e.clientX, y: frame.scrollTop + e.clientY }
            : null
          slide(e)
        }}
        onPointerMove={slide}
        style={
          {
            '--water': maps[map].sea,
            '--ratio': width / height,
            '--cols': width,
            '--rows': height,
          } as CSSProperties
        }
      >
        <div className="atlasGrid">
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
            {streams.map((stream, i) => (
              <polyline
                key={i}
                points={stream}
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
                  const junction = t.next.length > 1 || t.back.length > 1
                  const sameStreet = t.row.includes(n)
                  const owner = g?.lots[i].owner
                  const joined = sameStreet && owner !== undefined && owner >= 0 && g!.lots[n].owner === owner
                  const arrow = !sameStreet && (zoomed || junction || (chosen ? step % 3 === 0 : i % 5 === 0))
                  return (
                    <g key={j} transform={'rotate(' + (Math.atan2(dz, dx) * 180) / Math.PI + ')'}>
                      {sameStreet && (
                        <path d="M0 0H1" stroke={joined ? '#ffdd41' : districts[t.zone]} strokeWidth=".77" />
                      )}
                      <path
                        d="M0 0H1"
                        stroke={later ? '#fff1a8' : chosen ? '#ffd52c' : joined ? colors[owner] : '#f3fbff'}
                        strokeDasharray={later ? '.15 .12' : undefined}
                        strokeWidth={(chosen && !later) || joined ? 0.56 : 0.32}
                      />
                      {arrow && (
                        <path
                          d="M.436 -.117 L.55 0 L.436 .117"
                          fill="none"
                          stroke={chosen ? '#763601' : '#276391'}
                          strokeWidth={chosen ? 0.094 : 0.07}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}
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
              {/* 控制点相对入口，岛屿扩大后弧线仍穿过支路之间的空隙。 */}
              <path
                d={`M${tiles[entry].x + width / 2} ${tiles[entry].z + height / 2}
                   c-2.1 -.75 -10.5 -2.25 ${tiles[jump].x - tiles[entry].x} ${tiles[jump].z - tiles[entry].z}`}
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
            const color = l?.level ? colors[l.owner] : districts[t.zone]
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
                title={t.name}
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
                  className={!trap && t.plot ? 'land' : undefined}
                  style={!trap && t.plot ? { background: color } : undefined}
                >
                  <img alt="" draggable={false} src={trap ? symbolURL(trap) : symbolURL(t.kind, l?.owner, l?.level)} />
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
      </div>
      <div className="atlasAside">
        <div className="kindKey">
          {Array.from(new Set(tiles.map((t) => t.kind)), (kind) => (
            <span key={kind}>
              <img alt="" src={symbolURL(kind)} />
              {tileStyles[kind].label}
            </span>
          ))}
        </div>
        <div className="routeKey">
          {zoomed ? <span>拖动空白处平移</span> : maps[map].streets.map((name, z) => (
            <span key={name}>
              <i style={{ background: districts[z] }} />
              {name}
            </span>
          ))}
          <button
            type="button"
            className="mapScale"
            onClick={() => zoom(!zoomed)}
            aria-label={zoomed ? '查看全岛' : '放大地图'}
          >
            {zoomed ? <ZoomOut size={17} /> : <ZoomIn size={17} />}
            {zoomed ? '全岛' : '放大'}
          </button>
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
          <div className={lap ? 'trip lap' : 'trip'}>
            {lap && (
              <>
                <button className="soft" type="button" aria-pressed={index === 0} onClick={() => choose(0)}>
                  最短
                </button>
                <button
                  className="soft" type="button"
                  aria-pressed={index === routes.length - 1}
                  onClick={() => choose(routes.length - 1)}
                >
                  最长
                </button>
                <button
                  className="soft" type="button"
                  aria-label="上一条路线"
                  onClick={() => choose((index + routes.length - 1) % routes.length)}
                >
                  <ChevronLeft size={16} />
                </button>
              </>
            )}
            <div>
              <div className="tripDistance">
                <b>
                  {lap ? <span>绕岛一圈</span> : g ? '距目标' : '从起点'} {distance} 步
                  {moving && ' · ' + (reverse ? '倒退剩' : '还剩') + g.remaining + '步'}
                </b>
                {lap && (
                  <span>
                    沿途 {plan.steps.filter((i) => tiles[i].kind === 'land').length} 块地皮
                    {' · '}{plan.steps.filter((i) => tiles[i].kind === 'gold').length} 个宝藏格
                  </span>
                )}
              </div>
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
