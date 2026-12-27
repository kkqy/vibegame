import { readSave, writeSave, saveKey, player, returnToLobby } from '#platform/session'
import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, BookOpen, ChevronRight, ChevronsRight, Settings as Gear, Volume2, VolumeX, Play } from 'lucide-react'
import {
  act,
  assets,
  autoAction,
  bots,
  createGame,
  moveDuration,
  priceText,
  type Game,
  type Action,
} from '../shared/game.ts'
import { maps, type User, type Settings } from '../shared/world.ts'
import { recordMedals } from './album.ts'
import { sound, soundtrack, volume, prefs } from './audio.ts'
import { Art, Avatar, Modal, Guide, Options, Preview, Setup, levels } from './ui.tsx'
import { Account, Chat, Lobby, Waiting, useOnline } from './multiplayer.tsx'
import './style.css'
const Match = lazy(() => import('./Match.tsx'))
const Practice = lazy(() => import('./Practice.tsx'))
type View = 'home' | 'single' | 'online'
type Popup =
  'account' | 'guide' | 'practice' | 'options' | 'setup' | 'resume' | 'create' | 'leave' | 'abandon' | ''
const query = new URLSearchParams(location.search)
const invitation = query.get('room')
const shortcut = query.get('mode')
const settings = (online = false): Settings => ({
  map: 0,
  rounds: 24,
  bots: online ? 0 : 2,
  ...(!online && JSON.parse(localStorage.getItem(saveKey('solo-settings')) || '{}')),
  hero: Number(localStorage.getItem(saveKey('hero')) || 0),
})
function resumeTurn(g: Game) {
  if (g.players[0].out) return '观战中'
  if (g.turn !== 0) return g.players[g.turn].name + '的回合'
  switch (g.phase) {
    case 'fork': return '等待选路'
    case 'land': return g.lots[g.players[0].pos].level ? '等待升级' : '等待购地'
    case 'shop': return '道具商店'
    case 'visit': return '挑选礼物'
    case 'move': return '移动中'
    case 'next': return '回合结束'
    default: return '轮到你了'
  }
}
function App() {
  const [view, go] = useState<View>('home')
  const [popup, show] = useState<Popup>('')
  const [user, setUser] = useState<User>({ id: player.id, name: player.name, ...player.profile as Pick<User, 'wins' | 'games'> })
  const [saved, save] = useState<Game | null>(() => readSave<Game>('solo'))
  const resume = saved?.phase === 'over' ? null : saved
  const [fast, setFast] = useState(localStorage.getItem(saveKey('graphics')) === 'fast')
  const [mute, setMute] = useState(!!prefs.muted)
  const [speed, setSpeed] = useState(Number(localStorage.getItem(saveKey('speed')) || 1))
  const online = useOnline(user, setUser, () => {
    show('')
    go('online')
  })
  const room = online.room
  const game = view === 'single' ? saved : view === 'online' ? room?.game : null
  const hero = settings().hero
  function close() {
    show('')
    online.setError('')
    setMute(!!prefs.muted)
  }
  function saveSolo(g: Game) {
    if (g.phase === 'over') recordMedals(g)
    writeSave('solo', g.phase === 'over' ? null : g)
    save(g)
  }
  function solo(a?: Action) {
    const g = structuredClone(saved!)
    if (act(g, a ?? autoAction(g))) saveSolo(g)
  }
  function finishSolo() {
    const g = structuredClone(saved!)
    while (g.phase !== 'over') act(g, autoAction(g))
    saveSolo(g)
  }
  function start(s: Settings, name: string, password: string) {
    localStorage.setItem(saveKey('hero'), String(s.hero))
    if (popup === 'create') {
      online.send({ op: 'create', settings: s, name, password }, close)
      return
    }
    const seat = { id: 0, name: user.name, hero: s.hero }
    localStorage.setItem(saveKey('solo-settings'), JSON.stringify(s))
    saveSolo(createGame(s.map, s.rounds, [seat, ...bots([seat], s.bots)], s.difficulty))
    go('single')
    close()
  }
  function leave() {
    if (view === 'online' && room) {
      online.send({ op: 'leave' }, close)
    } else {
      go('home')
      close()
    }
  }
  useEffect(() => {
    if (shortcut && !invitation) {
      history.replaceState(null, '', location.pathname)
      if (shortcut === 'practice') show('practice')
      if (shortcut === 'single') single()
    }
    if (invitation || shortcut === 'online') go('online')
    const click = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.closest?.('button')) sound('click')
    }
    document.addEventListener('click', click)
    return () => document.removeEventListener('click', click)
  }, [])
  useEffect(() => {
    soundtrack(game?.map)
  }, [game?.map])
  useEffect(() => {
    if (view !== 'single' || !saved || popup || saved.phase === 'over') return
    const auto = saved.players[saved.turn].bot || ['move', 'next'].includes(saved.phase)
    if (!auto) return
    const delay = saved.phase === 'move' ? moveDuration(saved) : saved.phase === 'next' ? 1150 : 730
    const timer = setTimeout(() => solo(), delay / speed)
    return () => clearTimeout(timer)
  }, [saved, view, popup, speed])
  function single() {
    show(resume ? 'resume' : 'setup')
  }
  const saveAndLeave = (
    <button className="btn gold" disabled={online.busy} onClick={() => online.send({ op: 'save' }, close)}>
      保存并离开
    </button>
  )
  const abandon = <button className="soft" onClick={() => show('abandon')}>放弃席位</button>
  const popups = {
    '': null,
    account: <Account close={close} user={user} hero={hero} />,
    guide: <Guide close={close} practice={view === 'home' ? () => show('practice') : undefined} />,
    practice: (
      <Suspense
        fallback={
          <div className="loading">
            <Art i={0} />
            正在登岛…
          </div>
        }
      >
        <Practice fast={fast} close={close} single={single} />
      </Suspense>
    ),
    options: (
      <Options
        close={close}
        fast={fast}
        onQuality={(fast) => {
          setFast(fast)
          localStorage.setItem(saveKey('graphics'), fast ? 'fast' : 'fine')
        }}
      />
    ),
    setup: <Setup online={false} initial={settings()} close={close} start={start} error="" busy={false} />,
    create: (
      <Setup
        online
        initial={settings(true)}
        close={close}
        start={start}
        error={online.error}
        busy={online.busy}
      />
    ),
    resume: popup === 'resume' && resume && (
      <Modal title="继续上次的冒险" kind="resume" onClose={close}>
        <div className="stack pad">
          <div className="row">
            <Avatar hero={resume.players[0].hero} />
            <div>
              <h3>{maps[resume.map].name} · {levels[resume.difficulty]}</h3>
              <span>第 {resume.round} / {resume.limit} 回合 · {resumeTurn(resume)}</span>
            </div>
          </div>
          <div className="stat">
            <span>现金<b>{priceText(resume.players[0].cash)}</b></span>
            <span>房产<b>{resume.lots.filter((lot) => lot.owner === 0).length} 处</b></span>
            <span>总资产<b>{priceText(assets(resume, 0))}</b></span>
          </div>
          <button
            className="btn gold"
            onClick={() => {
              go('single')
              close()
            }}
          >
            <Play />
            继续游戏
          </button>
          <button className="soft" onClick={() => show('setup')}>
            开始新游戏（覆盖存档）
          </button>
        </div>
      </Modal>
    ),
    leave: view === 'online' && game && game.phase !== 'over' ? (
      <Modal title="离开对局？" onClose={close}>
        <div className="stack pad">
          <p>保存后大家都会暂停。下次登录同一账号，从联机大厅返回对局。</p>
          {online.error && <span role="alert">{online.error}</span>}
          {saveAndLeave}
          {abandon}
        </div>
      </Modal>
    ) : (
      <Modal title={view === 'single' ? '返回首页？' : '离开房间？'} onClose={close}>
        <div className="stack pad">
          <p>{view === 'single' ? '进度会自动保存到你的账号，换设备也能继续。' : '离开后需要重新加入房间。'}</p>
          <div className="row equal">
            <button className="soft" onClick={close}>取消</button>
            <button className="btn gold" onClick={leave}>确认离开</button>
          </div>
        </div>
      </Modal>
    ),
    abandon: (
      <Modal title="放弃席位？" onClose={close}>
        <div className="stack pad">
          <p>放弃后不能再回到本局。{room?.members.length === 1 ? '你是最后一位玩家，这局存档也会删除。' : '你的角色将由电脑接管。'}</p>
          <div className="row equal">
            <button className="soft" onClick={close}>取消</button>
            <button className="btn gold" disabled={online.busy} onClick={leave}>确认放弃</button>
          </div>
        </div>
      </Modal>
    ),
  }
  return (
    <>
      {view === 'home' && popup !== 'practice' && (
        <main className="home">
          <picture className="cover">
            <source
              media="(min-aspect-ratio: 1/1) and (max-aspect-ratio: 1509/1000)"
              srcSet="/rich/art/tablet.webp"
            />
            <source
              media="(min-aspect-ratio: 2/3) and (max-aspect-ratio: 999/1000)"
              srcSet="/rich/art/portrait.webp"
            />
            <source media="(max-aspect-ratio: 999/1000)" srcSet="/rich/art/tall.webp" />
            <img src="/rich/art/cover.webp" fetchPriority="high" alt="" />
          </picture>
          <div className="sparkles" aria-hidden>
            {Array.from({ length: 14 }, (_, i) => (
              <i
                key={i}
                style={{
                  left: ((i * 71 + 43) % 99) + '%',
                  top: ((i * 39 + 22) % 92) + '%',
                  animationDelay: -i * 0.49 + 's',
                }}
              />
            ))}
          </div>
          <header className="top">
            <button className="bubble" aria-label="返回游戏大厅" onClick={returnToLobby}><ArrowLeft /></button>
            <button className="profileBtn" onClick={() => show('account')}>
              <Avatar hero={hero} />
              <span>{user.name}</span>
              <ChevronRight />
            </button>
            <button
              className="bubble"
              aria-label={mute ? '恢复声音' : '静音'}
              onClick={() => {
                prefs.muted = +!mute
                volume()
                setMute(!mute)
              }}
            >
              {mute ? <VolumeX /> : <Volume2 />}
            </button>
            <button className="bubble" aria-label="设置" onClick={() => show('options')}>
              <Gear />
            </button>
          </header>
          <div className="menu">
            <h1>
              <img alt="萌岛大亨" src="/rich/art/logo.webp" width="1250" height="510" fetchPriority="high" />
            </h1>
            <nav>
              <button
                className="menuBtn gold"
                onClick={single}
                aria-label="单人游戏"
                aria-describedby={resume ? 'solo-progress' : undefined}
              >
                <Art i={10} />
                <span>
                  单人游戏
                  {resume && <small id="solo-progress">继续第 {resume.round} 回合</small>}
                </span>
                <ChevronsRight />
              </button>
              <button className="menuBtn blue" aria-label="联机游戏" onClick={() => go('online')}>
                <Art i={11} />
                <span>
                  联机游戏
                  {online.rooms.some((r) => r.playing) && <small>返回未完对局</small>}
                </span>
                <ChevronsRight />
              </button>
              <button className="help" onClick={() => show('guide')}>
                <BookOpen />
                玩法指南
              </button>
            </nav>
          </div>
        </main>
      )}
      {view === 'online' && !room && (
        <Lobby
          online={online}
          hero={hero}
          back={() => go('home')}
          create={() => {
            online.setError('')
            show('create')
          }}
        />
      )}
      {view === 'online' && room && !game && <Waiting online={online} leave={() => show('leave')} />}
      {view === 'online' && room?.paused && game && (
        <main className="lobby">
          <div className="panel lobbyPanel">
            <header className="panelTitle"><h1>对局已暂停</h1></header>
            {online.status && <span role="alert">{online.status}</span>}
            <div className="waiting pad">
              <section className="stack">
                <div className="roomMap">
                  <Preview map={game.map} />
                  <div>
                    <h3>{maps[game.map].name}</h3>
                    <p>#{room.id} · 第 {game.round} / {game.limit} 回合</p>
                  </div>
                </div>
                <p>{room.members.every((m) => m.online)
                  ? '大家都已到席，可以继续游戏了。'
                  : '可以等好友回来。现在继续，离线玩家将由电脑暂时代管。'}</p>
                <button
                  className="btn blue"
                  disabled={online.busy || !!online.status}
                  onClick={() => online.send({ op: 'resume' })}
                >
                  继续游戏
                </button>
                {saveAndLeave}
                {abandon}
              </section>
              <Chat online={online} />
            </div>
          </div>
        </main>
      )}
      {game && !room?.paused && (
        <Suspense
          fallback={
            <div className="loading">
              <Art i={0} />
              正在登岛…
            </div>
          }
        >
          <Match
            key={view + game.map}
            game={game}
            fast={fast}
            finishSolo={finishSolo}
            online={view === 'online' ? online : undefined}
            me={view === 'single' ? 0 : user.id}
            speed={view === 'single' ? speed : 1}
            nextSpeed={() => {
              const n = speed === 1 ? 2 : speed === 2 ? 3 : 1
              setSpeed(n)
              localStorage.setItem(saveKey('speed'), String(n))
            }}
            exit={() => (game.phase === 'over' ? leave() : show('leave'))}
            open={show}
            restart={() => {
              if (view === 'online') online.send({ op: 'reset' })
              else {
                go('home')
                show('setup')
              }
            }}
            action={(a) =>
              view === 'single' ? solo(a) : online.send({ op: 'play', seq: game.seq, action: a })
            }
          />
        </Suspense>
      )}
      {popups[popup]}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
