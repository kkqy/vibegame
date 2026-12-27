import { cats, modes, modifierHints, mutators, regions, relics, stageName, storyLength, tiers, vehicles } from '../shared/content.ts'
import { TICK, type Game, type Player, hasAlternatives } from '../shared/world.ts'
import type { Action, Request } from '../shared/protocol.ts'
import { exchangeAt } from '../shared/combat.ts'
import { icon } from './art.ts'
import { board } from './board.ts'
import { cellAt, type Pose } from './motion.ts'
import { localMotion } from './prediction.ts'
import { remoteMotion } from './remote.ts'
import { tile, escape } from './menu.ts'
import { button, panel } from './panels.ts'
import { score, sfx } from './sound.ts'

function clock(seconds: number) {
  return Math.floor(seconds / 60).toString().padStart(2,'0') + ':' + Math.floor(seconds % 60).toString().padStart(2,'0')
}
function localPlayer(g: Game, id: number) { return g.players.find(p => p.id === id)! }
const heading = (g: Game) => g.mode === 'pvp' ? '第 ' + g.round + ' 回合' :
  g.mode === 'story' ? '第 ' + g.floor + ' / ' + storyLength + ' 关' : '第 ' + g.floor + ' 关'
function subheading(g: Game) {
  return g.mode === 'pvp' ? '先赢两回合' : g.mode === 'endless' ? mutators[g.modifier] : stageName(g.floor)
}
function banner(g: Game, p: Player) {
  return `<div class="battle-bg land${g.chapter}"></div>
    <div class="battle">
      <div class="battle-top">
        <div class="stage-title">${icon(g.mode === 'pvp' ? 'cup' : g.mode === 'story' ? 'sword' : 'infinity')}
          <div><b>${heading(g)}</b><em>${subheading(g)}</em>${g.mode === 'pvp' ? '<em class="my-wins">已胜 ' + p.wins + ' / 2</em>' : ''}</div></div>
        <div class="mission" id="mission"></div>
        <div class="group"><button id="exchange" data-do="ride" hidden></button><div id="timer"></div>${tile('pause', 'pause', g.solo ? '暂停' : '对局菜单')}</div>
      </div>
      <div class="play-area">
        <aside class="sidebar" id="player-info"></aside>
        <div class="board-frame"><canvas id="board" aria-label="爆破战场"></canvas><div id="flash"></div></div>
        <aside class="sidebar help" id="team"></aside>
      </div>
      <div class="mobile-bar">
        <div class="dpad" data-pad="move" aria-label="滑动控制方向">
          ${['上','右','下','左'].map((dir,i) => `<div class="dir d${i}" aria-label="${dir}">${icon('arrow')}</div>`).join('')}
          <span class="stick"></span>
        </div>
        <div class="triggers">
          <button class="trigger dodge" data-pad="dash" id="skill"></button>
          <button class="trigger plant" data-pad="bomb" id="plant">${icon('bomb')}<span>放弹</span></button>
        </div>
      </div>
    </div>
    <div id="result" hidden></div>`
}

function hearts(p: Player) {
  return `<div class="hearts">${Array.from({length:p.maxHp}, (_,i) => icon('heart', i >= p.hp ? 'spent' : '')).join('')}${p.shield ? '<span>' + icon('shield') + p.shield + '</span>' : ''}</div>`
}
function playerInfo(g: Game, p: Player, cool: number, afloat: boolean) {
  const ride = p.vehicle && vehicles[p.vehicle]
  const speed = p.speed + 1 + (afloat ? 2 : p.vehicle === 'bike' ? 1 : 0)
  const available = p.capacity - g.bombs.filter(b => b.owner === p.id).length
  return `<div class="player-head">${icon('cat-' + p.cat)}<div><strong>${escape(p.name)}</strong>${hearts(p)}</div></div>
    <div class="attributes">
      <div>${icon(p.boost ? 'gold' : 'bomb')}<span>炸弹</span><b>${available}/${p.capacity}</b></div>
      <div>${icon('flame')}<span>火力</span><b>${p.fire}</b></div>
      <div>${icon('boots')}<span>速度</span><b>${speed}</b></div>
      ${g.mode !== 'pvp' ? '<div>' + icon('star') + '<span>星屑</span><b>' + p.stars + '</b></div>' : ''}
      <div class="cool">${icon('dash')}<span>${ride ? ride.skill : '闪避'}</span><b>${cool ? cool + ' 秒' : '就绪'}</b></div>
    </div>
    <div class="ride-info">${ride ? icon('ride-' + p.vehicle) + '<div><strong>' + ride.name + '</strong>' +
      (afloat ? '水上不能放弹' : ride.brief) + '</div>' :
      icon('paw') + '<div><strong>步行中</strong>走到载具上就能驾驶</div>'}</div>
    <div class="scorebox">得分 <b>${p.score.toString().padStart(6, '0')}</b></div>`
}

function teamInfo(g: Game, p: Player) {
  const roster = g.players.map(v => `<div class="teammate">
    ${icon('cat-' + v.cat)}<div><strong style="color:${cats[v.cat].color}">${escape(v.name)}</strong>
    ${!v.hp ? '<small>已倒下</small>' : hearts(v)}</div>${g.mode === 'pvp' ? '<b>' + v.wins + ' 胜</b>' : ''}</div>`).join('')
  const charm = Math.max(0, Math.ceil((p.charmAt - g.now) / TICK))
  const bag = (p.boost ? '<div>' + icon('bolt') + '雷光 × ' + p.boost + '</div>' : '') +
    p.cards.map(k => `<div title="${relics[k].desc}">${icon(relics[k].icon)}${relics[k].name}${k === 'charm' && charm ? ' ' + charm + ' 秒' : ''}</div>`).join('')
  const region = regions[g.chapter]
  const tip = g.lamps.length ? '把炸弹放到两盏金灯旁，用爆风点亮它们，破除蚀月之影的护盾。' :
    g.mode === 'endless' && g.floor > 1 ? modifierHints[g.modifier] : region.tip
  return `${g.solo ? `<h3>${icon('land-' + region.terrain)}${region.name}</h3><div class="mini-scene banner land${g.chapter}"></div><p>${tip}</p>` :
    '<h3>' + (g.mode === 'pvp' ? '对战比分' : '我的小队') + '</h3>' + roster}
    ${bag ? '<div class="bag">' + bag + '</div>' : ''}
    <div class="shortcuts">
      <div><kbd>WASD</kbd>移动</div><div><kbd>空格</kbd>放弹</div>
      <div><kbd>Shift</kbd>${p.vehicle ? vehicles[p.vehicle].skill : '闪避'}</div><div><kbd>E</kbd>原地换乘</div><div><kbd>Esc</kbd>菜单</div>
    </div>`
}

function draft(g: Game, p: Player) {
  const done = g.players.filter(v => v.chosen || v.gone).length
  const story = g.mode === 'story' && g.floor % 3 === 0 ? regions[g.chapter].end : ''
  const cards = p.options.map((key,i) => {
    const r = relics[key]
    return `<button class="relic tier${r.tier}" data-do="choose:${i}">
      <small>${tiers[r.tier]}</small>${icon(r.icon)}<b>${r.name}</b><p>${r.desc}</p><span>选取 <kbd>${i+1}</kbd></span></button>`
  }).join('')
  const reroll = hasAlternatives(p) ? button('choose:-1', p.rerolled ? '本关已刷新' : '刷新遗物  × 3', '', 'star', p.stars < 3 || p.rerolled) : ''
  const details = p.chosen ? '<div class="empty">' + icon('cat-' + p.cat) + '<h3>等待队友选择 ' + done + ' / ' + g.players.length + '</h3></div>' :
    `<div class="relics">${cards}</div>
    <div class="split spaced"><span class="display star-count">${icon('star')} 星屑 × ${p.stars}</span>${reroll}</div>`
  return panel('第 ' + g.floor + ' 关通过', 'cup', `
    ${story ? `<div class="chapter-turn"><div class="banner land${g.chapter + 1}"></div><div><p>${story}</p>
    <p><strong>下一章　${regions[g.chapter + 1].name}</strong></p><p>${regions[g.chapter + 1].intro}</p></div></div>` : ''}
    <div class="split"><h3>${p.chosen ? '已选好遗物' : '选择一件遗物'}</h3><span id="draft-clock"></span></div>
    ${details}`, 'quit')
}

function finish(g: Game, p: Player, host: boolean) {
  const pvp = g.mode === 'pvp'
  const won = pvp ? p.id === g.winner : g.mode === 'story' && g.cleared === storyLength
  const victor = g.players.find(v => v.id === g.winner)
  const title = won ? (pvp ? '竞技胜利' : '群岛重燃') : pvp ? (victor ? escape(victor.name) + ' 获胜' : '平局') : '冒险结束'
  const story = won && !pvp ? '<p class="tale">' + regions[g.chapter].end + '</p>' :
    pvp ? '<div class="round-scores">' + g.players.map(v => '<div>' + icon('cat-' + v.cat) + '<span>' + escape(v.name) + '</span><strong>' + v.wins + ' 胜</strong></div>').join('') + '</div>' :
    g.mode === 'story' ? '<p class="center">止步第 <strong>' + g.floor + '</strong> 关 · ' + stageName(g.floor) + '</p>' :
    '<p class="center">本次冒险通过了 <strong>' + g.cleared + '</strong> 关</p>'
  const retry = g.mode === 'story' && !won ? g.chapter : 0
  const again = g.mode === 'story' ? '从第 ' + (retry * 3 + 1) + ' 关再战' : '再来一局'
  const buttons = g.solo ? button('home', '主菜单') + button('again:' + retry, again, 'gold') :
    button('leave', '退出房间') + (host ? button('back', '返回房间', 'gold') : '<span class="sub">等待房主返回房间</span>')
  const scene = won && !pvp ? '<div class="ending"><img src="/common/art/ending.webp" alt="四名伙伴并肩望向重燃的星火灯塔"></div>' :
    '<div class="result-cat">' + icon('cat-' + (victor?.cat ?? p.cat)) + '</div>'
  return panel(title, won ? 'cup' : 'cat-' + p.cat, `
    ${scene}${story}
    <div class="stats spaced"><div><b>${p.score}</b>得分</div><div><b>${p.kills}</b>击败</div><div><b>${clock(g.elapsed / TICK)}</b>用时</div></div>
    <div class="actions">${buttons}</div>`, '')
}

export function menu(g: Game, p: Player) {
  const bag = p.cards.map(key => `<div class="tip">${icon(relics[key].icon)}<p><strong>${relics[key].name}</strong>　${relics[key].desc}</p></div>`).join('')
  return panel(g.solo ? '已暂停' : '对局菜单', 'pause', `
    <p class="sub center">${modes[g.mode]}　·　${heading(g)}　·　${p.score} 分</p>
    <p class="tale"><strong>${regions[g.chapter].name}</strong>　${regions[g.chapter].tip}</p>
    ${p.vehicle ? '<p class="tale"><strong>' + vehicles[p.vehicle].name + '</strong>　' + vehicles[p.vehicle].desc + '</p>' : ''}
    ${g.mode === 'endless' ? '<p class="tale"><strong>' + mutators[g.modifier] + '</strong>　' + modifierHints[g.modifier] + '</p>' : ''}
    ${g.lamps.some(l => !l.lit) ? '<p class="tale">用爆风点亮两盏金灯，破除蚀月之影的护盾。</p>' : ''}
    ${g.mode === 'pvp' ? '<p class="center">' + g.players.map(v => escape(v.name) + ' ' + v.wins + ' 胜').join('　') + '</p>' : ''}
    ${g.solo ? '' : '<p class="center"><strong>对局仍在继续，所有玩家离开后暂停</strong></p>'}
    <div class="actions">${button('resume', '继续游戏', 'gold')}${button('save', '保存并离开', 'blue')}</div>
    <div class="actions">${button('guide','手册','', 'book')}${button('settings','设置','', 'gear')}</div>
    <div class="actions">${button('quit', '放弃本局', 'danger')}</div>
    ${p.boost ? '<p class="center">剩余雷光炸弹 × ' + p.boost + '</p>' : ''}
    ${bag ? '<h3>持有的遗物</h3>' + bag : ''}`, 'resume')
}
export function match(root: HTMLElement, initial: Game, id: number, send: (r: Request) => boolean,
  change: (g: Game) => void, host: () => boolean) {
  let state = initial
  let paused = false, closed = false, disconnected = false, still = ''
  let mark = performance.now()
  let lastEvent = 0, currentPhase = '', level = '', values = '', result = '', roster = '', clockKey = '', mission = ''
  let paint: ReturnType<typeof board>
  const me = () => localPlayer(state, id)
  let seq = 0, pauseRequests = 0
  let local = localMotion(state, me(), mark)
  let remote = remoteMotion(state, id, mark)
  function resetMotion(p = me()) {
    local = localMotion(state, p, mark)
    remote = remoteMotion(state, id, mark)
  }
  const el = (s: string) => root.querySelector<HTMLElement>('#' + s)!
  function show(g: Game, p: Player, at?: Pose) {
    const stage = g.floor + '-' + g.round
    if (level !== stage) {
      level = stage
      root.innerHTML = banner(g, p)
      paint = board(el('board') as HTMLCanvasElement)
      roster = values = result = clockKey = mission = ''
      score(g)
    }
    if (currentPhase !== g.phase) {
      currentPhase = g.phase
      if (currentPhase === 'play') sfx('go')
      if (currentPhase === 'over') {
        score()
        if (g.mode === 'pvp') sfx(g.winner === id ? 'clear' : g.winner === -1 ? 'tap' : 'lose')
        else if (g.mode !== 'story' || g.cleared !== storyLength) sfx('lose')
      }
      change(g)
    }
    for (const e of g.events) {
      if (e.id > lastEvent) { sfx(e.type); lastEvent = e.id }
    }
    const cool = Math.max(0, Math.ceil((p.dash - g.now) / TICK))
    const cell = at ? cellAt(at) : g.now * 2 >= p.start + p.until ? p.to : p.cell
    const afloat = g.grid[cell] === '~'
    const exchange = exchangeAt(g, p)
    const attrs = [p.shield, p.hp, p.fire, p.capacity, p.speed, p.stars, p.score, cool, p.boost, p.vehicle,
      afloat, exchange?.kind, g.bombs.filter(b => b.owner === p.id).length].join()
    if (values !== attrs) {
      values = attrs
      el('player-info').innerHTML = playerInfo(g, p, cool, afloat)
      const skill = p.vehicle ? vehicles[p.vehicle].skill : '闪避'
      el('skill').innerHTML = icon(p.vehicle ? 'ride-' + p.vehicle : 'dash') + (cool ? cool + '秒' : skill)
      const plant = el('plant') as HTMLButtonElement
      plant.disabled = afloat
      plant.querySelector('span')!.textContent = afloat ? '上岸放弹' : '放弹'
      el('exchange').hidden = !exchange
      if (exchange) {
        el('exchange').innerHTML = icon('ride-' + exchange.kind) + '换乘<kbd>E</kbd>'
        el('exchange').setAttribute('aria-label', '换乘' + vehicles[exchange.kind].name)
      }
    }
    const team = g.players.map(v => v.hp + '-' + v.shield + '-' + v.wins).join() + p.cards.join() +
      '-' + p.vehicle + '-' + p.boost + '-' + Math.max(0, Math.ceil((p.charmAt - g.now) / TICK))
    if (team !== roster) {
      roster = team
      el('team').innerHTML = teamInfo(g, p)
    }
    const boss = g.enemies.find(e => e.kind === 'boss')
    const seal = g.warnings.find(w => w.kind === 'seal')
    const aim = !p.hp && !g.solo ? '已倒下 · 观战中' :
      seal ? Math.ceil((seal.time - g.now) / TICK) + ' 秒后封圈' :
      g.mode === 'pvp' ? (g.ring === 5 ? '决胜倒计时 ' : '封圈预警 ') + Math.ceil((g.nextRing - g.now) / TICK) + ' 秒' :
      g.lamps.some(l => !l.lit) ? '爆风点灯　' + g.lamps.filter(l => l.lit).length + ' / 2' :
      boss ? regions[g.chapter].boss + '　' + boss.hp + '/' + boss.maxHp : '剩余怪物　' + g.enemies.length
    if (mission !== aim) {
      mission = aim
      el('mission').textContent = aim
      el('mission').classList.toggle('urgent', !!seal && p.hp > 0)
    }
    const sec = clock(g.elapsed / TICK)
    if (sec !== clockKey) { el('timer').textContent = sec; clockKey = sec }
    const overlay = el('result')
    const remaining = Math.ceil((g.until - g.now) / TICK)
    const signature = [g.phase, p.chosen, p.rerolled, g.players.filter(v => v.chosen).length, host(), g.phase === 'count' ? remaining : ''].join()
    if (signature !== result) {
      result = signature
      const flash = el('flash')
      flash.innerHTML = ''
      overlay.hidden = g.phase === 'play' || g.phase === 'count'
      root.querySelector<HTMLElement>('.battle')!.inert = !overlay.hidden
      if (g.phase === 'count') {
        const intro = g.lamps.length ? '用爆风点亮两盏金灯' : g.mode === 'endless' && g.floor > 1 ? modifierHints[g.modifier] :
          g.floor === 1 && g.round === 1 ? '走到载具上就能驾驶' : subheading(g)
        flash.innerHTML = `<div class="countdown"><small>${intro}</small>${remaining}</div>`
      } else if (!overlay.hidden) {
        const winner = g.players.find(v => v.id === g.winner)
        const html = g.phase === 'round' ? panel(winner ? escape(winner.name) + ' 赢得本回合' : '本回合平局', 'cup',
          '<p class="center">下一回合即将开始</p>', '') : g.phase === 'draft' ? draft(g, p) : finish(g, p, host())
        const victory = g.mode === 'story' && g.cleared === storyLength
        overlay.innerHTML = `<div class="cover"><section role="dialog" aria-modal="true" class="panel ${g.phase}${victory ? ' victory' : ''}">${html}</section></div>`
      }
    }
    if (g.phase === 'draft' && !g.solo) el('draft-clock').textContent = remaining + ' 秒后自动选择'
  }
  function frame(time: number) {
    if (closed) return
    const g = state, p = me()
    const stopped = paused || disconnected || (g.phase !== 'play' && g.phase !== 'count')
    const moving = !stopped && g.phase === 'play'
    const at = moving && p.hp ? local.frame(time) : undefined
    show(g, p, at)
    if (!stopped || still !== g.phase) {
      // 战斗计时跟随服务端，步态和水波等循环动画跟随屏幕刷新。
      const extra = stopped ? 0 : Math.min(2, Math.max(0, time - mark) * TICK / 1000)
      if (moving) remote.frame(time)
      paint(g, id, { tick: g.now + extra, cycle: time * TICK / 1000 }, at, moving ? remote : undefined)
      still = stopped ? g.phase : ''
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  return {
    get state() { return state },
    get me() { return me() },
    get paused() { return paused },
    get disconnected() { return disconnected },
    snapshot(g: Game) {
      const previous = state
      state = g
      mark = performance.now()
      if (disconnected || previous.floor !== g.floor || previous.round !== g.round) {
        disconnected = false
        resetMotion()
      } else if (!paused && (g.phase === 'count' || g.phase === 'play')) {
        if (!pauseRequests) local.snapshot(g, me(), mark)
        remote.snapshot(g, mark)
      }
    },
    disconnect() { disconnected = true; pauseRequests = 0 },
    pause(value: boolean, notify = true) {
      // 单人局本地已经切换。快速暂停再恢复时，依次消费回执，保留恢复后的新按键。
      if (!notify && pauseRequests) {
        pauseRequests--
        return
      }
      if (paused === value || (notify && !state.solo)) return
      paused = value
      mark = performance.now()
      if (!paused) resetMotion({ ...me(), dir: -1, queued: -1 })
      if (notify && send({ op: 'pause' })) pauseRequests++
    },
    command(dir: number, action?: Action) {
      if (paused || disconnected || !me().hp || (state.phase !== 'play' && state.phase !== 'count')) return
      if (send({ op: 'input', seq: ++seq, dir, action })) local.input(seq, dir, performance.now())
    },
    pick(index: number) {
      send({ op: 'choose', index })
    },
    stop() { closed = true },
  }
}
