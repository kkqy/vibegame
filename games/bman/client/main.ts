import { saveKey, player, returnToLobby } from '#platform/session'
import './style.css'
import './panels.css'
import './battle.css'
import { home, sky, controls, escape } from './menu.ts'
import { type Game } from '../shared/world.ts'
import { type Profile, type Ranking, type Response, type Request, type Listing, type Room } from '../shared/protocol.ts'
import { prefs, volume, sfx, score } from './sound.ts'
import { account, adventure, button, guide, settings, modeOrder, ranking, panel } from './panels.ts'
import { lobby, roomList, roomModes, createRoom, joinRoom, waiting, chat, modeInfo } from './rooms.ts'
import { match, menu } from './battle.ts'
import { network } from './network.ts'
import { bindInput } from './input.ts'

type Screen = 'home' | 'lobby' | 'room' | 'battle'
const main = document.querySelector<HTMLElement>('#main')!
const veil = document.querySelector<HTMLElement>('#veil')!
const dialog = document.querySelector<HTMLElement>('#dialog')!
const toast = document.querySelector<HTMLElement>('#toast')!
let screen: Screen = 'home', modal = ''
const profile: Profile = { id: player.id, name: player.name, stats: player.profile as Profile['stats'] }
let cat = Number(localStorage.getItem(saveKey('cat')) || 0)
let room: Room | null = null, list: Listing[] = []
let filter = 0, creation = 0, chapter = 0, rankIndex = 0
let battle: ReturnType<typeof match> | undefined
let online = false, replaced = false, timer = 0
let invitation = new URLSearchParams(location.search).get('room') ?? ''
let soloMode: 'story' | 'endless' = 'story'
let restoreFocus = ''

function say(message: string) {
  toast.textContent = message
  clearTimeout(timer)
  timer = window.setTimeout(() => toast.textContent = '', 2700)
}
function error(message: string) {
  const box = dialog.querySelector('.error')
  if (box && modal) box.textContent = message
  else say(message)
}
function open(name: string, size: number, html: string) {
  const previous = document.querySelector<HTMLElement>('button:focus-visible')?.dataset.do
  if (!modal) restoreFocus = previous || ''
  modal = name
  veil.hidden = false
  main.inert = true
  dialog.style.setProperty('--size', size + 'rem')
  dialog.innerHTML = html
  dialog.setAttribute('aria-label', dialog.querySelector('h2')?.textContent || '')
  const same = previous && dialog.querySelector<HTMLElement>('[data-do="' + previous + '"]:enabled')
  if (same) same.focus()
  else dialog.focus({ preventScroll: true })
}
function hide() {
  modal = ''
  dialog.innerHTML = ''
  main.inert = false
  veil.hidden = true
  if (restoreFocus) main.querySelector<HTMLElement>('[data-do="' + restoreFocus + '"]')?.focus()
  restoreFocus = ''
}
function updateControls() {
  const group = main.querySelector('.topbar .group:last-child')
  if (group) group.outerHTML = controls()
}
function showList() {
  const target = document.getElementById('list')
  if (target) target.innerHTML = roomList(list, filter, !online)
}
function navigate(target: Exclude<Screen, 'battle'>) {
  if (battle) {
    battle.stop()
    battle = undefined
    document.body.classList.remove('in-arena')
    score()
  }
  hide()
  screen = target
  if (target === 'home') main.innerHTML = home(profile, cat)
  if (target === 'lobby') {
    main.innerHTML = lobby(filter)
    showList()
  }
  if (target === 'room' && room) main.innerHTML = waiting(room, profile.id)
}
function send(r: Request) {
  if (!net.send(r) && r.op !== 'input') say('正在连接大厅，请稍等')
}
function received(msg: Response) {
  switch (msg.type) {
    case 'list':
      list = msg.rooms
      if (room) {
        const dest = room.solo ? 'home' : 'lobby'
        room = null
        navigate(dest)
        say('原来的对局已经结束')
      }
      showList()
      if (invitation && !battle && !room) {
        const code = invitation
        invitation = ''
        history.replaceState(null, '', location.pathname)
        navigate('lobby')
        if (/^\d{6}$/.test(code)) open('join', 31, joinRoom(list.find(r => r.code === code), code))
      }
      break
    case 'room':
      if (!msg.room) {
        if (room) navigate(room.solo ? 'home' : 'lobby')
        room = null
        return
      }
      room = msg.room
      if (!room.solo && !room.playing) {
        if (screen === 'room') main.innerHTML = waiting(room, profile.id)
        else navigate('room')
      }
      if (room.solo && battle && battle.paused !== room.paused) {
        battle.pause(room.paused, false)
        if (room.paused) pauseMenu()
        else hide()
      }
      break
    case 'stats':
      profile.stats = msg.stats
      break
    case 'game':
      if (!room?.playing) return
      if (!battle) {
        if (msg.state.solo) {
          soloMode = msg.state.mode === 'story' ? 'story' : 'endless'
          chapter = msg.state.chapter
        }
        start(msg.state)
      } else battle.snapshot(msg.state)
      break
    case 'error': error(msg.message); break
    case 'info': say(msg.message); break
  }
}
const net = network(received, (connected, kicked) => {
  online = connected
  replaced = kicked
  if (kicked) {
    if (battle || room) {
      room = null
      navigate('home')
    }
    say('账号已在其他页面打开')
  } else if (!connected && (room || battle)) say('网络断开，正在重连…')
  showList()
})

function change(g: Game) {
  if (g.phase === 'play') return
  if (g.phase === 'draft' || g.phase === 'over' || g.phase === 'round' || (g.phase === 'count' && modal === 'quit')) {
    reset()
    hide()
  }
}

function start(g: Game) {
  hide()
  battle?.stop()
  screen = 'battle'
  document.body.classList.add('in-arena')
  battle = match(main, g, profile.id, send, change, () => room?.host === profile.id)
  if (room?.paused) {
    battle.pause(true, false)
    pauseMenu()
  }
}
function launchSolo() {
  const floor = soloMode === 'story' ? 1 + chapter * 3 : 1
  if (replaced) {
    net.connect()
    return say('正在接回账号，请稍后开始')
  }
  send({ op: 'solo', mode: soloMode, floor, cat })
}
function pauseMenu() {
  if (!battle || !['play','count'].includes(battle.state.phase)) return
  reset()
  battle.pause(true)
  open('pause', 32, menu(battle.state, battle.me))
}
function back() {
  if (modal) {
    if (modal === 'pause') {
      battle?.pause(false)
      hide()
    } else if (battle && battle.state.phase !== 'draft') pauseMenu()
    else hide()
  } else if (battle?.state.phase === 'draft') dialogQuit()
  else if (battle) pauseMenu()
  else if (screen === 'lobby') navigate('home')
  else if (screen === 'room') leave()
}
function leave() {
  if (room) send({ op: 'leave' })
  const dest = room && !room.solo ? 'lobby' : 'home'
  room = null
  navigate(dest)
}
function dialogQuit() {
  open('quit', 31, panel('离开对局', 'bomb', `<p>${battle?.state.solo ? '离开后本次冒险结束，已解锁的章节会保留。' : '退出后将离开房间，本局无法再次加入。'}</p><div class="actions">${button('close','返回')}${button('leave','确认离开','danger')}</div>`))
}
function selectAdventure() {
  open('adventure', 51, adventure(profile, cat, soloMode === 'story', chapter))
}
async function rank(index: number) {
  rankIndex = index
  open('rank', 40, ranking(index, undefined))
  try {
    const response = await fetch('/api/bman/ranking?mode=' + modeOrder[index])
    if (!response.ok) throw new Error()
    const rows: Ranking[] = await response.json()
    if (modal === 'rank' && rankIndex === index) open('rank', 40, ranking(index, rows))
  } catch {
    if (modal === 'rank') open('rank', 40, panel('排行榜', 'cup', '<p>暂时无法读取成绩，请检查网络。</p>'))
  }
}
async function invite() {
  if (!room) return
  const url = location.origin + '/bman/?room=' + room.code
  try {
    await navigator.clipboard.writeText(url)
    say('已复制邀请链接')
  } catch {
    open('share', 30, panel('邀请伙伴', 'group', '<p>将链接发给伙伴，或告诉他们房号 ' + room.code + '</p><input class="spaced" value="' + escape(url) + '" readonly>'))
    dialog.querySelector('input')?.select()
  }
}
function preferCat(index: number) {
  cat = index
  localStorage.setItem(saveKey('cat'), String(cat))
}
const playing = () => !!battle && !modal && ['play','count'].includes(battle.state.phase)
const reset = bindInput({
  command: (dir, action) => battle?.command(dir, action),
  playing, back,
  draft: () => !modal && battle?.state.phase === 'draft',
  choose: i => battle?.pick(i),
  hidden: () => { if (playing() && battle?.state.solo) pauseMenu() },
})

document.addEventListener('fullscreenchange', updateControls)
document.addEventListener('input', e => {
  const slider = e.target
  if (!(slider instanceof HTMLInputElement) || slider.type !== 'range') return
  const name = slider.name as 'music' | 'effects'
  prefs[name] = slider.valueAsNumber
  slider.nextElementSibling!.textContent = slider.value
  volume()
})
document.addEventListener('change', e => {
  if (e.target instanceof HTMLInputElement && e.target.name === 'effects') sfx('pickup')
})
document.addEventListener('submit', async e => {
  e.preventDefault()
  const form = e.target as HTMLFormElement
  const data = new FormData(form)
  const password = String(data.get('password') || '')
  if (form.id === 'create') {
    send({ op: 'create', title: String(data.get('title')), password, cat, mode: roomModes[creation] })
  } else if (form.id === 'join') {
    send({ op: 'join', code: String(data.get('code')).trim(), password, cat })
  }
})
document.addEventListener('click', async e => {
  if (e.target === veil) return back()
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-do]')
  if (!el) return
  const [action, value] = el.dataset.do!.split(':')
  const i = Number(value)
  if (action !== 'sound') sfx('tap')
  switch (action) {
    case 'home': case 'leave': leave(); break
    case 'close': case 'resume': back(); break
    case 'portal': returnToLobby(); break
    case 'account': open('account', 32, account(profile, cat)); break
    case 'story': case 'endless':
      soloMode = action
      chapter = action === 'story' ? Math.min(3, Math.floor(profile.stats.cleared / 3)) : 0
      selectAdventure()
      break
    case 'chapter': chapter = i; selectAdventure(); break
    case 'cat':
      preferCat(i)
      if (room) send({ op: 'cat', index: i })
      else {
        selectAdventure()
        main.innerHTML = home(profile, cat)
      }
      break
    case 'startSolo': launchSolo(); break
    case 'ride': battle?.command(-1, 'ride'); break
    case 'sound':
      prefs.mute = !prefs.mute
      volume()
      sfx('tap')
      updateControls()
      break
    case 'full':
      try {
        if (document.fullscreenElement) await document.exitFullscreen()
        else await document.documentElement.requestFullscreen()
      } catch { say('当前浏览器不支持全屏') }
      break
    case 'settings': open('settings', 30, settings()); break
    case 'toggle': {
      const key = value as 'mute' | 'preview' | 'shake'
      prefs[key] = !prefs[key]
      volume()
      updateControls()
      open('settings', 30, settings())
      break
    }
    case 'guide': case 'guideTab': open('guide', 44, guide(i || 0)); break
    case 'rank': case 'rankTab': await rank(i || 0); break
    case 'lobby':
      if (replaced) void net.connect()
      filter = 0
      navigate('lobby')
      break
    case 'filter': filter = i; navigate('lobby'); break
    case 'refresh':
      if (!online) void net.connect()
      else { send({op:'list'}); say('已刷新房间列表') }
      break
    case 'create': creation = 0; open('create', 35, createRoom(profile.name, creation)); break
    case 'createMode': creation = i; modeInfo(i); break
    case 'roomMode': send({ op: 'mode', mode: roomModes[i] }); break
    case 'bot': send({ op: 'bot', index: i }); break
    case 'code': open('join', 31, joinRoom()); break
    case 'join': {
      const selected = list.find(v => v.code === value)
      if (selected?.locked) open('join', 31, joinRoom(selected))
      else send({ op:'join', code: value, password:'', cat })
      break
    }
    case 'ready': case 'start': case 'back': send({ op: action }); break
    case 'invite': await invite(); break
    case 'say': open('say', 27, chat()); break
    case 'message': send({op:'say', index:i}); hide(); break
    case 'choose': battle?.pick(i); break
    case 'pause': pauseMenu(); break
    case 'again': chapter = i; leave(); launchSolo(); break
    case 'quit': dialogQuit(); break
  }
})
navigate('home')
sky()
void net.connect()
