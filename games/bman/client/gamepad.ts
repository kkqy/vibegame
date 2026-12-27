import type { Action } from '../shared/protocol.ts'
import { wake } from './sound.ts'

// 标准手柄的十字键按上、下、左、右编号，游戏里方向按顺时针排列。
const cross = [1 << 12, 1 << 15, 1 << 13, 1 << 14]
const A = 1, B = 2, X = 4, Y = 8, Start = 1 << 9
function direction(pad: Gamepad, last: number, held: number, pressed: number) {
  // 十字键换向常会短暂同时按住两个键。先响应新按下的键，松开后接回旧方向。
  const next = cross.findIndex(bit => pressed & bit)
  if (next !== -1) return next
  if (last !== -1 && held & cross[last]) return last
  const key = cross.findIndex(bit => held & bit)
  if (key !== -1) return key
  const [x, y] = pad.axes
  const ax = Math.abs(x), ay = Math.abs(y)
  if (Math.max(ax, ay) < (last < 0 ? .4 : .3)) return -1
  const h = x > 0 ? 1 : 3, v = y > 0 ? 2 : 0
  if (Math.abs(ax - ay) < .12 && (last === h || last === v)) return last
  return ax >= ay ? h : v
}

// 选猫和遗物在横、竖屏的排列不同。优先走到同一行或同一列最近的按钮。
function neighbor(root: HTMLElement, from: HTMLElement, dir: number) {
  const horizontal = dir === 1 || dir === 3
  const forward = dir === 1 || dir === 2
  const a = from.getBoundingClientRect()
  let best: HTMLElement | undefined, distance = Infinity, aligned = false
  for (const el of root.querySelectorAll<HTMLElement>('button:enabled, input:enabled, summary')) {
    if (el === from || !el.offsetWidth) continue
    const b = el.getBoundingClientRect()
    const gap = horizontal ? forward ? b.left - a.right : a.left - b.right
      : forward ? b.top - a.bottom : a.top - b.bottom
    if (gap < -1) continue
    const offset = horizontal ? Math.abs(a.top + a.bottom - b.top - b.bottom)
      : Math.abs(a.left + a.right - b.left - b.right)
    const same = offset < (horizontal ? a.height + b.height : a.width + b.width)
    const cost = gap + (same ? offset * .01 : offset)
    if (aligned && !same || aligned === same && cost >= distance) continue
    best = el
    distance = cost
    aligned = same
  }
  return best
}

function menu(dir: number, confirm: boolean) {
  const root = document.querySelector<HTMLElement>('#veil:not([hidden])') ??
    document.querySelector<HTMLElement>('#result:not([hidden])') ?? document.getElementById('main')!
  let current = root.querySelector<HTMLElement>('button:focus:enabled, input:focus, summary:focus')
  if (!current) {
    current = root.querySelector<HTMLElement>('.mode-row.selected button, .save-row, .relic:enabled, .switch, .btn.gold:enabled') ??
      root.querySelector<HTMLElement>('.tabs .active, .cat.active') ??
      root.querySelector<HTMLElement>('.content button:enabled, .content input:enabled')
    if (!current) return
    current.focus()
  }
  if (confirm) current.click()
  else if (dir !== -1) {
    if (current instanceof HTMLInputElement && current.type === 'range' && dir % 2) {
      current.stepUp(dir === 1 ? 5 : -5)
      current.dispatchEvent(new Event('input', { bubbles: true }))
      current.dispatchEvent(new Event('change', { bubbles: true }))
      return
    }
    const scroll = root.querySelector<HTMLElement>('.scroll')
    if (dir === 0 && scroll?.scrollTop) {
      scroll.scrollTop -= scroll.clientHeight * .6
      return
    }
    const next = neighbor(root, current, dir)
    if (next) {
      next.focus({ preventScroll: true })
      next.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    } else if (dir % 2 === 0) {
      const box = scroll ?? root.querySelector<HTMLElement>('.content')
      if (box) box.scrollTop += box.clientHeight * (dir === 2 ? .6 : -.6)
    }
  }
}

export function bindGamepad(playing: () => boolean, back: () => void, signal: () => void, move: (dir: number, action?: Action) => void) {
  let frame = 0, last = -1, buttons = 0, repeat = 0
  const keyboard = () => document.body.classList.remove('gamepad')
  document.addEventListener('keydown', keyboard)
  document.addEventListener('pointerdown', keyboard)
  function poll(now: number) {
    const pad = navigator.getGamepads().find(p => p?.mapping === 'standard')
    if (!pad) {
      if (playing() && last !== -1) move(-1)
      keyboard()
      frame = buttons = 0
      last = -1
      return
    }
    frame = requestAnimationFrame(poll)
    let held = 0
    for (let i = 0; i < 16; i++) if (pad.buttons[i].pressed) held |= 1 << i
    // 按住确认进入战斗时不放弹，按住放弹过关时也不会误选遗物。
    const pressed = held & ~buttons
    const dir = direction(pad, last, held, pressed)
    const changed = dir !== last
    buttons = held
    last = dir
    if (document.hidden || !document.hasFocus()) return
    if (pressed || changed && dir !== -1) {
      document.body.classList.add('gamepad')
      wake()
    }
    // 向右走时暂停，不能让同一次长按把光标移到「保存并离开」。
    if (playing() || pressed & (A | B | Start)) repeat = Infinity
    if (pressed & Start && document.body.classList.contains('in-arena')) return back()
    if (pressed & Y) signal()
    if (playing()) {
      const action = pressed & A ? 'bomb' : pressed & B ? 'dash' : pressed & X ? 'ride' : undefined
      if (changed || action) move(dir, action)
      return
    }
    if (!document.body.classList.contains('gamepad')) return
    if (pressed & B) return back()
    const step = dir !== -1 && (changed || now >= repeat)
    if (step) repeat = now + (changed ? 360 : 130)
    if (step || pressed & A || document.activeElement === document.body || document.activeElement?.id === 'dialog') {
      menu(step ? dir : -1, !!(pressed & A))
    }
  }
  window.addEventListener('gamepadconnected', () => {
    if (!frame) frame = requestAnimationFrame(poll)
  })
}
