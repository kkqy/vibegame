import type { Vehicle } from '../shared/content.ts'

export function landingCue(c: CanvasRenderingContext2D, x: number, y: number, face: number, crate: boolean, cycle: number) {
  c.save()
  c.translate(x, y)
  c.rotate((face - 1) * Math.PI / 2)
  const color = crate ? '#ffe650' : '#68ffed'
  const step = Math.round(Math.sin(cycle * .2) * 2)
  for (const border of [2, 0]) {
    c.fillStyle = border ? '#161735' : color
    const edge = -14 - border
    for (let i = 0; i < 4; i++) {
      c.fillRect(edge, edge, 7 + 2 * border, 3 + 2 * border)
      c.fillRect(edge, edge, 3 + 2 * border, 7 + 2 * border)
      c.rotate(Math.PI / 2)
    }
    // 箭头贴近来路一侧，留出中央的地形图案。
    for (let i = -3; i <= 3; i++) {
      c.fillRect(-9 - Math.abs(i) * 2 + step - border, 2 * i - 1 - border, 4 + 2 * border, 2 + 2 * border)
    }
  }
  c.restore()
}

// 车头朝右或朝下绘制，车轮、钻头和气垫的动效共用行进节拍。
export function vehicle(c: CanvasRenderingContext2D, kind: Vehicle, face: number, frame: number) {
  const side = face === 1 || face === 3, back = face === 0
  const ink = '#141532', light = '#fff6ce', steel = '#5c7295'
  function r(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  function box(x: number, y: number, w: number, h: number, color: string) {
    r(x + 1, y, w - 2, h, color)
    r(x, y + 1, w, h - 2, color)
  }
  function wheel(x: number, y: number) {
    box(x - 5, y - 4, 11, 9, ink)
    box(x - 4, y - 5, 9, 11, ink)
    box(x - 3, y - 3, 7, 7, '#466485')
    box(x - 2, y - 2, 5, 5, '#a1bdce')
    r(x - 1, y - 1, 3, 3, ink)
    r(x - 2 + frame * 3, y - 3, 2, 1, light)
  }
  c.save()
  if (face === 3) c.scale(-1, 1)
  if (kind === 'bike') {
    const green = '#09b589', mint = '#48f7b8'
    if (side) {
      wheel(-10, 5)
      wheel(10, 5)
      box(-15, -5, 17, 5, ink)
      r(-13, -4, 8, 2, mint)
      r(-13, -2, 7, 2, green)
      box(-4, -7, 10, 8, ink)
      r(-3, -5, 8, 4, green)
      r(-2, -6, 6, 3, mint)
      r(-1, -6, 3, 1, light)
      box(-8, -1, 16, 8, ink)
      r(-7, 0, 13, 3, '#0c806f')
      r(-5, 1, 9, 2, mint)
      r(-3, 4, 7, 1, '#8ed8df')
      r(-15, 0, 9, 2, steel)
      r(-14, 0, 7, 1, '#c6e2df')
      r(4, -9, 4, 9, ink)
      box(5, -7, 9, 8, ink)
      r(7, -6, 5, 5, green)
      r(7, -5, 6, 2, mint)
      r(11, -5, 3, 3, light)
      r(10, -1, 5, 2, mint)
      r(2, -9, 7, 2, ink)
      r(5, -10, 3, 1, '#c8f7fa')
      r(0, 3, 3, 2, '#ffcf46')
    } else {
      box(-4, 1, 8, 11, ink)
      r(-2, 7, 4, 4, steel)
      r(-1, 8 + frame, 2, 1, '#d7ebeb')
      box(-8, -6, 16, 13, ink)
      box(-7, -5, 14, 10, green)
      r(-10, -6, 20, 3, ink)
      r(-6, -4, 12, 5, mint)
      r(-4, -3, 8, 4, ink)
      r(-3, -2, 6, 2, back ? '#ff5460' : light)
      r(-4, 3, 8, 2, mint)
      for (const d of [-1, 1]) {
        box(d * 8 - 2, 1, 4, 7, ink)
        r(d * 8 - 1, 3, 2, 3, '#aabfcc')
      }
    }
  } else if (kind === 'drill') {
    const amber = '#ec7327', top = '#ffbc25'
    const tread = (x: number, w: number) => {
      box(x, 1, w, 10, ink)
      box(x + 1, 3, w - 2, 6, steel)
      for (let i = x + 2 + frame; i < x + w - 2; i += 4) r(i, 4, 2, 4, ink)
      r(x + 2, 2, w - 4, 1, '#9bb8c5')
    }
    if (side) {
      tread(-15, 24)
      box(-14, -6, 22, 10, ink)
      box(-12, -4, 19, 6, amber)
      r(-12, -5, 18, 3, top)
      r(-10, -2, 3, 3, '#933126')
      r(-6, -2, 3, 3, '#933126')
      r(-10, -5, 7, 1, light)
      r(-13, -11, 4, 7, ink)
      r(-12, -9, 2, 3, steel)
      r(-14, -11, 6, 2, ink)
      box(3, -8, 7, 12, ink)
      r(4, -6, 4, 9, top)
      r(5, -4, 2, 4, light)
    } else {
      tread(-14, 8)
      tread(6, 8)
      box(-13, -5, 26, 9, ink)
      r(-11, -4, 22, 6, amber)
      r(-11, -4, 22, 3, top)
      for (const d of [-1, 1]) r(9 * d - 1, -3, 3, 2, back ? '#f8483c' : light)
      if (back) {
        r(-6, -2, 12, 8, ink)
        for (let v = 0; v < 5; v += 2) r(-4, v, 8, 1, '#9ab4c7')
      }
    }
    if (!back) {
      if (!side) {
        c.translate(2, -4)
        c.rotate(Math.PI / 2)
      }
      for (let i = 0; i < 10; i++) {
        const width = 6 - Math.floor(i * .65)
        r(8 + i, -3 - width, 1, 3 + 2 * width, ink)
        r(8 + i, -2 - width, 1, 1 + 2 * width, (i + frame) % 3 === 0 ? '#465781' : '#98b7cc')
        r(8 + i, -1 - width, 1, Math.min(3, width), i % 3 ? light : '#8faec2')
      }
    }
  } else {
    const deep = '#1669b9', blue = '#29beef'
    const w = side ? 32 : 27, x = side ? -16 : -13
    box(x + 2, 2, w - 4, 9, ink)
    box(x + 3, 5, w - 6, 4, '#424c73')
    r(x + 5, 6, w - 10, 1, '#8ef5fa')
    box(x, -4, w, 11, ink)
    box(x + 1, -3, w - 2, 8, deep)
    r(x + 2, 0, w - 4, 3, blue)
    r(x + 3, 0, w - 6, 1, '#dfffff')
    if (side) {
      box(-15, -11, 8, 10, ink)
      box(-14, -10, 6, 8, '#92f4ff')
      box(-13, -9, 4, 6, deep)
      r(-12, -9 + frame * 2, 2, 3, light)
      box(4, -8, 9, 9, ink)
      r(5, -7, 4, 5, '#90fbff')
      r(9, -5, 2, 3, blue)
      r(2, -4, 10, 2, '#a4f4ff')
      box(12, -5, 6, 6, ink)
      r(12, -4, 5, 3, blue)
      r(12, -2, 3, 3, light)
      r(-15, -4, 9, 2, '#ff884b')
      for (let i = -8; i <= 1; i += 4) r(i, 1, 2, 3, deep)
    } else {
      box(-8, -7, 16, 8, ink)
      box(-7, -6, 14, 5, back ? steel : '#abffff')
      for (const d of [-1, 1]) {
        box(d * 11 - 3, -8, 6, 13, ink)
        r(d * 11 - 2, -6, 4, 8, blue)
        r(d * 11 - 1, -6, 2, 4, light)
        r(d * 11 - 2, 1, 4, 2, back ? '#ff804d' : light)
      }
    }
    r(-3, 2, 6, 2, '#ffb93f')
  }
  c.restore()
}

export function trail(c: CanvasRenderingContext2D, kind: Vehicle, face: number, t: number, fast: boolean) {
  const water = kind === 'skiff', dust = kind === 'drill'
  c.save()
  c.rotate((face - 1) * Math.PI / 2)
  for (let i = 0; i < (fast ? 10 : 5); i++) {
    const n = (Math.floor(t * 1.6) + i * 7) % 23
    const drift = (i % 2 ? 1 : -1) * (water ? 5 + n * .4 : 2 + n * .22)
    c.globalAlpha = (1 - n / 24) * .88
    c.fillStyle = water ? (i % 2 ? '#ebffff' : '#93f9ff') : dust ? (i % 2 ? '#ffbd5c' : '#fff7bf') : '#84fff0'
    c.fillRect(-9 - n * (fast ? 2 : 1), Math.round(drift) + 2, water ? 5 : dust ? 3 : 7, 2)
  }
  c.restore()
}
