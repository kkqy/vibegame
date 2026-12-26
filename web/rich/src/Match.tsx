import { saveKey } from '../../session.ts'
import { useState, useEffect, useRef, type CSSProperties } from 'react'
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
  ShieldCheck,
  ChevronRight,
  Store,
  MapPinned,
  ChartCandlestick,
  LocateFixed,
  X,
} from 'lucide-react'
import { boards, cards, colors, deck, maps, heroes, districts } from '../shared/world.ts'
import { encounters, giftsFor } from '../shared/encounters.ts'
import {
  assets,
  bonus,
  cost,
  directions,
  holdings,
  paths,
  trapSites,
  priceText,
  ranking,
  rent,
  resale,
  targets,
  type Action,
  type Game,
} from '../shared/game.ts'
import { Art, Avatar, Modal, Tabs, Challenges } from './ui.tsx'
import { Chat, type Online } from './multiplayer.tsx'
import { sound, speak, stopLine } from './audio.ts'
import { captions, type Cue } from './lines.ts'
import { routeColors } from './road.ts'
import { stages } from './buildings.ts'
import Board from './Board.tsx'
import { RouteMap } from './RouteMap.tsx'
import { remainingRoute } from './itinerary.ts'
import { Property } from './Property.tsx'
import { Market } from './Market.tsx'
import { Report } from './Report.tsx'
import { Dice, Balance, Finale } from './PlayHud.tsx'
import './match.css'

type Props = {
  game: Game
  me: number
  speed: number
  online?: Online
  fast: boolean
  exit: () => void
  finishSolo: () => void
  nextSpeed: () => void
  restart: () => void
  action: (a: Action) => void
  open: (m: 'guide' | 'options') => void
}

function Timer({ end }: { end: number }) {
  const [now, set] = useState(Date.now())
  useEffect(() => {
    const n = setInterval(() => set(Date.now()), 500)
    return () => clearInterval(n)
  }, [end])
  return <span className="time">{Math.max(0, Math.ceil((end - now) / 1000))} 秒</span>
}
function Postcard({ map }: { map: number }) {
  return (
    <div
      className="postcard"
      style={{ backgroundPosition: (map % 2) * 100 + '% ' + (Math.floor(map / 2) * 100) / 3 + '%' }}
    />
  )
}
function PlayerStatus({ online, id, bot }: { online: Online; id: number; bot: boolean }) {
  const peer = online.room?.members.find((p) => p.id === id)
  const speaking = online.speaking.includes(id)
  const muted = online.muted.includes(id)
  const [Icon, label] = bot
    ? [Bot, '电脑代管']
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
  me,
  speed,
  fast,
  online,
  nextSpeed,
  exit,
  restart,
  action,
  open,
  finishSolo,
}: Props) {
  const [popup, show] = useState<'chat' | 'log' | 'board' | 'map' | 'market' | ''>('')
  const [card, choose] = useState(-1),
    [index, inspect] = useState(-1)
  const [onMap, aim] = useState(false)
  const [challenge, showChallenge] = useState(false)
  const [estate, owner] = useState(-1),
    [tab, switchTab] = useState(0)
  const [reset, center] = useState(0)
  const [spot, locate] = useState(-1)
  const [follow, setFollow] = useState(localStorage.getItem(saveKey('isle-camera')) === 'follow')
  const [overview, overviewAt] = useState(-1)
  function camera(track: boolean) {
    locate(-1)
    overviewAt(track ? -1 : g.seq)
    setFollow(track)
    localStorage.setItem(saveKey('isle-camera'), track ? 'follow' : 'overview')
    center((v) => v + 1)
  }
  const [quip, setQuip] = useState<{ hero: number; cue: Cue; at: number } | null>(null)
  const spoke = useRef(-5000)
  const seat = g.players.findIndex((v) => v.id === me)
  const p = g.players[seat],
    current = g.players[g.turn],
    mine = g.turn === seat
  const board = boards[g.map]
  const [marked, mark] = useState<number[]>([])
  const backwards = mine && g.reverse && (g.phase === 'move' || g.phase === 'fork')
  useEffect(() => {
    const walked = mine && g.phase !== 'move' ? g.path : []
    mark((steps) =>
      p.out || g.phase === 'over' ? [] : remainingRoute(g.map, steps, p.pos, backwards, walked),
    )
  }, [g.seq])
  const destination = board[marked.at(-1) ?? -1]
  const canRoll = mine && g.phase === 'roll' && !online?.status
  const canPlay = canRoll && !g.used
  const key = p.hand[card],
    selected = cards[key]
  const room = online?.room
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
    show('')
    choose(-1)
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
      else if (canPlay && /^[1-6]$/.test(k) && p.hand[Number(k) - 1]) choose(Number(k) - 1)
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [g, online?.status])
  useEffect(() => {
    if (!quip) return
    const timer = setTimeout(() => setQuip(null), 2300)
    return () => clearTimeout(timer)
  }, [quip])
  useEffect(() => {
    if (g.phase !== 'roll' || !mine) {
      choose(-1)
      aim(false)
    }
    if (g.phase === 'over' || (mine && g.phase !== 'roll')) locate(-1)
    if (g.phase === 'over') {
      close()
      switchTab(0)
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
      setQuip({ hero, cue, at })
      void speak(hero, cue)
    }
    if (g.phase === 'over') say('win')
    else if (!g.seq) say('start', p.hero)
    else if (events.some((evt) => evt.recipient === seat)) say('rent', p.hero)
    else if (events.some((evt) => evt.kind === 'trap') && g.phase !== 'roll') say('trap')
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
  const over = g.phase === 'over'
  const choosingLand = mine && g.phase === 'land'
  const forks = g.phase === 'fork' ? directions(g) : []
  const chooseDirection = mine && forks.length > 0
  const preferred = forks.findIndex((option) => option.path[0] === marked[1])
  const built = mine && g.phase === 'next' && board[landId].plot && ['buy', 'home'].includes(last.kind)
  const frameArea =
    (chooseDirection || choosingLand || !!built) && overview !== g.seq && !(built && overview === g.seq - 1)
  const locating = spot >= 0 && !over && (!mine || g.phase === 'roll')
  const zoomed = frameArea || follow || locating
  function pickTile(i: number, house: boolean) {
    const route = forks.filter((choice) => choice.path.includes(i))
    if (mine && !house && route.length === 1) play({ type: 'fork', index: route[0].index })
    else inspect(i)
  }
  function forecast(i: number, path: number[] = []) {
    const trap = g.traps[i]
    const stop = trap === 'mine' ? '地雷 −400 · ' : trap ? '路障 · ' : ''
    return stop + landing(i, !g.reverse && path.includes(0))
  }
  function landing(i: number, crossedStart: boolean): string {
    const t = board[i],
      l = g.lots[i]
    const free = 6 - p.hand.length + Number(selected?.target === 'step')
    const full = free <= (crossedStart ? 1 + Number(p.hero === 4) + Number(g.map === 3) : 0)
    if (t.kind === 'land') {
      if (l.owner === -1) return '售价 ' + cost(g, i, p)
      if (l.owner === seat) return l.level === 4 ? '满级酒店' : '升级 ' + cost(g, i, p)
      return p.shields || (crossedStart && g.map === 2) ? '护盾免租' : '租金 ' + rent(g, i)
    }
    if (t.kind === 'tax') return '维修 −250'
    if (t.kind === 'fork') return '补给 +150'
    if (t.kind === 'gift') return full ? '满手牌 +200' : g.map === 3 ? '最多抽两张卡' : '免费抽卡'
    if (t.kind === 'event') return '随机奖惩'
    if (t.kind === 'gold') return g.map === 4 ? '宝藏 +700～1600' : '宝藏 +350～800'
    if (t.kind === 'visit') return encounters[g.map].name
    if (t.kind === 'shop') return full ? '满手牌 +200' : '选购道具'
    if (t.kind === 'portal') return '跃迁 · ' + landing(1, crossedStart)
    return g.reverse ? '逆行无奖励' : '领金币与卡片'
  }
  const sites = selected?.target === 'tile' ? trapSites(g) : null
  const possible = canPlay && selected ? targets(g, key) : []
  const byMap = possible.length > 0 && selected.target !== 'rival'
  const candidateTiles =
    onMap && selected?.target === 'step'
      ? [...new Set(possible.flatMap((n) => paths(g, n).map((path) => path.at(-1)!)))]
      : possible
  const rank = ranking(g)
  const homes =
    estate < 0
      ? []
      : g.lots.flatMap((l, i) => (l.owner === estate ? [i] : [])).sort((a, b) => rent(g, b) - rent(g, a))
  const time = room?.deadline ? <Timer end={room.deadline} /> : null
  return (
    <main
      className="match"
      style={{ '--rate': speed, '--sea': maps[g.map].sea, '--turn': colors[g.turn] } as CSSProperties}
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
        <button className="mapName" onClick={() => show('map')}>
          <MapPinned />
          {maps[g.map].name}
          <b>
            第 {g.round} / {g.limit} 回合
          </b>
        </button>
        <div className="tools">
          {!online && (
            <button aria-label="切换速度" className="speed" onClick={nextSpeed}>
              <FastForward />
              {speed}×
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
            <span className="personName">
              {v.name}
              {v.shields > 0 && <ShieldCheck size={16} />}
            </span>
            <span className="cash">{v.out ? '已破产' : <Balance cash={v.cash} />}</span>
            {i === g.turn && <ChevronRight />}
          </button>
        ))}
      </div>
      {!over &&
        (incoming ? (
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
            <div className="quip" key={quip.at} role="status">
              <Avatar hero={quip.hero} />
              {captions[quip.cue][quip.hero]}
            </div>
          )
        ))}
      {!over && (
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
      )}
      {online && (online.status || online.error) && (
        <button className="offline" onClick={() => online.setError('')}>
          {online.status || online.error}
        </button>
      )}
      {g.phase === 'move' && g.dice.length > 0 && <Dice roll={g.dice} />}
      {locating && (
        <section className="panel locateBar" aria-label="房屋位置">
          <button className="locateInfo" onClick={() => inspect(spot)} aria-label="查看房屋详情">
            <LocateFixed />
            <span>
              <b>
                {board[spot].name} · {stages[g.lots[spot].level]}
              </b>
              <small>
                {g.lots[spot].owner < 0
                  ? '售价 ' + cost(g, spot, p) + ' 金币'
                  : g.players[g.lots[spot].owner].name + ' · 租金 ' + rent(g, spot)}
              </small>
            </span>
            <ChevronRight size={17} />
          </button>
          {time}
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
          {g.phase === 'roll' && !g.used && last.kind !== 'trade' ? (
            <>
              <i />
              {mine
                ? destination
                  ? '到' + destination.name + '还有 ' + (marked.length - 1) + ' 步'
                  : '轮到你了'
                : current.name + ' 的回合'}
              {time}
            </>
          ) : (
            <>
              {last.text}
              {time}
            </>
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
                className="card"
                style={{ '--tone': cards[k].color } as CSSProperties}
                onClick={() => choose(i)}
              >
                <Art i={deck.indexOf(k)} />
                <span>{cards[k].name}</span>
              </button>
            ))}
            {!p.hand.length && <span className="noCard">暂无卡片</span>}
          </div>
          {p.out && !online ? (
            <button className="menuBtn gold roll" onClick={finishSolo}>
              <Art i={14} />
              <span>直接结算</span>
            </button>
          ) : (
            <button className="menuBtn gold roll" onClick={() => play({ type: 'roll' })} disabled={!canRoll}>
              <Art i={0} />
              <span>{p.out ? '观战中' : canRoll ? '掷骰子' : mine ? '进行中' : '等待中'}</span>
            </button>
          )}
        </div>
      )}
      {chooseDirection && (
        <section className="forkChoice panel" aria-label="选择路线">
          <h3>
            {g.reverse ? '倒退' : '前进'}还剩 {g.remaining} 步，
            {preferred === -1 ? '走哪条路？' : '去' + destination.name + '走 ' + (preferred ? 'B' : 'A')}{' '}
            {time}
          </h3>
          <div className="row equal">
            {forks.map(({ index, name, path }) => {
              const i = path.at(-1)!,
                next = path.length < g.remaining && !g.traps[i]
              const label = next
                ? '再选一次 · 余 ' + (g.remaining - path.length) + ' 步'
                : (!g.traps[i] && board[i].kind === 'land' ? board[i].name + ' · ' : '') + forecast(i, path)
              return (
                <button
                  key={index}
                  className={preferred === index ? 'preferred' : ''}
                  style={{ '--route': routeColors[index] } as CSSProperties}
                  onClick={() => play({ type: 'fork', index })}
                >
                  <b>{index ? 'B' : 'A'}</b>
                  <span>
                    {name}
                    <small>{label}</small>
                  </span>
                  <ChevronRight />
                </button>
              )
            })}
          </div>
        </section>
      )}
      {choosingLand && (
        <section className="purchase panel">
          <div className="row">
            <button className="houseDetail" aria-label="预览房产" onClick={() => inspect(landId)}>
              <Art i={13} />
              <small>详情</small>
            </button>
            <div>
              <h3>
                {board[landId].name} · {stages[land.level]} {time}
              </h3>
              <p>
                {stages[land.level + 1]} · 租金 {rent(g, landId, land.level + 1)} 金币
              </p>
              <small>
                剩余 {priceText(p.cash - cost(g, landId))} 金币
                {bonus(g, landId) > 0 ? ' · 同色加成 +' + bonus(g, landId) + '%' : ''}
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
            <h3>
              <Store />
              可选购一件 · 余额 {p.cash} {time}
            </h3>
            {g.sale.map((k, i) => (
              <button
                className="shopLine"
                key={k}
                disabled={p.cash < cards[k].price}
                onClick={() => play({ type: 'shop', index: i })}
              >
                <Art i={deck.indexOf(k)} />
                <div>
                  <b>{cards[k].name}</b>
                  <p>{cards[k].desc}</p>
                </div>
                <strong>{cards[k].price} 金币</strong>
              </button>
            ))}
            <button className="soft" onClick={() => play({ type: 'pass' })}>
              离开商店
            </button>
          </div>
        </Modal>
      )}
      {mine && g.phase === 'visit' && (
        <Modal kind="encounter" title={encounters[g.map].name}>
          <div className="meet pad">
            <Postcard map={g.map} />
            <div className="gifts">
              <p>
                {encounters[g.map].line} {time}
              </p>
              {giftsFor(g).map((gift, i) => (
                <button key={i} className="shopLine" onClick={() => play({ type: 'visit', index: i })}>
                  <Art i={gift.icon} />
                  <div>
                    <b>{gift.name}</b>
                    <p>{gift.description}</p>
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
          <div className="pad">
            <RouteMap
              map={g.map}
              game={g}
              seat={seat}
              aim={{
                card: key,
                sites: candidateTiles,
                confirm: (target, steps) => {
                  if (key === 'steer' && !steps.every((step, i) => marked[i] === step)) mark(steps)
                  play({ type: 'card', index: card, target })
                },
              }}
            />
            <button className="soft" onClick={() => aim(false)}>
              返回列表
            </button>
          </div>
        </Modal>
      ) : (
        selected && (
          <Modal title={selected.name} onClose={close}>
            <div className="pad stack">
              <div className="itemIntro">
                <Art i={deck.indexOf(key)} />
                <p>{selected.desc}</p>
              </div>
              {!canPlay ? (
                <p>{g.used && mine ? '每回合只能使用一张卡' : '轮到你掷骰前可以使用'}</p>
              ) : selected.target ? (
                <>
                  {byMap && (
                    <button className="soft aim" onClick={() => aim(true)}>
                      <MapPinned />
                      在路线图上选择
                    </button>
                  )}
                  {!possible.length ? (
                    <p>当前没有可选目标</p>
                  ) : (
                    <b>
                      {selected.target === 'step'
                        ? '选择步数，走到岔口再选路'
                        : selected.target === 'tile'
                          ? '放在前方哪一格？'
                          : selected.target === 'rival'
                            ? '选择对手'
                            : '选择房产'}
                    </b>
                  )}
                  <div className="targetGrid">
                    {possible.map((t) => {
                      const site = sites?.get(t)
                      const walks = selected.target === 'step' ? paths(g, t) : []
                      const ends = [...new Set(walks.map((path) => path.at(-1)!))]
                      const multiple = ends.length > 1
                      const i = ends[0] ?? t
                      return (
                        <button
                          key={t}
                          className="soft"
                          onClick={() => play({ type: 'card', index: card, target: t })}
                        >
                          {selected.target === 'rival'
                            ? g.players[t].name
                            : site
                              ? site.steps + ' 步 · ' + board[i].name
                              : ends.length
                                ? t + ' 步 · ' + (multiple ? '分岔路' : board[i].name)
                                : board[i].name + ' ' + g.lots[i].level + ' 级'}
                          {selected.target !== 'rival' && (
                            <small>
                              {site?.via ? site.via + ' · ' : ''}
                              {multiple ? ends.map((j) => board[j].name).join(' / ') : forecast(i, walks[0])}
                            </small>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </>
              ) : (
                <button className="btn gold" onClick={() => play({ type: 'card', index: card })}>
                  使用卡片
                </button>
              )}
            </div>
          </Modal>
        )
      )}
      {info && (
        <Modal title={info.name} onClose={() => inspect(-1)}>
          <div className="pad stack">
            {info.kind === 'land' ? (
              <Property
                g={g}
                seat={seat}
                index={index}
                canSell={canRoll}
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
              <p>
                {
                  {
                    fork: '经过时按剩余步数选路。刚好停在这里可得 150 金币，下回合掷骰后选路。',
                    start: '每次顺行经过起点领取金币和卡片。',
                    gold: '发掘宝藏，获得一笔金币。',
                    gift: '免费抽取卡片。',
                    event: '触发一次随机事件。',
                    tax: '支付 250 金币维修费。',
                    shop: '从三件商品中选购一件。',
                    portal: '穿过虫洞，跃迁到对面的地皮。',
                  }[info.kind]
                }
              </p>
            )}
            {g.traps[index] && <p>已放置{cards[g.traps[index]].name}</p>}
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
              initial={locating ? spot : undefined}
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
      {popup === 'log' && (
        <Modal title="对局记录" onClose={close}>
          <div className="pad stack log">
            {g.events.map((e, i) => (
              <p key={i}>
                <i style={{ background: colors[e.actor] }} />
                {e.text}
              </p>
            ))}
          </div>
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
          title={over ? '本局结算' : ['资产排行', '房产清单', '资产走势'][tab]}
          onClose={over ? undefined : close}
        >
          <div className="pad stack">
            {over && tab === 0 && (
              <>
                <Finale />
                <div className="itemIntro victory">
                  <Art i={14} />
                  <h3>{current.name} 获胜！</h3>
                  <p>{captions.win[current.hero]}</p>
                </div>
              </>
            )}
            <Tabs
              selected={tab}
              options={
                over
                  ? online
                    ? ['最终排名', '资产走势']
                    : ['最终排名', '资产走势', '海岛挑战']
                  : ['资产排行', '房产清单', '资产走势']
              }
              select={switchTab}
            />
            {over && tab === 2 ? (
              <Challenges map={g.map} g={g} />
            ) : tab === (over ? 1 : 2) ? (
              <Report g={g} seat={over ? seat : estate} />
            ) : !over && tab === 1 && estate >= 0 ? (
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
                  共 {homes.length} 处 · 房产价值{' '}
                  {priceText(assets(g, estate) - g.players[estate].cash - holdings(g, estate))}
                </h3>
                {homes.map((i) => (
                  <button key={i} className="row holding" onClick={() => inspect(i)}>
                    <i style={{ background: districts[board[i].zone] }} />
                    <div>
                      {board[i].name} <small>{stages[g.lots[i].level]}</small>
                      <p>
                        租金 {rent(g, i)} {bonus(g, i) ? '· 含加成 ' + bonus(g, i) + '%' : ''}
                      </p>
                    </div>
                    <strong>可售 {resale(g, i)}</strong>
                    <ChevronRight />
                  </button>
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
                        <strong>{v.name}</strong>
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
