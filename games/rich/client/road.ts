import { colors } from '../shared/world.ts'
import { kinds, tileStyles, type SymbolKind } from './tileStyle.ts'

export const routeColors = ['#087bf4', '#ff7034']
const side = 192
type Ink = string | CanvasGradient

// 按图案而非地号绘制。路线图和三维棋盘共用原画，缩放时只采样，不重画整张图集。
function drawIcon(kind: SymbolKind, owner: number, level: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = side
  const c = canvas.getContext('2d')!
  c.scale(side / 100, side / 100)
  c.lineJoin = c.lineCap = 'round'
  const white = '#fffdf1', navy = '#153962'
  function gradient(top: string, bottom: string, start = 12, end = 89) {
    const g = c.createLinearGradient(0, start, 0, end)
    g.addColorStop(0, top)
    g.addColorStop(1, bottom)
    return g
  }
  function path(d: string, fill?: Ink, stroke?: Ink, width = 3) {
    const p = new Path2D(d)
    if (fill) {
      c.fillStyle = fill
      c.fill(p)
    }
    if (stroke) {
      c.lineWidth = width
      c.strokeStyle = stroke
      c.stroke(p)
    }
  }
  function dot(x: number, y: number, r: number, fill: Ink) {
    c.fillStyle = fill
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
  }
  function box(x: number, y: number, w: number, h: number, r: number, color: Ink) {
    c.fillStyle = color
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.fill()
  }
  function sparkle(x: number, y: number, r: number, color = '#fff9a6') {
    c.save()
    c.translate(x, y)
    c.scale(r / 10, r / 10)
    path('M0-12 Q2-2 10 0 Q2 2 0 12 Q-2 2-10 0 Q-2-2 0-12', color)
    c.restore()
  }
  const star = 'M0-10 3-3.4 10-3 5 2 6.3 9 0 5.6-6.3 9-5 2-10-3-3-3.4Z'
  const amber = gradient('#fff334', '#fc890c', 30, 73)
  const style = tileStyles[kind]
  c.fillStyle = '#fffae8'
  c.fillRect(0, 0, 100, 100)

  if (kind === 'land') {
    // 待售小屋用橙色屋顶和绿色加号。购入后换成房主色底，等级星排在上方，避开前景屋檐。
    const owned = owner >= 0
    if (owned) {
      dot(50, 50, 47, colors[owner])
      dot(50, 50, 46, gradient('#ffffff44', '#1a154436'))
      c.translate(0, 7)
    }
    const edge = owned ? navy : '#945026'
    box(29, 28, 11, 22, 2, edge)
    box(30, 26, 10, 15, 1.5, owned ? white : '#ffb83e')
    path('M25 47 50 27 75 47V72 Q75 77 70 77H30 Q25 77 25 72Z', '#ba7739', edge, 4)
    path('M25 46 50 27 75 46V70 Q75 74 71 74H29 Q25 74 25 70Z', gradient('#ffc95d', '#ffffe6', 40, 63), edge, 3)
    box(42, 54, 16, 21, 4, navy)
    box(45, 57, 10, 18, 2, '#4daacd')
    dot(52, 67, 1.6, '#fff690')
    const roof = 'M17 46 45 22 Q50 18 55 22 L83 46 Q86 49 82 53 L80 55 Q78 57 74 54 L50 34 26 54 Q22 57 20 55 L17 52 Q14 49 17 46Z'
    path(roof, owned ? gradient('#fff', '#d2f5ff', 24, 53) : gradient('#ffda45', '#fa8215', 22, 53), edge, 3.7)
    path('M20 47 48 24Q50 22 53 24L76 43', undefined, owned ? '#fff' : '#ffee8a', 3)
    if (!owned) {
      dot(72, 68, 17, white)
      dot(72, 68, 14.8, '#006f69')
      dot(72, 66, 13.8, gradient('#5ee984', '#00a881', 51, 79))
      path('M64 66H80 M72 58V74', undefined, '#fff', 5.1)
    } else {
      for (let i = 0; i < level; i++) {
        c.save()
        const offset = i - (level - 1) / 2
        c.translate(50 + offset * 18.6, 9.6 + offset * offset * 4.35)
        c.scale(0.94, 0.94)
        path(star, '#ffeb3a', '#894914', 2.6)
        c.restore()
      }
    }
    return canvas
  }

  // 外圈是奶白瓷边和一圈背光。每个设施以不同剪影和主色识别。
  dot(50, 50, 46, style.color)
  dot(50, 47.7, 43.2, gradient(style.top, style.color, 8, 84))
  path('M15 32 A40 40 0 0 1 67 12', undefined, '#ffffff85', 3.3)
  path('M78 79 A40 40 0 0 1 61 88', undefined, '#ffffff55', 2.2)
  if (kind === 'start') {
    path('M29 80 23 27', undefined, '#842f24', 9)
    path('M28 79 22 26', undefined, '#fff5ab', 5)
    dot(22, 27, 5.2, amber)
    path('M23 28C39 8 62 35 78 17L83 55C62 75 46 45 27 65Z', white, '#7f2526', 3.4)
    path('M24 29Q29 23 36 23L37 34Q31 34 25 40ZM36 35 50 37 52 47 38 46ZM49 25 64 26 65 37 50 37ZM65 37Q76 36 79 31L81 43Q75 49 67 48ZM26 52Q31 46 38 46L40 58Q33 58 27 63ZM52 47 67 48 69 60 54 59Z', '#1a3054')
  } else if (kind === 'gift') {
    c.save()
    c.translate(36, 48)
    c.rotate(-.32)
    box(-17, -26, 39, 58, 7, '#173772')
    box(-16, -28, 37, 54, 6, '#edffff')
    box(-12, -24, 29, 46, 4, gradient('#7bfff3', '#189cc6', -22, 20))
    c.restore()
    c.save()
    c.translate(58, 51)
    c.rotate(.23)
    box(-23, -30, 46, 64, 9, '#123578')
    box(-21, -30, 42, 60, 7, white)
    box(-17, -26, 34, 51, 5, gradient('#ffdf35', '#ff7313', -22, 20))
    path('M-17-3V-20Q-17-26-11-26H12Q16-26 16-22Z', '#ffffff55')
    c.scale(1.46, 1.46)
    path(star, white, '#ea7615', 1.7)
    c.restore()
    sparkle(80, 25, 8)
  } else if (kind === 'event') {
    const hook = 'M31 38C32 14 76 13 73 39C72 51 52 51 51 63'
    path('M31 41C32 17 76 16 73 42C72 54 52 54 51 66', undefined, '#4b1789', 18)
    path(hook, undefined, gradient('#fff', '#ffedaa', 18, 63), 14)
    dot(50, 80, 8.6, '#45116e')
    dot(50, 77, 7.7, white)
    sparkle(24, 61, 8)
    sparkle(79, 54, 9)
  } else if (kind === 'gold') {
    const brown = '#762f19'
    box(16, 28, 68, 53, 11, brown)
    box(19, 23, 62, 52, 10, gradient('#fff258', '#ffb10c', 27, 66))
    box(25, 28, 50, 42, 7, '#923319')
    box(25, 28, 50, 12, 7, '#ed5d1e')
    box(25, 55, 50, 11, 3, '#cf4012')
    for (const x of [29, 64]) {
      box(x, 27, 7, 45, 1, '#ffd62a')
      dot(x + 3.5, 64, 1.8, '#985119')
    }
    box(17, 44, 66, 10, 2, brown)
    box(18, 43, 64, 7, 2, '#fff567')
    box(39, 39, 22, 24, 6, brown)
    box(40, 38, 20, 22, 5, '#fff6a1')
    dot(50, 47, 4, brown)
    box(48, 47, 4, 9, 1, brown)
    sparkle(74, 25, 11, '#ffffeb')
    sparkle(26, 33, 6)
  } else if (kind === 'shop') {
    box(19, 34, 62, 46, 6, '#025258')
    box(22, 32, 56, 43, 4, white)
    box(28, 44, 44, 26, 2, '#144975')
    box(32, 49, 36, 14, 2, '#5cd5ed')
    path('M32 62 45 49H53L40 63ZM46 63 59 49H63L50 63Z', '#fffeffa3')
    box(18, 68, 64, 9, 3, amber)
    const stall = 'M15 41 24 23Q25 20 29 20H71Q75 20 76 23L85 41V46Q78 55 71 47Q64 55 57 47Q50 55 43 47Q36 55 29 47Q22 55 15 46Z'
    path(stall, white, '#075362', 4)
    path('M15 41 24 23Q25 20 29 20H35L29 41V46Q22 55 15 46ZM43 41 45 20H55L57 41V46Q50 55 43 46ZM71 41 65 20H71Q75 20 76 23L85 41V46Q78 55 71 46Z', gradient('#ff9472', '#ed293a', 22, 49))
    path('M26 25H74', undefined, '#ffffff8a', 3.1)
  } else if (kind === 'tax') {
    const wrench = 'M54 24Q62 15 75 19L61 33 63 42 72 44 85 30Q91 57 64 58L39 81Q30 89 21 79Q13 70 21 62L46 40Q45 31 54 24Z'
    c.translate(0, 2)
    path(wrench, '#7f2034', '#782132', 5)
    c.translate(-1, -4)
    path(wrench, gradient('#fff', '#a7deff', 27, 85), '#73223a', 3)
    path('M25 65 49 43M53 33Q54 26 61 24', undefined, '#fff', 5)
    dot(30, 71, 5.5, '#8c2635')
    sparkle(29, 31, 9)
  } else if (kind === 'visit') {
    // 心形封蜡和信纸共用一个剪影，缩小时仍保留信封折角。
    box(16, 34, 68, 44, 8, '#96163c')
    box(17, 32, 66, 42, 7, '#ffd399')
    path('M19 69 50 43 81 69Q81 74 75 74H25Q19 74 19 69Z', white, '#f29462', 2)
    path('M18 36Q18 32 26 32H74Q82 32 82 36L54 60Q50 63 46 60Z', white, '#ed7952', 2.5)
    const heart = 'M50 60C43 53 26 43 26 31C26 17 42 14 50 25C58 14 74 17 74 31C74 43 57 53 50 60Z'
    path(heart, gradient('#ff7278', '#ed064d', 23, 55), '#fffaf1', 4)
    path('M33 33Q33 25 40 26', undefined, '#ffe4d9', 4)
  } else if (kind === 'portal') {
    dot(50, 52, 29, '#22005a')
    path('M12 55C11 8 76 0 84 43C87 67 60 80 43 65C60 68 74 54 64 39C56 25 25 25 12 55Z', gradient('#fff', '#10ecfa', 17, 53))
    path('M88 47C90 91 22 101 16 57C12 35 40 20 57 36C38 34 27 46 35 61C44 78 76 74 88 47Z', gradient('#f1c8ff', '#a097ff'))
    sparkle(74, 75, 10)
    sparkle(28, 21, 7)
    sparkle(50, 50, 10, '#fff')
  } else if (kind === 'fork') {
    const split = 'M43 78V60Q43 52 34 46L27 40 20 47Q17 50 16 45L15 23Q15 19 19 19L41 20Q46 21 42 25L36 31 44 37Q48 40 50 43L64 31 58 25Q54 21 59 20L81 19Q85 19 85 23L84 45Q83 50 80 47L73 40 66 46Q57 52 57 60V78Q57 81 54 81H46Q43 81 43 78Z'
    path(split, white, '#0a3462', 5)
    path('M50 43 64 31 58 25Q54 21 59 20L81 19Q85 19 85 23L84 45Q83 50 80 47L73 40 66 46Q57 52 57 60Z', '#ffda33')
    path('M20 24 35 25M65 25 80 24', undefined, '#ffffc6', 3.1)
  } else if (kind === 'mine') {
    path('M47 40Q44 17 65 26L73 21', undefined, white, 6)
    box(32, 26, 25, 15, 4, navy)
    dot(45, 56, 27, gradient('#43527a', '#120d2d', 36, 66))
    dot(36, 45, 6, '#fff')
    sparkle(72, 24, 13)
  } else {
    box(25, 31, 11, 48, 3, navy)
    box(64, 31, 11, 48, 3, navy)
    box(14, 32, 72, 29, 4, white)
    for (const x of [15, 38, 61]) path('M' + x + ' 58l12-23h11l-12 23Z', '#ed4123')
  }
  return canvas
}

// 设施、空地和两种陷阱各一枚。每位房主再各有四个等级，八座岛都复用这张图集。
export const columns = Math.ceil(Math.sqrt(kinds.length + 4 * colors.length))
export function iconSlot(kind: SymbolKind, owner = -1, level = 0) {
  return level ? kinds.length + 4 * owner + level - 1 : kinds.indexOf(kind)
}

let atlas: HTMLCanvasElement
export function roadAtlas() {
  if (atlas) return atlas
  atlas = document.createElement('canvas')
  atlas.width = atlas.height = columns * side
  const pen = atlas.getContext('2d')!
  function add(kind: SymbolKind, owner = -1, level = 0) {
    const i = iconSlot(kind, owner, level)
    pen.drawImage(drawIcon(kind, owner, level), (i % columns) * side, Math.floor(i / columns) * side)
  }
  for (const kind of kinds) add(kind)
  for (let owner = 0; owner < colors.length; owner++) {
    for (let level = 1; level <= 4; level++) add('land', owner, level)
  }
  return atlas
}

const urls = new Map<number, string>()
export function symbolURL(kind: SymbolKind, owner = -1, level = 0) {
  const i = iconSlot(kind, owner, level)
  if (!urls.has(i)) {
    const thumb = document.createElement('canvas')
    thumb.width = thumb.height = 96
    const x = (i % columns) * side, y = Math.floor(i / columns) * side
    thumb.getContext('2d')!.drawImage(roadAtlas(), x, y, side, side, 0, 0, 96, 96)
    urls.set(i, thumb.toDataURL())
  }
  return urls.get(i)!
}
