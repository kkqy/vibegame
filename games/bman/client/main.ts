import { saveKey, player, returnToLobby } from '#platform/session'
import './style.css'
import './panels.css'
import './battle.css'
import './tutorial.css'
import { home, sky, controls, escape } from './menu.ts'
import { type Game } from '../shared/world.ts'
import { type Profile, type Ranking, type Response, type Request, type Listing, type Match, type Room, type Lesson } from '../shared/protocol.ts'
import { prefs, volume, sfx, score } from './sound.ts'
import { account, adventure, button, guide, settings, modeOrder, ranking, results, panel } from './panels.ts'
import { lobby, savedMatches, regroup, roomList, roomModes, openingPicker, createRoom, joinRoom, updateJoin, waiting, chat, modeInfo } from './rooms.ts'
import { match, menu, updateMenu } from './battle.ts'
import { lessonInfo } from './tutorial.ts'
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
let matches: Match[] | undefined
const hasMatches = () => player.matches.length > 0
let room: Room | null = null, list: Listing[] = []
let filter = 0, creation = 0, chapter = 0, rankIndex = 0
let battle: ReturnType<typeof match> | undefined
let entering = false, regrouping = false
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
  const previous = document.querySelector<HTMLElement>('button:focus-visible, .gamepad button:focus')?.dataset.do
  const scroll = modal === name && dialog.querySelector('.content')?.scrollTop
  if (!modal) restoreFocus = previous || ''
  modal = name
  veil.hidden = false
  main.inert = true
  dialog.style.setProperty('--size', size + 'rem')
  dialog.innerHTML = html
  if (scroll) dialog.querySelector('.content')!.scrollTop = scroll
  dialog.setAttribute('aria-label', dialog.querySelector('h2')?.textContent || '')
  const same = previous && dialog.querySelector<HTMLElement>('[data-do="' + previous + '"]:enabled')
  if (same) same.focus()
  else if (previous && name === 'guide') dialog.querySelector<HTMLElement>('.tabs .active')!.focus()
  else dialog.focus({ preventScroll: true })
}
function hide() {
  modal = ''
  dialog.innerHTML = ''
  main.inert = entering
  veil.hidden = true
  if (restoreFocus) main.querySelector<HTMLElement>('[data-do="' + restoreFocus + '"]')?.focus()
  restoreFocus = ''
}
function updateControls() {
  const group = main.querySelector('.topbar .group:last-child')
  if (!group) return
  const selected = group.querySelector<HTMLButtonElement>('button:focus')?.dataset.do
  group.outerHTML = controls()
  if (selected) main.querySelector<HTMLElement>(`[data-do="${selected}"]`)?.focus()
}
function showList() {
  const target = document.getElementById('list')
  if (target) {
    const selected = target.querySelector<HTMLButtonElement>('button:focus')?.dataset.do
    roomList(target, list, filter, !online)
    if (selected) target.querySelector<HTMLButtonElement>(`[data-do="${selected}"]:enabled`)?.focus({ preventScroll: true })
  }
  if (modal === 'join') updateJoin(list, online)
}
function askToJoin(code = '') {
  open('join', 31, joinRoom(code))
  updateJoin(list, online)
}
function navigate(target: Exclude<Screen, 'battle'>) {
  if (battle) {
    battle.stop()
    battle = undefined
    // 重练会先收到旧房间的离开回执。新按住的方向留给下一局。
    if (!entering) reset()
    document.body.classList.remove('in-arena')
    score()
  }
  hide()
  screen = target
  if (target === 'home') main.innerHTML = home(profile, cat, hasMatches())
  if (target === 'lobby') {
    main.innerHTML = lobby(filter)
    showList()
  }
  if (target === 'room' && room) waiting(main, room, profile.id)
}
function send(r: Request) {
  const sent = net.send(r)
  if (!sent && r.op !== 'input') say('正在连接大厅，请稍等')
  return sent
}
function enter(r: Request) {
  if (!send(r)) return
  entering = true
  main.inert = veil.inert = true
  say('正在进入对局…')
}
function finishEntry(success: boolean) {
  if (!entering) return
  entering = false
  veil.inert = false
  main.inert = !!modal
  toast.textContent = ''
  if (success) resumeDirection()
  else reset()
}
function saving(active: boolean) {
  const save = dialog.querySelector<HTMLButtonElement>('[data-do=save]')
  if (!save || save.disabled === active) return
  save.textContent = active ? '正在保存…' : '保存并离开'
  for (const button of dialog.querySelectorAll('button')) button.disabled = active
}
function received(msg: Response) {
  switch (msg.type) {
    case 'matches': {
      const hadMatches = hasMatches()
      // 页面自带数据库按更新时间排列的房号。本页刚保存的局也排在前面。
      const order = new Map(player.matches.map((code, i) => [code, i]))
      matches = msg.matches.sort((a, b) => (order.get(a.code) ?? -1) - (order.get(b.code) ?? -1))
      player.matches = matches.map(m => m.code)
      if (screen === 'home' && hadMatches !== hasMatches()) main.innerHTML = home(profile, cat, hasMatches())
      if (modal === 'matches') open('matches', 38, savedMatches(matches))
      break
    }
    case 'saved':
      if (room) player.matches = [room.code, ...player.matches.filter(code => code !== room?.code)]
      matches = undefined
      room = null
      navigate('home')
      say('进度已保存')
      break
    case 'list':
      list = msg.rooms
      if (room) {
        if (matches?.some(m => m.code === room?.code)) {
          send({ op: 'rejoin', code: room.code })
          return
        }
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
        if (/^\d{6}$/.test(code)) askToJoin(code)
      }
      break
    case 'room': {
      if (!msg.room) {
        if (room) navigate(room.solo ? 'home' : 'lobby')
        room = null
        return
      }
      const previous = room
      room = msg.room
      if (!room.solo && !room.playing) {
        if (screen === 'room') {
          // 队友加入、换猫和准备都会刷新座位，保留玩家正在查看和操作的位置。
          const top = main.querySelector('.content')!.scrollTop
          const action = main.querySelector<HTMLElement>('button:focus-visible, .gamepad button:focus')?.dataset.do
          waiting(main, room, profile.id)
          main.querySelector('.content')!.scrollTop = top
          if (action) main.querySelector<HTMLElement>(`[data-do="${action}"]:enabled`)?.focus({ preventScroll: true })
          if (modal === 'chapters' && previous?.maxChapter !== room.maxChapter) {
            open('chapters', 40, openingPicker(room))
          }
        } else navigate('room')
      }
      syncPause()
      break
    }
    case 'stats': {
      const before = profile.stats
      profile.stats = msg.stats
      // 已保存离开的合作局仍可能在后台过关。更新正在看的进度，保留玩家选中的章节。
      if (modal === 'adventure' && (soloMode === 'story' ? before.cleared !== msg.stats.cleared : before.endless !== msg.stats.endless)) {
        selectAdventure()
      } else if (modal === 'account') void showAccount()
      break
    }
    case 'signal':
      battle?.showSignal(msg.cat, msg.cell, msg.until)
      break
    case 'game':
      if (!room?.playing) return
      if (!battle || battle.disconnected) toast.textContent = ''
      if (!battle) {
        if (msg.state.solo && !msg.state.tutorial) {
          soloMode = msg.state.mode === 'story' ? 'story' : 'endless'
          chapter = msg.state.chapter
        }
        start(msg.state)
      } else {
        const reconnecting = battle.disconnected
        const wasAlive = battle.me.hp > 0
        battle.snapshot(msg.state)
        if (modal === 'pause' && !battle.state.tutorial) updateMenu(dialog, battle.state, battle.me, room)
        if (wasAlive && !battle.me.hp) reset()
        else if (regrouping && battle.me.hp) {
          regrouping = false
          resumeDirection()
        } else if (reconnecting && wasAlive) resumeDirection()
      }
      break
    case 'error':
      if (regrouping) reset()
      finishEntry(false)
      saving(false)
      error(msg.message)
      break
    case 'info': say(msg.message); break
  }
}
const net = network(received, (connected, kicked) => {
  online = connected
  replaced = kicked
  if (!connected) {
    if (regrouping) reset()
    finishEntry(false)
    saving(false)
    battle?.disconnect()
  }
  if (kicked) {
    if (battle || room) {
      room = null
      navigate('home')
    }
    say('账号已在其他页面打开')
  } else if (!connected && (room || battle)) say('网络断开，正在重连…')
  showList()
}, () => !!battle && battle.state.phase !== 'over')

function change(g: Game) {
  if (g.phase === 'play' || room?.paused) return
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
  battle = match(main, g, profile.id, send, change, () => room!)
  syncPause()
  finishEntry(true)
}
function syncPause() {
  if (!room || !battle) return
  if (room.paused && regrouping) reset()
  const wasPaused = battle.paused
  battle.pause(room.paused, false)
  const changed = battle.paused !== wasPaused
  if (room.paused && !room.solo) open('regroup', 33, regroup(room))
  else if (changed && room.paused) pauseMenu()
  else if (changed) hide()
}
function launchSolo(lesson?: Lesson, selected = cat) {
  const floor = soloMode === 'story' ? 1 + chapter * 3 : 1
  if (replaced) {
    net.connect()
    return say('正在接回账号，请稍后开始')
  }
  if (lesson) enter({ op: lesson, cat: selected })
  else enter({ op: 'solo', mode: soloMode, floor, cat: selected })
}
function pauseMenu() {
  if (!battle || !['play','count'].includes(battle.state.phase)) return
  reset()
  battle.pause(true)
  if (battle.state.tutorial) {
    const lesson = lessonInfo(battle.state.tutorial)
    open('pause', 32, panel('练习暂停', 'pause', `
      <p>${lesson.tip}</p>
      <div class="actions">${button('resume', '继续练习', 'gold')}${button(lesson.op, '重新练习')}</div>
      <div class="actions">${button('settings', '设置', '', 'gear')}${button('home', '主菜单')}</div>`, 'resume'))
    return
  }
  open('pause', 32, menu(battle.state))
  updateMenu(dialog, battle.state, battle.me, room!)
}
function back() {
  if (entering || dialog.querySelector('[data-do=save]:disabled')) return
  if (room?.paused && !room.solo) {
    open('regroup', 33, regroup(room))
    return
  }
  if (modal) {
    if (modal === 'pause') {
      battle?.pause(false)
      hide()
    } else if (battle && battle.state.phase !== 'draft') pauseMenu()
    else hide()
  } else if (battle?.state.tutorial && battle.state.phase === 'over') leave()
  else if (battle?.state.phase === 'draft') dialogQuit()
  else if (battle) pauseMenu()
  else if (screen === 'lobby') navigate('home')
  else if (screen === 'room') leave()
}
function leave() {
  if (room) send({ op: 'leave' })
  else navigate('home')
}
function dialogQuit() {
  open('quit', 31, panel('离开对局', 'bomb', `
    <p>保存后可从主菜单继续游戏。</p>
    <p>${battle?.state.solo ? '放弃后本次冒险将结束，已解锁的章节会保留。' : '放弃后你的席位会被移除，无法再回到这一局。'}</p>
    <div class="actions">${button('save','保存并离开','blue')}${button('leave','确认放弃','danger')}</div>`))
}
function selectAdventure() {
  open('adventure', 51, adventure(profile, cat, soloMode === 'story', chapter))
}
async function showAccount() {
  open('account', 36, account(profile, cat))
  const records = dialog.querySelector<HTMLElement>('.records')!
  try {
    const response = await fetch('/api/bman/history')
    if (!response.ok) throw new Error()
    records.innerHTML = results(await response.json(), profile.id)
  } catch {
    records.textContent = '暂时无法读取战绩，请稍后再试。'
  }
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
// 切换网络时仍跟踪手指和方向键，战斗收到新快照前不发送指令。
const playing = () => !!battle && battle.me.hp > 0 && !modal && ['play','count'].includes(battle.state.phase)
const { reset: release, resumeDirection } = bindInput({
  command: (dir, action) => { if (!entering && !regrouping) battle?.command(dir, action) },
  signal: () => { if (!modal) battle?.signal() },
  playing: () => entering || regrouping || playing(), back,
  draft: () => !modal && battle?.state.phase === 'draft',
  choose: i => battle?.pick(i),
  hidden: () => { if (playing() && battle?.state.solo) pauseMenu() },
})
function reset() {
  regrouping = false
  release()
}

document.addEventListener('fullscreenchange', updateControls)
// 房号框只容得下六位数字，在浏览器截断前取出邀请中的房号。
document.addEventListener('paste', e => {
  const input = e.target
  if (!(input instanceof HTMLInputElement) || input.form?.id !== 'join' || input.name !== 'code') return
  const link = e.clipboardData?.getData('text/plain').trim()
  const prefix = location.origin + '/bman/?room='
  if (!link?.startsWith(prefix)) return
  const code = link.slice(prefix.length)
  if (!/^\d{6}$/.test(code)) return
  e.preventDefault()
  input.value = code
  input.dispatchEvent(new Event('input', { bubbles: true }))
})
document.addEventListener('input', e => {
  const input = e.target
  if (!(input instanceof HTMLInputElement)) return
  if (input.form?.id === 'join') {
    input.form.querySelector('.error')!.textContent = ''
    if (input.name === 'code') {
      input.form.querySelector<HTMLInputElement>('[name=password]')!.value = ''
      updateJoin(list, online)
    }
  }
  if (input.type !== 'range') return
  const name = input.name as 'music' | 'effects'
  prefs[name] = input.valueAsNumber
  input.nextElementSibling!.textContent = input.value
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
  if (entering) return
  if (e.target === veil) return back()
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-do]')
  if (!el) return
  const [action, value] = el.dataset.do!.split(':')
  const i = Number(value)
  if (action !== 'sound') sfx('tap')
  if (action === 'filter' || action === 'createMode') {
    for (const tab of el.parentElement!.children) {
      tab.classList.toggle('active', tab === el)
      tab.setAttribute('aria-pressed', String(tab === el))
    }
  }
  switch (action) {
    case 'matches':
      toast.textContent = ''
      if (replaced) void net.connect()
      else if (online && matches?.some(m => !m.solo)) send({ op: 'matches' })
      open('matches', 38, savedMatches(replaced ? undefined : matches))
      break
    case 'rejoin': enter({ op: 'rejoin', code: value }); break
    case 'save':
      if (send({ op: 'save' })) saving(true)
      break
    case 'continue': send({ op: action }); break
    // 归队消息在路上时先记住方向，等服务端确认落点再起步，不补发放弹等动作。
    case 'regroup': regrouping = send({ op: action }); break
    case 'speed': send({ op: 'speed', index: battle?.state.speed ? 1 : 4 }); break
    case 'home': case 'leave': leave(); break
    case 'close': case 'resume': back(); break
    case 'portal': returnToLobby(); break
    case 'account': await showAccount(); break
    case 'story': case 'endless':
      soloMode = action
      chapter = action === 'story' ? Math.min(3, Math.floor(profile.stats.cleared / 3)) : 0
      selectAdventure()
      break
    case 'chapter': chapter = i; selectAdventure(); break
    case 'cat':
      if (el.getAttribute('aria-pressed') === 'true') break
      preferCat(i)
      if (room) send({ op: 'cat', index: i })
      else {
        selectAdventure()
        main.innerHTML = home(profile, cat, hasMatches())
      }
      break
    case 'startSolo': launchSolo(); break
    case 'tutorial': case 'driving': case 'dodge': case 'lights':
      if (battle?.state.tutorial) leave()
      launchSolo(action)
      break
    case 'firstStage':
      leave()
      soloMode = 'story'
      chapter = 0
      launchSolo()
      break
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
    case 'guide': case 'guideTab': open('guide', 44, guide(i || 0, screen === 'home')); break
    case 'rank': case 'rankTab': await rank(i || 0); break
    case 'lobby':
      if (replaced) void net.connect()
      filter = 0
      navigate('lobby')
      break
    case 'filter': filter = i; showList(); break
    case 'refresh':
      if (!online) void net.connect()
      else { send({op:'list'}); say('已刷新房间列表') }
      break
    case 'create':
      creation = filter ? roomModes.indexOf(modeOrder[filter - 1]) : 0
      open('create', 35, createRoom(profile.name, creation))
      break
    case 'createMode': creation = i; modeInfo(i); break
    case 'arenas': case 'chapters':
      open(action, 40, openingPicker(room!))
      dialog.querySelector<HTMLButtonElement>('[aria-pressed=true]')!.focus({ preventScroll: true })
      break
    case 'arena': case 'startChapter':
      if (send({ op: action, index: i })) hide()
      break
    case 'roomMode': send({ op: 'mode', mode: roomModes[i] }); break
    case 'bot': send({ op: 'bot', index: i }); break
    case 'botLevel': send({ op: 'botLevel', index: i - 1 }); break
    case 'code': askToJoin(); break
    case 'join': {
      const selected = list.find(v => v.code === value)
      if (selected?.locked) askToJoin(value)
      else send({ op:'join', code: value, password:'', cat })
      break
    }
    case 'start': enter({ op: 'start' }); break
    case 'ready': case 'back': send({ op: action }); break
    case 'invite': await invite(); break
    case 'say': open('say', 27, chat()); break
    case 'message': send({op:'say', index:i}); hide(); break
    case 'choose': battle?.pick(i); break
    case 'pause': pauseMenu(); break
    case 'again': {
      // 跨设备续玩时沿用这一局的猫，不覆盖本机新开局的偏好。
      const previous = battle?.me.cat
      chapter = i
      leave()
      launchSolo(undefined, previous)
      break
    }
    case 'quit': dialogQuit(); break
  }
})
navigate('home')
sky()
void net.connect()
