import { cats, modes, type Mode } from '../shared/content.ts'
import { messages, type Listing, type Match, type Room } from '../shared/protocol.ts'
import { icon } from './art.ts'
import { escape, tile } from './menu.ts'
import { button, catPicker, modeOrder, panel, tabs } from './panels.ts'

export function lobby(filter: number) {
  return `<div class="page"><section class="panel hall">${panel('联机大厅', 'group', `
    <div class="split">
      <div class="group">${tile('refresh', 'refresh', '刷新列表')}<h3>房间列表</h3></div>
      <div class="group">${button('code', '输入房号')}${button('create', '创建房间', 'gold', 'plus')}</div>
    </div>
    <div class="spaced">${tabs(['全部', ...modeOrder.map(m => modes[m])], filter, 'filter')}</div>
    <div id="list"></div>`, 'home')}</section></div>`
}
export function roomList(entries: Listing[], filter: number, offline: boolean) {
  if (offline) return `<div class="empty">${icon('cat-0')}<h3>正在连接大厅…</h3></div>`
  const list = entries.filter(r => !filter || r.mode === modeOrder[filter - 1])
  if (!list.length) return `<div class="empty">${icon('cat-1')}<h3>这里还没有房间</h3>
    <p class="sub">创建房间，邀请伙伴来玩吧</p></div>`
  return list.map(r => {
    const blocked = r.playing || r.count >= 4
    return `<div class="listing"><div><b>${escape(r.title)}${r.locked ? icon('lock') : ''}</b><span>#${r.code}</span></div>
      <span>${modes[r.mode]}</span><span>${r.count} / 4</span>
      ${button('join:' + r.code, r.playing ? '对局中' : blocked ? '已满' : '加入', blocked ? '' : 'blue', '', blocked)}</div>`
  }).join('')
}
const descriptions = {
  pvp: '2 – 4 人自由对战，最后存活者赢得一回合，率先赢得两回合获胜。',
  story: '2 – 4 人合作闯过十二关，队友爆风无伤，倒下的队员会在下一关复活。',
  endless: '2 – 4 人合作挑战随机规则，每三关迎战首领。全员倒下时结束冒险。',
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
  document.querySelector('#create .tabs')!.outerHTML = tabs(roomModes.map(m => modes[m]), index, 'createMode')
}
export function joinRoom(room?: Listing, invite = '') {
  return panel('加入房间', room?.locked ? 'lock' : 'group', `
    <form id="join">${room ? '<p class="center">' + escape(room.title) + '　#' + room.code + '</p>' : ''}
      <label class="field" ${room ? 'hidden' : ''}>房号<input name="code" value="${room?.code ?? invite}" inputmode="numeric" placeholder="输入 6 位房号" maxlength="6" pattern="[0-9]{6}" required></label>
      <label class="field" ${room && !room.locked ? 'hidden' : ''}>房间密码<input name="password" type="password" maxlength="24" ${room?.locked ? 'required' : ''} placeholder="${room?.locked ? '请输入房间密码' : '公开房间无需密码'}" autocomplete="off"></label>
      <div class="error" role="alert"></div>
      <div class="actions"><button type="submit" class="btn gold">加入房间</button></div>
    </form>`)
}

export function waiting(r: Room, id: number) {
  const me = r.seats.find(s => s.id === id)!
  const host = r.host === id
  const ready = r.seats.length >= 2 && r.seats.every(p => p.online && p.ready)
  const seats = Array.from({ length: 4 }, (_, i) => {
    const p = r.seats[i]
    if (!p) return `<button class="seat vacant" data-do="invite">${icon('plus')}<span>邀请伙伴</span></button>`
    const mine = p.id === id
    const status = p.bot && host ? `<button class="link" data-do="bot:${i}">移除</button>` :
      `<span class="${p.ready && p.online ? 'ready' : ''}">${!p.online ? '重连中' : p.ready ? '已准备' : '未准备'}</span>`
    return `<div class="seat ${mine ? 'mine' : ''}">
      <small>${!i ? icon('crown') + '房主' : p.bot ? '电脑陪练' : i + 1 + 'P'}${mine ? ' · 我' : ''}</small>${icon('cat-' + p.cat)}
      <b>${escape(p.name)}</b>${status}</div>`
  }).join('')
  const actions = host ? button('start', '开始游戏', 'gold', 'sword', !ready)
    : button('ready', me.ready ? '取消准备' : '准备', me.ready ? '' : 'gold')
  return `<div class="page"><section class="panel hall">${panel(escape(r.title), r.locked ? 'lock' : 'group', `
    <div class="split room-head"><span>房号 <b>${r.code}</b></span>
      <div class="group">${button('say', '快捷消息')}${button('invite', '复制邀请', 'blue')}</div></div>
    ${host ? tabs(roomModes.map(m => modes[m]), roomModes.indexOf(r.mode), 'roomMode') : '<h3>' + modes[r.mode] + '</h3>'}
    <p class="sub spaced">${descriptions[r.mode]}</p>
    <div class="seats">${seats}</div>
    <div class="split"><h3>选择出战伙伴</h3>${r.mode !== 'pvp' ? '<span class="display trait">' + cats[me.cat].name + ' · ' + cats[me.cat].trait + '</span>' :
    host && r.count < 4 ? '<button class="link" data-do="bot:-1">＋ 添加电脑陪练</button>' : ''}</div>
    ${catPicker(me.cat, r.seats.map(p => p.cat))}
    <div class="actions">${button('leave', '退出房间')}${actions}</div>
    <p class="sub center spaced">${r.seats.some(p => p.bot) ? '练习赛不计入战绩和排行' : r.count < 2 ? '还需要一名伙伴才能开始' : ready ? '全员就绪，等待房主开始' : '等待队员准备'}</p>`, 'leave')}</section></div>`
}
export function chat() {
  return panel('快捷消息', 'group', '<div class="quick">' + messages.map((m, i) => button('message:' + i, m)).join('') + '</div>')
}

export function savedMatches(matches: Match[]) {
  const entries = matches.map(m => `<div class="split tale">
    <div><strong>${m.solo ? '单人' : escape(m.title)} · ${modes[m.mode]}</strong>
    <p class="sub">第 ${m.mode === 'pvp' ? m.round + ' 回合' : m.floor + ' 关'}　#${m.code}</p></div>
    ${button('rejoin:' + m.code, '继续', 'gold')}</div>`)
  return panel('继续游戏', 'paw', entries.join('') || '<p class="center">暂无未完成的对局</p>')
}

export function regroup(room: Room) {
  const offline = room.seats.filter(s => !s.online).map(s => escape(s.name)).join('、')
  return panel('等待队友归队', 'group', `
    <p>房号 <strong>${room.code}</strong>　还在等 ${offline}</p>
    <p class="tale">人齐后自动继续。也可以先开始，队友回来后仍能加入。</p>
    <div class="actions">${button('save', '保存并离开')}${button('continue', '先继续', 'gold')}</div>
    <div class="actions">${button('quit', '放弃本局', 'danger')}</div>`, '')
}
