import { saveKey, player, returnToLobby } from '../../session.ts'
import { lazy, Suspense, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, BookOpen, ChevronRight, ChevronsRight, Settings as Gear, Volume2, VolumeX, Play } from 'lucide-react'
import {
  act,
  autoAction,
  bots,
  createGame,
  moveDuration,
  type Game,
  type Action,
} from '../shared/game.ts'
import { maps, type User, type Settings } from '../shared/world.ts'
import { recordMedals } from './album.ts'
import { sound, soundtrack, volume, prefs } from './audio.ts'
import { Art, Avatar, Modal, Guide, Options, Setup, levels } from './ui.tsx'
import { Account, Lobby, Waiting, useOnline } from './multiplayer.tsx'
import './style.css'
const Match = lazy(() => import('./Match.tsx'))
const Practice = lazy(() => import('./Practice.tsx'))
type View = 'home' | 'single' | 'online'
type Popup =
  'account' | 'guide' | 'practice' | 'options' | 'setup' | 'resume' | 'create' | 'leave' | ''
const soloKey = saveKey('isle-solo')
const query = new URLSearchParams(location.search)
const invitation = query.get('room')
const shortcut = query.get('mode')
const settings = (online = false): Settings => ({
  map: 0,
  rounds: 24,
  bots: online ? 0 : 2,
  ...(!online && JSON.parse(localStorage.getItem(saveKey('isle-solo-settings')) || '{}')),
  hero: Number(localStorage.getItem(saveKey('isle-hero')) || 0),
})
function App() {
  const [view, go] = useState<View>('home')
  const [popup, show] = useState<Popup>('')
  const [user, setUser] = useState<User>({ id: player.id, name: player.name, ...player.rich })
  const [saved, save] = useState<Game | null>(() => JSON.parse(localStorage.getItem(soloKey) || 'null'))
  const [fast, setFast] = useState(localStorage.getItem(saveKey('isle-graphics')) === 'fast')
  const [mute, setMute] = useState(!!prefs.muted)
  const [speed, setSpeed] = useState(Number(localStorage.getItem(saveKey('isle-speed')) || 1))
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
    if (g.phase === 'over') {
      recordMedals(g)
      localStorage.removeItem(soloKey)
    } else localStorage.setItem(soloKey, JSON.stringify(g))
    save(g)
  }
  function solo(a: Action) {
    const g = structuredClone(saved!)
    if (act(g, a)) saveSolo(g)
  }
  function finishSolo() {
    const g = structuredClone(saved!)
    while (g.phase !== 'over') act(g, autoAction(g))
    saveSolo(g)
  }
  function start(s: Settings, name: string, password: string) {
    localStorage.setItem(saveKey('isle-hero'), String(s.hero))
    if (popup === 'create') {
      online.send({ op: 'create', settings: s, name, password }, close)
      return
    }
    const seat = { id: 0, name: user.name, hero: s.hero }
    localStorage.setItem(saveKey('isle-solo-settings'), JSON.stringify(s))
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
    const timer = setTimeout(() => solo(autoAction(saved)), delay / speed)
    return () => clearTimeout(timer)
  }, [saved, view, popup, speed])
  function single() {
    show(saved && saved.phase !== 'over' ? 'resume' : 'setup')
  }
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
          localStorage.setItem(saveKey('isle-graphics'), fast ? 'fast' : 'fine')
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
    resume: saved && (
      <Modal title="继续上次的冒险" onClose={close}>
        <div className="stack pad">
          <h3>
            {maps[saved.map].name} · {levels[saved.difficulty ?? 1]} · 第 {saved.round} / {saved.limit} 回合
          </h3>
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
    leave: (
      <Modal title={view === 'single' ? '返回首页？' : '离开房间？'} onClose={close}>
        <div className="stack pad">
          <p>
            {view === 'single'
              ? '对局已自动保存在这台设备上。'
              : game
                ? '离开后将由电脑接管本局。'
                : '离开后需要重新加入房间。'}
          </p>
          <div className="row equal">
            <button className="soft" onClick={close}>
              取消
            </button>
            <button className="btn gold" onClick={leave}>
              确认离开
            </button>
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
              <button className="menuBtn gold" onClick={single}>
                <Art i={10} />
                <span>单人游戏</span>
                <ChevronsRight />
              </button>
              <button className="menuBtn blue" onClick={() => go('online')}>
                <Art i={11} />
                <span>联机游戏</span>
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
      {game && (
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
              localStorage.setItem(saveKey('isle-speed'), String(n))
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
