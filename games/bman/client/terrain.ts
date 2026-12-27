import { W, H, floorX, floorY, type Game } from '../shared/world.ts'
import { tiles } from './sheets.ts'

type Pen = CanvasRenderingContext2D

const palettes = [
  {
    land: ['#609b49', '#6fab4c', '#7fb950', '#87c653', '#97d15c', '#acd969'],
    bank: ['#b5e771', '#669836', '#966141', '#663e3f', '#483341'],
    water: ['#177cab', '#189bbd', '#23b9cf', '#44d0d6', '#a3f8e6'],
    deep: ['#184574', '#1c537e', '#21608c', '#246f97', '#317ca2'],
  },
  {
    land: ['#337575', '#418c88', '#519d93', '#63aca0', '#73b7a7', '#84c6ae'],
    bank: ['#a6e2bd', '#528f7a', '#357573', '#265460', '#192f4b'],
    water: ['#1372ac', '#1b92c1', '#26b5dc', '#53d9e4', '#befff5'],
    deep: ['#0f2b57', '#123866', '#154476', '#195485', '#1e6492'],
  },
  {
    land: ['#784245', '#8e5148', '#a7604a', '#b56e52', '#c27e58', '#d38b60'],
    bank: ['#eea058', '#b26342', '#7e3842', '#562543', '#361d3e'],
    water: ['#2a5684', '#39789d', '#459bb4', '#66becd', '#c0f3ec'],
    deep: ['#6a1b43', '#962440', '#c62d38', '#f05525', '#ff9630'],
  },
  {
    land: ['#48497b', '#565a91', '#676ca5', '#757ab4', '#8587bf', '#9794cd'],
    bank: ['#d6bbf5', '#8178b1', '#61518d', '#483d77', '#292651'],
    water: ['#296fae', '#378dcc', '#5cadde', '#6fd4ec', '#c6fcfd'],
    deep: ['#1d1b51', '#282261', '#322a71', '#403683', '#58479b'],
  },
]

function rect(c: Pen, x: number, y: number, w: number, h: number, color: string) {
  c.fillStyle = color
  c.fillRect(Math.round(x), Math.round(y), w, h)
}

function oval(c: Pen, x: number, y: number, rx: number, ry: number, color: string) {
  c.fillStyle = color
  for (let i = -ry; i <= ry; i++) {
    const width = Math.round(rx * Math.sqrt(1 - i * i / ((ry + .3) * (ry + .3))))
    c.fillRect(Math.round(x) - width, Math.round(y) + i, width * 2 + 1, 1)
  }
}

function random(n: number) {
  const v = Math.sin(n * 98.37 + 78.41) * 7451.23
  return v - Math.floor(v)
}

const width = W * 16, height = H * 16

// 岸线采样和纹理明暗只取决于像素坐标。菜单每帧准备一行地块，直接续玩时补完剩下的行。
const count = width * height
const texture = {
  cell: new Int16Array(count), neighborX: new Int16Array(count), neighborY: new Int16Array(count),
  deep: new Uint8Array(count), land: new Uint8Array(count), water: new Uint8Array(count),
}
let rows = 0
function prepare(end: number) {
  const { cell, neighborX, neighborY, deep, land, water } = texture
  for (let y = rows; y < end; y++) for (let x = 0; x < width; x++) {
    const at = y * width + x
    const u = x + .5 + Math.sin(y * .35 + x * .23) * .73 + Math.sin(y * .73) * .51
    const v = y + .5 + Math.sin(x * .31 + y * .15) * .78 + Math.cos(x * .92) * .43
    const i = Math.floor(v / 16) * W + Math.floor(u / 16)
    const ox = u % 16 - 8, oy = v % 16 - 8
    const corner = (Math.abs(ox) - 2) ** 2 + (Math.abs(oy) - 2) ** 2 > 35
    cell[at] = i
    neighborX[at] = corner ? i + Math.sign(ox) : i
    neighborY[at] = corner ? i + Math.sign(oy) * W : i
    const light = Math.sin(.067 * x + .095 * y + Math.cos(.13 * y)) +
      Math.cos(.15 * x - .12 * y + Math.sin(.12 * x + .3 * y)) +
      Math.sin(.37 * y + .18 * x + Math.cos(.31 * x))
    const ripple = Math.sin(x * .21 + y * .69) + Math.cos(x * .13 - y * 1.37)
    const wave = Math.cos(y * .68 + Math.sin(x * .47 + y * .55) * .75)
    deep[at] = Math.round(2 + light * .54 + ripple * .38)
    land[at] = Math.round(2.6 + light * .62 + ripple * .23)
    water[at] = Math.round(1.65 + wave * .6 + light * .23)
  }
  rows = end
}
requestAnimationFrame(function warm() {
  if (rows < height) prepare(rows + 16)
  if (rows < height) requestAnimationFrame(warm)
})

const surface = document.createElement('canvas')
surface.width = width
surface.height = height
const shore = surface.getContext('2d')!
const pixels = shore.createImageData(width, height)
function coastline(c: Pen, g: Game) {
  const colors = palettes[g.chapter]
  const rgb = (value: string) => parseInt(value.slice(1), 16)
  const land = colors.land.map(rgb), bank = colors.bank.map(rgb), water = colors.water.map(rgb), deep = colors.deep.map(rgb)
  if (rows < height) prepare(height)
  const grid = g.grid.map((k, i) => {
    if (k === '_') return 0
    if (k === '=') return [-1, 1, -W, W].some(d => g.grid[i + d] === '~') ? 1 : 0
    return k === '~' ? 1 : 2
  })
  const map = new Uint8Array(width * height)
  for (let i = 0; i < map.length; i++) {
    const a = grid[texture.neighborX[i]], b = grid[texture.neighborY[i]]
    map[i] = a === b ? a : grid[texture.cell[i]]
  }
  const lava = g.chapter === 2
  // 地表每两像素采样一次，整张底图一次绘制。朝南的崖壁投影到水面或云海。
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x, k = map[i]
      let color = deep[texture.deep[i]]
      if (k === 2) {
        color = land[texture.land[i]]
        if (map[i + width] !== 2 || map[i + 1] !== 2) color = bank[1]
        else if (map[i - width] !== 2 || map[i - 1] !== 2) color = bank[0]
        else if (map[i + width * 2] !== 2) color = land[4]
      } else {
        const edge = map[i + 1] === 2 || map[i - 1] === 2 || map[i + width] === 2
        const cliff = k === 1 ? 2 : 6
        if (k === 1) color = water[texture.water[i]]
        if (map[i - width] === 2) color = bank[1]
        else if (map[i - width * cliff] === 2 && map[i - width * 2] === 2) {
          color = bank[Math.sin(x * .89) + Math.cos(x * 2.8) > .35 ? 3 : 2]
        } else if (map[i - width * 3] === 2) color = bank[3]
        else if (map[i - width * (cliff + 1)] === 2) color = bank[4]
        else if (edge) color = k === 1 ? water[4] : lava ? 0xffbb51 : g.chapter === 3 ? 0x9681d6 : 0x4bb4c8
        else if (map[i - width * (cliff + 2)] === 2) color = k === 1 ? water[0] : deep[0]
        else if (!k && map[i - width] === 1) color = water[3]
        else if (!k && map[i - width * 4] === 1) color = water[0]
      }
      pixels.data[4 * i] = color >>> 16
      pixels.data[4 * i + 1] = color >>> 8 & 255
      pixels.data[4 * i + 2] = color & 255
      pixels.data[4 * i + 3] = 255
    }
  }
  shore.putImageData(pixels, 0, 0)
  c.imageSmoothingEnabled = false
  c.drawImage(surface, 0, 0, width * 2, height * 2)
  c.imageSmoothingEnabled = true
}

function flowers(c: Pen, x: number, y: number, color: string) {
  rect(c, x - 2, y + 2, 5, 1, '#24523988')
  rect(c, x - 1, y - 2, 2, 5, color)
  rect(c, x - 2, y - 1, 5, 2, color)
  rect(c, x, y, 2, 1, '#ef9e36')
}

function ground(c: Pen, i: number, chapter: number) {
  const { land, bank } = palettes[chapter]
  const x = floorX(i) * 32, y = floorY(i) * 32
  for (let n = 0; n < 8; n++) {
    const j = i * 17 + n * 3
    const u = x + 4 + Math.floor(random(j) * 24), v = y + 4 + Math.floor(random(j + 1) * 24)
    if (chapter === 0 && n < 2) {
      rect(c, u - 2, v + 1, 6, 1, land[0])
      rect(c, u - 1, v - 1, 1, 2, land[0])
      rect(c, u + 2, v - 3, 1, 4, land[1])
      rect(c, u, v - 1, 2, 2, land[5])
      if (random(j + 2) > .75) flowers(c, u, v - 1, random(j) > .45 ? '#fff9c7' : '#ffe954')
    } else if (n === 0 && chapter !== 0) {
      const w = 4 + Math.round(random(j + 2) * 7)
      rect(c, u - 3, v, w, 4, land[1])
      rect(c, u - 2, v - 1, w - 2, 3, land[4])
      rect(c, u - 1, v - 1, w - 3, 1, land[5])
      rect(c, u - 6, v + 3, 2, 2, bank[1])
    } else rect(c, u, v, 1 + j % 4, 1, n % 3 ? land[1] : land[5])
  }
}

function tree(c: Pen, x: number, y: number, seed: number) {
  const leaf = seed % 3 === 1 ? ['#183941', '#256648', '#36974c', '#60bb47', '#9edb47', '#dbef75'] :
    ['#213b38', '#325735', '#4b8233', '#78aa32', '#acd537', '#ecf36d']
  rect(c, x - 6, y + 2, 13, 12, '#352639')
  rect(c, x - 4, y + 4, 9, 9, '#844531')
  rect(c, x - 3, y + 6, 3, 6, '#d38339')
  for (const [dx, dy, r] of [[0, 0, 13], [-9, -5, 8], [9, -6, 8], [1, -12, 11], [-3, -3, 7]]) {
    const u = x + dx, v = y + dy
    oval(c, u, v, r + 1, r, leaf[0])
    oval(c, u, v - 1, r, r - 1, leaf[1])
    oval(c, u - 1, v - 3, r - 1, r - 3, leaf[2])
    oval(c, u - 2, v - 4, r - 2, r - 4, leaf[3])
    for (let j = 0; j < 7; j++) {
      const a = seed + dx + dy + j * 5
      const xx = u + Math.round(random(a) * 1.4 * r - r * .76)
      const yy = v - Math.round(random(a + 1) * r * .5) - 3
      rect(c, xx - 1, yy - 1, 4, 2, leaf[j % 2 + 3])
      rect(c, xx, yy - 2, 2, 1, leaf[j % 2 + 4])
    }
  }
  for (let j = 0; j < 4; j++) {
    const u = x - 11 + Math.round(random(seed + j) * 22), v = y + Math.round(random(seed - j) * 17) - 14
    if (seed % 3 === 0) {
      oval(c, u, v, 2, 2, '#8e3a32')
      rect(c, u - 1, v - 2, 3, 3, '#fe6047')
      rect(c, u - 1, v - 2, 1, 1, '#ffe681')
    } else if ((seed + j) % 2) flowers(c, u, v, '#fff9d5')
  }
}

function pillar(c: Pen, x: number, y: number, chapter: number) {
  const [outline, shade, side, face, top, edge] = chapter === 1 ?
    ['#122642', '#1e4857', '#286674', '#49959b', '#7ec4be', '#b0ebcb'] :
    ['#191945', '#423571', '#6353a2', '#9479bd', '#c2a1da', '#f9dbf4']
  for (const [dy, w, h] of [[5, 14, 7], [-14, 10, 21], [-16, 13, 7]]) {
    rect(c, x - w - 1, y + dy - 1, w * 2 + 2, h + 2, outline)
    rect(c, x - w, y + dy, w * 2, h, side)
    rect(c, x - w + 2, y + dy, w + 1, h, face)
    rect(c, x - w + 2, y + dy, 2, h, top)
    rect(c, x + w - 4, y + dy, 4, h, shade)
    rect(c, x - w, y + dy, w * 2, 1, top)
    if (h > 8) for (let d = -6; d < 9; d += 5) rect(c, x + d, y + dy + 5, 2, h - 6, shade)
  }
  oval(c, x, y - 17, 14, 5, outline)
  oval(c, x, y - 17, 13, 4, edge)
  oval(c, x + 1, y - 17, 11, 3, top)
  oval(c, x + 1, y - 17, 7, 2, face)
  if (chapter === 1) {
    for (const [a, b] of [[-12, -5], [7, 2]]) {
      const u = x + a, v = y + b
      for (const d of [-1, 1]) {
        rect(c, u - 1, v, 3, 10, '#873455')
        rect(c, u + d * 4 - 1, v + 2, 3, 5, '#ff8479')
        rect(c, u + (d < 0 ? -4 : 0), v + 6, 5, 2, '#ee5461')
        rect(c, u, v, 2, 8, '#ff8872')
      }
    }
  } else {
    for (let i = 0; i < 9; i++) rect(c, x - 8 + i, y - 16 + Math.floor(i / 2), 17 - i * 2, 1, '#643990')
    rect(c, x - 10, y - 13, 20, 2, '#ffbe54')
    rect(c, x - 3, y - 15, 6, 7, '#ffc858')
    rect(c, x - 2, y - 14, 4, 5, '#47e2ff')
  }
}

function crystal(c: Pen, x: number, y: number, moon: boolean) {
  const [edge, rim, dark, mid, light, glow] = moon ?
    ['#241843', '#562881', '#7b3fd6', '#ae66f0', '#ed9bff', '#fff2ff'] :
    ['#3f1b32', '#91252d', '#c64221', '#fc7b20', '#ffd039', '#fffba7']
  for (const [dx, dy, h] of [[-9, 5, 18], [8, 4, 23], [0, 11, 32]]) {
    const a = x + dx, b = y + dy
    for (let row = 0; row < h; row++) {
      const w = Math.min(6, Math.floor(row * .58), Math.floor((h - row) * 1.4))
      rect(c, a - w - 1, b - h + row, 2 * w + 3, 1, edge)
      rect(c, a - w, b - h + row, 2 * w + 1, 1, rim)
      if (w < 2) continue
      rect(c, a - w + 1, b - h + row, w * 2 - 1, 1, dark)
      rect(c, a - w + 1, b - h + row, w, 1, row < h * .72 ? mid : dark)
      rect(c, a - w + 1, b - h + row, 2, 1, row < 10 ? glow : light)
      if (row < 10) rect(c, a, b - h + row, Math.floor(w * .6), 1, light)
    }
    rect(c, a - 1, b - h + 7, 2, 9, light)
    rect(c, a - 2, b - h + 8, 4, 2, glow)
  }
  for (const d of [-1, 1]) {
    oval(c, x + d * 9, y + 10, 7, 4, edge)
    oval(c, x + d * 9, y + 8, 5, 2, rim)
    rect(c, x + d * 9 - 2, y + 6, 4, 1, mid)
  }
}

function bridge(c: Pen, x: number, y: number, i: number, grid: string[]) {
  const pass = (n: number) => '.=+!gvs'.includes(grid[n])
  const west = pass(i - 1), east = pass(i + 1), north = pass(i - W), south = pass(i + W)
  const across = grid[i + 1] === '=' || grid[i - 1] === '=' || ((west || east) && grid[i - W] !== '=' && grid[i + W] !== '=')
  c.save()
  c.translate(x, y)
  if (!across) c.rotate(Math.PI / 2)
  rect(c, -16, -13, 32, 28, '#382237')
  rect(c, -16, -11, 32, 23, '#6d3931')
  for (let j = -16; j < 16; j += 8) {
    rect(c, j, -11, 7, 25, '#955035')
    rect(c, j, -11, 7, 21, '#c37842')
    rect(c, j + 1, -10, 5, 19, '#dd9958')
    rect(c, j + 1, -10, 1, 17, '#ffcb78')
    rect(c, j + 4, -6 + Math.floor(random(i + j) * 7), 1, 6, '#b6633c')
    for (const dy of [-9, 8]) rect(c, j + 3, dy, 2, 2, '#5f3532')
  }
  for (const d of [-1, 1]) {
    if (across ? (d < 0 ? north : south) : (d > 0 ? west : east)) {
      rect(c, -14, d < 0 ? -16 : 11, 28, 5, '#ae5f39')
      rect(c, -13, d < 0 ? -15 : 12, 26, 3, '#e7a958')
      continue
    }
    rect(c, -16, d * 11 - 1, 32, 3, '#643a35')
    rect(c, -16, d * 11 - 1, 32, 1, '#ffcf82')
    for (const a of [-12, 12]) {
      rect(c, a - 3, d * 11 - 3, 6, 6, '#472937')
      rect(c, a - 2, d * 11 - 2, 4, 4, '#ffe283')
      rect(c, a - 1, d * 11 - 1, 2, 2, '#9a5638')
    }
  }
  c.restore()
}

function grass(c: Pen, x: number, y: number, seed: number) {
  for (let j = 0; j < 22; j++) {
    const u = x - 12 + Math.round(random(seed * 19 + j) * 24), v = y - 7 + Math.floor(j / 5) * 5
    const h = 4 + Math.round(random(j * 3 + seed) * 6)
    oval(c, u, v, 4, 2, '#338144')
    for (let k = 0; k < h; k++) {
      const a = u + Math.round(k * .39) * (j % 2 ? -1 : 1)
      rect(c, a - 1, v - k, 4, 1, '#227749')
      rect(c, a, v - k, 2, 1, k < h * .6 ? '#52b64c' : '#c6e650')
    }
    if (j % 5 === 0) rect(c, u + (j % 2 ? -3 : 3), v - h - 3, 2, 4, '#fff697')
  }
}

function barrel(c: Pen, x: number, y: number) {
  rect(c, x - 12, y - 11, 24, 22, '#391233')
  oval(c, x, y + 10, 11, 4, '#391233')
  rect(c, x - 10, y - 10, 20, 22, '#a1263c')
  rect(c, x - 8, y - 9, 13, 20, '#ea3940')
  rect(c, x - 8, y - 9, 3, 19, '#ff7770')
  for (const d of [-8, 7]) {
    rect(c, x - 12, y + d, 24, 4, '#2b2540')
    rect(c, x - 11, y + d, 16, 2, '#6e7291')
    rect(c, x - 8, y + d, 5, 1, '#c4c9cc')
  }
  oval(c, x, y - 11, 12, 5, '#391233')
  oval(c, x, y - 11, 10, 3, '#fa8372')
  oval(c, x, y - 11, 7, 2, '#ad2639')
  rect(c, x + 3, y - 14, 4, 4, '#ffcf68')
  for (let k = 0; k < 7; k++) rect(c, x - 7 + k, y - k + 4, 15 - k * 2, 1, '#ffe26a')
  rect(c, x - 1, y - 2, 2, 4, '#541c31')
  rect(c, x - 1, y + 3, 2, 1, '#541c31')
}

function emblem(c: Pen, x: number, y: number, kind: string) {
  if (kind === 'star') {
    for (const [r, col] of [[15, '#2c2457'], [13, '#e9ba69'], [12, '#6754a8'], [9, '#403681']] as const) {
      oval(c, x, y, r, r - 3, col)
    }
    for (let i = -8; i <= 8; i++) {
      const w = Math.round(7 * (1 - Math.abs(i / 8)) ** 2)
      rect(c, x - w, y + i, w * 2 + 1, 1, '#ffe283')
    }
    rect(c, x - 1, y - 2, 3, 5, '#fff8de')
    for (const dx of [-9, 8]) for (const dy of [-8, 6]) rect(c, x + dx, y + dy, 3, 3, '#fff8de')
  } else if (kind === 'vent') {
    oval(c, x, y + 3, 15, 12, '#3d2036')
    oval(c, x, y + 1, 14, 11, '#7a3d42')
    oval(c, x, y, 13, 10, '#bc704b')
    oval(c, x, y, 11, 8, '#52233b')
    oval(c, x, y + 1, 10, 7, '#ff5015')
    oval(c, x, y + 1, 8, 5, '#ffbf33')
    for (let n = -8; n <= 8; n += 4) {
      rect(c, x + n - 1, y - 7, 2, 15, '#4c2a39')
      rect(c, x + n - 1, y - 8, 1, 14, '#77414a')
    }
  }
}

export function landIcon(c: Pen, kind: string) {
  if (kind === 'water' || kind === 'bridge') {
    oval(c, 16, 16, 15, 14, '#165098')
    oval(c, 16, 14, 15, 13, '#1aafd7')
    for (let n = 0; n < 3; n++) for (let i = 0; i < 22; i++) {
      rect(c, 5 + i, 7 + Math.sin(i * .51) * 1.5 + 6 * n, 1, 2, '#bdf9ff')
    }
    if (kind === 'bridge') bridge(c, 16, 16, 0, ['=', '='])
  } else if (kind === 'grass') grass(c, 16, 16, 1)
  else emblem(c, 16, 16, kind)
}

export function landscape(c: Pen, g: Game) {
  const { chapter, grid } = g
  c.imageSmoothingQuality = 'high'
  coastline(c, g)
  for (const [i, k] of grid.entries()) {
    const x = floorX(i) * 32 + 16, y = floorY(i) * 32 + 16
    if (k === '_' || k === '~') continue
    if (k === '=') bridge(c, x, y, i, grid)
    else ground(c, i, chapter)
    if (k === 's') emblem(c, x, y, 'star')
  }
}

// 树冠和草叶由数百笔像素组成，拆箱时复用相同格子的图案。阴影仍按原顺序叠加。
const props = new Map<string, HTMLCanvasElement>()
function stamp(c: Pen, x: number, y: number, key: string, draw: (pen: Pen) => void) {
  let image = props.get(key)
  if (!image) {
    image = document.createElement('canvas')
    image.width = image.height = 48
    const pen = image.getContext('2d', { willReadFrequently: true })!
    pen.translate(24, 24)
    draw(pen)
    props.set(key, image)
  }
  c.imageSmoothingEnabled = false
  c.drawImage(image, x - 24, y - 24)
  c.imageSmoothingEnabled = true
}

export function objects(c: Pen, g: Game) {
  const { chapter, grid } = g
  c.imageSmoothingQuality = 'high'
  for (const [i, k] of grid.entries()) {
    const x = floorX(i) * 32 + 16, y = floorY(i) * 32 + 16
    if (k === 'g') stamp(c, x, y, 'grass' + i, pen => grass(pen, 0, 0, i))
    if (k === 'v') emblem(c, x, y, 'vent')
    if (k !== '#' && k !== '+' && k !== '!') continue
    oval(c, x + 1, y + 10, 17, 7, '#1c163f42')
    oval(c, x, y + 11, 13, 4, '#16133c53')
    if (k === '!') {
      barrel(c, x, y)
      continue
    }
    if (k === '#' && random(i + chapter * 47) > .47) {
      if (chapter === 0) stamp(c, x, y, 'tree' + i, pen => tree(pen, 0, 0, i))
      else if (chapter === 1 || (chapter === 3 && i % 2)) stamp(c, x, y, 'pillar' + chapter, pen => pillar(pen, 0, 0, chapter))
      else stamp(c, x, y, 'crystal' + chapter, pen => crystal(pen, 0, 0, chapter === 3))
      continue
    }
    const tile = k === '+' ? 3 : random(i + 7) > .58 ? 2 : 0
    const size = k === '+' ? 29 : 34
    c.drawImage(tiles.source, [29, 337, 635, 946][tile], [24, 316, 619, 929][chapter], 281, 293,
      x - Math.floor(size / 2), y - Math.floor(size / 2) - 2, size, size + 2)
  }
}

// 地标只占外沿的缺口。基座不和能站立的岛岸相连。
function landmark(c: Pen, g: Game, t: number) {
  const { chapter, grid } = g
  const gaps = [7, 6, 8, 5, 9]
  const upper = gaps.find(x => grid[W + x] === '_')
  const lower = gaps.find(x => grid[(H - 2) * W + x] === '_')
  const x = upper ? upper * 32 + 16 : lower ? lower * 32 + 16 : 16
  const y = upper ? 49 : lower ? 399 : 215
  const ink = '#192544', red = '#bd3e40', sun = '#ffbd4e', pale = '#fff1ba'
  c.save()
  c.translate(x, y)
  oval(c, 0, 0, 15, 7, ink)
  oval(c, 0, -2, 14, 5, chapter === 0 ? '#66a351' : '#5d5b86')
  if (chapter === 2) {
    for (const [u, h] of [[-8, 20], [7, 24], [0, 31]]) {
      const v = -h
      for (let n = 0; n < 3; n++) {
        const f = (t * .4 + n * 7 + u + 19) % 20
        const r = 1 + Math.floor(f / 6)
        oval(c, u + Math.sin(f * .35) * 2, v - f - 3, r, r, '#40223b83')
      }
      rect(c, u - 5, v, 10, h, ink)
      rect(c, u - 4, v, 6, h - 2, '#97404c')
      rect(c, u - 3, v + 2, 2, h - 4, '#d8764e')
      for (let j = 0; j < h - 4; j += 8) rect(c, u - 4, v + j, 8, 2, '#5d2840')
      rect(c, u - 6, v - 2, 12, 5, ink)
      rect(c, u - 5, v - 2, 10, 2, '#ff962e')
      rect(c, u - 3, v - 3, 6, 2, '#fff4a0')
    }
    rect(c, -11, -12, 22, 14, ink)
    rect(c, -9, -10, 18, 10, '#7a3a46')
    for (let i = 0; i < 4; i++) rect(c, -7 + i * 4, -8, 2, 6, i % 2 ? '#ff9639' : '#ffdc66')
    c.restore()
    return
  }
  const moon = chapter === 3
  const body = moon ? '#af9ddb' : pale
  const top = moon ? '#8367cf' : red
  for (let i = 0; i < 28; i++) {
    const w = 10 - Math.floor(i / 7)
    rect(c, -w, -i - 1, w * 2, 1, ink)
    rect(c, -w + 2, -i - 1, 2 * w - 4, 1, chapter === 1 && i > 8 && i < 14 ? red : body)
    rect(c, 3, -i - 1, w - 4, 1, moon ? '#695597' : '#bf7d61')
  }
  rect(c, -3, -9, 6, 9, ink)
  rect(c, -2, -8, 3, 7, '#905044')
  rect(c, -9, -25, 18, 3, ink)
  rect(c, -7, -31, 14, 7, ink)
  rect(c, -5, -30, 10, 5, sun)
  rect(c, -3, -30, 6, 4, pale)
  for (let n = 0; n < 9; n++) {
    rect(c, n - 10, -32 - n, 20 - 2 * n, 1, ink)
    rect(c, n - 8, -32 - n, Math.max(0, 16 - 2 * n), 1, top)
  }
  rect(c, -1, -43, 2, 6, ink)
  rect(c, 0, -44, 5, 3, sun)
  if (!chapter) {
    for (let j = 0; j < 4; j++) {
      const a = t * .026 + j * Math.PI / 2
      for (let n = 0; n < 15; n++) {
        const u = Math.cos(a) * n, v = Math.sin(a) * n - 25
        rect(c, u - 1, v - 1, 3, 3, '#70352d')
        if (n > 5) rect(c, u + Math.sin(a) * 2 - 1, v - Math.cos(a) * 2 - 1, 3, 3, n > 12 ? '#ff9442' : pale)
      }
    }
    oval(c, 0, -25, 3, 3, ink)
    oval(c, 0, -25, 2, 2, sun)
  } else {
    const glow = c.createRadialGradient(0, -27, 1, 0, -27, 11 + Math.sin(t * .1) * 3)
    glow.addColorStop(0, moon ? '#9cf8ff' : '#fff188')
    glow.addColorStop(1, 'transparent')
    c.fillStyle = glow
    c.fillRect(-15, -42, 30, 30)
    if (moon) {
      for (const side of [-1, 1]) {
        rect(c, 11 * side - 3, -15, 6, 14, '#583d91')
        rect(c, 11 * side - 2, -14, 2, 11, '#c7b6ff')
        rect(c, 11 * side - 2, -17, 4, 4, sun)
      }
      oval(c, 0, -38, 6, 6, pale)
      oval(c, 2, -40, 5, 5, '#453e80')
    }
  }
  c.restore()
}

export function ambience(c: Pen, g: Game, t: number) {
  const { chapter } = g
  const { water, deep } = palettes[chapter]
  for (const [i, k] of g.grid.entries()) {
    const x = floorX(i) * 32 + 16, y = floorY(i) * 32 + 16
    const a = i * 19 + t * .13
    if (k === '_' || k === '~') {
      const u = x - 8 + Math.round(random(i) * 15), v = y - 7 + Math.round(random(i + 4) * 14)
      const bright = k === '~' ? water[4] : chapter === 2 ? '#ffc450' : chapter === 3 ? '#c6bbff' : '#6baecc'
      if (k === '_' && chapter > 1) {
        const h = chapter === 2 ? (t + i * 17) % 25 : 0
        rect(c, u, v - h, 2, 2, Math.sin(a) > .2 ? bright : deep[4])
        if (Math.sin(a) > .83) {
          rect(c, u - 2, v + 1 - h, 6, 1, bright)
          rect(c, u, v - 2 - h, 1, 6, bright)
        }
      } else {
        const w = 4 + Math.round(3 * Math.sin(a))
        rect(c, u - w, v, w * 2, 1, k === '~' ? water[3] : deep[4])
        rect(c, u - w + 3, v - 2, w + 1, 1, bright)
        rect(c, u + 5, v + 2, w, 1, k === '~' ? water[4] : deep[1])
      }
    } else if (k === 'v') {
      for (let j = 0; j < 3; j++) {
        const d = (t + j * 7 + i) % 24
        rect(c, x + Math.sin(a + j * 3) * 5, y - 2 - d, 2, 2, d < 14 ? '#ffed64' : '#ff9f45')
      }
    } else if (k === 's') {
      for (const d of [a, a + Math.PI]) rect(c, x + Math.sin(d) * 11, y + Math.cos(d) * 9, 2, 2, '#fcfffe')
    }
  }
  landmark(c, g, t)
}
