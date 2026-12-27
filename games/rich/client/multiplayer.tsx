import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { socketURL, returnToLobby, canReconnect, player } from '#platform/session'
import {
  Copy,
  Crown,
  Lock,
  LogOut,
  MessageCircleOff,
  MessageCircle,
  Mic,
  MicOff,
  Plus,
  Send,
  UsersRound,
  Volume2,
  VolumeX,
  Search,
  Check,
  WifiOff,
  DoorOpen,
  Radio,
  Ellipsis,
  Settings,
  Smile,
} from 'lucide-react'
import { boards, maps, rounds, type Result } from '../shared/world.ts'
import { priceText } from '../shared/game.ts'
import type { Room, RoomInfo, PausedTurn, Packet, Request } from '../shared/net.ts'
import { closeMic, hear, openMic, sound, mixMusic } from './audio.ts'
import { Avatar, Back, Heroes, MapPicker, Modal, Plan, Preview, Tabs } from './ui.tsx'

export function Account({ close, hero }: { close: () => void; hero: number }) {
  const [history, setHistory] = useState<{ games: number; wins: number; recent: Result[] }>()
  const [error, fail] = useState(false)
  useEffect(() => {
    fetch('/api/rich/history')
      .then(async (r) => {
        if (r.ok) setHistory(await r.json())
        else fail(true)
      })
      .catch(() => fail(true))
  }, [])
  return (
    <Modal title="我的通行证" kind="passport" onClose={close}>
      <div className="pad stack profile">
        <Avatar hero={hero} />
        <h3>{player.name}</h3>
        <div className="stat">
          <b>联机对局 {history?.games ?? '—'}</b>
          <b>获胜 {history?.wins ?? '—'}</b>
        </div>
        {history?.recent.length ? (
          <div className="recent">
            <h4>近期联机战绩</h4>
            {history.recent.map((record, i) => (
              <div key={i} className="row">
                <Avatar hero={record.hero} />
                <div>
                  <b>{maps[record.map].name}</b> <small>{record.rounds} 回合</small>
                  <p>{new Date(record.ended).toLocaleString('zh-CN', { dateStyle: 'short', timeStyle: 'medium' })}</p>
                </div>
                <strong className={record.place === 1 ? 'first' : ''}>
                  第 {record.place} / {record.total} 名<p>总资产 {priceText(record.wealth)}</p>
                </strong>
              </div>
            ))}
          </div>
        ) : (
          <p>
            {error
              ? '暂时无法读取战绩'
              : history
                ? '完成联机对局后，这里会显示最近的排名。'
                : '正在读取战绩…'}
          </p>
        )}
        <button className="soft" onClick={returnToLobby}>
          <LogOut />
          返回游戏大厅
        </button>
      </div>
    </Modal>
  )
}

export function useOnline(entered: () => void) {
  const socket = useRef<WebSocket | null>(null)
  const serial = useRef(0)
  const replies = useRef(new Map<number, { timer: number; ok?: () => void }>())
  const [rooms, setRooms] = useState<RoomInfo[]>([])
  const [room, setRoom] = useState<Room | null>(null)
  const [status, setStatus] = useState('正在连接大厅…')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [muted, mute] = useState<number[]>([])
  const [blocked, block] = useState<number[]>([])
  const [micBusy, setMicBusy] = useState(false)
  // 重连时会一次收到整段聊天记录。按同房最后读到的位置统计，实时消息和补发消息只算一次。
  const [readThrough, setReadThrough] = useState(0)
  const unread = room?.messages.filter((m) =>
    m.id > readThrough && m.from !== player.id && !blocked.includes(m.from),
  ).length ?? 0
  const [draft, setDraft] = useState<{ text: string; sentAfter?: number }>({ text: '' })
  const [speaking, setSpeaking] = useState<number[]>([])
  const current = useRef({ muted, blocked, room, entered })
  current.current = { muted, blocked, room, entered }
  function readChat() {
    setReadThrough(current.current.room?.messages.at(-1)?.id ?? 0)
  }
  // 发出后断线可能错过回执。只用本次发送之后本人新增的消息确认，保留后来编辑的内容。
  useLayoutEffect(() => {
    const after = draft.sentAfter
    if (after === undefined) return
    if (room?.messages.some((m) => m.id > after && m.from === player.id && m.text === draft.text.trim()))
      setDraft({ text: '' })
  }, [room?.messages, draft])
  function reply(tag: number, error?: string) {
    const pending = replies.current.get(tag)
    if (!pending) return
    clearTimeout(pending.timer)
    replies.current.delete(tag)
    setBusy(replies.current.size > 0)
    if (error) setError(error)
    else pending.ok?.()
  }
  useEffect(() => {
    let reconnect = 0
    const active = new Map<number, number>()
    const tick = setInterval(() => {
      if (!active.size) return
      for (const [id, time] of active) if (Date.now() - time > 280) active.delete(id)
      if (!active.size) mixMusic(false)
      setSpeaking([...active.keys()])
    }, 180)
    function connect() {
      const link = new WebSocket(socketURL())
      let opened = false
      socket.current = link
      link.binaryType = 'arraybuffer'
      link.onopen = () => {
        opened = true
        setStatus('')
        setError('')
      }
      link.onclose = async event => {
        closeMic()
        // 断线前的指令可能已生效。取消等待，重连后以最新房间状态为准。
        for (const pending of replies.current.values()) clearTimeout(pending.timer)
        replies.current.clear()
        setBusy(false)
        if (event.code === 4003) return returnToLobby()
        if (event.code === 4001) {
          setRoom(null)
          setStatus('此账号已在另一窗口打开，刷新即可重新连接')
          return
        }
        setStatus('连接中断，正在重连…')
        if (await canReconnect() && socket.current === link) {
          const game = current.current.room?.game
          // 对局中先争取在电脑代管前归队，连不上时再按间隔重试。
          if (opened && game && game.phase !== 'over') connect()
          else reconnect = window.setTimeout(connect, 1700)
        }
      }
      link.onmessage = event => {
        if (event.data instanceof ArrayBuffer) {
          const id = new DataView(event.data).getUint32(0)
          if (current.current.muted.includes(id)) return
          const bytes = event.data.slice(4)
          if (new Int16Array(bytes).some((n) => Math.abs(n) > 800)) {
            if (!active.size) mixMusic(true)
            active.set(id, Date.now())
          }
          hear(id, bytes)
          return
        }
        const packet: Packet = JSON.parse(event.data)
        switch (packet.type) {
          case 'reply':
            reply(packet.tag, packet.error)
            break
          case 'lobby': setRooms(packet.rooms); break
          case 'room': {
            const r = packet.room
            if (r?.id !== current.current.room?.id) {
              setDraft({ text: '' })
              setReadThrough(r?.messages.at(-1)?.id ?? 0)
            }
            if (!r) closeMic()
            else if (!current.current.room) current.current.entered()
            if (r?.members.find((p) => p.id === player.id)?.voiceLocked) closeMic()
            setRoom(r)
            break
          }
          case 'message': {
            const msg = packet.message
            setRoom((r) => r ? { ...r, messages: [...r.messages.slice(-79), msg] } : null)
            if (msg.from !== player.id && !current.current.blocked.includes(msg.from)) sound('message')
            break
          }
        }
      }
    }
    connect()
    return () => {
      clearInterval(tick)
      clearTimeout(reconnect)
      mixMusic(false)
      setSpeaking([])
      if (socket.current) {
        socket.current.onclose = null
        socket.current.close()
        socket.current = null
      }
      closeMic()
    }
  }, [])
  function send(command: Request, ok?: () => void) {
    const link = socket.current
    setError('')
    if (link?.readyState !== WebSocket.OPEN) {
      setError('尚未连接到大厅')
      return
    }
    setBusy(true)
    const tag = ++serial.current
    const timer = window.setTimeout(() => reply(tag, '请求超时，请稍后再试'), 8000)
    replies.current.set(tag, { timer, ok })
    link.send(JSON.stringify({ ...command, tag }))
  }
  const self = room?.members.find((p) => p.id === player.id)
  async function toggle() {
    if (self?.mic) {
      closeMic()
      send({ op: 'mic', on: false })
      return
    }
    setMicBusy(true)
    try {
      await openMic(
        (bytes) => { if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(bytes) },
        () => send({ op: 'mic', on: false }),
      )
      const live = current.current.room
      if (
        live &&
        live.id === room?.id &&
        !live.members.find((p) => p.id === self?.id)?.voiceLocked &&
        socket.current?.readyState === WebSocket.OPEN
      )
        send({ op: 'mic', on: true })
      else closeMic()
    } catch (e) {
      closeMic()
      setError(e instanceof DOMException ? '麦克风不可用，请检查设备与浏览器权限' : (e as Error).message)
    } finally {
      setMicBusy(false)
    }
  }
  const mic = (
    <button
      type="button"
      aria-label={self?.voiceLocked ? '房主已闭麦' : self?.mic ? '关闭麦克风' : '开启麦克风'}
      className={'bubble mic ' + (self?.mic ? 'on' : '')}
      disabled={micBusy || self?.voiceLocked}
      onClick={toggle}
    >
      {self?.mic ? <Mic /> : <MicOff />}
    </button>
  )
  return {
    room,
    rooms,
    send,
    status,
    error,
    setError,
    busy,
    muted,
    mute,
    blocked,
    block,
    unread,
    readChat,
    draft,
    setDraft,
    speaking,
    mic,
    self,
  }
}
export type Online = ReturnType<typeof useOnline>

export function pausedStep(map: number, turn: PausedTurn) {
  const who = turn.id === player.id ? '你' : turn.name
  const place = boards[map][turn.pos].name
  switch (turn.phase) {
    case 'fork': return `${who}在选路 · 还剩 ${turn.remaining} 步`
    case 'land': return `${who}在考虑${turn.level ? '升级' : '购地'} · ${place}`
    case 'shop': return `${who}在道具商店`
    case 'visit': return `${who}在挑选礼物`
    case 'move': return `${who}正在移动`
    case 'next': return `${who}的回合结束`
    default: return `轮到${who}掷骰 · ${place}`
  }
}

const invitePrefix = location.origin + '/rich/?room='

export function Lobby({
  online,
  back,
  create,
  hero,
}: {
  online: Online
  back: () => void
  create: () => void
  hero: number
}) {
  const { rooms, status, error, setError, send, busy } = online
  const [query, setQuery] = useState(() => new URLSearchParams(location.search).get('room') ?? ''),
    [roomID, select] = useState('')
  useEffect(() => {
    if (query) history.replaceState(null, '', location.pathname)
  }, [])
  // 等候输入密码时，房主仍能更换地图、调整人数或公开房间。
  const password = useRef<HTMLInputElement>(null)
  const selected = rooms.find((r) => r.id === roomID)
  const full = selected && selected.players + selected.bots >= 4
  useEffect(() => {
    if (roomID) setError('')
  }, [roomID, selected?.locked, full])
  function closeJoin() {
    setError('')
    select('')
  }
  const search = query.trim()
  // 收到完整房号时只找这一间。原房间关闭后，名字里带同一串数字的房间不能顶替它。
  const code = /^\d{6}$/.test(search) ? search : ''
  const items = rooms.filter((r) =>
    code ? r.id === code : r.id.includes(search) || r.name.includes(search) || maps[r.map].name.includes(search),
  )
  const join = (r: RoomInfo, password = '') => send({ op: 'join', id: r.id, hero, password })
  return (
    <main className="lobby">
      <div className="panel lobbyPanel">
        <header className="panelTitle">
          <Back go={back} />
          <h1>联机大厅</h1>
          <button className="bubble" aria-label="返回游戏大厅" onClick={returnToLobby}>
            <LogOut />
          </button>
        </header>
        <div className="pad stack">
          <div className="row">
            <label className="search">
              <Search />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  const text = e.target.value
                  const value = text.trim()
                  const digits = value.startsWith(invitePrefix)
                    ? value.slice(invitePrefix.length)
                    : value.replace(/^(?:#|房间号)\s*/, '')
                  setQuery(/^\d{6}$/.test(digits) ? digits : text)
                }}
                placeholder="搜索房间号、房名或地图"
              />
            </label>
            <button className="btn gold" disabled={!!status || busy} onClick={create}>
              <Plus />
              创建房间
            </button>
          </div>
          {error && !roomID && <span role="alert">{error}</span>}
          {status ? (
            <p className="empty">{status}</p>
          ) : items.length ? (
            <div className="roomList">
              {items.map((r) => (
                <button
                  key={r.id}
                  className="roomLine"
                  disabled={(!r.playing && r.players + r.bots >= 4) || busy}
                  onClick={() => {
                    setError('')
                    if (r.playing) send({ op: 'return', id: r.id })
                    else if (r.locked) select(r.id)
                    else join(r)
                  }}
                >
                  <Preview map={r.map} />
                  <div>
                    <strong>
                      {r.locked && <Lock size={16} />} {r.name}
                    </strong>
                    <p>
                      #{r.id} · {maps[r.map].name} · {r.playing && r.round + '/'}{r.rounds} 回合
                    </p>
                    {r.playing && (
                      <p className="roomStep">{r.progress ? pausedStep(r.map, r.progress) : '进行中'}</p>
                    )}
                    {r.playing && <p>{r.names?.map((name, i, names) => (
                      <bdi key={i}>{name}{i < names.length - 1 && '、'}</bdi>
                    ))}</p>}
                  </div>
                  <span>
                    <UsersRound />
                    {r.playing ? r.players + ' 人' : r.players + '/' + (4 - r.bots)}
                  </span>
                  <b>{r.playing ? '返回对局' : r.players + r.bots >= 4 ? '已满' : '加入'}</b>
                </button>
              ))}
            </div>
          ) : (
            <div className="empty">
              <DoorOpen />
              {code
                ? '找不到 #' + code + '，房间可能已开局或关闭'
                : search ? '没有符合条件的房间' : '还没有房间，创建一间邀请好友吧'}
            </div>
          )}
        </div>
      </div>
      {roomID && !selected && (
        <Modal title="房间已开局或关闭" onClose={closeJoin}>
          <div className="pad stack">
            <button className="soft" onClick={closeJoin}>返回联机大厅</button>
          </div>
        </Modal>
      )}
      {selected && (
        <Modal title={selected.name} onClose={closeJoin}>
          <form
            className="pad stack"
            onSubmit={(e) => {
              e.preventDefault()
              join(selected, password.current?.value)
            }}
          >
            <p className="joinSummary" role="status">
              #{selected.id} · {maps[selected.map].name} · {selected.rounds} 回合
              {!selected.locked && <><br />房间已公开，无需密码。</>}
            </p>
            {selected.locked && <input ref={password} placeholder="房间密码" required type="password" maxLength={32} />}
            {status && <span role="alert">{status}</span>}
            {error && !full && <span role="alert">{error}</span>}
            <button className={full ? 'btn waitingNote' : 'btn gold'} disabled={!!status || busy || full}>
              {full ? '房间已满' : '加入房间'}
            </button>
          </form>
        </Modal>
      )}
    </main>
  )
}

export function Chat({ online }: { online: Online }) {
  const { room: r, self, send, blocked, block, mute, muted, mic, speaking, readChat } = online
  const { draft: { text }, setDraft } = online
  const [quick, preset] = useState(false)
  const [person, manage] = useState<number>()
  const log = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const messages = r?.messages.filter((m) => !blocked.includes(m.from)) ?? []
  const latest = messages.at(-1)
  function seeLatest() {
    const el = log.current
    if (!el) return
    follow.current = true
    el.scrollTop = el.scrollHeight
    readChat()
  }
  useLayoutEffect(() => {
    if (follow.current || latest?.from === self?.id) seeLatest()
  }, [latest?.id])
  useLayoutEffect(() => {
    const el = log.current
    if (!el) return
    // 弹窗真正显示、展开快捷消息或横竖屏切换时，消息区的高度都会变化。
    const observer = new ResizeObserver(() => {
      if (follow.current || el.scrollHeight <= el.clientHeight) seeLatest()
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  if (!r || !self) return null
  const host = self.id === r.host
  const peer = r.members.find((p) => p.id === person)
  const toggle = (items: number[], id: number) =>
    items.includes(id) ? items.filter((k) => k !== id) : [...items, id]
  return (
    <section className="chat">
      <div className="peers">
        {r.members.map((p) => (
          <div key={p.id} className="row peer">
            <Avatar hero={p.hero} />
            <b>{p.name}</b>
            {p.id === r.host ? (
              <Crown color="#ed9218" />
            ) : p.ready && !r.game ? (
              <Check color="#07ae83" aria-label="已准备" />
            ) : null}
            {!p.online ? (
              <WifiOff />
            ) : p.mic ? (
              <Radio className={speaking.includes(p.id) ? 'speaking' : ''} />
            ) : (
              <MicOff />
            )}
            {p.id === self.id ? (
              <span className="you">我</span>
            ) : (
              <>
                <button
                  className="small"
                  aria-label={(blocked.includes(p.id) ? '取消屏蔽文字 ' : '屏蔽文字 ') + p.name}
                  aria-pressed={blocked.includes(p.id)}
                  onClick={() => block(toggle(blocked, p.id))}
                >
                  {blocked.includes(p.id) ? <MessageCircleOff /> : <MessageCircle />}
                </button>
                <button
                  className="small"
                  aria-label={(muted.includes(p.id) ? '恢复语音 ' : '静音 ') + p.name}
                  aria-pressed={muted.includes(p.id)}
                  onClick={() => mute(toggle(muted, p.id))}
                >
                  {muted.includes(p.id) ? <VolumeX /> : <Volume2 />}
                </button>
                {host && (
                  <button
                    className="small"
                    aria-label={'管理 ' + p.name}
                    aria-pressed={p.textLocked || p.voiceLocked}
                    onClick={() => manage(p.id)}
                  >
                    <Ellipsis />
                  </button>
                )}
              </>
            )}
          </div>
        ))}
      </div>
      <div
        ref={log}
        className="messages"
        role="log"
        onScroll={({ currentTarget: el }) => {
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight <= 1
          if (follow.current) readChat()
        }}
      >
        {!r.messages.length && <p>和房间里的伙伴打个招呼吧</p>}
        {messages.map((m) => (
          <div key={m.id}>
            <b>{m.name}</b> {m.text}
          </div>
        ))}
      </div>
      {online.error && <span role="alert">{online.error}</span>}
      {self.voiceLocked && !self.textLocked && <span role="status">房主已关闭你的麦克风</span>}
      {quick && !self.textLocked && (
        <div className="quickChat">
          {['大家好！', '等我一下', '这步漂亮！', '手下留情呀', '好运来啦', '再来一局？'].map((line) => (
            <button
              className="soft"
              key={line}
              onClick={() => send({ op: 'say', text: line }, () => preset(false))}
            >
              {line}
            </button>
          ))}
        </div>
      )}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim() && !self.textLocked) {
            setDraft({ text, sentAfter: r.messages.at(-1)?.id ?? 0 })
            send({ op: 'say', text }, () => preset(false))
          }
        }}
      >
        {mic}
        {self.textLocked ? (
          <span role="status">{self.voiceLocked ? '房主已将你禁言并闭麦' : '房主已禁止你发送文字'}</span>
        ) : (
          <>
            <button
              type="button"
              className="small"
              aria-label="快捷消息"
              aria-expanded={quick}
              onClick={() => preset(!quick)}
            >
              <Smile />
            </button>
            <input
              value={text}
              placeholder="发送消息…"
              maxLength={200}
              onChange={(e) => setDraft({ text: e.target.value })}
            />
          </>
        )}
        {online.unread > 0 && (
          <button
            type="button"
            className="small catchUp"
            aria-label={'查看 ' + online.unread + ' 条新消息'}
            onClick={seeLatest}
          >
            ↓ {online.unread}
          </button>
        )}
        {!self.textLocked && (
          <button className="bubble" aria-label="发送" disabled={!text.trim()}>
            <Send />
          </button>
        )}
      </form>
      {peer && host && (
        <Modal title="房主管理" onClose={() => manage(undefined)}>
          <div className="pad stack">
            <div className="row">
              <Avatar hero={peer.hero} />
              <b>{peer.name}</b>
            </div>
            <p>对房间内所有人有效。解除闭麦后，仍需玩家自己开启麦克风。</p>
            <button
              className="soft"
              disabled={online.busy}
              onClick={() => send({ op: 'moderate', id: peer.id, channel: 'text', locked: !peer.textLocked })}
            >
              <MessageCircleOff />
              {peer.textLocked ? '解除禁言' : '禁止发送文字'}
            </button>
            <button
              className="soft"
              disabled={online.busy}
              onClick={() =>
                send({ op: 'moderate', id: peer.id, channel: 'voice', locked: !peer.voiceLocked })
              }
            >
              <MicOff />
              {peer.voiceLocked ? '解除闭麦' : '关闭对方麦克风'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}

function RoomSettings({ online, close }: { online: Online; close: () => void }) {
  const room = online.room!
  const [name, setName] = useState(room.name)
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState(0)
  const [length, setLength] = useState(room.rounds)
  const [map, setMap] = useState(room.map)
  const edit = mode === 1
  return (
    <Modal title="房间设置" wide kind="setup" onClose={close}>
      <form
        className="setupContent pad"
        onSubmit={(e) => {
          e.preventDefault()
          online.send(
            {
              op: 'configure',
              name,
              map,
              rounds: length,
              password: edit ? password : mode === 2 ? '' : undefined,
            },
            close,
          )
        }}
      >
        <MapPicker map={map} hero={online.self!.hero} pick={setMap} />
        <section className="stack choices">
          <label>
            房间名
            <input value={name} required onChange={(e) => setName(e.target.value)} maxLength={20} />
          </label>
          <div className="choice">
            <b>回合数</b>
            <Tabs options={rounds} selected={rounds.indexOf(length)} select={(i) => setLength(rounds[i])} />
          </div>
          <Tabs
            options={room.locked ? ['保留密码', '修改密码', '取消密码'] : ['公开', '设置密码']}
            selected={mode}
            select={setMode}
          />
          {edit && (
            <input
              type="password"
              aria-label="新房间密码"
              placeholder="新房间密码"
              required
              maxLength={32}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
          <p>改地图或回合数后，其他人需重新准备。</p>
          {online.error && <span role="alert">{online.error}</span>}
          <button className="btn gold" disabled={online.busy || !name.trim()}>
            保存设置
          </button>
        </section>
      </form>
    </Modal>
  )
}

export function Waiting({ online, leave }: { online: Online; leave: () => void }) {
  const { room, send, status, busy, self } = online
  const [copyLabel, setCopyLabel] = useState('复制链接')
  const linkInput = useRef<HTMLInputElement>(null)
  const [invite, setInvite] = useState(false)
  const [settings, configure] = useState(false)
  const [plan, showPlan] = useState(false)
  const [changed, explain] = useState('')
  const previous = useRef(room)
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = room
    if (!before || !room || !self) return
    const prior = before.members.find((m) => m.id === self.id)
    if (self.ready) explain('')
    else if (prior?.ready) {
      const changes = []
      if (before.map !== room.map) changes.push('地图')
      if (before.rounds !== room.rounds) changes.push('回合数')
      if (before.bots !== room.bots) changes.push('电脑人数')
      if (prior.hero !== self.hero) changes.push('角色')
      if (changes.length) explain(changes.join('和') + '已改')
    }
  }, [room, self])
  if (!room || !self) return null
  const r = room,
    host = r.host === self.id
  let waiting = ''
  if (host) {
    const offline = r.members.filter((p) => !p.online).length
    const pending = r.members.filter((p) => p.id !== r.host && !p.ready).length
    if (r.members.length + r.bots < 2) waiting = '请邀请好友或添加电脑'
    else if (offline) waiting = `等 ${offline} 位玩家重连`
    else if (pending) waiting = `等 ${pending} 位玩家准备`
  }
  const link = invitePrefix + r.id
  return (
    <main className="lobby">
      <div className="panel lobbyPanel">
        <header className="panelTitle">
          <Back go={leave} />
          <h1>{r.name}</h1>
          <button className="copy" onClick={() => setInvite(true)}>
            #{r.id} · 邀请
            <Copy size={16} />
          </button>
        </header>
        {status && <span role="alert">{status}</span>}
        <div className="waiting pad">
          <section className="stack">
            <div className="roomMap">
              <Preview map={r.map} />
              <div>
                <h3>{maps[r.map].name}</h3>
                <p>
                  {r.rounds} 回合 · {r.members.length}/{4 - r.bots} 人 · {r.bots} 位电脑
                </p>
              </div>
              <button className="planBtn" onClick={() => showPlan(true)}>
                查看路线
              </button>
              {host && (
                <button
                  className="bubble"
                  aria-label="房间设置"
                  onClick={() => {
                    online.setError('')
                    configure(true)
                  }}
                >
                  <Settings />
                </button>
              )}
            </div>
            <h3>选择角色</h3>
            <Heroes
              hero={self.hero}
              select={(hero) => send({ op: 'hero', hero })}
              taken={r.members.filter((p) => p.id !== self.id).map((p) => p.hero)}
            />
            {host && r.members.length < 4 && (
              <div className="choice">
                <b>电脑对手</b>
                <Tabs
                  options={['无', '1 位', '2 位'].slice(0, 5 - r.members.length)}
                  selected={r.bots}
                  select={(bots) => send({ op: 'bots', bots })}
                />
              </div>
            )}
            <button
              className={waiting ? 'btn waitingNote' : !host && self.ready ? 'btn blue' : 'btn gold'}
              aria-live="polite"
              disabled={!!waiting || !!status || busy}
              onClick={() => send({ op: host ? 'start' : 'ready' })}
            >
              {host ? waiting || '开始游戏' : self.ready ? '取消准备' : changed ? changed + ' · 重新准备' : '准备'}
            </button>
          </section>
          <Chat online={online} />
        </div>
      </div>
      {plan && <Plan map={r.map} hero={self.hero} key={r.map} close={() => showPlan(false)} />}
      {settings && host && (
        <RoomSettings
          online={online}
          close={() => {
            configure(false)
            online.setError('')
          }}
        />
      )}
      {invite && (
        <Modal title="邀请好友" kind="invite" onClose={() => setInvite(false)}>
          <div className="pad stack">
            <h3>房间号 {r.id}</h3>
            <p>把链接发给好友，登录后就能找到这间房。{r.locked ? '请另行告知房间密码。' : ''}</p>
            <input ref={linkInput} aria-label="邀请链接" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
            {navigator.clipboard && (
              <button
                className="btn gold"
                aria-live="polite"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link)
                    setCopyLabel('已复制')
                  } catch {
                    linkInput.current?.focus()
                    setCopyLabel('请手动复制上方链接')
                  }
                  setTimeout(() => setCopyLabel('复制链接'), 2200)
                }}
              >
                <Copy />
                {copyLabel}
              </button>
            )}
          </div>
        </Modal>
      )}
    </main>
  )
}
