import { sfx, wake } from './sound.ts'
import { bindGamepad } from './gamepad.ts'
import type { Action } from '../shared/protocol.ts'

const arrows: Record<string, number> = {
  ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3,
}
export function bindInput(api: {
  command: (dir: number, action?: Action) => void,
  signal: () => void,
  back: () => void, playing: () => boolean, draft: () => boolean,
  choose: (i: number) => void, hidden: () => void,
}) {
  const keys: string[] = []
  type Contact = { pad: HTMLElement, dir: number }
  const touching = new Map<number, Contact>()
  let touchDir = -1, padDir = -1
  const dir = () => keys.length ? arrows[keys[keys.length - 1]] : touchDir === -1 ? padDir : touchDir
  const command = (action?: Action) => api.command(dir(), action)
  bindGamepad(api.playing, api.back, api.signal, (next, action) => {
    const before = dir()
    padDir = next
    if (action || before !== dir()) command(action)
  })
  function reset() {
    keys.length = 0
    touchDir = padDir = -1
    touching.clear()
    document.querySelectorAll('.pressed').forEach(e => e.classList.remove('pressed'))
    command()
  }
  function select(row: HTMLElement) {
    if (row.classList.contains('selected')) return
    document.querySelector('.mode-row.selected')?.classList.remove('selected')
    row.classList.add('selected')
    sfx('hover')
  }
  document.addEventListener('focusin', ev => {
    const row = (ev.target as HTMLElement).closest<HTMLElement>('.mode-row')
    if (row) select(row)
  })
  document.addEventListener('pointerover', ev => {
    const row = (ev.target as HTMLElement).closest<HTMLElement>('.mode-row')
    if (row && ev.pointerType === 'mouse') select(row)
  })
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey) return
    if (!e.repeat) wake()
    if (e.code === 'Escape' && !e.repeat) {
      e.preventDefault()
      api.back()
      return
    }
    // 点开始后，旧菜单会一直显示到首帧。这期间也跟踪方向键的按下和松开。
    if (e.code in arrows && api.playing()) {
      e.preventDefault()
      if (!e.repeat) {
        const before = dir()
        keys.push(e.code)
        if (before !== dir()) command()
      }
      return
    }
    const dialog = document.querySelector<HTMLElement>('#veil:not([hidden]) #dialog')
    if (dialog) {
      if (e.code === 'Tab') {
        const all = Array.from(dialog.querySelectorAll<HTMLElement>('button:enabled,input:enabled,summary,[tabindex="0"]')).filter(el => el.offsetWidth)
        const edge = e.shiftKey ? all[0] : all.at(-1)
        if (document.activeElement === edge || document.activeElement === dialog || !dialog.contains(document.activeElement)) {
          e.preventDefault()
          const next = e.shiftKey ? all.at(-1) : all[0]
          next?.focus()
        }
      }
      // 只在对话框本身获得焦点时启用快捷确认，章节故事保留原生的展开键。
      if (e.key === 'Enter' && !e.repeat && e.target === dialog) {
        e.preventDefault()
        dialog.querySelector<HTMLElement>('[data-do=startSolo],.btn.gold')?.click()
      }
      return
    }
    if (e.code === 'KeyQ' && !e.repeat) return api.signal()
    if (api.playing()) {
      if (!['Space','KeyJ','ShiftLeft','ShiftRight','KeyK','KeyE'].includes(e.code)) return
      e.preventDefault()
      if (e.repeat) return
      if (e.code === 'Space' || e.code === 'KeyJ') command('bomb')
      else if (e.code === 'KeyE') command('ride')
      else command('dash')
      return
    }
    if (e.code === 'KeyR' && !e.repeat) document.querySelector<HTMLButtonElement>('.watch-action:enabled')?.click()
    if (api.draft() && /^[123]$/.test(e.key) && !e.repeat) api.choose(Number(e.key) - 1)
    const list = Array.from(document.querySelectorAll<HTMLElement>('.mode-row'))
    if (!list.length) return
    const i = list.findIndex(r => r.classList.contains('selected'))
    if (['ArrowDown', 'KeyS', 'ArrowUp', 'KeyW'].includes(e.code)) {
      e.preventDefault()
      const active = list[(i + (arrows[e.code] === 2 ? 1 : -1) + list.length) % list.length]
      select(active)
      active.querySelector('button')?.focus()
    } else if (e.key === 'Enter' && !e.repeat && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault()
      list[i].querySelector('button')?.click()
    }
  })
  window.addEventListener('keyup', e => {
    const index = keys.indexOf(e.code)
    if (index !== -1) {
      // 按住新方向再松开旧键时，不重发同一方向覆盖转弯的输入时间。
      const before = dir()
      keys.splice(index, 1)
      if (api.playing() && before !== dir()) command()
    }
  })
  function updatePad(pad: HTMLElement) {
    // 后按的方向优先。松开任何一指时，另一指仍可继续控制方向。
    let next = -1
    for (const touch of touching.values()) if (touch.dir !== -1) next = touch.dir
    if (next === touchDir) return
    const before = dir()
    touchDir = next
    pad.querySelectorAll('.dir').forEach((n, i) => n.classList.toggle('pressed', i === next))
    if (before !== dir()) command()
  }
  function move(e: PointerEvent, touch: Contact) {
    const rect = touch.pad.getBoundingClientRect()
    const x = e.clientX - rect.left - rect.width / 2
    const y = e.clientY - rect.top - rect.height / 2
    const ax = Math.abs(x), ay = Math.abs(y)
    const horizontal = x > 0 ? 1 : 3, vertical = y > 0 ? 2 : 0
    let target = ax >= ay ? horizontal : vertical
    if (Math.max(ax, ay) < rect.width * .12) target = -1
    // 滑过斜角时保留原方向，手指越过分界线一小段再转弯。直接点按四个方向不受影响。
    else if (Math.abs(ax - ay) < rect.width * .05 && (touch.dir === horizontal || touch.dir === vertical)) return
    if (target === touch.dir) return
    touch.dir = target
    updatePad(touch.pad)
  }
  document.addEventListener('pointerdown', e => {
    wake()
    const pad = (e.target as HTMLElement).closest<HTMLElement>('[data-pad]:not(:disabled)')
    if (!pad || !api.playing()) return
    e.preventDefault()
    pad.setPointerCapture(e.pointerId)
    const touch = { pad, dir: -1 }
    touching.set(e.pointerId, touch)
    if (pad.dataset.pad === 'move') move(e, touch)
    else {
      pad.classList.add('pressed')
      command(pad.dataset.pad as Action)
    }
  })
  // 手指按下就执行，第二根手指也能换乘。键盘和辅助操作产生的点击没有按下事件。
  document.addEventListener('click', e => {
    if (e.detail || !api.playing()) return
    const pad = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-pad]:enabled')
    if (pad) command(pad.dataset.pad as Action)
  })
  document.addEventListener('pointermove', e => {
    const touch = touching.get(e.pointerId)
    if (touch?.pad.dataset.pad === 'move') move(e, touch)
  })
  const release = (e: PointerEvent) => {
    const touch = touching.get(e.pointerId)
    if (!touch) return
    touching.delete(e.pointerId)
    if (touch.pad.dataset.pad === 'move') updatePad(touch.pad)
    else if (!Array.from(touching.values()).some(t => t.pad === touch.pad)) touch.pad.classList.remove('pressed')
  }
  document.addEventListener('pointerup', release)
  document.addEventListener('pointercancel', release)
  window.addEventListener('blur', reset)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      reset()
      api.hidden()
    }
  })
  return {
    reset,
    // 进场或重连时只发送仍按住的方向，不重发放弹等一次性动作。
    resumeDirection() {
      if (api.playing() && dir() !== -1) command('hold')
    },
  }
}
