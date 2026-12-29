import { saveKey } from '#platform/session'
import { Fragment, useState, useEffect, useLayoutEffect, useRef, type CSSProperties } from 'react'
import {
  AudioLines,
  Bot,
  Mic,
  MicOff,
  VolumeX,
  WifiOff,
  CircleHelp,
  Video,
  Scan,
  FastForward,
  History,
  Home,
  Settings,
  MessagesSquare,
  Shield,
  ChevronRight,
  Store,
  MapPinned,
  Dices,
  ChartCandlestick,
  LocateFixed,
  X,
} from 'lucide-react'
import { boards, cards, colors, deck, maps, heroes, districts } from '../shared/world.ts'
import { encounters } from '../shared/encounters.ts'
import {
  assets,
  baseRent,
  cost,
  directions,
  dividends,
  holdings,
  magnetPayments,
  priceText,
  ranking,
  rent,
  rentPlace,
  rentRow,
  resale,
  targets,
  type Action,
  type Game,
} from '../shared/game.ts'
import { Art, Avatar, Modal, Tabs, Timer, Challenges } from './ui.tsx'
import { Chat, type Online } from './multiplayer.tsx'
import { sound, speak, stopLine } from './audio.ts'
import { captions, type Cue } from './lines.ts'
import { routeColors } from './road.ts'
import { stages } from './buildings.ts'
import Board from './Board.tsx'
import { MiniMap, RouteMap } from './RouteMap.tsx'
import { followsRoute, itineraries, placementRoutes, remainingRoute, rollRoutes } from './itinerary.ts'
import { branchCost, cardEffect, collectedRent, demolitionLoss, forcedSale, landing, landmarkHint, pastLastRoll, propertyChange, rentBanner, rentLabel, resultLog, rollCardHint, shieldHint, trapLanding, victoryReason, visitOffer } from './forecast.ts'
import { Property } from './Property.tsx'
import { Market } from './Market.tsx'
import { FinalRanking, Report } from './Report.tsx'
import { Dice, Balance, Finale } from './PlayHud.tsx'
import './match.css'

type Props = {
  game: Game
  newMedals: number[]
  me: number
  speed: number
  fastBots: boolean
  online?: Online
  fast: boolean
  exit: () => void
  finishSolo: () => void
  nextSpeed: () => void
  restart: () => void
  action: (a: Action) => void
  open: (m: 'guide' | 'options') => void
}

// 每笔金额和对应项目一起换行，避免把租金数字排到起点奖励旁边。
function landingText(detail: string) {
  return detail.split(' · ').map((part, i) => (
    <Fragment key={i}>{i > 0 && ' · '}<bdi>{part}</bdi></Fragment>
  ))
}

function Postcard({ map }: { map: number }) {
  return (
    <div
      className="postcard"
      style={{ backgroundPosition: (map % 2) * 100 + '% ' + (Math.floor(map / 2) * 100) / 3 + '%' }}
    />
  )
}
function TurnLog({ events }: { events: Game['events'] }) {
  const list = useRef<HTMLDivElement>(null)
  const latest = useRef(events[0].seq)
  useLayoutEffect(() => {
    const rows = list.current!
    const dialog = rows.closest('dialog')!
    if (dialog.scrollTop > 0) {
      // 同一步可写入多条记录，满 45 条又会移除旧记录，直接测量原首行下移了多少。
      const index = events.findIndex((e) => e.seq <= latest.current)
      const lines = rows.querySelectorAll('p')
      if (index > 0) dialog.scrollTop += lines[index].offsetTop - lines[0].offsetTop
    }
    latest.current = events[0].seq
  }, [events[0].seq])
  return (
    <div ref={list} className="pad stack log">
      {events.map((e, i) => (
        <p key={i}>
          <i style={{ background: colors[e.actor] }} />
          {e.text}
        </p>
      ))}
    </div>
  )
}
function PlayerStatus({ online, id, bot }: { online: Online; id: number; bot: boolean }) {
  const peer = online.room?.members.find((p) => p.id === id)
  const speaking = online.speaking.includes(id)
  const muted = online.muted.includes(id)
  const [Icon, label] = bot
    ? [Bot, id < 0 ? '电脑玩家' : '电脑代管']
    : !peer?.online
      ? [WifiOff, '暂时离线']
      : muted
        ? [VolumeX, '已静音']
        : peer.voiceLocked
          ? [MicOff, '房主已闭麦']
          : !peer.mic
            ? [MicOff, '未开麦']
            : speaking
              ? [AudioLines, '正在说话']
              : [Mic, '已开麦']
  return (
    <span
      role="img"
      className={'playerStatus' + (Icon === AudioLines ? ' loud' : Icon === Mic ? ' live' : '')}
      title={label}
      aria-label={label}
    >
      <Icon />
    </span>
  )
}
export default function Match({
  game: g,
  newMedals,
  me,
  speed,
  fastBots,
  fast,
  online,
  nextSpeed,
  exit,
  restart,
  action,
  open,
  finishSolo,
}: Props) {
  const [popup, show] = useState<'chat' | 'log' | 'receipt' | 'board' | 'map' | 'market' | 'steps' | ''>('')
  const [choice, choose] = useState<{ index: number; round: number | null }>()
  const [index, inspect] = useState(-1)
  const [onMap, aim] = useState(false)
  const [mapTarget, selectTarget] = useState<number>()
  const pressed = useRef<Element | null>(null)
  const [challenge, showChallenge] = useState(false)
  const [estate, owner] = useState(-1),
    [tab, switchTab] = useState(0)
  const [reset, center] = useState(0)
  const [spot, locate] = useState(-1)
  const [follow, setFollow] = useState(localStorage.getItem(saveKey('camera')) !== 'overview')
  const [overview, overviewAt] = useState(-1)
  function camera(track: boolean) {
    locate(-1)
    overviewAt(track ? -1 : g.seq)
    setFollow(track)
    localStorage.setItem(saveKey('camera'), track ? 'follow' : 'overview')
    center((v) => v + 1)
  }
  const [quip, setQuip] = useState<{ hero?: number; text: string; at: number } | null>(null)
  const spoke = useRef(-5000)
  const seat = g.players.findIndex((v) => v.id === me)
  const p = g.players[seat],
    current = g.players[g.turn],
    mine = g.turn === seat
  const board = boards[g.map]
  const previous = useRef(g)
  const [sale, setSale] = useState<ReturnType<typeof forcedSale>>(null)
  const pauseReceipt = popup === 'receipt' || (mine && (g.phase === 'shop' || g.phase === 'visit'))
  const over = g.phase === 'over'
  useEffect(() => {
    if (!sale || pauseReceipt || over) return
    const timer = setTimeout(() => setSale(null), 5500)
    return () => clearTimeout(timer)
  }, [sale, pauseReceipt, over])
  // 伙伴暂停也会让整个棋盘卸载。只在本标签页的同一账号、房间和步骤恢复本人的引路。
  const room = online?.room
  const routeKey = room && saveKey('route.' + room.id)
  const [marked, mark] = useState<number[]>(() => {
    const raw = routeKey && sessionStorage.getItem(routeKey)
    if (!raw) return []
    const saved = JSON.parse(raw)
    return saved.map === g.map && saved.seq === g.seq ? saved.steps : []
  })
  useEffect(() => {
    if (!routeKey) return
    if (marked.length) sessionStorage.setItem(routeKey, JSON.stringify({ map: g.map, seq: g.seq, steps: marked }))
    else sessionStorage.removeItem(routeKey)
  }, [routeKey, g.map, g.seq, marked])
  const backwards = mine && g.reverse && (g.phase === 'move' || g.phase === 'fork')
  // 改道和换位的第一帧就使用新路线，避免先显示上一格的剩余距离。
  useLayoutEffect(() => {
    // 购地等选择会沿用刚走过的路段，不能再次清掉落地后才标记的目标。
    const walked = mine && previous.current.phase === 'move' && g.phase !== 'move' ? g.path : []
    const firstStep = mine && g.phase === 'move' ? g.path[0] : undefined
    mark((steps) =>
      p.out || g.phase === 'over' ? [] : remainingRoute(g.map, steps, p.pos, backwards, walked, firstStep),
    )
  }, [g.seq])
  const destination = board[marked.at(-1) ?? -1]
  const canRoll = mine && g.phase === 'roll' && !online?.status
  const canPlay = canRoll && !g.used
  // 断线期间可能已由电脑走完一轮。渲染目标地图前先核对出牌回合，旧格子可能已走不到。
  const myRound = mine ? g.round : null
  const card = choice?.round === myRound ? choice.index : -1
  const key = p.hand[card],
    selected = cards[key]
  const canFinish = p.out && (!online || (room?.members.length === 1 && g.players.every((v) => v === p || v.bot)))
  const lastMessage = room?.messages.at(-1)
  const [preview, showPreview] = useState(0)
  useEffect(() => {
    if (
      !online?.unread ||
      !lastMessage ||
      me === lastMessage.from ||
      online.blocked.includes(lastMessage.from)
    )
      return
    showPreview(lastMessage.id)
    const timer = setTimeout(() => showPreview(0), 3800)
    return () => clearTimeout(timer)
  }, [lastMessage?.id, online?.unread])
  const incoming = online?.unread && lastMessage?.id === preview && popup !== 'chat' ? lastMessage : null
  function close() {
    inspect(-1)
    selectTarget(undefined)
    show('')
    choose(undefined)
    aim(false)
    showChallenge(false)
  }
  function play(a: Action) {
    locate(-1)
    close()
    action(a)
  }
  useEffect(() => stopLine, [])
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') locate(-1)
      if (!mine || online?.status) return
      const k = e.key.toLowerCase()
      if (k === 'r' && canRoll) play({ type: 'roll' })
      else if (g.phase === 'fork' && (k === 'a' || k === 'b'))
        play({ type: 'fork', index: k === 'a' ? 0 : 1 })
      else if (canPlay && /^[1-6]$/.test(k) && p.hand[Number(k) - 1]) choose({ index: Number(k) - 1, round: myRound })
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [g, online?.status])
  useEffect(() => {
    if (!quip) return
    const timer = setTimeout(() => setQuip(null), 2300)
    return () => clearTimeout(timer)
  }, [quip])
  // 等待期间可以读完卡片说明。超时代管用卡后，原位置已换成另一张卡，立即收起旧选择。
  const myPhase = mine ? g.phase : null
  useLayoutEffect(() => {
    choose(undefined)
    aim(false)
    if (popup === 'steps') show('')
  }, [myRound, myPhase, mine && g.used])
  useEffect(() => {
    const before = previous.current
    previous.current = g
    const receipt = forcedSale(before, g, seat)
    if (receipt) setSale(receipt)
    if (g.phase === 'over' || (mine && g.phase !== 'roll')) locate(-1)
    if (g.phase === 'over') {
      close()
      switchTab(0)
      owner(seat)
    }
    const events = g.events.filter((e) => e.seq === g.seq)
    const e = events[0]
    if (events.some((event) => event.played?.key === 'magnet')) sound('coin', speed)
    else if (events.some((event) => event.played?.key === 'shield')) sound('shield', speed)
    else if (e)
      sound(e.kind === 'buy' ? 'home' : e.kind === 'trade' || e.kind === 'dividend' ? 'coin' : e.kind, speed)
    else if (mine && g.phase === 'roll') sound('start')
    // 首选与自己有关的事件。倍速时省略电脑的闲聊，保留自己收租和胜利的反馈。
    function say(cue: Cue, hero = current.hero) {
      const at = performance.now()
      const important =
        cue === 'win' ||
        cue === 'start' ||
        (hero === p.hero && ['buy', 'upgrade', 'rent', 'pay'].includes(cue))
      if (!important && (at - spoke.current < 2350 || (!mine && speed > 1))) return
      spoke.current = at
      setQuip({ hero, text: captions[cue][hero], at })
      void speak(hero, cue)
    }
    function notice(text: string) {
      spoke.current = performance.now()
      setQuip({ at: spoke.current, text })
    }
    const damage = demolitionLoss(g, seat)
    if (damage) notice(`${damage.name}降级 · 资产 −${damage.loss}\n你的租金 ${damage.oldRent} → ${damage.newRent}`)
    else if (g.phase === 'over') say('win')
    else if (!g.seq) say('start', p.hero)
    else if (events.some((evt) => evt.recipient === seat)) {
      const paid = collectedRent(g, before, seat)
      if (e.kind !== 'out') say('rent', p.hero)
      else if (paid !== undefined) {
        notice(`${rentPlace(g, current.pos)} · 应收 ${priceText(rent(g, current.pos))}\n实收租金 ${priceText(paid)}`)
      }
    } else if (events.some((evt) => evt.kind === 'trap') && g.phase !== 'roll') say('trap')
    else if (e?.kind === 'pay' || e?.kind === 'out') say('pay')
    else if (e?.kind === 'home') say('upgrade')
    else if (e?.kind === 'buy' || e?.kind === 'shield') say(e.kind)
    else if (e?.kind === 'coin' && g.phase === 'next') say('coin')
    else if (g.phase === 'shop' && mine) say('shop')
    else if (g.phase === 'land' && mine && !g.lots[p.pos].level) {
      const timer = setTimeout(() => say('land'), 1300)
      return () => clearTimeout(timer)
    } else if (
      mine &&
      g.used &&
      events.some((evt) => evt.kind === 'card') &&
      ['roll', 'move'].includes(g.phase)
    )
      say('card')
    else if (!e && mine && g.phase === 'roll' && g.round % 3 === 2) say('turn')
  }, [g.seq])
  const last = g.events[0]
  const info = index >= 0 ? board[index] : null
  const landId = current.pos,
    land = g.lots[landId]
  const choosingLand = mine && g.phase === 'land'
  const purchase = choosingLand ? propertyChange(g, landId, seat) : null
  const joinsBoth = purchase && !land.level && purchase.row[0] !== landId && purchase.row.at(-1) !== landId
  const forks = g.phase === 'fork' ? directions(g) : []
  const chooseDirection = mine && forks.length > 0
  const preferred = forks.findIndex((option) => option.path[0] === marked[1])
  // 只比较顺行路程，后面的岔路也按最短走法计算。两边一样远时不标近路。
  const homeSteps = chooseDirection && !g.reverse
    ? forks.map(({ path }) => itineraries(g.map, path[0], 0)[0].steps.length)
    : []
  const built = mine && g.phase === 'next' && board[landId].plot && ['buy', 'home'].includes(last.kind)
  const frameArea =
    (chooseDirection || choosingLand || !!built) && overview !== g.seq && !(built && overview === g.seq - 1)
  const locating = spot >= 0 && !over && (!mine || g.phase === 'roll')
  const zoomed = frameArea || follow || locating
  const routeButton = info && !popup && !over && !p.out && index !== p.pos && (!mine || canRoll || chooseDirection) && (
    <button
      className="soft"
      onClick={() => {
        selectTarget(index)
        inspect(-1)
        show('map')
      }}
    >
      <MapPinned size={18} />
      看路线
    </button>
  )
  function pickTile(i: number, house: boolean) {
    const route = forks.filter((choice) => choice.path.includes(i))
    if (mine && !house && route.length === 1) play({ type: 'fork', index: route[0].index })
    else inspect(i)
  }
  function steer(target: number, steps: number[]) {
    if (!followsRoute(steps, marked)) mark(steps)
    play({ type: 'card', index: card, target })
  }
  function ownerFace(index: number) {
    if (index < 0) return null
    const player = g.players[index]
    const label = '房主 ' + player.name
    return (
      <i className="rentOwner" role="img" aria-label={label} title={label} style={{ outlineColor: colors[index] }}>
        <Avatar hero={player.hero} />
      </i>
    )
  }
  const options = p.hand.map((k) => canPlay && cards[k].target ? targets(g, k) : [])
  const playable = p.hand.map((k, i) => canPlay && (!cards[k].target || options[i].length > 0))
  const possible = options[card] ?? []
  const sites = key === 'mine' || key === 'stop'
    ? new Map(possible.map((i) => {
        const { steps, turns } = placementRoutes(g, i)[0]
        const preview = trapLanding(g, steps.slice(1), key)
        return [i, { steps: steps.length - 1, via: turns.at(-1), risk: preview?.warning ?? '障碍后' }]
      }))
    : null
  if (sites) possible.sort((a, b) => sites.get(a)!.steps - sites.get(b)!.steps)
  const allFatal = !!sites?.size && [...sites.values()].every((site) => site.risk === '会破产')
  let cardHint = ''
  if (p.out) cardHint = '已破产，只能查看手牌。'
  else if (pastLastRoll(g, seat)) cardHint = '最后一回合已掷骰，不能再用卡。'
  else if (!mine) cardHint = '轮到你时，掷骰前可用 1 张卡。'
  else if (g.phase !== 'roll') cardHint = '已经掷骰，下回合再用。'
  else if (g.used) cardHint = g.round === g.limit ? '最后一回合已用过 1 张卡。' : '本回合已用过 1 张卡，下回合再用。'
  else if (online?.status) cardHint = '重新连接后才能用卡。'
  else if (selected?.target && !possible.length) {
    if (selected.target === 'home') {
      cardHint = g.lots.some((lot) => lot.owner === seat)
        ? '你的房产都已满级。'
        : '买下房产后才能用建造锤升级。'
    } else if (selected.target === 'enemy') cardHint = '对手没有可降级的房产，需要 2 级或以上。'
    else if (selected.target === 'rival') cardHint = '没有可以换位的对手。'
    else cardHint = '前方 6 步内的格子都已有障碍。'
  }
  const byMap = possible.length > 0 && selected.target !== 'rival'
  // 等待时从自己的位置试算下一次掷骰，不沿用对手的倒退方向或岔路剩余步数。
  const waiting = !mine && !p.out && !pastLastRoll(g, seat) && !online?.status
  const preparing = waiting && (!!selected || popup === 'steps')
  const forecast: Game = preparing
    ? { ...g, turn: seat, phase: 'roll', reverse: false, round: g.round + Number(seat < g.turn) }
    : g
  const canPreview = canPlay || preparing
  const magnet = canPreview && key === 'magnet' ? magnetPayments(forecast).reduce((sum, n) => sum + n, 0) : null
  const rollHint = canPreview && (key === 'boost' || key === 'back') ? rollCardHint(forecast, key) : null
  const planning = (canPreview && key === 'steer') || ((canRoll || chooseDirection || preparing) && popup === 'steps')
  const routes = planning || chooseDirection ? rollRoutes(forecast) : []
  const routeList = useRef<HTMLDivElement>(null)
  // 只在打开或返回列表时找到已标记的路线，翻阅其他点数时不跟着棋盘更新跳动。
  useEffect(() => {
    routeList.current?.querySelector('.guided')?.scrollIntoView({ block: 'nearest' })
  }, [planning, onMap])
  const rank = ranking(g)
  const place = '你排第 ' + (rank.indexOf(seat) + 1) + ' 名'
  const resultTitle = newMedals.length ? place + ' · 新获 ' + newMedals.length + ' 枚星章' : '本局结算 · ' + place
  const homes = estate < 0 ? [] : g.lots.flatMap((l, i) => (l.owner === estate ? [i] : []))
  const streets = homes
    .flatMap((i) => {
      const row = rentRow(g, i)
      return row[0] === i ? [row] : []
    })
    .sort((a, b) => rent(g, b[0]) - rent(g, a[0]))
  const offer = mine && g.phase === 'visit' ? visitOffer(g) : null
  const futureTurns = g.limit - g.round
  // 掷骰前只有卖房会产生这一步的金币记录，不能沿用上一位玩家的收款。
  const sold = g.phase === 'roll' && last.kind === 'coin' && last.seq === g.seq
  let actionNotice = ''
  if (canRoll && sold) actionNotice = '卖房后现金 ' + priceText(p.cash)
  else if (canRoll && g.traded && last.kind === 'trade') actionNotice = '成交后现金 ' + priceText(p.cash)
  else if (canRoll && last.played?.key === 'magnet') actionNotice = '收款后现金 ' + priceText(p.cash)
  else if (canRoll && last.played?.key === 'swap')
    actionNotice = p.pos === g.players[last.played.target].pos ? '同格，位置不变' : '已换到' + board[p.pos].name
  const time = room?.deadline ? <Timer key={room.deadline} end={room.deadline} /> : null
  const turnPrompt = g.phase === 'roll' && ((mine && destination) || (!g.used && last.kind !== 'trade' && !sold))
  // 离线或已离席的真人才是代管。只在需要决定时说明，出牌、交易和收支仍展示实际结果。
  const managed = room && !mine && current.id > 0 && !room.members.find((m) => m.id === current.id)?.online
  let decision = ''
  if (managed) {
    if (g.phase === 'fork') decision = '选路还剩 ' + g.remaining + ' 步'
    if (g.phase === 'land') decision = (land.level ? '考虑升级' : '考虑买下') + board[landId].name
    if (g.phase === 'shop') decision = '选购道具'
    if (g.phase === 'visit') decision = '挑选礼物'
  }
  let banner = canRoll && last.actor === seat && last.played ? cards[last.played.key].name + '已生效' : last.text
  // 只在落地这一步显示金额。破产时最后一条是破产通知，实付和应付都在记录中。
  const payment = rentBanner(g, seat)
  if (payment) banner = payment.text
  if (!mine && g.phase === 'land')
    banner = current.name + ' 在考虑' + (land.level ? '升级' : '买下') + board[landId].name
  if (!mine && last.played?.key === 'magnet') banner = current.name + ' 使用了金币磁铁'
  if (!mine && last.played?.key === 'swap') {
    banner = last.played.target !== seat
      ? current.name + ' 使用了换位手套'
      : p.pos === current.pos ? '换位手套 · 同格，位置不变' : '你被换到了' + board[p.pos].name
  }
  if (turnPrompt || decision) {
    if (!mine) banner = current.name + (managed ? ' · 电脑代管' : ' 的回合')
    else if (destination) banner = '到' + destination.name + '还有 ' + (marked.length - 1) + ' 步'
    else banner = '轮到你了'
    // 只在收盘这一步按本人持股核对，下一步交易或建设会改变分红。
    if (last.kind === 'dividend' && last.seq === g.seq) {
      const paid = dividends(g, p)
      if (paid) banner = '分红 +' + paid + '，' + banner
    }
  } else if (actionNotice) banner = actionNotice
  const summary = sale && (
    <span>
      {sale.reason} · 总资产{' '}
      <strong className={sale.change < 0 ? 'risk' : 'gain'}>
        {sale.change < 0 ? '−' : '+'}
        {priceText(Math.abs(sale.change))}
      </strong>
      <small>自动卖出 {sale.sold}</small>
    </span>
  )
  const receipt = sale && (
    <div className="stack log">
      <b>
        现金 {priceText(sale.cash)} → {priceText(sale.balance)}
      </b>
      {sale.discount > 0 && <p>房产按六折卖出，折价损失 {priceText(sale.discount)} 金币。</p>}
      {sale.events.map((e, i) => (
        <p key={i}>{e.text}</p>
      ))}
    </div>
  )
  return (
    <main
      className="match"
      style={{ '--sea': maps[g.map].sea, '--turn': colors[g.turn] } as CSSProperties}
      onPointerDownCapture={(e) => {
        pressed.current = (e.target as Element).closest('button:enabled, dialog')
      }}
      onClickCapture={(e) => {
        // 换回合或落地后，触屏松手可能点到刚出现或刚启用的按钮。键盘激活没有对应的按下事件。
        const down = pressed.current
        pressed.current = null
        if (e.detail && (e.target as Element).closest('button, dialog') !== down) {
          e.preventDefault()
          e.stopPropagation()
        }
      }}
    >
      <Board
        key={String(fast)}
        marked={marked}
        game={g}
        me={seat}
        fast={fast}
        frameArea={frameArea || locating}
        spot={locating ? spot : -1}
        tile={pickTile}
        speed={speed}
        reset={reset}
        follow={follow}
        speaker={quip?.hero ?? -1}
      />
      <header className="gameTop">
        <button className="bubble" aria-label="离开对局" onClick={exit}>
          <Home />
        </button>
        <button className="mapName" title="查看路线图" onClick={() => show('map')}>
          <MapPinned />
          {maps[g.map].name}
          <b>
            第 {g.round} / {g.limit} 回合
          </b>
        </button>
        <div className="tools">
          {!online && (
            <button
              aria-label="切换速度"
              title={fastBots ? '电脑回合 2 倍速，自己回合正常播放' : '全部回合 ' + speed + ' 倍速'}
              className={fastBots ? 'speed fastBots' : 'speed'}
              onClick={nextSpeed}
            >
              {fastBots ? <><span>电脑</span>2×</> : <><FastForward />{speed}×</>}
            </button>
          )}
          <button
            className="bubble camera"
            aria-label={zoomed ? '返回全景' : '跟随镜头'}
            title={zoomed ? '返回全景' : '跟随镜头'}
            aria-pressed={zoomed}
            onClick={() => camera(!zoomed)}
          >
            {zoomed ? <Scan /> : <Video />}
          </button>
          <button className="bubble" aria-label="对局记录" onClick={() => show('log')}>
            <History />
          </button>
          <button className="bubble" aria-label="玩法指南" onClick={() => open('guide')}>
            <CircleHelp />
          </button>
          <button className="bubble" aria-label="设置" onClick={() => open('options')}>
            <Settings />
          </button>
        </div>
      </header>
      <div className="score">
        {g.players.map((v, i) => (
          <button
            className={'person ' + (v.out ? 'lost ' : '') + (i === g.turn ? 'active' : '')}
            key={v.id}
            style={{ '--owner': colors[i] } as CSSProperties}
            onClick={() => {
              owner(i)
              switchTab(0)
              show('board')
            }}
          >
            <Avatar hero={v.hero} />
            {online && <PlayerStatus online={online} id={v.id} bot={v.bot} />}
            {i === seat && <span className="selfTag">我</span>}
            <span className="personName">{v.name}</span>
            {v.shields > 0 && !v.out && (
              <span className="protection" role="img" aria-label={'免租盾 ' + v.shields + ' 次'}>
                <Shield size={22} fill="currentColor" />
                <b>{v.shields}</b>
              </span>
            )}
            <span className="cash">
              {v.out ? '已破产' : <Balance cash={v.cash} sold={i === seat && sale?.seq === g.seq} />}
            </span>
            {i === g.turn && <ChevronRight />}
          </button>
        ))}
        {zoomed && !over && <MiniMap game={g} marked={marked} open={() => show('map')} />}
      </div>
      {!over && (
        <div className="noticeRow">
          {sale ? (
            <button className="quip receipt" onClick={() => show('receipt')} aria-live="polite">
              {summary}
              <ChevronRight size={16} />
            </button>
          ) : incoming ? (
            <button
              className="quip peek"
              aria-label="查看新消息"
              key={incoming.id}
              onClick={() => show('chat')}
            >
              <Avatar hero={incoming.hero} />
              <span>
                <b>{incoming.name}</b> {incoming.text}
              </span>
            </button>
          ) : (
            quip && (
              <div className={quip.hero === undefined ? 'quip damage' : 'quip'} key={quip.at} role="status">
                {quip.hero !== undefined && <Avatar hero={quip.hero} />}
                {quip.text}
              </div>
            )
          )}
          <div className="comm">
            <button className="bubble marketBtn" aria-label="海岛股市" onClick={() => show('market')}>
              <ChartCandlestick />
              <span>股市</span>
            </button>
            {online && (
              <>
                {online.mic}
                <button className="bubble" aria-label="房间聊天" onClick={() => show('chat')}>
                  <MessagesSquare />
                  {online.unread > 0 && <small>{online.unread}</small>}
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {online && (online.status || online.error) && (
        <button className="offline" onClick={() => online.setError('')}>
          {online.status || online.error}
        </button>
      )}
      {g.phase === 'move' && g.dice.length > 0 && <Dice roll={g.dice} speed={speed} />}
      {locating && (
        <section className="panel locateBar" aria-label="房屋位置">
          <button className="locateInfo" onClick={() => inspect(spot)} aria-label="查看房屋详情">
            <LocateFixed />
            <span>
              <b>
                {board[spot].name} · {stages[g.lots[spot].level]}
              </b>
              <small>
                {g.lots[spot].owner < 0 ? (
                  '售价 ' + priceText(cost(g, spot, p)) + ' 金币'
                ) : (
                  <>
                    <span>{g.players[g.lots[spot].owner].name}</span>
                    {rentLabel(g, spot)} {priceText(rent(g, spot))}
                  </>
                )}
              </small>
            </span>
            <ChevronRight size={17} />
          </button>
          {canRoll && time ? (
            <button className="myTurn" title="结束定位，回到手牌和骰子" onClick={() => locate(-1)}>
              <span role="status">轮到你</span>
              {time}
              <ChevronRight size={16} />
            </button>
          ) : time}
          {p.pos !== spot && !p.out && (
            <button className="btn gold" onClick={() => show('map')}>
              规划路线
            </button>
          )}
          <button className="soft" aria-label="结束定位" onClick={() => locate(-1)}>
            <X />
          </button>
        </section>
      )}
      {!over && !locating && !choosingLand && !chooseDirection && (
        <div key={g.seq} className="banner" aria-live="polite">
          {turnPrompt && <i />}
          <span className={payment ? 'rentSummary' : undefined}>
            {banner}
            {decision && <small>{decision}</small>}
            {payment?.extra && <small>{payment.extra}</small>}
            {actionNotice && destination && <small>{actionNotice}</small>}
            {canRoll && p.hand.length > 0 && (
              <small>{g.used ? '本回合已用卡' : playable.some(Boolean) ? '掷骰前可用 1 张卡' : '暂无可用卡'}</small>
            )}
          </span>
          {time}
          {canRoll && (
            <button className="peekSteps" onClick={() => show('steps')}>
              <Dices size={17} />
              看落点
            </button>
          )}
        </div>
      )}
      {!over && !locating && !choosingLand && !chooseDirection && (
        <div className="actionBar">
          <div className="hand">
            {p.hand.map((k, i) => (
              <button
                key={i}
                aria-label={cards[k].name}
                className={playable[i] ? 'card' : 'card previewOnly'}
                style={{ '--tone': cards[k].color } as CSSProperties}
                onClick={() => choose({ index: i, round: myRound })}
              >
                <Art i={deck.indexOf(k)} />
                <span>{cards[k].name}</span>
              </button>
            ))}
            {!p.hand.length && <span className="noCard">暂无卡片</span>}
          </div>
          {canFinish ? (
            <button
              className="menuBtn gold roll finish"
              disabled={!!online?.status || online?.busy}
              onClick={() => (online ? online.send({ op: 'finish' }) : finishSolo())}
            >
              <Art i={14} />
              <span>直接结算</span>
            </button>
          ) : online && waiting ? (
            <button key="preview" className="menuBtn blue roll" onClick={() => show('steps')}>
              <Art i={0} />
              <span>看落点</span>
            </button>
          ) : (
            <button
              className="menuBtn gold roll"
              disabled={!canRoll}
              onClick={() => play({ type: 'roll' })}
            >
              <Art i={0} />
              <span>
                {p.out ? '观战中' : canRoll ? '掷骰子' : mine ? '进行中' : g.phase === 'roll' ? '等掷骰' : '等待中'}
              </span>
            </button>
          )}
        </div>
      )}
      {chooseDirection && (
        <section className="forkChoice panel" aria-label="选择路线">
          <h3>
            <span>
              {g.reverse ? '倒退' : '前进'}还剩 {g.remaining} 步，
              <span>{preferred === -1 ? '走哪条路？' : '去' + destination.name + '走 ' + (preferred ? 'B' : 'A')}</span>
            </span>
            {time}
            {routes.length > forks.length && (
              <button className="peekSteps" onClick={() => show('steps')}>
                <MapPinned size={17} />
                看落点
              </button>
            )}
          </h3>
          <div className="row equal">
            {forks.map(({ index, name, path }) => {
              const i = path.at(-1)!
              const ways = routes.filter((route) => route.choices[0] === index)
              const quote = ways.length === 1 ? landing(g, path) : null
              const next = ways.length > 1 ? branchCost(g, ways) : null
              const stops = ways.map(({ end }) => g.traps[end] ? cards[g.traps[end]].name : board[end].name)
              return (
                <button
                  key={index}
                  className={preferred === index ? 'preferred' : ''}
                  title={homeSteps.length ? '沿路回起点最短 ' + homeSteps[index] + ' 步' : undefined}
                  style={{ '--route': routeColors[index] } as CSSProperties}
                  onClick={() => play({ type: 'fork', index })}
                >
                  <b>{index ? 'B' : 'A'}</b>
                  <span>
                    {name}
                    {homeSteps[index] < homeSteps[1 - index] && (
                      <span className="shortcut"><span>回起点</span>近路</span>
                    )}
                    {quote ? (
                      <small>
                        {board[i].kind === 'land' && (
                          <span>{board[i].name} {ownerFace(quote.owner)}</span>
                        )}
                        {landingText(quote.detail)}
                        {board[i].kind === 'portal' && ownerFace(quote.owner)}
                        {quote.warning && <strong className="risk"> {quote.warning}</strong>}
                      </small>
                    ) : (
                      <small>
                        <span>再选路 · 余 {g.remaining - path.length} 步</span>
                        {[...new Set(stops)].join(' / ')}
                        {next && <span>{next.warning ? <strong className="risk">{next.warning}</strong> : next.detail}</span>}
                      </small>
                    )}
                  </span>
                  <ChevronRight />
                </button>
              )
            })}
          </div>
        </section>
      )}
      {purchase && (
        <section className="purchase panel">
          <div className="row">
            <button className="houseDetail" aria-label="预览房产" onClick={() => inspect(landId)}>
              <Art i={13} />
              <small>详情</small>
            </button>
            <div>
              <h3>
                {board[landId].name} · {stages[land.level + 1]} {time}
              </h3>
              <p>
                {rentLabel(g, landId)} {land.level > 0 && priceText(rent(g, landId)) + ' → '}
                {priceText(rent(g, landId, land.level + 1))}
              </p>
              {purchase.row.length > 1 && (
                <p>
                  {joinsBoth ? '买下连通两边' : '停任一格收整排'} · 本栋{' '}
                  {priceText(baseRent(g.map, landId, land.level + 1))}
                </p>
              )}
              <small>
                剩余 {priceText(purchase.cash)} 金币
                {purchase.gain > 0 && ' · 总资产 +' + purchase.gain}
              </small>
            </div>
          </div>
          <div className="row">
            <button className="soft" onClick={() => play({ type: 'pass' })}>
              跳过
            </button>
            <button className="btn gold" onClick={() => play({ type: 'buy' })}>
              {land.level ? '升级' : '购买'} {cost(g, landId)}
            </button>
          </div>
        </section>
      )}
      {mine && g.phase === 'shop' && (
        <Modal kind="guideShop" title="道具商店" onClose={() => play({ type: 'pass' })}>
          <div className="pad stack">
            <div className="shopBudget">
              <h3>
                <Store />
                现金 {priceText(p.cash)} · 手牌 {p.hand.length}/6
              </h3>
              {g.sale.every((k) => p.cash < cards[k].price) ? (
                <p>{online ? '现金不足，倒计时结束后自动离店。' : '现金不足，暂时买不了这些卡。'}</p>
              ) : !futureTurns ? (
                <p className="risk">最后一回合，买到的卡用不上了。</p>
              ) : futureTurns <= p.hand.length || futureTurns === 1 ? (
                <p>下回合起，最多还能用 {futureTurns} 张卡。</p>
              ) : (
                <p>点选一件买下，下回合起可用。</p>
              )}
            </div>
            {g.sale.map((k, i) => {
              const item = cards[k]
              const left = p.cash - item.price
              const held = p.hand.filter((card) => card === k).length
              return (
                <button
                  className="shopLine"
                  key={k}
                  disabled={left < 0}
                  onClick={() => play({ type: 'shop', index: i })}
                >
                  <Art i={deck.indexOf(k)} />
                  <div>
                    <b>{item.name}</b>
                    {held > 0 && <small className="held">手上{held}张</small>}
                    <p>
                      {k === 'shield' && futureTurns > 0 && p.shields >= futureTurns
                        ? `护盾还剩 ${p.shields} 次，够用到结束`
                        : item.desc}
                    </p>
                  </div>
                  <strong>
                    {item.price} 金币
                    <small>{left < 0 ? '还差 ' + -left : '买后剩 ' + priceText(left)}</small>
                  </strong>
                </button>
              )
            })}
            <button className="soft" onClick={() => play({ type: 'pass' })}>
              离开商店
            </button>
          </div>
        </Modal>
      )}
      {offer && (
        <Modal kind="encounter" title={encounters[g.map].name}>
          <div className="meet pad">
            <Postcard map={g.map} />
            <div className="gifts">
              <p>{offer.line}</p>
              {offer.gifts.map((gift, i) => (
                <button key={i} className="shopLine" onClick={() => play({ type: 'visit', index: i })}>
                  <span className="giftArt" aria-hidden>
                    {gift.shares ? <ChartCandlestick /> : <Art i={gift.icon} />}
                    {gift.hand[1] && <Art i={deck.indexOf(gift.hand[1])} />}
                  </span>
                  <div>
                    <b>{gift.name}</b>
                    <p>
                      {gift.shields && gift.hand.includes('shield')
                        ? `免租盾卡 1 张 · 护盾 +${gift.shields} 次`
                        : gift.description}
                      {gift.shares > 0 && (
                        <span>（市值 {priceText(gift.shares * g.market[gift.zone].at(-1)!)}）</span>
                      )}
                    </p>
                  </div>
                  <ChevronRight />
                </button>
              ))}
            </div>
          </div>
        </Modal>
      )}
      {selected && onMap && byMap ? (
        <Modal title={selected.name + ' · 选目标'} kind="atlas" onClose={() => aim(false)}>
          <div className="pad targetPlan">
            <RouteMap
              map={g.map}
              game={g}
              seat={seat}
              marked={key === 'steer' ? marked : undefined}
              aim={{
                card: key,
                sites: key === 'steer' ? routes.map((route) => route.end) : possible,
                confirm: (target, steps) => {
                  if (key === 'steer') steer(target, steps)
                  else play({ type: 'card', index: card, target })
                },
              }}
            />
            <button className="soft" onClick={() => aim(false)}>
              返回列表
            </button>
          </div>
        </Modal>
      ) : planning ? (
        <Modal
          title={selected ? selected.name : preparing ? '我的落点' : chooseDirection ? '岔路落点' : '掷骰落点'}
          kind="rollPlan"
          onClose={close}
        >
          <div className="pad stack">
            <div className="row">
              <b>现金 {priceText(p.cash)}</b>
              {chooseDirection && <b>{g.reverse ? '倒退' : '前进'}还剩 {g.remaining} 步</b>}
              {preparing && <b>按当前棋盘预估</b>}
              {selected && !preparing && (
                <button className="soft aim" onClick={() => aim(true)}>
                  <MapPinned size={18} />
                  在路线图上选择
                </button>
              )}
            </div>
            <p>
              {!preparing && '共 ' + routes.length + ' 条路线。'}
              {preparing ? (selected ? cardHint : <>{current.name} 的回合 {time}</>) : selected
                ? '选定点数即用卡，岔路可改道。'
                : chooseDirection
                  ? '点选只做标记，回到棋盘后逐个路口选路。'
                  : '点选只做标记，掷骰后按实际点数前进。'}
            </p>
            <div ref={routeList} className={chooseDirection ? 'targetGrid forkPlan' : 'targetGrid'}>
              {routes.map(({ path, steps, end, points, turns, choices }) => {
                const { detail, warning, owner } = landing(forecast, path, selected ? 'steer' : undefined)
                const guided = steps.length === marked.length && followsRoute(steps, marked)
                const style = 'soft' + (guided ? ' guided' : '')
                const range = points.length > 1
                const info = (
                  <>
                    <span>
                      {chooseDirection ? (
                        <b style={{ background: routeColors[choices[0]] }}>
                          {choices.map((index) => (index ? 'B' : 'A')).join('→')}
                        </b>
                      ) : (
                        <b className={range ? 'pointRange' : undefined}>
                          {range ? points[0] + '～' + points.at(-1) : points[0]} 点
                        </b>
                      )}
                      {board[end].name}
                      {board[end].kind === 'land' && ownerFace(owner)}
                    </span>
                    {turns.length > 0 && <small>{turns.join(' → ')}</small>}
                    <small>
                      {landingText(detail)}
                      {board[end].kind === 'portal' && ownerFace(owner)}
                    </small>
                    {warning && <strong className="risk">{warning}</strong>}
                  </>
                )
                if (preparing) return <div key={path.join('-')} className="soft readOnly">{info}</div>
                if (selected && range)
                  return (
                    <div key={path.join('-')} className={style + ' blockedRoll'}>
                      {info}
                      <div role="group" aria-label={'选择到' + board[end].name + '的点数'}>
                        {points.map((n) => (
                          <button key={n} onClick={() => steer(n, steps)}>
                            {n} 点
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                return (
                  <button
                    key={path.join('-')}
                    className={style}
                    onClick={() => {
                      if (selected) steer(points[0], steps)
                      else {
                        mark(steps)
                        close()
                      }
                    }}
                  >
                    {info}
                  </button>
                )
              })}
            </div>
          </div>
        </Modal>
      ) : (
        selected && (
          <Modal title={selected.name} kind="cardDetail" onClose={close}>
            <div className="pad stack">
              <div className="itemIntro">
                <Art i={deck.indexOf(key)} />
                <p>
                  {selected.desc}{!!sites?.size && '。'}
                  {allFatal ? <strong className="risk">你先到会破产。</strong> : !!sites?.size && '你先掷骰，也会触发。'}
                </p>
                {magnet !== null && <b>{preparing ? '预计' : '本次'} +{magnet} 金币 · 用后现金 {priceText(p.cash + magnet)}</b>}
                {canPreview && key === 'shield' && <b>{shieldHint(forecast, preparing)}</b>}
                {rollHint && (
                  <div>
                    {rollHint.stop && <b>{rollHint.stop}</b>}
                    <p>{rollHint.text} {rollHint.warning && <strong className="risk">{rollHint.warning}</strong>}</p>
                  </div>
                )}
              </div>
              {cardHint ? (
                <p>
                  {preparing && (magnet !== null || key === 'shield' || rollHint)
                    ? '按当前棋盘预估，轮到你再用。'
                    : cardHint}
                </p>
              ) : selected.target ? (
                <>
                  {byMap && (
                    <button className="soft aim" onClick={() => aim(true)}>
                      <MapPinned />
                      在路线图上选择
                    </button>
                  )}
                  <b>
                    共 {possible.length} {selected.target === 'tile' ? '格' : selected.target === 'rival' ? '位对手' : '处房产'} · 点选即用
                  </b>
                  <div className={key === 'swap' ? 'targetGrid swapTargets' : 'targetGrid'}>
                    {possible.map((t) => {
                      const site = sites?.get(t)
                      const swap = key === 'swap' && g.players[t].pos !== p.pos
                        ? rollCardHint(g, 'swap', g.players[t].pos)
                        : null
                      return (
                        <button
                          key={t}
                          className="soft"
                          onClick={() => play({ type: 'card', index: card, target: t })}
                        >
                          {selected.target === 'rival'
                            ? g.players[t].name
                            : site
                              ? site.steps + ' 步 · ' + board[t].name
                              : board[t].name + ' ' + g.lots[t].level + ' 级'}
                          {key === 'break' && <small>{g.players[g.lots[t].owner].name}</small>}
                          {selected.target === 'rival' ? (
                            g.players[t].pos === p.pos
                              ? <small className="risk">同格，位置不变</small>
                              : <small>换到{board[g.players[t].pos].name}{swap?.stop && '，' + swap.stop}</small>
                          ) : (
                            <small>
                              {site?.via && site.via + ' '}
                              {cardEffect(g, t, key)}
                              {!allFatal && site?.risk && <span className="risk"> {site.risk}</span>}
                            </small>
                          )}
                          {swap && <small className={swap.warning ? 'risk' : ''}>{swap.text} {swap.warning}</small>}
                        </button>
                      )
                    })}
                  </div>
                </>
              ) : (
                <button className="btn gold" onClick={() => play({ type: 'card', index: card })}>
                  {key === 'boost' || key === 'back' ? '用卡并掷骰' : '使用' + selected.name}
                </button>
              )}
            </div>
          </Modal>
        )
      )}
      {info && (
        <Modal title={info.name} onClose={() => inspect(-1)}>
          <div className={'pad stack' + (info.kind === 'visit' ? ' visitInfo' : '')}>
            {info.kind === 'land' ? (
              <Property
                g={g}
                seat={seat}
                index={index}
                canSell={canRoll}
                routeButton={routeButton}
                locate={
                  (!mine || g.phase === 'roll') && index !== spot
                    ? () => {
                        locate(index)
                        close()
                      }
                    : undefined
                }
                sell={() => play({ type: 'sell', index })}
              />
            ) : info.kind === 'visit' ? (
              <>
                <Postcard map={g.map} />
                <h3>{encounters[g.map].name}</h3>
                <p>
                  到达这里，选择「{encounters[g.map].gifts[0].name}」或「{encounters[g.map].gifts[1].name}」。
                </p>
              </>
            ) : (
              <p>{landmarkHint(g, seat, index)}</p>
            )}
            {info.kind !== 'land' && g.traps[index] && <p>已放置{cards[g.traps[index]].name}</p>}
            {info.kind !== 'land' && routeButton}
          </div>
        </Modal>
      )}
      {popup === 'map' && (
        <Modal title={maps[g.map].name + ' · 路线图'} kind="atlas" onClose={close}>
          <div className="pad islandInfo">
            <div className="rule islandGoal">
              <div>
                <b>{maps[g.map].rule}</b>
                {maps[g.map].desc}
              </div>
              {!online && (
                <button type="button" onClick={() => showChallenge(true)}>
                  海岛挑战
                </button>
              )}
            </div>
            <RouteMap
              game={g}
              map={g.map}
              seat={seat}
              inspect={inspect}
              initial={mapTarget ?? (locating ? spot : undefined)}
              marked={marked}
              mark={
                p.out
                  ? undefined
                  : (steps) => {
                      mark(steps)
                      locate(-1)
                      close()
                    }
              }
            />
            <div className="row equal">
              <button
                className="soft"
                onClick={() => {
                  camera(false)
                  close()
                }}
              >
                <Scan />
                重置全景
              </button>
              <button
                className="btn blue"
                onClick={() => {
                  camera(true)
                  close()
                }}
              >
                <Video />
                跟随镜头
              </button>
            </div>
          </div>
        </Modal>
      )}
      {challenge && (
        <Modal title="海岛挑战" kind="album" onClose={() => showChallenge(false)}>
          <div className="pad">
            <Challenges map={g.map} g={g} />
          </div>
        </Modal>
      )}
      {popup === 'receipt' && (
        <Modal
          title="自动变卖明细"
          onClose={() => {
            setSale(null)
            close()
          }}
        >
          <div className="pad stack">
            <div className="saleImpact">{summary}</div>
            {receipt}
          </div>
        </Modal>
      )}
      {popup === 'log' && (
        <Modal title="对局记录" kind="history" onClose={close}>
          <TurnLog events={g.events} />
        </Modal>
      )}
      {popup === 'chat' && online && (
        <Modal title="房间聊天" kind="roomTalk" onClose={close}>
          <div className="pad">
            <Chat online={online} />
          </div>
        </Modal>
      )}
      {popup === 'market' && !over && (
        <Market g={g} seat={seat} canTrade={canRoll} close={close} send={play} />
      )}
      {(popup === 'board' || over) && (
        <Modal
          kind={over ? 'result' : 'wealth'}
          title={over ? resultTitle : ['资产排行', '房产清单', '资产走势'][tab]}
          onClose={over ? undefined : close}
        >
          <div className="pad stack">
            {over && tab === 0 && (
              <>
                <Finale />
                <div className="itemIntro victory">
                  <Art i={14} />
                  <div>
                    <h3>{current.name} 获胜！</h3>
                    <p>{victoryReason(g, rank[1])}</p>
                  </div>
                </div>
              </>
            )}
            {over && tab === 0 && sale && sale.seq + 1 === g.seq && (
              <details className="saleImpact">
                <summary>{summary}</summary>
                {receipt}
              </details>
            )}
            <Tabs
              selected={tab}
              options={
                over
                  ? online
                    ? ['最终排名', '资产走势', '对局记录']
                    : ['最终排名', '资产走势', '对局记录', '海岛挑战']
                  : ['资产排行', '房产清单', '资产走势']
              }
              select={switchTab}
            />
            {over && tab === 3 ? (
              <Challenges map={g.map} g={g} newMedals={newMedals} />
            ) : over && tab === 2 ? (
              <TurnLog events={resultLog(g)} />
            ) : tab === (over ? 1 : 2) ? (
              <Report g={g} focus={estate} select={owner} />
            ) : over ? (
              <FinalRanking g={g} seat={seat} rank={rank} />
            ) : tab === 1 && estate >= 0 ? (
              <section className="ledger stack">
                <div className="row ledgerNav">
                  {g.players.map((v, s) => (
                    <button
                      key={v.id}
                      aria-label={'查看房产 ' + v.name}
                      aria-pressed={estate === s}
                      onClick={() => owner(s)}
                    >
                      <Avatar hero={v.hero} />
                      <span>{v.name}</span>
                    </button>
                  ))}
                </div>
                <h3>
                  {g.players[estate].name} · 共 {homes.length} 处 · 房产价值{' '}
                  {priceText(assets(g, estate) - g.players[estate].cash - holdings(g, estate))}
                </h3>
                {streets.map((row) => (
                  <div key={row[0]} className="holdingGroup">
                    {row.length > 1 && <b>{row.length} 栋连排 · 停任一格收 {priceText(rent(g, row[0]))}</b>}
                    {row.map((i) => (
                      <button key={i} className="row holding" onClick={() => inspect(i)}>
                        <i style={{ background: districts[board[i].zone] }} />
                        <div>
                          {board[i].name} <small>{stages[g.lots[i].level]}</small>
                          <p>{row.length > 1 && '本栋'}租金 {priceText(baseRent(g.map, i, g.lots[i].level))}</p>
                        </div>
                        <strong>可售 {priceText(resale(g, i))}</strong>
                        <ChevronRight />
                      </button>
                    ))}
                  </div>
                ))}
                {!homes.length && <p>停在沿街小屋旁，就能买下自己的第一处房产。</p>}
              </section>
            ) : (
              <>
                {rank.map((s, i) => {
                  const v = g.players[s]
                  return (
                    <div className="rank" key={s}>
                      <b>{i + 1}</b>
                      <Avatar hero={v.hero} />
                      <div>
                        <strong>
                          {s === seat && <span className="selfTag">我</span>}
                          {v.name}
                        </strong>
                        <p>
                          {heroes[v.hero].name} · 房产 {g.lots.filter((l) => l.owner === s).length} 处 · 护盾{' '}
                          {v.shields}
                        </p>
                        <p>
                          现金 {priceText(v.cash)} · 股票 {priceText(holdings(g, s))}
                        </p>
                      </div>
                      <b>{priceText(assets(g, s))}</b>
                    </div>
                  )
                })}
              </>
            )}
            {over ? (
              <div className="endActions stack">
                {(!online || room?.host === me) && (
                  <button className="btn gold" onClick={restart}>
                    {online ? '返回房间' : '再来一局'}
                  </button>
                )}
                {online && (
                  <div className="row postChat">
                    {online.mic}
                    <button className="soft" onClick={() => show('chat')}>
                      <MessagesSquare />
                      房间聊天{online.unread > 0 ? '（' + online.unread + '）' : ''}
                    </button>
                  </div>
                )}
                <button className="soft" onClick={exit}>
                  {online ? '离开房间' : '返回首页'}
                </button>
              </div>
            ) : (
              tab === 0 && <p>总资产包含现金、房产价值和股票市值。</p>
            )}
          </div>
        </Modal>
      )}
    </main>
  )
}
