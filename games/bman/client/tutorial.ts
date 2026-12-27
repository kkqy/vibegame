import { type Game, type Player, W, floorX, floorY, offsets } from '../shared/world.ts'
import { vehicles } from '../shared/content.ts'
import type { Lesson } from '../shared/protocol.ts'
import { walkable } from '../shared/combat.ts'
import { icon } from './art.ts'
import { keycap, tile } from './menu.ts'
import { button, panel } from './panels.ts'

export function lessonInfo(kind: Game['tutorial']): { op: Lesson, title: string, tip: string } {
  switch (kind) {
    case 'lights': return {
      op: 'lights', title: '点灯练习',
      tip: '向右走到星纹台，放一枚炸弹。向左退到底，再往上走。斜角爆风会点亮两盏灯，破除护盾。',
    }
    case 'driving': return {
      op: 'driving', title: '载具练习',
      tip: '向右走，捡起钻头车破箱。往下开，停在气垫艇上换乘。开进水道，向右飞跃到星纹台。',
    }
    case 'dodge': return {
      op: 'dodge', title: '闪避练习',
      tip: '按住向右，同时按闪避。一直向右走，穿过果冻怪，站上星纹台再松手。',
    }
    default: return {
      op: 'tutorial', title: '新手练习',
      tip: '先往下走到底，再向右走到木箱旁。放弹后向上走到底，右转骑上摩托，朝空路飞驰。',
    }
  }
}

export function training(controls: string, kind: Game['tutorial']) {
  const driving = kind === 'driving', dodge = kind === 'dodge', lights = kind === 'lights'
  const goals = lights ? `
    <span id="star-bomb">${icon('land-star')}放弹</span>
    <span id="two-lamps">${icon('lamp')}点双灯</span>` : dodge ? `
    <span id="use-skill">${icon('dash')}闪避</span>
    <span id="reach-star">${icon('land-star')}到达星纹台</span>` : `
    <span id="break-box">${icon(driving ? 'ride-drill' : 'bomb')}破箱</span>
    <span id="get-${driving ? 'skiff' : 'bike'}">${driving ? icon('ride-skiff') + '换乘' : icon('ride-bike') + '骑车'}</span>
    <span id="use-skill">${icon('dash')}${driving ? '飞跃' : '飞驰'}</span>`
  return `<div class="battle-bg ${lights ? 'land3' : driving ? 'land1' : ''}"></div>
    <div class="training">
      <div class="training-head">
        <strong>${lessonInfo(kind).title}</strong>
        <div class="goals">${goals}</div>
        ${tile('pause', 'pause', '暂停练习')}
      </div>
      <div id="lesson" role="status"></div>
      <div class="training-field">
        <canvas id="board" aria-label="练习岛"></canvas>
        <div id="route" aria-hidden="true">${icon('arrow')}</div>
      </div>
      <div class="training-keys">
        <span>${keycap('方向键','摇杆')}移动</span>
        ${dodge ? '' : '<span>' + (driving ? keycap('E','X') + '换乘' : keycap('空格','A') + '放弹') + '</span>'}
        <span>${keycap('Shift','B')}<span id="dash-name">闪避</span></span>
      </div>
      ${controls}
    </div><div id="result" hidden></div>`
}

type Step = { text: string, dir?: number, action?: string, risk?: boolean, target?: number }

function dodgeStep(g: Game, p: Player, cool: number): Step {
  const target = 2 * W + 5
  if (!cool) return { dir: 1, action: 'dash', target, text: '按住向右，同时按闪避' }
  if (p.inv > g.now || p.to === target) return { dir: 1, target, text: '别松手，一直向右走！' }
  return { risk: true, text: '先停下，等 ' + cool + ' 秒再闪避' }
}

function inBlast(g: Game, cell: number) {
  return g.bombs.some(b => b.cell === cell || b.cells?.includes(cell)) || g.fires.some(f => f.cells.includes(cell))
}

function lightStep(g: Game, cell: number, lit: boolean): Step {
  const star = 2 * W + 3
  const x = floorX(cell), y = floorY(cell)
  if (g.bombs.length || g.fires.length) {
    const risk = inBlast(g, cell)
    if (!risk) return { text: lit ? '双灯点亮，护盾消失！' : '这里安全，等爆风散去' }
    if (g.bombs[0]?.cell !== star && !lit) return { risk, text: '快躲开爆风，等会儿去星纹台' }
    if (x === 1) return { risk, dir: 0, text: '现在向上拐，离开爆风！' }
    return { risk, dir: 3, text: y === 2 ? '向左走到底，再向上拐！' : '斜角也会炸，继续往左！' }
  }
  if (cell === star) return { action: 'bomb', text: '在星纹台放弹，点亮斜角双灯' }
  if (y !== 2) return { dir: y === 1 ? 2 : 0, text: '先回到中间的小路' }
  return { dir: 1, target: star, text: '向右走到底，站上星纹台' }
}

function drivingStep(p: Player, cell: number, broken: boolean, cool: number, canSwap: boolean): Step {
  const x = floorX(cell), y = floorY(cell)
  if (!p.vehicle) return { dir: 1, target: W + 2, text: '向右走，拾取钻头车' }
  if (x < 2 && !broken) return { dir: 1, text: '向右开到木箱旁' }
  if (!broken) return cool ? { text: '破箱还要等 ' + cool + ' 秒' } :
    { dir: 1, action: 'dash', target: W + 3, text: '按住向右，同时按破箱' }
  if (x < 3) return { dir: 1, text: '向右开到路口' }
  if (p.vehicle === 'drill') {
    if (y === 1) return { dir: 2, text: '向下开，停在气垫艇上' }
    return canSwap ? { action: 'ride', text: '按换乘，换上气垫艇' } : { text: '停在气垫艇上' }
  }
  if (y < 3) return { dir: 2, text: '向下开进水道' }
  if (cool) return { dir: 1, target: 3 * W + 5, text: '换车后还要等 ' + cool + ' 秒才能飞跃' }
  return { dir: 1, action: 'dash', target: 3 * W + 5, text: '按住向右，同时按飞跃' }
}

// 练习岛的左上角与首关同向。不限制先骑车还是先拆箱。
function basicStep(g: Game, p: Player, cell: number, broken: boolean, cool: number): Step {
  const stand = 3 * W + 3
  const x = floorX(cell), y = floorY(cell)
  let dir = -1, action = '', text = ''
  const risk = inBlast(g, cell)
  if (g.bombs.length || g.fires.length) {
    if (!risk) text = '这里安全，等爆风散去'
    else if (g.bombs.length === 1 && g.bombs[0].cell === stand && x === 3) {
      dir = y === 1 ? 1 : 0
      text = y === 1 ? '现在右转，离开爆风！' : '向上走到底，再向右拐！'
    } else text = '快拐个弯，躲开十字爆风！'
  } else if (!broken && cell === stand) {
    action = 'bomb'
    text = '放弹，向上走到底再右转'
  } else if (!broken) {
    dir = (x === 1 && y < 3) || x === 3 ? 2 : x < 3 ? 1 : 3
    text = dir === 2 ? '向下走到底，靠近木箱' : dir === 1 ? '向右走到木箱旁' : '向左走到石柱旁'
  } else if (!p.vehicle) {
    dir = y === 1 ? 1 : x === 3 || y === 2 ? 0 : x < 3 ? 1 : 3
    text = '走到摩托上，自动骑车'
  } else if (cool) {
    text = '朝空路飞驰，冷却还剩 ' + cool + ' 秒'
  } else {
    dir = walkable(g.grid[cell + offsets[p.face]]) ? p.face :
      y === 1 ? (x > 3 ? 3 : 1) : y === 2 ? 0 : x > 2 ? 3 : 1
    action = 'dash'
    text = '按住向' + ['上','右','下','左'][dir] + '，同时按飞驰'
  }
  return { dir, action, text, risk }
}

export function teach(root: HTMLElement, g: Game, p: Player, cell: number, cool: number) {
  const el = (id: string) => root.querySelector<HTMLElement>('#' + id)!
  const driving = g.tutorial === 'driving', dodge = g.tutorial === 'dodge', lights = g.tutorial === 'lights'
  const lit = lights && g.lamps.every(l => l.lit)
  const broken = !g.grid.includes('+')
  if (lights) {
    el('star-bomb').classList.toggle('done', lit || g.bombs.some(b => g.grid[b.cell] === 's'))
    el('two-lamps').classList.toggle('done', lit)
  } else if (dodge) {
    el('use-skill').classList.toggle('done', p.dash > 0)
    el('reach-star').classList.toggle('done', g.grid[p.cell] === 's')
  } else {
    const dashed = driving ? g.phase === 'over' : g.tutorial === 'ride' || g.tutorial === 'done'
    el('break-box').classList.toggle('done', broken)
    el(driving ? 'get-skiff' : 'get-bike').classList.toggle('done', driving ? p.vehicle === 'skiff' : !!p.vehicle)
    el('use-skill').classList.toggle('done', dashed)
  }
  el('dash-name').textContent = cool ? cool + ' 秒' : p.vehicle ? vehicles[p.vehicle].skill : '闪避'
  if (g.phase === 'over') {
    const success = driving || g.tutorial === 'done' || (dodge || lights) && p.hp > 0
    const lesson = lessonInfo(g.tutorial).op
    const text = lights ? (success ? '双灯齐亮，护盾消失！正式闯关时也可以直接在灯上放弹，破盾后再攻击首领。' :
      '星纹台的爆风还能打到四个斜角。放弹后向左退到底，再转弯。') :
      driving ? '钻头车破箱，气垫艇跨崖！换乘时，原来的车会留在地上。' :
      dodge ? (success ? '闪避时可以短暂穿过怪物。看到红爪，按住方向闪避，一直走到安全的地方。' :
        '碰到果冻怪了。按住向右，同时按闪避，走到星纹台再松手。') :
      success ? '炸开木箱，避开爆风，学会了摩托飞驰！' :
        '站在直线上仍会被炸到。在木箱左边放弹，往上走到底，再向右拐。'
    const actions = success ? button(lesson, '再练一次') + button('firstStage', '挑战首关', 'gold') :
      button('home', '主菜单') + button(lesson, '再试一次', 'gold')
    const next = g.tutorial === 'done' ?
      `<div class="actions">${button('dodge', '闪避练习', '', 'dash')}${button('driving', '载具练习', '', 'ride-skiff')}</div>` :
      dodge && success ? button('driving', '练习换乘和飞跃', 'full spaced', 'ride-skiff') :
      driving ? button('lights', '练习星纹台点灯', 'full spaced', 'lamp') : ''
    const html = panel(success ? '练习完成' : dodge ? '没能避开果冻怪' : '被爆风击中了', success ? 'cup' : dodge ? 'slime' : 'hot',
      `<p>${text}</p><div class="actions">${actions}</div>${next}`, 'home')
    el('route').hidden = true
    el('lesson').textContent = success ? '全部完成！' : dodge ? '再试试闪避' : '再试试拐弯'
    root.querySelector<HTMLElement>('.training')!.inert = true
    const result = el('result')
    result.innerHTML = `<div class="cover"><section class="panel" role="dialog" aria-modal="true">${html}</section></div>`
    result.hidden = false
    result.querySelector<HTMLButtonElement>('.gold')!.focus({ preventScroll: true })
    return
  }
  const swap = el('swap') as HTMLButtonElement
  const { text, dir = -1, action, risk = false, target } = lights ? lightStep(g, cell, lit) : dodge ? dodgeStep(g, p, cool) :
    driving ? drivingStep(p, cell, broken, cool, !swap.disabled) : basicStep(g, p, cell, broken, cool)
  const hint = el('lesson')
  hint.classList.toggle('urgent', risk)
  if (hint.textContent !== text) hint.textContent = text
  const route = el('route')
  route.hidden = dir === -1
  if (dir !== -1) {
    const dest = target ?? cell + offsets[dir]
    route.style.left = (floorX(dest) + .5) / 7 * 100 + '%'
    route.style.top = (floorY(dest) + .5) / 5 * 100 + '%'
    route.style.setProperty('--turn', (dir - 1) * 90 + 'deg')
    route.classList.toggle('pickup', target !== undefined || g.vehicles.some(v => v.cell === dest))
  }
  root.querySelectorAll('.dir').forEach((node, i) => node.classList.toggle('suggested', dir === i))
  if (driving) swap.classList.toggle('suggested', action === 'ride')
  else if (!dodge) el('plant').classList.toggle('suggested', action === 'bomb')
  el('skill').classList.toggle('suggested', action === 'dash')
}
