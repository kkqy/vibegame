import { cats, foes, modes, modifierHints, mutators, regions, relics, stageName, storyLength, tiers, vehicles, vehicleTip, type Relic } from '../shared/content.ts'
import { TICK, W, H, type Game, type Player, floorX, floorY, remainingRolls, nextStats } from '../shared/world.ts'
import type { Action, Request, Room } from '../shared/protocol.ts'
import { actorCell, battleFeedback, bombStock, exchangeAt, openingRide } from '../shared/combat.ts'
import { icon } from './art.ts'
import { board } from './board.ts'
import { teach, training } from './tutorial.ts'
import { cellAt } from './motion.ts'
import { localMotion } from './prediction.ts'
import { remoteMotion } from './remote.ts'
import { tile, escape, clock, keycap } from './menu.ts'
import { button, panel } from './panels.ts'
import { prefs, score, sfx } from './sound.ts'

function lampTip(g: Game) {
  return g.floor % (2 * storyLength) === 0 ?
    '在桥上放弹点灯，或捡气垫艇飞过断崖，在星纹台放弹。双灯齐亮就能破盾。' :
    '在金灯上或斜对面的星纹台放弹。点亮两盏灯，破除首领的护盾。'
}

function localPlayer(g: Game, id: number) { return g.players.find(p => p.id === id)! }
const lastSecond = (ticks: number) => ticks > 0 && ticks < TICK ? TICK - ticks : 0
const heading = (g: Game) => g.mode === 'pvp' ? '第 ' + g.round + ' 回合' :
  g.mode === 'story' ? '第 ' + g.floor + '/' + storyLength + ' 关' : '第 ' + g.floor + ' 关'
function subheading(g: Game) {
  return g.mode === 'pvp' ? regions[g.chapter].name : g.mode === 'endless' ? mutators[g.modifier] : stageName(g.floor)
}
function endlessTip(g: Game) {
  if (g.floor < 10) return modifierHints[g.modifier]
  const tip = g.modifier === 'rain' ? '星火瞄准每位队员，向四面各烧一格。红区出现后，拐弯跑出去。' :
    modifierHints[g.modifier] + ' 留意脚下的星火。'
  return g.floor % (storyLength * 2) === 21 ? tip + ' 陨石还会瞄准附近四格内的喷口或火药箱，躲开第二波爆风。' : tip
}
function openingTip(g: Game, p: Player) {
  const ride = openingRide(g, p)
  if (ride) {
    const name = vehicles[ride.kind].name
    if (g.mode === 'pvp') return '向' + ['上','右','下','左'][p.face] + '三格有' + name
    const across = floorX(p.cell) === 1 ? '右' : '左'
    const inward = floorY(p.cell) === 1 ? '下' : '上'
    const dx = Math.abs(floorX(p.cell) - floorX(ride.cell))
    if (ride.kind === 'skiff') return `${across}三格捡艇，` + (g.floor === 10 ? `向${inward}飞跃` : '直走下水')
    if (dx === 3) return `向${across}三格有${name}`
    const [first, turn] = dx === 2 ? [across, inward] : [inward, across]
    return `${first}两格，向${turn}捡${ride.kind === 'bike' ? '摩托' : name}`
  }
  if (g.mode === 'endless' && g.modifier === 'rain' && g.floor >= 10) {
    const seconds = Math.ceil((g.nextSky - g.started) / TICK)
    return g.lamps.length ? `爆风点灯，${seconds} 秒后躲十字红区` : `${seconds} 秒后出现十字红区，拐弯躲开`
  }
  if (g.lamps.length) return '在灯上或斜角星纹台放弹'
  if (g.mode === 'endless' && g.floor > 1) {
    if (g.modifier === 'rain') return '星火落下前，跑出红格'
    const tip = modifierHints[g.modifier].split('。')[0]
    return g.floor < 10 ? tip : tip + '，小心星火'
  }
  if (g.mode === 'story' && g.floor === 1) return '放弹后拐弯，躲开十字爆风'
  if (g.mode === 'story' && g.floor === 9) return '陨石会点燃机关，留意第二波爆风'
  return g.floor === 1 && g.round === 1 ? '走到载具上就能驾驶' : subheading(g)
}
function banner(g: Game) {
  const driving = g.tutorial === 'driving'
  const controls = `<div class="mobile-bar">
    <div class="dpad" data-pad="move" aria-label="滑动控制方向">
      ${['上','右','下','左'].map((dir,i) => `<div class="dir d${i}" aria-label="${dir}">${icon('arrow')}</div>`).join('')}
      <span class="stick"></span>
    </div>
    <div class="triggers">
      <button class="trigger dodge" data-pad="dash" id="skill"></button>
      ${g.tutorial === 'dodge' ? '' : driving ? '<button class="trigger swap" id="swap" data-pad="ride" disabled></button>' :
        `<button class="trigger plant" data-pad="bomb" id="plant">${icon('bomb')}<span>放弹</span></button>`}
    </div>
  </div>`
  if (g.tutorial) return training(controls, g.tutorial)
  const practice = g.mode === 'pvp' && g.players.length >= 3 && g.players.filter(p => !p.bot).length === 1
  const mapLabel = g.solo || g.mode === 'pvp' ? '爆破战场' : '爆破战场，点地图给队友标记'
  const watchAction = practice ? 'speed' : 'regroup'
  return `<div class="battle-bg land${g.chapter}"></div>
    <div class="battle">
      <div class="battle-top">
        <div class="stage-title">${icon(g.mode === 'pvp' ? 'cup' : g.mode === 'story' ? 'sword' : 'infinity')}
          <div><b>${heading(g)}</b><em>${subheading(g)}</em>${g.mode === 'pvp' ? '<em class="my-wins"></em>' : ''}<em class="watching">观战中</em></div></div>
        <div class="mission" id="mission"></div>
        <div class="group"><button id="${watchAction}" class="btn gold watch-action" data-do="${watchAction}" hidden disabled></button>
          <button id="exchange" data-pad="ride" hidden></button><div id="timer"><span id="elapsed"></span><small id="away" role="status"></small></div>${tile('pause', 'pause', g.solo ? '暂停' : '对局菜单')}</div>
      </div>
      <div class="play-area">
        <aside class="sidebar" id="player-info"></aside>
        <div class="board-frame"><canvas id="board" aria-label="${mapLabel}"></canvas><div id="flash"></div></div>
        <aside class="sidebar help" id="team"></aside>
      </div>
      ${controls}
    </div>
    <div id="result" hidden></div>`
}

function hearts(p: Player, compact = false) {
  const hp = compact || p.maxHp > (p.shield ? 3 : 5) ? '' :
    Array.from({length:p.maxHp}, (_,i) => icon('heart', i >= p.hp ? 'spent' : '')).join('')
  const count = compact ? p.hp : p.hp + '/' + p.maxHp
  return `<div class="hearts">${hp}<span class="hp-count">${icon('heart')}${count}</span>${p.shield ? '<span>' + icon('shield') + p.shield + '</span>' : ''}</div>`
}
function regroupWait(g: Game, p: Player) {
  if (p.hp || p.regroupAt <= 0 || g.phase !== 'play') return -1
  return Math.max(0, Math.ceil((p.regroupAt - g.now) / TICK))
}
function downInfo(p: Player) {
  if (!p.downCause || p.gone) return
  switch (p.downCause) {
    case 'seal': return ['边缘封锁', '封圈倒数结束前往里走，护盾挡不住封圈。']
    case 'bomb': return p.killer ? ['对手爆风', ''] : ['炸到自己', '放弹后拐弯，别沿直线跑。']
    case 'chain': return ['炸弹连爆', '附近的爆风会提前引爆炸弹。']
    case 'instant': return ['放下即炸', '等脚下的余火熄灭再放弹。']
    case 'echo': return ['回音余震', '等第二次爆风散了再走。']
    case 'barrel': return ['二次爆炸', '避开喷口和火药箱的十字爆风。']
    case 'fire': return ['红区爆风', '红格闪动时往外闪避。']
    default: return [p.downCause === 'boss' ? '撞上首领' : '撞上' + foes[p.downCause], '相撞前按闪避穿过去。']
  }
}
function teammateStatus(g: Game, p: Player) {
  if (p.gone) return '已离开'
  const wait = regroupWait(g, p)
  if (wait >= 0) return wait ? `${wait} 秒可归队` : '可归队'
  if (p.regroupAt < 0 && (g.mode !== 'story' || g.floor < storyLength)) return '过关复活'
  return '已倒下'
}
function cycleProgress(p: Player, key: 'spark' | 'feast', short = false) {
  if (key === 'feast') return (short ? '' : '还差 ') + (5 - p.kills % 5) + ' 只'
  const left = 3 - p.planted % 3
  if (left === 1) return short ? '下枚' : '下枚强化'
  return (short ? '' : '再放 ') + left + ' 枚'
}
function playerInfo(g: Game, p: Player, available: number, cool: number, afloat: boolean, charged: boolean) {
  if (!p.hp && !g.solo) {
    const next = g.mode === 'pvp' ? '等待下一回合' : p.regroupAt > 0 ? '本关限一次' :
      g.mode === 'story' && g.floor === storyLength ? '为队友加油' : '过关后复活'
    return `<div class="player-head">${icon('cat-' + p.cat)}<div><strong>${escape(p.name)}</strong>${downInfo(p)?.[0] ?? '已倒下'}</div></div>
      <div class="return-tip">${next}</div><div class="scorebox">得分 <b>${p.score}</b></div>`
  }
  const ride = p.vehicle && vehicles[p.vehicle]
  const speed = p.speed + 1 + (afloat ? 2 : p.vehicle === 'bike' ? 1 : 0)
  const cycles = p.cards.filter(key => key === 'spark' || key === 'feast').map(key =>
    `<span title="${relics[key].desc}">${icon(relics[key].icon)}<b>${cycleProgress(p, key)}</b><small>${cycleProgress(p, key, true)}</small></span>`).join('')
  return `<div class="player-head">${icon('cat-' + p.cat)}<div><strong>${escape(p.name)}</strong>${hearts(p)}</div></div>
    <div class="attributes">
      <div class="stock">${icon(p.boost || charged ? 'gold' : 'bomb')}<span>炸弹</span><b>${available}/${p.capacity}</b></div>
      <div>${icon('flame')}<span>${charged ? '下枚火力' : '火力'}</span><b class="${charged ? 'charged' : ''}">${charged ? p.fire + 2 : p.fire}</b></div>
      <div>${icon('boots')}<span>速度</span><b>${speed}</b></div>
      ${g.mode !== 'pvp' ? '<div>' + icon('star') + '<span>星屑</span><b>' + p.stars + '</b></div>' : ''}
      <div class="cool">${icon('dash')}<span>${ride ? ride.skill : '闪避'}</span><b>${cool ? cool + ' 秒' : '就绪'}</b></div>
    </div>
    ${cycles ? '<div class="cycle">' + cycles + '</div>' : ''}
    <div class="ride-info">${ride ? icon('ride-' + p.vehicle) + '<div><strong>' + ride.name + '</strong>' +
      (afloat ? '水上不能放弹' : ride.brief) + '</div>' :
      icon('paw') + '<div><strong>步行中</strong>走到载具上就能驾驶</div>'}</div>
    <div class="scorebox">得分 <b>${p.score.toString().padStart(6, '0')}</b></div>`
}

function offlineSeats(room: Room) {
  return room.seats.filter(s => !s.bot && !s.online)
}
function teamInfo(g: Game, p: Player, offline: number[]) {
  const cause = !p.hp && downInfo(p)?.[0]
  const roster = g.players.map(v => {
    const away = offline.includes(v.id)
    return `<div class="teammate${v.id === p.id ? ' self' : ''}">
    ${icon('cat-' + v.cat)}<div><strong style="color:${cats[v.cat].color}">${away && v.hp ? '<small>离线 </small>' : ''}${escape(v.name)}</strong>
    ${v.id === p.id && cause ? '<small class="down-cause">' + cause + '</small>' : ''}
    ${!v.hp || v.gone ? '<small>' + (away ? '离线' : teammateStatus(g, v)) + '</small>' : hearts(v, !p.hp)}</div>${g.mode === 'pvp' ? '<b>' + v.wins + ' 胜</b>' : ''}</div>`
  }).join('')
  const charm = Math.max(0, Math.ceil((p.charmAt - g.now) / TICK))
  const bag = (p.boost ? `<div title="剩余雷光炸弹 × ${p.boost}">${icon('gold')}<span>雷光 × </span><b>${p.boost}</b></div>` : '') +
    p.cards.map(k => {
      const r = relics[k]
      const wait = k === 'charm' && charm ? `<b>${charm}<span> 秒</span></b>` : ''
      return `<div title="${r.name}　${r.desc}">${icon(r.icon)}<span>${r.name}</span>${wait}</div>`
    }).join('')
  const region = regions[g.chapter]
  const tip = g.lamps.some(l => !l.lit) ? lampTip(g) :
    g.mode === 'endless' && g.floor > 1 ? endlessTip(g) : region.tip
  return `${g.solo ? `<h3>${icon('land-' + region.terrain)}${g.mode === 'endless' ? stageName(g.floor) : region.name}</h3><div class="mini-scene banner land${g.chapter}"></div><p>${tip}</p>` :
    '<h3>' + (g.mode === 'pvp' ? '对战比分' : '我的小队') + '</h3>' + roster}
    ${bag ? '<div class="bag">' + bag + '</div>' : ''}
    <div class="shortcuts">
      <div>${keycap('WASD','摇杆')}移动</div><div>${keycap('空格','A')}放弹</div>
      <div>${keycap('Shift','B')}${p.vehicle ? vehicles[p.vehicle].skill : '闪避'}</div><div>${keycap('E','X')}原地换乘</div><div>${keycap('Esc','Start')}菜单</div>
    </div>`
}

function reward(p: Player, key: Relic, offer?: Game) {
  switch (key) {
    case 'fire': return `爆风距离 ${p.fire} → ${p.fire + 1} 格。`
    case 'pack': return `同时放弹 ${p.capacity} → ${p.capacity + 1} 枚。`
    case 'sprint': return `步行速度 ${p.speed + 1} → ${p.speed + 2} 级。`
    case 'charge': return `强化弹 ${p.boost} → ${p.boost + 5} 枚，每枚伤害 +1。`
    case 'greed': return offer?.mode === 'story' && offer.floor === storyLength - 1 ?
      '自己拆箱掉落率 38% → 73%。最终战用不到星屑。' : relics.greed.desc
    case 'echo': return p.cards.includes('charm') ? '首爆 0.9 秒后沿原路再炸。猫爪只能挡一次。' : relics.echo.desc
    case 'charm': return p.cards.includes('echo') ? '每 12 秒挡一次自己的爆风。挡完快躲余震。' : relics.charm.desc
    case 'spark': return `每 3 枚强化一次，火力 +2、伤害 +1。${p.planted % 3 === 2 ? '下一枚就能触发' : cycleProgress(p, key) + '触发'}。`
    case 'feast': return `每击败 5 只，缺血时回 1 点。${cycleProgress(p, key)}。`
    case 'blur': return '闪避冷却减至 2.5 秒，载具技能冷却减半。无敌延长到 0.9 秒。'
    case 'bubble': {
      if (!offer) return relics[key].desc
      const shield = nextStats(p, key).shield
      const gain = shield > p.shield ? `护盾 ${p.shield} → ${shield}。` : '护盾已满。'
      return offer.mode === 'story' && offer.floor === storyLength - 1 ?
        '最终战开场' + gain : '下关' + gain + '以后每关开场补 1 层。'
    }
    case 'milk':
    case 'rest':
    case 'guard': {
      const base = nextStats(p), next = nextStats(p, key)
      const changes = []
      if (next.maxHp !== base.maxHp) changes.push(`生命 ${base.hp}/${base.maxHp} → ${next.hp}/${next.maxHp}`)
      else if (next.hp !== base.hp) changes.push(`生命 ${base.hp} → ${next.hp}`)
      if (next.shield !== base.shield) changes.push(`护盾 ${base.shield} → ${next.shield}`)
      return changes.length ? '下关' + changes.join('，') + '。' : '下关已满，无法再补充。'
    }
    default: return relics[key].desc
  }
}

const chapterSpace = matchMedia('(min-height: 670px)')
function draft(g: Game) {
  const story = g.mode === 'story' && g.floor % 3 === 0 ? regions[g.chapter].end : ''
  return panel('第 ' + g.floor + ' 关通过', 'cup', `
    ${story ? `<details class="chapter-story" ${chapterSpace.matches ? 'open' : ''}>
      <summary><span>下一章　</span>${regions[g.chapter + 1].name}</summary>
      <div class="chapter-turn"><div class="banner land${g.chapter + 1}"></div>
      <div><p>${story}</p><p>${regions[g.chapter + 1].intro}</p></div></div></details>` : ''}
    <div id="draft-body"></div>`, 'quit')
}

function draftBody(g: Game, p: Player, refreshing: boolean) {
  const { hp, maxHp, shield } = nextStats(p)
  const next = `<span class="next-health" aria-label="下关生命 ${hp} / ${maxHp}，护盾 ${shield}">
    下关 ${icon('heart')}${hp}/${maxHp} ${icon('shield')}${shield}</span>`
  const cards = p.chosen ? '' : p.options.map((key,i) => {
    const r = relics[key]
    return `<button class="relic tier${r.tier}" data-do="choose:${i}" ${refreshing ? 'disabled' : ''}>
      <small>${tiers[r.tier]}</small>${icon(r.icon)}<b>${r.name}</b><p>${reward(p, key, g)}</p><span>选取 ${keycap(String(i+1),'A')}</span></button>`
  }).join('')
  const rolls = p.skipped?.length ?? 0
  const remaining = p.chosen ? 0 : remainingRolls(g, p)
  const low = hp + shield <= 3 && !p.cards.includes('revive')
  const needSupplies = low && !p.options.some(key => {
    const next = nextStats(p, key)
    return key === 'revive' || next.hp + next.shield > hp + shield
  })
  // 两个价格各占一个位置，第一次刷新后原地连点不会花掉下一笔星屑。
  const reroll = remaining ? [1, 2].slice(0, rolls + remaining).map(i => {
    const cost = i * 3
    const active = i === rolls + 1
    const label = i === 1 ? needSupplies ? '找补给' : '刷新' : low ? '再刷含补给' : '再刷新'
    const text = i <= rolls ? '已刷新' : active && refreshing ? '刷新中…' : label + icon('star') + cost
    return `<button type="button" class="btn" data-do="choose:-${i}" aria-label="${i <= rolls ? '已刷新' : '花 ' + cost + ' 星屑' + label}"
      ${active && p.stars >= cost && !refreshing ? '' : 'disabled'}>${text}</button>`
  }).join('') : ''
  const details = p.chosen ? `<div class="empty">${icon('cat-' + p.cat)}<h3 id="draft-team"></h3></div>` :
    `<div class="relics">${cards}</div>
    <div class="split spaced"><span class="display star-count" aria-label="星屑 ${p.stars}">${icon('star')}<span>星屑</span>${p.stars}</span><div class="rerolls">${reroll}</div></div>`
  return `<div class="split draft-info">
      <h3><span>${p.chosen ? '已选遗物' : '选择遗物'}</span>${next}</h3>
      <span id="draft-clock"></span>
    </div>
    ${details}`
}

function arenaGoal(g: Game, p: Player) {
  if (g.phase === 'count') return ['飞驰过桥抢道', '走水路更快', '破箱后避开喷口', '飞跃上星纹台'][g.chapter]
  const seconds = Math.ceil((g.nextRing - g.now) / TICK) + ' 秒'
  if (g.ring < 5) return '封圈预警 ' + seconds
  if (!p.hp) return '决胜倒计时 ' + seconds
  let lead = '暂时领先'
  for (const other of g.players) {
    if (other === p) continue
    const diff = other.hp - p.hp || (other.score - other.baseScore) - (p.score - p.baseScore)
    if (diff > 0) return '暂时落后 · ' + seconds
    if (!diff) lead = '并列第一'
  }
  return lead + ' · ' + seconds
}

function roundScores(g: Game) {
  const timed = g.players.filter(v => v.hp).length > 1
  const rows = g.players.map(v => {
    const killer = !v.gone && v.killer && g.players.find(p => p.id === v.killer)
    const reason = downInfo(v)?.[0]
    const cause = killer ? `<small class="knockout" aria-label="被${escape(killer.name)}击倒">被${icon('cat-' + killer.cat)}击倒</small>` :
      reason ? '<small class="knockout">' + reason + '</small>' : ''
    const stats = timed && v.hp ? '<small>' + icon('heart') + v.hp + ' · ' + (v.score - v.baseScore) + ' 分</small>' : cause
    return `<div>${icon('cat-' + v.cat)}<span>${escape(v.name)}</span>${stats}<strong>${v.gone ? '已离开' : v.wins + ' 胜'}</strong></div>`
  })
  return (timed ? '<p class="center">时间到，先比剩余生命，再比本回合得分</p>' : '') +
    '<div class="round-scores">' + rows.join('') + '</div>'
}

function finalScores(g: Game, me: Player) {
  const time = clock(g.elapsed / TICK)
  if (g.solo || g.mode === 'pvp') return `<div class="stats spaced">
    <div><b>${me.score}</b>得分</div><div><b>${me.kills}</b>击败</div><div><b>${time}</b>用时</div></div>`
  const rows = g.players.map(p => {
    const self = p.id === me.id
    const tag = self ? '<small>我</small>' : p.gone ? '<small>已离开</small>' : ''
    return `<tr${self ? ' class="self"' : ''}>
      <th scope="row"><div>${icon('cat-' + p.cat)}<span class="crew-name">${escape(p.name)}</span>${tag}</div></th>
      <td>${p.kills}</td><td>${p.score}</td></tr>`
  })
  return `<table class="crew-scores" aria-label="小队战绩">
    <thead><tr><th>用时 ${time}</th><th>击败</th><th>得分</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table>`
}

function finish(g: Game, p: Player, host: boolean) {
  const pvp = g.mode === 'pvp'
  const won = pvp ? p.id === g.winner : g.mode === 'story' && g.cleared === storyLength
  const victor = g.players.find(v => v.id === g.winner)
  const title = won ? (pvp ? '竞技胜利' : '群岛重燃') : pvp ? (victor ? escape(victor.name) + ' 获胜' : '平局') : '冒险结束'
  const story = won && !pvp ? '<p class="tale">' + regions[g.chapter].end + '</p>' :
    pvp ? roundScores(g) :
    g.mode === 'story' ? '<p class="center">止步第 <strong>' + g.floor + '</strong> 关 · ' + stageName(g.floor) + '</p>' :
    '<p class="center">本次冒险通过了 <strong>' + g.cleared + '</strong> 关</p>'
  const retry = g.mode === 'story' && !won ? g.chapter : 0
  const down = !pvp && !won && downInfo(p)
  const advice = down ? `<p class="down-tip"><strong>${down[0]}</strong>${down[1]}</p>` : ''
  const again = g.mode === 'story' ? '从第 ' + (retry * 3 + 1) + ' 关再战' : '再来一局'
  const buttons = g.solo ? button('home', '主菜单') + button('again:' + retry, again, 'gold') :
    button('leave', '退出房间') + (host ? button('back', '返回房间', 'gold') : '<span class="sub">等待房主返回房间</span>')
  const scene = won && !pvp ? '<div class="ending"><img src="/common/art/ending.webp" alt="四名伙伴并肩望向重燃的星火灯塔"></div>' :
    '<div class="result-cat">' + icon('cat-' + (victor?.cat ?? p.cat)) + '</div>'
  return panel(title, won ? 'cup' : 'cat-' + p.cat, `
    <div class="outcome scroll"><div>${scene}${story}${advice}</div>${finalScores(g, p)}</div>
    <div class="actions">${buttons}</div>`, '')
}

export function menu(g: Game) {
  return panel(g.solo ? '已暂停' : '对局菜单', 'pause', `
    <div class="pause-actions">
      <p class="sub center">${modes[g.mode]} · ${heading(g)} · <span id="menu-score"></span> 分</p>
      ${g.solo ? '' : '<p class="center"><strong>对局仍在继续，' + (g.mode === 'pvp' ? '所有人离开后暂停' : '场上队员都离线后暂停') + '</strong></p>'}
      <div class="actions">${button('resume', '继续游戏', 'gold')}${button('save', '保存并离开', 'blue')}</div>
      <div class="actions">${button('guide','手册','', 'book')}${button('settings','设置','', 'gear')}</div>
      <div class="actions">${button('quit', g.solo ? '放弃本局' : '放弃席位', 'danger')}</div>
    </div>
    <div class="pause-info scroll" role="region" aria-label="战局详情" tabindex="0"></div>`, 'resume')
}

// 联机打开菜单时战斗仍在继续。只更新详情，保留滚动位置与当前按钮的焦点。
export function updateMenu(dialog: HTMLElement, g: Game, p: Player, room: Room) {
  const score = dialog.querySelector('#menu-score')!
  if (score.textContent !== String(p.score)) score.textContent = String(p.score)
  const info = dialog.querySelector<HTMLElement>('.pause-info')!
  const offline = offlineSeats(room)
  const key = [p.vehicle, p.boost, p.planted, p.kills, p.cards, g.lamps.some(l => !l.lit), g.players.map(v => v.gone), offline.map(s => s.id)].join()
  if (info.dataset.state === key) return
  info.dataset.state = key
  const scroll = info.scrollTop
  const bag = p.cards.map(key => `<div class="tip">${icon(relics[key].icon)}<p><strong>${relics[key].name}</strong>　${reward(p, key)}</p></div>`).join('')
  info.innerHTML = `
    ${offline.length ? '<p class="tale"><strong>暂时离线</strong>　' + offline.map(s => escape(s.name)).join('、') + '</p>' : ''}
    ${g.mode === 'pvp' ? '<div class="pause-scores">' + g.players.map(v =>
      `<div>${icon('cat-' + v.cat)}<span>${escape(v.name)}</span><strong>${v.gone ? '已离开' : v.wins + '胜'}</strong></div>`
    ).join('') + '</div>' : ''}
    ${g.lamps.some(l => !l.lit) ? `<p class="tale">${lampTip(g)}</p>` : ''}
    ${!g.solo && g.mode !== 'pvp' ? `<p class="tale">点地图给队友标记，按 ${keycap('Q', 'Y')} 标记脚下。倒下后也能指路。</p>` : ''}
    ${g.mode === 'endless' ? '<p class="tale"><strong>' + mutators[g.modifier] + '</strong>　' + endlessTip(g) + '</p>' : ''}
    <p class="tale"><strong>${g.mode === 'endless' ? stageName(g.floor) : regions[g.chapter].name}</strong>　${regions[g.chapter].tip}</p>
    ${p.vehicle ? '<p class="tale"><strong>' + vehicles[p.vehicle].name + '</strong>　' + vehicleTip(vehicles[p.vehicle], p.cards.includes('blur')) + '</p>' : ''}
    ${p.boost ? '<p class="center">剩余雷光炸弹 × ' + p.boost + '</p>' : ''}
    ${bag ? '<h3>持有的遗物</h3>' + bag : ''}`
  if (scroll) info.scrollTop = scroll
}
export function match(root: HTMLElement, initial: Game, id: number, send: (r: Request) => boolean,
  change: (g: Game) => void, currentRoom: () => Room) {
  let state = initial
  let lastRoom: Room, offline: number[] = []
  let paused = false, closed = false, disconnected = false, still = ''
  let mark = performance.now()
  let lastEvent = 0, currentPhase = '', level = '', values = '', result = '', roster = '', clockKey = '', mission = ''
  let dashFill = -1, bombFill = -1
  let blockedUntil = 0
  let paint: ReturnType<typeof board>
  const me = () => localPlayer(state, id)
  let seq = 0, pauseRequests = 0, heldDir = -1
  let pendingRoll = 0, offer = ''
  let local = localMotion(state, me(), mark)
  let remote = remoteMotion(state, id, mark)
  const signals = new Map<number, { cell: number, until: number }>()
  function signal(index = -1) {
    if (!state.solo && state.mode !== 'pvp' && state.phase === 'play' && !paused && !disconnected) {
      send({ op: 'signal', index })
    }
  }
  function resetMotion(p = me()) {
    local = localMotion(state, p, mark)
    remote = remoteMotion(state, id, mark)
  }
  function progress(selector: string, done: number) {
    const value = done * 100 / TICK + '%'
    for (const bar of root.querySelectorAll<HTMLElement>(selector)) bar.style.setProperty('--fill', value)
  }
  const el = (s: string) => root.querySelector<HTMLElement>('#' + s)!
  function show(g: Game, p: Player, cell: number, { available, refillTicks, risk, seal }: ReturnType<typeof bombStock>) {
    const stage = g.floor + '-' + g.round
    if (level !== stage) {
      level = stage
      blockedUntil = 0
      root.innerHTML = banner(g)
      const canvas = el('board') as HTMLCanvasElement
      if (!g.solo && g.mode !== 'pvp') {
        canvas.style.cursor = 'crosshair'
        // 按着方向盘时，第二根手指点地图不会产生 click。
        canvas.onpointerdown = e => {
          if (e.button !== 0) return
          const rect = canvas.getBoundingClientRect()
          const x = Math.floor((e.clientX - rect.left) * W / rect.width)
          const y = Math.floor((e.clientY - rect.top) * H / rect.height)
          signal(x + W * y)
        }
      }
      paint = board(canvas, !!g.tutorial, signals)
      roster = values = result = clockKey = mission = ''
      score(g)
    }
    if (currentPhase !== g.phase) {
      currentPhase = g.phase
      if (currentPhase === 'play') sfx('go')
      if (currentPhase === 'over') {
        score()
        if (g.tutorial) sfx(g.tutorial === 'hit' || !p.hp ? 'lose' : 'clear')
        else if (g.mode === 'pvp') sfx(g.winner === id ? 'clear' : g.winner === -1 ? 'tap' : 'lose')
        else if (g.mode !== 'story' || g.cleared !== storyLength) sfx('lose')
      }
      change(g)
    }
    const cool = Math.max(0, Math.ceil((p.dash - g.now) / TICK))
    const refill = Math.ceil(refillTicks / TICK)
    const afloat = g.grid[cell] === '~'
    const exchange = exchangeAt(g, p)
    const wait = regroupWait(g, p)
    const attrs = [p.shield, p.hp, p.fire, p.capacity, p.speed, p.stars, p.score, cool, p.boost, p.vehicle,
      p.planted, p.kills, afloat, exchange?.kind, available, refill, risk, wait, disconnected, g.speed, g.phase,
      g.tutorial && [g.tutorial, cell, p.face, g.fires.length, g.grid.indexOf('+'), p.inv > g.now]].join()
    if (values !== attrs) {
      values = attrs
      dashFill = bombFill = -1
      const charged = p.planted % 3 === 2 && p.cards.includes('spark')
      const skill = p.vehicle ? vehicles[p.vehicle].skill : '闪避'
      const dodge = el('skill')
      dodge.innerHTML = icon(p.vehicle ? 'ride-' + p.vehicle : 'dash') + (cool ? cool + '秒' : skill)
      dodge.classList.toggle('cooling', cool > 0)
      dodge.setAttribute('aria-label', cool ? skill + '还需' + cool + '秒' : skill)
      if (g.tutorial === 'driving') {
        const swap = el('swap') as HTMLButtonElement
        swap.disabled = !exchange
        swap.innerHTML = icon('ride-' + (exchange?.kind ?? 'skiff')) + '<span>换乘</span>'
      }
      if (g.tutorial === 'driving' || g.tutorial === 'dodge') {
        teach(root, g, p, cell, cool)
        return
      }
      const plant = el('plant') as HTMLButtonElement
      plant.disabled = afloat
      plant.classList.toggle('cooling', !afloat && !available)
      plant.classList.toggle('charged', charged && !afloat && !!available)
      plant.classList.toggle('risky', !!risk)
      plant.innerHTML = icon(risk ? 'hot' : charged || p.boost ? 'gold' : 'bomb') + '<span>' + (afloat ? '上岸放弹' : refill ? refill + '秒' : risk || '放弹') + '</span>'
      plant.setAttribute('aria-label', afloat ? '上岸放弹' : refill ? '放弹还需' + refill + '秒' :
        (charged ? '放置陨星炸弹' : '放弹') + (risk ? '，' + risk : '') + '，剩余' + available + '枚')
      plant.dataset.stock = p.capacity > 1 && available && !afloat ? String(available) : ''
      if (g.tutorial) {
        teach(root, g, p, cell, cool)
        return
      }
      root.querySelector('.battle')!.classList.toggle('spectating', !p.hp && !g.solo)
      el('player-info').innerHTML = playerInfo(g, p, available, cool, afloat, charged)
      const watch = root.querySelector<HTMLButtonElement>('.watch-action')!
      const practice = watch.id === 'speed'
      watch.hidden = practice ? !!p.hp || g.phase !== 'play' : wait < 0
      watch.disabled = watch.hidden || wait > 0 || disconnected
      if (practice) {
        root.querySelector('.watching')!.textContent = g.speed ? '4 倍快进' : '观战中'
        watch.innerHTML = (g.speed ? '原速' : '快进') + keycap('R', 'A')
        watch.setAttribute('aria-label', g.speed ? '恢复原速' : '4 倍快进')
      } else if (wait >= 0) {
        watch.innerHTML = '归队' + (wait ? `<small>${wait} 秒</small>` : keycap('R', 'A'))
        watch.setAttribute('aria-label', wait ? `${wait} 秒后可归队` : '归队，恢复 2 点生命')
      }
      el('exchange').hidden = !exchange
      if (exchange) {
        el('exchange').innerHTML = icon('ride-' + exchange.kind) + '换乘' + keycap('E','X')
        el('exchange').setAttribute('aria-label', '换乘' + vehicles[exchange.kind].name)
      }
    }
    if (g.tutorial) return
    const unlit = g.lamps.filter(l => !l.lit).length
    const team = g.players.map(v => v.hp + '-' + v.shield + '-' + v.wins + '-' + v.gone + '-' + regroupWait(g, v)).join() + p.cards.join() + unlit +
      '-' + p.vehicle + '-' + p.boost + '-' + Math.max(0, Math.ceil((p.charmAt - g.now) / TICK))
    const room = currentRoom()
    if (team !== roster || room !== lastRoom) {
      lastRoom = room
      offline = offlineSeats(room).map(s => s.id)
      roster = team
      el('away').textContent = offline.length ? offline.length + '人离线' : ''
      if (g.mode === 'pvp') root.querySelector('.my-wins')!.textContent = '已胜 ' + p.wins + ' / 2'
      const sidebar = el('team')
      const scroll = sidebar.scrollTop
      sidebar.innerHTML = teamInfo(g, p, offline)
      if (scroll) sidebar.scrollTop = scroll
    }
    const boss = g.enemies.find(e => e.kind === 'boss')
    // 按首领的判定格看爆风。最后一盏点亮的这帧已经能打中首领。
    if (unlit && boss && g.fires.some(f => f.owner !== -1 && f.cells.includes(actorCell(boss, g.now)))) {
      blockedUntil = g.now + TICK
    }
    const aim = seal ? Math.ceil((seal.time - g.now) / TICK) + ' 秒后封圈' :
      g.mode === 'pvp' ? arenaGoal(g, p) :
      unlit && g.now < blockedUntil ? '护盾抵挡 还差' + unlit + '盏' :
      unlit ? '爆风点灯　' + (g.lamps.length - unlit) + ' / ' + g.lamps.length :
      boss ? regions[g.chapter].boss + ' ' + boss.hp + '/' + boss.maxHp + (g.enemies.length > 1 ? '　小怪 ' + (g.enemies.length - 1) : '') :
      g.floor % 3 === 0 && g.enemies.length ? '还剩 ' + g.enemies.length + ' 只小怪' : '剩余怪物　' + g.enemies.length
    if (mission !== aim) {
      mission = aim
      el('mission').textContent = aim
      el('mission').classList.toggle('urgent', !!seal)
    }
    const sec = clock(g.elapsed / TICK)
    if (sec !== clockKey) { el('elapsed').textContent = sec; clockKey = sec }
    const overlay = el('result')
    const remaining = Math.ceil((g.until - g.now) / TICK)
    const signature = [g.phase, g.phase === 'draft' && chapterSpace.matches,
      g.phase === 'over' && room.host === id, g.phase === 'count' ? remaining : ''].join()
    if (signature !== result) {
      result = signature
      offer = ''
      const flash = el('flash')
      flash.innerHTML = ''
      overlay.hidden = g.phase === 'play' || g.phase === 'count'
      root.querySelector<HTMLElement>('.battle')!.inert = !overlay.hidden
      if (g.phase === 'count') {
        const x = floorX(p.cell), y = floorY(p.cell)
        const origin = g.solo ? '' : `<div class="start-here ${y === 1 ? 'north' : 'south'} ${x === 1 ? 'west' : 'east'}"
          style="left:${(x + .5) * 100 / W}%;top:${(y + .5) * 100 / H}%"><span>我</span></div>`
        flash.innerHTML = origin + `<div class="countdown"><small>${openingTip(g, p)}</small>${remaining}</div>`
      } else if (!overlay.hidden) {
        const winner = g.players.find(v => v.id === g.winner)
        const html = g.phase === 'round' ? panel(winner ? escape(winner.name) + ' 赢得本回合' : '本回合平局', 'cup',
          roundScores(g) + `<p class="center">先赢两回合获胜 · 下回合去${regions[(g.chapter + 1) % regions.length].name}</p>`, '') : g.phase === 'draft' ? draft(g) : finish(g, p, room.host === id)
        const victory = g.mode === 'story' && g.cleared === storyLength
        overlay.innerHTML = `<div class="cover"><section role="dialog" aria-modal="true" class="panel ${g.phase}${victory ? ' victory' : ''}">${html}</section></div>`
      }
    }
    if (g.phase !== 'draft') return
    // 等本人的新遗物真正显示后才接受序号，队友先选好不影响本人的选择。
    const rolls = p.skipped?.length ?? 0
    if (rolls >= pendingRoll || p.chosen) pendingRoll = 0
    const cards = [p.chosen, rolls, pendingRoll].join()
    if (cards !== offer) {
      // 刷新保留章节故事的开合，避免卡片跳到原来刷新按钮的位置。
      offer = cards
      el('draft-body').innerHTML = draftBody(g, p, pendingRoll > 0)
    }
    if (!g.solo) {
      const timer = el('draft-clock')
      const label = p.chosen ? '最多等 ' + remaining + ' 秒' : remaining + '秒后自动选' + relics[p.options[p.autoPick ?? 0]].name
      if (timer.textContent !== label) timer.textContent = label
      if (p.chosen) {
        const members = g.players.filter(v => !v.gone)
        const waiting = members.filter(v => !v.chosen)
        const team = el('draft-team')
        const text = waiting.length && waiting.every(v => offline.includes(v.id)) ?
          waiting.length + ' 人离线，倒计时后自动选' : '等待队友选择 ' + (members.length - waiting.length) + ' / ' + members.length
        if (team.textContent !== text) team.textContent = text
      }
    }
  }
  function frame(time: number) {
    if (closed) return
    const g = state, p = me()
    const stopped = paused || disconnected || (g.phase !== 'play' && g.phase !== 'count')
    const moving = !stopped && g.phase === 'play'
    const at = moving && p.hp ? local.frame(time) : undefined
    const cell = at ? cellAt(at) : actorCell(p, g.now)
    const warningTick = at ? local.warningTick : g.now
    const stock = bombStock(g, p, cell, prefs.preview, warningTick)
    show(g, p, cell, stock)
    const feedback = lastEvent === g.serial ? undefined : battleFeedback(g, p, lastEvent)
    if (feedback) {
      for (const cue of feedback.sounds) sfx(cue)
      lastEvent = g.serial
    }
    if (!stopped || still !== g.phase) {
      // 战斗计时跟随服务端，步态和水波等循环动画跟随屏幕刷新。
      const extra = stopped ? 0 : Math.min(g.speed ?? 2, Math.max(0, time - mark) * TICK * (g.speed ?? 1) / 1000)
      if (moving) remote.frame(time)
      paint(g, id, {
        tick: g.now + extra, warningTick, cycle: time * TICK / 1000,
        impact: feedback?.impact, risk: stock.risk, blocked: g.now < blockedUntil,
      }, at, moving ? remote : undefined)
      still = stopped ? g.phase : ''
    }
    // 画完战场再更新最后一秒的进度，避免画布排字时同步计算新样式。暂停和断流都停在确认帧。
    const dash = lastSecond(p.dash - g.now), bomb = lastSecond(stock.refillTicks)
    if (dashFill !== dash) {
      dashFill = dash
      progress('#skill, .attributes .cool', dash)
    }
    if (bombFill !== bomb) {
      bombFill = bomb
      progress('#plant, .attributes .stock', bomb)
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  return {
    get state() { return state },
    get me() { return me() },
    get paused() { return paused },
    get disconnected() { return disconnected },
    signal,
    showSignal(cat: number, cell: number, until: number) {
      // 同一格只留最后一面旗，避免多人指向同一辆车时边框叠在一起。
      for (const [other, flag] of signals) if (flag.cell === cell) signals.delete(other)
      signals.set(cat, { cell, until })
    },
    snapshot(g: Game) {
      const previous = state
      state = g
      mark = performance.now()
      // 过关时发出的暂停可能已错过战斗阶段。单人选遗物不限时，服务端不会再回执暂停。
      if (g.solo && g.phase === 'draft') {
        paused = false
        pauseRequests = 0
      }
      if (disconnected || previous.floor !== g.floor || previous.round !== g.round) {
        signals.clear()
        pendingRoll = 0
        disconnected = false
        resetMotion()
      } else if (!paused && (g.phase === 'count' || g.phase === 'play')) {
        // 归队后从新落点开始，倒下前尚未确认的移动或放弹不能重演。
        if (!localPlayer(previous, id).hp && me().hp) local = localMotion(g, me(), mark)
        else if (!pauseRequests) local.snapshot(g, me(), mark)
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
      // 离线期间换向或松手再按是一次新输入，只有从断线前一直按住的方向才续走。
      if (dir !== heldDir) heldDir = -1
      if (paused || disconnected || !me().hp || (state.phase !== 'play' && state.phase !== 'count')) return
      if (action === 'hold' && dir !== heldDir) action = undefined
      if (send({ op: 'input', seq: ++seq, dir, action })) {
        heldDir = dir
        local.input(seq, dir, performance.now(), action)
      }
    },
    pick(index: number) {
      if (paused || disconnected || pendingRoll || state.phase !== 'draft' || me().chosen) return
      if (send({ op: 'choose', index }) && index < 0) pendingRoll = -index
    },
    stop() { closed = true },
  }
}
