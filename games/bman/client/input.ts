import { sfx, wake } from './sound.ts'
import type { Action } from '../shared/protocol.ts'

const arrows: Record<string, number> = {
  ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3,
}
export function bindInput(api: {
  command: (dir: number, action?: Action) => void,
  back: () => void, playing: () => boolean, draft: () => boolean,
  choose: (i: number) => void, hidden: () => void,
}) {
  const keys: string[] = []
  const touching = new Map<number, HTMLElement>()
  let touchDir = -1
  const dir = () => keys.length ? arrows[keys[keys.length - 1]] : touchDir
  const command = (action?: Action) => api.command(dir(), action)
  function reset() {
    keys.length = 0
    touchDir = -1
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
    const dialog = document.querySelector<HTMLElement>('#veil:not([hidden])')
    if (dialog) {
      if (e.code === 'Tab') {
        const all = Array.from(dialog.querySelectorAll<HTMLElement>('button:enabled,input')).filter(el => el.offsetWidth)
        const edge = e.shiftKey ? all[0] : all.at(-1)
        if (document.activeElement === edge || document.activeElement === dialog || !dialog.contains(document.activeElement)) {
          e.preventDefault()
          const next = e.shiftKey ? all.at(-1) : all[0]
          next?.focus()
        }
      }
      if (e.key === 'Enter' && !e.repeat && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault()
        dialog.querySelector<HTMLElement>('[data-do=startSolo],.btn.gold')?.click()
      }
      return
    }
    if (api.playing()) {
      if (!(e.code in arrows) && !['Space','KeyJ','ShiftLeft','ShiftRight','KeyK','KeyE'].includes(e.code)) return
      e.preventDefault()
      if (e.repeat) return
      if (e.code in arrows) {
        keys.push(e.code)
        command()
      } else if (e.code === 'Space' || e.code === 'KeyJ') command('bomb')
      else if (e.code === 'KeyE') command('ride')
      else command('dash')
      return
    }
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
      keys.splice(index, 1)
      if (api.playing()) command()
    }
  })
  function move(e: PointerEvent, pad: HTMLElement) {
    const rect = pad.getBoundingClientRect()
    const x = e.clientX - rect.left - rect.width / 2
    const y = e.clientY - rect.top - rect.height / 2
    const target = Math.max(Math.abs(x), Math.abs(y)) < rect.width * .12 ? -1 :
      Math.abs(x) >= Math.abs(y) ? (x > 0 ? 1 : 3) : (y > 0 ? 2 : 0)
    if (target === touchDir) return
    touchDir = target
    pad.querySelectorAll('.dir').forEach((n, i) => n.classList.toggle('pressed', i === target))
    command()
  }
  document.addEventListener('pointerdown', e => {
    wake()
    const pad = (e.target as HTMLElement).closest<HTMLElement>('[data-pad]')
    if (!pad || !api.playing()) return
    e.preventDefault()
    pad.setPointerCapture(e.pointerId)
    touching.set(e.pointerId, pad)
    if (pad.dataset.pad === 'move') move(e, pad)
    else {
      pad.classList.add('pressed')
      command(pad.dataset.pad as 'bomb' | 'dash')
    }
  })
  document.addEventListener('pointermove', e => {
    const pad = touching.get(e.pointerId)
    if (pad?.dataset.pad === 'move') move(e, pad)
  })
  const release = (e: PointerEvent) => {
    const pad = touching.get(e.pointerId)
    if (!pad) return
    touching.delete(e.pointerId)
    pad.classList.remove('pressed')
    if (pad.dataset.pad === 'move') {
      touchDir = -1
      pad.querySelector('.pressed')?.classList.remove('pressed')
      command()
    }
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
  return reset
}
