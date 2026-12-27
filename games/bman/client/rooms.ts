import { cats, modes, regions, vehicles, type Mode } from '../shared/content.ts'
import { TICK } from '../shared/world.ts'
import { messages, type Listing, type Match, type Room } from '../shared/protocol.ts'
import { icon } from './art.ts'
import { clock, escape, tile } from './menu.ts'
import { button, catPicker, modeOrder, panel, tabs } from './panels.ts'

const levels = ['入门', '标准', '高手']
function roomLabel(r: Listing) {
  return r.bots ? levels[(r.botLevel ?? 0) + 1] + '陪练' : modes[r.mode]
}
function openingMap(r: Listing) {
  return r.mode !== 'pvp' || r.playing ? '' : r.arena ? regions[r.arena - 1].name : '随机开场'
}

export function lobby(filter: number) {
  return `<div class="page"><section class="panel hall">${panel('联机大厅', 'group', `
    <div class="split">
      <div class="group">${tile('refresh', 'refresh', '刷新列表')}<h3>房间列表</h3></div>
      <div class="group">${button('code', '输入房号')}${button('create', '创建房间', 'gold', 'plus')}</div>
    </div>
    <div class="spaced">${tabs(['全部', ...modeOrder.map(m => modes[m])], filter, 'filter')}</div>
    <div id="list"></div>`, 'home')}</section></div>`
}
export function roomList(root: HTMLElement, entries: Listing[], filter: number, offline: boolean) {
  const list = entries.filter(r => !filter || r.mode === modeOrder[filter - 1])
  if (offline || !list.length) {
    root.innerHTML = offline ? `<div class="empty">${icon('cat-0')}<h3>正在连接大厅…</h3></div>` :
      `<div class="empty">${icon('cat-1')}<h3>这里还没有房间</h3>
        <p class="sub">${!filter || modeOrder[filter - 1] === 'pvp' ? '创建竞技房间，也能添加电脑陪练' : '创建房间，邀请伙伴来玩吧'}</p></div>`
    return
  }
  const blocked = (r: Listing) => r.playing || r.count >= 4
  list.sort((a, b) => Number(blocked(a)) - Number(blocked(b)))
  // 其他房间的消息也会刷新大厅。保留原房号对应的加入按钮，鼠标松开时仍能点击。
  const rows = new Map(Array.from(root.children, row => [row.id, row]))
  for (const [i, r] of list.entries()) {
    const key = 'room-' + r.code
    let row = rows.get(key)
    if (!row) {
      row = document.createElement('div')
      row.id = key
      row.className = 'listing'
      row.innerHTML = `<div><b>${r.locked ? icon('lock') : ''}<em></em>${escape(r.title)}</b><span>#${r.code}</span></div>
        <span class="listing-mode"></span><span class="listing-count"></span>${button('join:' + r.code, '加入', 'blue')}`
    }
    const disabled = blocked(r)
    const opening = row.querySelector('em')!
    if (opening.textContent !== openingMap(r)) opening.textContent = openingMap(r)
    const mode = row.querySelector('.listing-mode')!, count = row.querySelector('.listing-count')!
    const label = roomLabel(r) + (r.bots ? '<small> × ' + r.bots + '</small>' : '')
    if (mode.innerHTML !== label) mode.innerHTML = label
    if (count.textContent !== r.count + ' / 4') count.textContent = r.count + ' / 4'
    const join = row.querySelector('button')!
    join.disabled = disabled
    join.classList.toggle('blue', !disabled)
    const action = r.playing ? '对局中' : disabled ? '已满' : '加入'
    if (join.textContent !== action) join.textContent = action
    if (root.children[i] !== row) root.insertBefore(row, root.children[i] ?? null)
    rows.delete(key)
  }
  for (const row of rows.values()) row.remove()
}
const descriptions = {
  pvp: '2 – 4 人自由对战，最后存活者赢得一回合，率先赢得两回合获胜。',
  story: '2 – 4 人合作闯过十二关，点地图给队友指路。队友爆风无伤，倒下 8 秒后可归队一次。',
  endless: '2 – 4 人合作挑战随机规则，每三关迎战首领。点地图给队友指路，全员倒下时结束。',
}
export const roomModes: Mode[] = ['pvp','story','endless']
export function createRoom(name: string, index: number) {
  return panel('创建房间', 'group', `
    <form id="create">
      ${tabs(roomModes.map(m => modes[m]), index, 'createMode')}
      <p class="tale" id="mode-info">${descriptions[roomModes[index]]}</p>
      <label class="field">房间名称<input name="title" maxlength="18" placeholder="${escape(name)}的小队" autocomplete="off"></label>
      <label class="field">房间密码 <span class="sub">（选填）</span><input name="password" type="password" maxlength="24" autocomplete="new-password" placeholder="留空允许所有人加入"></label>
      <div class="error" role="alert"></div>
      <div class="actions"><button type="submit" class="btn gold">创建房间</button></div>
    </form>`)
}
export function modeInfo(index: number) {
  document.querySelector('#mode-info')!.textContent = descriptions[roomModes[index]]
}
export function joinRoom(invite = '') {
  return panel('加入房间', 'group', `
    <form id="join">
      <div class="join-info" role="status"></div>
      <label class="field" ${invite ? 'hidden' : ''}>房号<input name="code" value="${invite}" inputmode="numeric" placeholder="输入 6 位房号" maxlength="6" pattern="[0-9]{6}" required></label>
      <label class="field" hidden>房间密码<input name="password" type="password" maxlength="24" required disabled placeholder="输入密码" autocomplete="off"></label>
      <div class="error" role="alert"></div>
      <div class="actions"><button type="submit" class="btn gold" disabled>加入房间</button></div>
    </form>`)
}

// 邀请打开后，房主还能换图、改模式、增减陪练或开始游戏。保留正在输入的内容。
export function updateJoin(entries: Listing[], online: boolean) {
  const form = document.querySelector<HTMLFormElement>('#join')!
  const code = form.querySelector<HTMLInputElement>('[name=code]')!
  const password = form.querySelector<HTMLInputElement>('[name=password]')!
  const submit = form.querySelector<HTMLButtonElement>('[type=submit]')!
  const current = entries.find(r => r.code === code.value)
  const blocked = !online ? '正在连接大厅…' : current?.playing ? '对局已开始' :
    current && current.count >= 4 ? '房间已满' : !current && code.value.length === 6 ? '未找到此房间' : ''
  if (!current) code.parentElement!.hidden = false
  const info = form.querySelector<HTMLElement>('.join-info')!
  const details = current ? `<b>${current.locked ? icon('lock') : ''}${escape(current.title)}</b>
    <span>#${current.code}　${roomLabel(current)}${current.bots ? ' ×' + current.bots : ''}　${current.count} / 4 席<em>${openingMap(current)}</em></span>` : ''
  if (info.innerHTML !== details) info.innerHTML = details
  password.disabled = password.parentElement!.hidden = !current?.locked || !!blocked
  submit.disabled = !current || !!blocked
  submit.classList.toggle('gold', !submit.disabled)
  const label = blocked || '加入房间'
  if (submit.textContent !== label) submit.textContent = label
  if (blocked) form.querySelector('.error')!.textContent = ''
}

export function openingPicker(room: Room) {
  const story = room.mode === 'story'
  const selected = (story ? room.startChapter : room.arena) ?? 0
  const tips = ['高草挡一次爆风', '气垫艇抄水路', '喷口会喷十字火', '星纹台炸斜角']
  const arenas = regions.map((r, i) => {
    const locked = story && i > (room.maxChapter ?? 0)
    const note = locked ? '全员通过第' + i * 3 + '关' : story ? '第 ' + (1 + i * 3) + ' 关出发' : tips[i]
    return `<button data-do="${story ? 'startChapter:' + i : 'arena:' + (i + 1)}" class="arena-card"
      aria-pressed="${(story ? i : i + 1) === selected}" ${locked ? 'disabled' : ''}>
      <span class="banner land${i}"></span>
      <strong>${icon(locked ? 'lock' : 'land-' + r.terrain)}${r.name}</strong><small>${note}</small>
    </button>`
  }).join('')
  if (story) return panel('从哪一章出发', 'sword', `<div class="arena-picker">
    <div class="arena-options">${arenas}</div>
    <div class="arena-foot"><p>${room.maxChapter ? '更换章节后，队友需要重新准备' : '全队通过第 3 关，解锁下一章'}</p></div>
    </div>`)
  return panel('首回合地图', 'cup', `<div class="arena-picker">
    <div class="arena-options">${arenas}</div>
    <div class="arena-foot"><p>之后按顺序换图</p>
      <button data-do="arena:0" class="btn${selected ? '' : ' gold'}" aria-pressed="${selected === 0}">${icon('refresh')}随机开场</button></div>
    </div>`)
}

export function waiting(root: HTMLElement, r: Room, id: number) {
  const me = r.seats.find(s => s.id === id)!
  const host = r.host === id
  const ready = r.seats.length >= 2 && r.seats.every(p => p.online && p.ready)
  const practice = !!r.bots
  const level = (r.botLevel ?? 0) + 1
  const style = ['走走停停', '连续走位', '擅长越障'][level]
  const selected = roomModes.indexOf(r.mode)
  const find = (selector: string) => root.querySelector<HTMLElement>(selector)!
  // 房主交接时重建操作区。队友换猫和准备时保留玩家正在按的按钮。
  if (!root.querySelector('.waiting') || host !== !!root.querySelector('[data-do=start]')) {
    root.innerHTML = `<div class="page"><section class="panel hall waiting">${panel(escape(r.title), r.locked ? 'lock' : 'group', `
      <div class="split room-head"><span>房号 <b>${r.code}</b></span>
        <div class="group">${button('say', '快捷消息')}${button('invite', '复制邀请', 'blue')}</div></div>
      ${host ? tabs(roomModes.map(m => modes[m]), selected, 'roomMode') : '<h3 class="room-mode"></h3>'}
      <p class="sub spaced room-rule"></p>
      <div class="seats"></div>
      <div class="room-play">
        <div class="split"><h3>选择出战伙伴</h3><span class="display trait"></span>
          ${host ? '<button class="link" data-do="bot:-1">＋ 添加电脑陪练</button>' : ''}</div>
        ${catPicker(me.cat)}
        <div class="actions">${button('leave', '退出房间')}${host ? button('start', '开始游戏', 'gold', 'sword') : button('ready', '准备')}</div>
        <p class="sub center spaced" role="status"></p>
      </div>`, 'leave')}</section></div>`
  }
  const rule = find('.room-rule')
  if (r.mode === 'pvp' || r.mode === 'story') {
    const story = r.mode === 'story'
    if (rule.dataset.mode !== r.mode) {
      const label = story ? (host ? '选章' : '起点') : '首图'
      const map = host ? `<button class="arena-open" data-do="${story ? 'chapters' : 'arenas'}"><span>${label}</span><strong></strong>${icon('arrow')}</button>` :
        `<span class="arena-open"><span>${label}</span><strong></strong></span>`
      rule.outerHTML = `<div class="room-rule arena-rule" data-mode="${r.mode}">${map}
        <span class="arena-goal"></span>
        ${host && !story ? `<div class="bot-level" role="group" aria-label="陪练强度">
          <span>陪练强度</span>${tabs(levels, level, 'botLevel')}</div>` : ''}</div>`
    }
    const start = r.startChapter ?? 0
    find('.arena-open strong').textContent = story ? '第' + (1 + start * 3) + '关 · ' + regions[start].name :
      r.arena ? regions[r.arena - 1].name : '随机'
    const goal = find('.arena-goal')
    goal.textContent = story ? (start ? '火力弹仓各+1' : '队友爆风无伤') : '先赢两回合获胜'
    goal.hidden = host && practice
    if (host && !story) find('.bot-level').hidden = !practice
  } else {
    if (rule.classList.contains('arena-rule')) rule.outerHTML = '<p class="sub spaced room-rule"></p>'
    find('.room-rule').textContent = descriptions[r.mode]
  }
  if (host) {
    find('[data-do="bot:-1"]').hidden = r.mode !== 'pvp' || r.count === 4
    root.querySelector<HTMLButtonElement>('[data-do=start]')!.disabled = !ready
  } else {
    find('.room-mode').textContent = modes[r.mode]
    const toggle = find('[data-do=ready]')
    toggle.textContent = me.ready ? '取消准备' : '准备'
    toggle.classList.toggle('gold', !me.ready)
  }
  const trait = find('.trait')
  trait.hidden = r.mode === 'pvp'
  trait.textContent = cats[me.cat].name + ' · ' + cats[me.cat].trait
  const choices: Record<string, number> = { cat: me.cat, roomMode: selected, botLevel: level }
  for (const button of root.querySelectorAll<HTMLButtonElement>('[aria-pressed]')) {
    const [op, value] = button.dataset.do!.split(':')
    const index = Number(value)
    const active = index === choices[op]
    button.classList.toggle('active', active)
    button.setAttribute('aria-pressed', String(active))
    if (op === 'cat') button.disabled = r.seats.some(p => p.id !== id && p.cat === index)
  }
  const status = ready ? '全员就绪，等待房主开始' : '等待队员准备'
  // 选章和队友变化都会改变起点，准备按钮下方始终显示当前关卡。
  const chapter = '第' + (1 + (r.startChapter ?? 0) * 3) + '关'
  find('.room-play p').textContent = practice ? levels[level] + '陪练' + style + ' · 不计战绩和排行' :
    r.count < 2 ? '还需要一名伙伴才能开始' : r.mode !== 'story' ? status :
    chapter + '出发 · ' + (ready ? '全员就绪' : me.ready ? '等待队员准备' : '请准备')
  const seats = document.createElement('template')
  seats.innerHTML = Array.from({ length: 4 }, (_, i) => {
    const p = r.seats[i]
    if (!p) return `<button class="seat vacant" data-do="invite">${icon('plus')}<span>邀请伙伴</span></button>`
    const mine = p.id === id
    const remove = p.bot && host
    const status = remove ? '<span class="link">移除</span>' :
      `<span class="${p.ready && p.online ? 'ready' : ''}">${!p.online ? '重连中' : p.ready ? '已准备' : '未准备'}</span>`
    const role = !i ? icon('crown') + (mine ? '我' : '房主') : p.bot ? '陪练' : (i + 1) + 'P' + (mine ? ' 我' : '')
    const detail = `<small>${role}</small>
      ${icon('cat-' + p.cat)}<b>${escape(p.name)}</b>${status}`
    return remove ? `<button class="seat" data-do="bot:${i}">${detail}</button>` :
      `<div class="seat ${mine ? 'mine' : ''}">${detail}</div>`
  }).join('')
  const slots = find('.seats')
  for (const [i, next] of Array.from(seats.content.children).entries()) {
    const current = slots.children[i]
    if (!current) slots.append(next)
    else if (!current.isEqualNode(next)) current.replaceWith(next)
  }
}
export function chat() {
  return panel('快捷消息', 'group', '<div class="quick">' + messages.map((m, i) => button('message:' + i, m)).join('') + '</div>')
}

export function savedMatches(matches?: Match[]) {
  if (!matches) return panel('继续游戏', 'paw', '<p class="center">正在读取进度…</p>')
  const entries = matches.map(m => {
    const stage = m.mode === 'pvp' ? '第' + m.round + '回合 · ' + regions[m.chapter].name : '第' + m.floor + '关'
    const mode = m.mode === 'pvp' ? roomLabel(m) : (m.solo ? '单人' : '联机') + (m.mode === 'story' ? '闯关' : '无尽')
    const status = m.phase === 'draft' ? m.chosen ? '等待队友' : '选遗物' :
      m.phase === 'round' ? '回合结束' : m.hp ? '<span role="img" aria-label="生命' + m.hp + '">' + icon('heart') + m.hp + '</span>' : '观战中'
    const ride = m.vehicle ? `<span role="img" aria-label="${vehicles[m.vehicle].name}">${icon('ride-' + m.vehicle)}</span>` : ''
    return `<button type="button" class="save-row" data-do="rejoin:${m.code}">
      ${icon('cat-' + m.cat)}
      <span class="save-summary">
        <strong>${mode} <span>${stage}</span></strong>
        <span class="save-stats">${cats[m.cat].name} ${ride} ${status} <time>${clock(m.elapsed / TICK)}</time></span>
        <small>#${m.code} · ${m.solo ? m.score + ' 分' : escape(m.title)}</small>
      </span>
      <span class="btn gold">${m.solo ? '继续' : '归队'}</span>
    </button>`
  })
  return panel('继续游戏', 'paw', entries.join('') || '<p class="center">暂无未完成的对局</p>')
}

export function regroup(room: Room) {
  const offline = room.seats.filter(s => !s.online).map(s => escape(s.name)).join('、')
  const tip = room.waitingForPlayer ? '场上的队友已离线，对局暂停。等队友回来，或保存后再玩。' :
    '人齐后自动继续。也可以先开始，队友回来后仍能加入。'
  return panel('等待队友归队', 'group', `<div class="regroup">
    <p>房号 <strong>${room.code}</strong>　还在等 ${offline}</p>
    <p class="tale">${tip}</p>
    <div class="actions">${button('save', '保存并离开', room.waitingForPlayer ? 'gold' : '')}
      ${room.waitingForPlayer ? '' : button('continue', '先继续', 'gold')}</div>
    <div class="actions">${button('quit', '放弃席位', 'danger')}</div></div>`, '')
}
