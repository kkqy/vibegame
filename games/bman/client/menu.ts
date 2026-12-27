import { icon } from './art.ts'
import { prefs } from './sound.ts'
import type { Profile } from '../shared/protocol.ts'

export function clock(seconds: number) {
  return Math.floor(seconds / 60).toString().padStart(2,'0') + ':' + Math.floor(seconds % 60).toString().padStart(2,'0')
}

export function escape(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}
export function tile(action: string, image: string, label: string, show = false, extra = '') {
  return `<button type="button" class="tile ${show ? 'wide' : ''} ${extra}" data-do="${action}" aria-label="${label}" title="${label}">${icon(image)}${show ? '<span class="name">' + label + '</span>' : ''}</button>`
}
export function keycap(key: string, pad: string) {
  return `<kbd><span class="keyboard-key">${key}</span><span class="pad-key">${pad}</span></kbd>`
}
export function controls() {
  return `<div class="group">${tile('sound', prefs.mute ? 'mute' : 'sound', prefs.mute ? '打开声音' : '关闭声音')}${tile('settings', 'gear', '设置')}${document.fullscreenEnabled ? tile('full', document.fullscreenElement ? 'leaveFull' : 'fullscreen', document.fullscreenElement ? '退出全屏' : '全屏') : ''}</div>`
}
export function home(profile: Profile, cat: number, saved: boolean) {
  const modes = [['story', 'sword', '闯关冒险'], ['endless', 'infinity', '无尽模式'], ['lobby', 'group', '联机大厅']]
  return `<div class="topbar">
      <div class="group">${tile('portal', 'arrow', '返回游戏大厅', false, 'portal')}${tile('account', 'cat-' + cat, escape(profile.name), true, 'account')}</div>
      ${controls()}
    </div>
    <div class="home">
      <h1><img src="/bman/art/title.webp" alt="爆弹喵队" fetchpriority="high" draggable="false"></h1>
      <div class="subtitle" aria-hidden="true">BOMB CATS</div>
      <nav class="nav" aria-label="主菜单">
        ${modes.map(([key, image, label], i) => `
          <div class="mode-row${!i ? ' selected' : ''}">${icon('pointer')}
          <button class="mode ${key}" data-do="${key}">${icon(image, 'symbol')}${label}${icon('arrow', 'chev')}<i class="glisten"></i></button></div>`).join('')}
      </nav>
    </div>
    <div class="footbar">
      ${tile('guide', 'book', '冒险手册', true)}
      ${saved ? tile('matches', 'paw', '继续游戏', true, 'saved') : `<div class="key-tips"><kbd>↑</kbd><kbd>↓</kbd> 选择${keycap('Enter', 'A')} 确认</div>`}
      ${tile('rank', 'cup', '排行榜', true)}
    </div>`
}

// 按画面坐标让引线、灯和萤火有各自的明灭节奏。
export function sky() {
  const canvas = document.querySelector<HTMLCanvasElement>('#lights')!
  const ctx = canvas.getContext('2d')!
  const portrait = matchMedia('(max-aspect-ratio: 1/1)')
  const particles = Array.from({ length: 95 }, () => ({
    x: Math.random(), y: Math.random(), v: Math.random() * .7 + .24, phase: Math.random() * 6.28,
  }))
  let next = 0
  const less = matchMedia('(prefers-reduced-motion: reduce)')
  function frame(ms: number) {
    requestAnimationFrame(frame)
    if (ms < next || less.matches || document.body.classList.contains('in-arena') || document.hidden) return
    next = ms + 45
    const tall = portrait.matches
    const w = tall ? 236 : 670, h = tall ? 498 : 377
    if (canvas.width !== w) { canvas.width = w; canvas.height = h }
    ctx.clearRect(0, 0, w, h)
    const t = ms / 1000
    for (const p of particles) {
      const y = p.y < .4 ? p.y * .8 : .61 + ((1.4 + p.y - (t * p.v * .03) % .4) % .4)
      const x = Math.floor(p.x * w + 3 * Math.sin(p.phase + t * .5))
      const alpha = Math.sin(p.phase + t * p.v * 2.4)
      if (alpha <= .1) continue
      ctx.globalAlpha = alpha
      ctx.fillStyle = y < .5 ? '#fffad9' : '#ffde65'
      ctx.fillRect(x, Math.round(y * h), 1, 1)
      if (alpha > .88 && p.v > .6) {
        ctx.globalAlpha *= .65
        ctx.fillRect(x - 1, Math.round(y * h), 3, 1)
        ctx.fillRect(x, Math.round(y * h) - 1, 1, 3)
      }
    }
    const points = tall ? [[74, 393], [167, 410]] : [[192, 178], [499, 246], [54, 164], [653, 305]]
    const aspect = innerWidth / innerHeight
    const scaleX = !tall && aspect <= 1.4 ? 1.16 : 1
    const scaleY = aspect >= 2 ? aspect / (1672 / 941) : 1
    for (const [index, [u,v]] of points.entries()) {
      const x = Math.round((u - w / 2) * scaleX + w / 2)
      const y = Math.round((v - h * .57) * scaleY + h * .57)
      ctx.globalAlpha = .42 + .3 * Math.sin(t * 8 + x)
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 23)
      glow.addColorStop(0, '#fffb80')
      glow.addColorStop(.3, '#ff9c2fa1')
      glow.addColorStop(1, '#ff681500')
      ctx.fillStyle = glow
      ctx.fillRect(x - 23, y - 23, 46, 46)
      if (index >= 2) continue
      for (let i = 0; i < 5; i++) {
        const life = (t * 1.5 + .2 * i) % 1
        ctx.fillStyle = i % 2 ? '#fcac36' : '#fffbd0'
        ctx.globalAlpha = 1 - life
        ctx.fillRect(x + Math.round(Math.sin(i * 9) * 17 * life), y - Math.round(life * (10 + i * 5)), 2, 2)
      }
    }
  }
  requestAnimationFrame(frame)
}
