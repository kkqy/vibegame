import { colors } from '../shared/world.ts'
import type { Tools } from './models.ts'

const ivory = '#fff8dc',
  gold = '#ffbc22',
  timber = '#88432c',
  glass = '#18678f',
  light = '#7de3ff'
const paint = [
  ['#f65c3b', '#179bce', '#ef9428', '#24b199'],
  ['#474078', '#a84053', '#237b94', '#535294'],
  ['#2659a6', '#e45443', '#328aac', '#814dad'],
  ['#fb5488', '#8c5de3', '#ec7939', '#21bad8'],
  ['#0daba0', '#e58141', '#2279c5', '#9757be'],
  ['#11dae5', '#ff5fbd', '#ffa73e', '#8967ff'],
  ['#ff4931', '#f19629', '#9949cb', '#dc4256'],
  ['#297bdf', '#f15a58', '#ac67f0', '#20c5ae'],
]
export const stages = ['待售小屋', '花园小宅', '双层别墅', '精品公寓', '星级酒店']

export function building(s: Tools, map: number, style: number, level: number, owner: number) {
  const { box, tube, bud, rod, gable, mesh } = s
  const c = level ? colors[owner] : paint[map][style]
  const cyber = map === 5 || map === 7
  const walls = [
    ['#ffe0a0', '#fff4d8', '#ffccb4', '#fff0ce'],
    ['#ffe9c8', '#ffcfab', '#fff7e4', '#f8c8a3'],
    ['#c16c35', '#a44533', '#875442', '#a7633c'],
    ['#ffde95', '#f49e80', '#fcbf72', '#ff91ab'],
    ['#ffda9d', '#f3b95e', '#fff4c6', '#ffdfae'],
    ['#34366b', '#5b3a88', '#334682', '#29225f'],
    ['#ffebae', '#ffe3bf', '#edd0a8', '#ffd08c'],
    ['#c8dafa', '#959ce3', '#788ac1', '#bedce7'],
  ]
  const wall = walls[map][style]
  const trim = map === 1 || map === 2 ? timber : cyber ? '#48459a' : ivory
  const neon = map === 7 ? '#60fffd' : map === 5 ? paint[5][style] : light
  const floors = Math.max(1, level)
  const unit = level >= 3 ? 0.236 : 0.284
  const h = 0.102 + floors * unit
  const w = level >= 2 ? 0.727 : 0.651,
    d = level >= 2 ? 0.616 : 0.556
  // 墙基、门廊与窗套。各面都有窗户，旋转镜头可以看到建筑背面。
  box(trim, 0, 0.043, 0, w + 0.073, 0.085, d + 0.068)
  box(wall, 0, h / 2 + 0.027, 0, w, h, d, 0.052)
  for (let j = 0; j < floors; j++) {
    const y = 0.062 + unit * (j + 0.516)
    const lit = map === 2 || map === 1 ? '#ffcf5e' : cyber ? neon : light
    for (const side of [-1, 1]) {
      const x = side * w * 0.317
      for (const z of [-1, 1]) {
        if (j === 0 && z === 1 && side === 1) continue
        box(cyber ? '#162350' : glass, x, y, z * (d * 0.5 + 0.009), 0.142, unit * 0.646, 0.024, 0)
        box(lit, x, y + 0.02, z * (d * 0.5 + 0.023), 0.108, unit * 0.368, 0.012, 0)
        if (z === 1) box(trim, x, y - unit * 0.302, z * (d * 0.5 + 0.022), 0.166, 0.025, 0.067, 0)
      }
      box(cyber ? '#171844' : glass, side * (w * 0.5 + 0.006), y, 0, 0.025, unit * 0.58, d * 0.614, 0)
      box(lit, side * (w * 0.5 + 0.019), y + 0.015, 0, 0.016, unit * 0.331, d * 0.514, 0)
      box(trim, side * (w * 0.5 + 0.029), y, 0, 0.012, unit * 0.589, 0.033, 0)
    }
    if (j) {
      box(j === 3 ? gold : c, 0, y - unit * 0.473, 0, w + 0.066, 0.046, d + 0.049, 0.055)
      box(trim, 0, y - unit * 0.371, d * 0.5 + 0.027, w + 0.05, 0.051, 0.109, 0.03)
      for (const k of [-1, 1]) box(trim, k * 0.299, y - 0.025, d * 0.5 + 0.069, 0.026, 0.113, 0.028, 0)
      box(c, 0, y + 0.033, d * 0.5 + 0.069, 0.641, 0.028, 0.023, 0)
    }
  }
  const door = cyber ? '#182d62' : timber
  box(trim, 0.064, 0.19, d * 0.5 + 0.009, 0.247, 0.279, 0.055, 0.058)
  box(door, 0.064, 0.175, d * 0.5 + 0.042, 0.18, 0.253, 0.04, 0.064)
  box(cyber ? neon : '#7de6f8', 0.064, 0.231, d * 0.5 + 0.068, 0.115, 0.081, 0.021, 0.05)
  bud(gold, 0.121, 0.138, d * 0.5 + 0.068, 0.017)
  box('#efc389', 0.063, 0.047, d * 0.5 + 0.087, 0.335, 0.059, 0.157, 0.058)
  if (level > 0 || style % 2 === 1) {
    for (let j = -2; j <= 2; j++) {
      const color = j % 2 === 0 ? c : ivory
      box(color, 0.057 + j * 0.077, 0.319, d * 0.5 + 0.079, 0.08, 0.035, 0.169, 0.02)
      box(color, 0.057 + j * 0.077, 0.289, d * 0.5 + 0.158, 0.078, 0.058, 0.025, 0.21)
    }
  }
  // 各地的屋顶、窗饰、招牌与屋顶设备。
  if (map === 1) {
    for (const k of [-1, 1]) {
      box('#763440', k * 0.28, h / 2, 0.21, 0.063, h, 0.196, 0)
      box('#733841', k * 0.3, h / 2, -0.24, 0.06, h, 0.112, 0)
    }
    for (let i = 0; i < (level >= 2 || style === 0 ? 2 : 1); i++) {
      const edge = h + 0.02 + i * 0.161,
        r = 1 - i * 0.225
      box('#c34833', 0, edge, 0, 0.833 * r, 0.048, 0.786 * r)
      tube(c, 0, edge + 0.122, 0, 0.599 * r, 0.224, 0.238 * r, 4, Math.PI / 4)
      for (const k of [-1, 1])
        box(c, k * 0.375 * r, edge + 0.074, 0, 0.152 * r, 0.069, 0.854 * r, 0.03, 0, k * 0.32)
      box(trim, 0, edge + 0.236, 0, 0.435 * r, 0.069, 0.118)
      if (style !== 3)
        for (const k of [-1, 1]) {
          // 屋脊两端的翘角和瓦当。
          rod(c, k * 0.127 * r, edge + 0.225, 0.158 * r, k * 0.395 * r, edge + 0.101, 0.398 * r, 0.024)
          bud(gold, k * 0.398 * r, edge + 0.101, 0.398 * r, 0.028)
        }
    }
    rod(timber, -0.298, 0.319, 0.388, -0.298, h + 0.05, 0.388, 0.014)
    bud('#fb372f', -0.298, 0.277, 0.388, 0.07, 0.092, 0.069)
    tube(gold, -0.298, 0.193, 0.388, 0.038, 0.042)
  } else if (map === 3) {
    const icing = ['#fff5e7', '#ffb5de', '#915243', '#bbf5f8'][style]
    box(c, 0, h + 0.106, 0, w + 0.144, 0.222, d + 0.183, 0.31)
    box(icing, 0, h + 0.205, 0, w + 0.126, 0.125, d + 0.175, 0.23)
    for (let i = -3; i <= 3; i++) {
      bud(icing, i * 0.11, h + 0.142, d / 2 + 0.073, 0.071, 0.107 - (i % 2) * 0.022, 0.048)
      bud(
        ['#ff3678', '#f9d022', '#51d7fb', '#7345f1'][(i + 3) % 4],
        i * 0.093,
        h + 0.26,
        0.162 * Math.sin(7 * i),
        0.033,
      )
    }
    if (style % 2) {
      for (const k of [-1, 1]) {
        rod(
          k === 1 ? '#e96a33' : '#f7b65b',
          k * 0.048,
          h + 0.219,
          -0.088,
          k * 0.113,
          h + 0.449,
          -0.124,
          0.061,
        )
        bud(ivory, k * 0.113, h + 0.45, -0.124, 0.048, 0.016, 0.048)
      }
      bud(style === 1 ? '#71d5fa' : '#fc69a3', 0.051, h + 0.296, 0.03, 0.084)
    } else {
      bud('#ff2a50', 0, h + 0.331, 0, 0.108)
      rod('#329642', 0, h + 0.398, 0, 0.078, h + 0.484, 0, 0.018)
      bud('#3ba835', 0.093, h + 0.435, 0.047, 0.067, 0.032, 0.035, 0.364)
    }
    for (const k of [-1, 1])
      for (let i = 0; i < 5; i++)
        tube(i % 2 ? ivory : '#ff5574', k * 0.301, ((i + 0.5) * h) / 5, 0.27, 0.046, h / 5)
  } else if (map === 4) {
    box('#ffaf4a', 0, h + 0.033, 0, w + 0.103, 0.086, d + 0.114, 0.048)
    if (style === 1) {
      box('#ffe4a4', 0, h + 0.144, -0.047, w * 0.663, 0.198, d * 0.591, 0.054)
      box(c, 0, h + 0.251, -0.048, w * 0.746, 0.044, d * 0.698)
      for (const k of [-1, 1]) box(glass, k * 0.123, h + 0.17, 0.12, 0.073, 0.093, 0.024)
      box(gold, 0, h + 0.287, -0.048, 0.121, 0.071, 0.121)
    } else {
      tube(ivory, 0, h + 0.082, 0, 0.278, 0.074)
      bud(c, 0, h + 0.115, 0, 0.263, 0.256, 0.262)
      tube(gold, 0, h + 0.37, 0, 0.059, 0.153, 0.008)
      if (style === 3)
        for (const k of [-1, 1]) {
          tube(timber, k * 0.299, h + 0.185, 0.236, 0.067, 0.24, 0.056, 8)
          bud('#ffbe1f', k * 0.299, h + 0.337, 0.236, 0.074, 0.1, 0.074)
        }
    }
    for (const k of [-1, 1])
      for (const j of [-1, 1]) box('#ffe6a5', k * 0.296, h + 0.108, j * 0.277, 0.13, 0.179, 0.146, 0.055)
    for (const k of [-1, 1]) box('#dc8139', k * w * 0.459, h * 0.5, d * 0.496, 0.061, h, 0.058, 0.022)
  } else if (map === 5) {
    box(c, 0, h + 0.055, 0, w + 0.08, 0.068, d + 0.092, 0.071)
    box('#423a84', 0, h + 0.137, 0, w * 0.936, 0.119, d * 0.956, 0.112)
    if (style === 0 || style === 3) {
      box('#6354b4', 0.068, h + 0.241, -0.056, 0.278, 0.139, 0.23, 0.13)
      box(neon, 0.07, h + 0.303, -0.056, 0.175, 0.039, 0.145, 0.13)
      for (let j = -1; j < 2; j++) box(neon, 0.093 * j, h + 0.209, 0.193, 0.056, 0.024, 0.141)
    } else {
      tube('#212657', 0, h + 0.212, -0.05, 0.208, 0.074)
      tube(neon, 0, h + 0.263, -0.05, 0.196, 0.045)
      tube('#252866', 0, h + 0.292, -0.05, 0.151, 0.036)
      if (style === 1)
        for (const k of [-1, 1]) box('#fff095', k * 0.052, h + 0.316, -0.05, 0.025, 0.018, 0.104)
      box('#fff095', 0, h + 0.316, -0.05, 0.092, 0.019, 0.026)
    }
    for (const k of [-1, 1]) box(c, k * w * 0.482, h * 0.5, d * 0.5 + 0.031, 0.028, h, 0.039, 0)
    rod('#aabcf4', -0.21, h + 0.103, 0, -0.21, h + 0.371, 0, 0.017)
    bud('#ff5271', -0.21, h + 0.382, 0, 0.037)
  } else if (map === 6) {
    bud(ivory, 0, h + 0.039, 0, 0.446, 0.118, 0.414)
    const cap = style === 1 ? 0.358 : style === 3 ? 0.24 : 0.292
    bud(c, 0, h + 0.121, 0, 0.46, cap, 0.423)
    const spots = style % 2 ? 5 : 8
    for (let i = 0; i < spots; i++) {
      const a = (Math.PI * i * 2) / spots
      bud(ivory, 0.316 * Math.cos(a), h + 0.118 + cap * 0.658, 0.29 * Math.sin(a), 0.08, 0.048, 0.071)
    }
    if (style % 2) {
      for (const k of [-1, 1])
        bud(
          k === 1 ? '#54ab22' : '#86d72c',
          0.064 * k,
          h + 0.125 + cap,
          -0.007,
          0.116,
          0.047,
          0.071,
          0.476 * k,
        )
    } else bud(whiteCap(style), 0, h + 0.112 + cap, 0, 0.124, 0.018, 0.106)
    for (const k of [-1, 1]) rod(timber, k * 0.307, 0.06, 0.269, k * 0.307, h + 0.09, 0.269, 0.04)
  } else if (map === 7) {
    box(c, 0, h + 0.061, 0, w + 0.096, 0.113, d + 0.076, 0.15)
    tube(ivory, 0, h + 0.128, 0, 0.279, 0.084)
    if (style === 2) {
      rod('#5c6094', 0, h + 0.134, 0, 0.074, h + 0.257, 0, 0.048)
      bud(ivory, 0.034, h + 0.266, 0, 0.217, 0.05, 0.213, -0.381)
      rod('#3b4585', 0.035, h + 0.263, 0, 0.11, h + 0.421, 0, 0.013)
      bud('#ff613d', 0.11, h + 0.421, 0, 0.026)
    } else {
      bud('#287daa', 0, h + 0.145, 0, 0.254, 0.22, 0.249)
      bud('#73eaff', -0.028, h + 0.19, 0.026, 0.203, 0.18, 0.182)
      if (style === 3) for (const k of [-1, 1]) rod('#fff7fc', 0, h + 0.341, 0, k * 0.226, h + 0.167, 0, 0.02)
    }
    for (const side of [-1, 1]) {
      box(whiteCap(style), side * 0.316, h / 2, d * 0.48, 0.093, h + 0.092, 0.106, 0.21)
      bud(neon, side * 0.316, h + 0.087, d * 0.48, 0.052)
    }
  } else if (map === 0 && style === 3 && level < 3) {
    // 海边的露台小屋，楼顶有一把布面遮阳伞。
    box(c, 0, h + 0.031, 0, w + 0.116, 0.08, d + 0.088)
    box('#ffe3af', 0, h + 0.072, 0, w + 0.03, 0.039, d + 0.01)
    for (const k of [-1, 1]) {
      box(trim, (k * w) / 2, h + 0.112, 0, 0.045, 0.125, d + 0.066)
      box(trim, 0, h + 0.112, (k * d) / 2, w + 0.04, 0.125, 0.039)
    }
    rod(timber, 0.101, h + 0.093, 0.034, 0.101, h + 0.34, 0.034, 0.014)
    for (let j = 0; j < 8; j++) {
      const a = j * Math.PI * 0.25
      bud(
        j % 2 ? c : ivory,
        0.101 + 0.09 * Math.cos(a),
        h + 0.311,
        0.034 + 0.09 * Math.sin(a),
        0.116,
        0.039,
        0.064,
        -0.36,
        -a,
      )
    }
    bud(gold, 0.101, h + 0.366, 0.034, 0.026)
    box(c, -0.191, h + 0.119, 0.091, 0.161, 0.041, 0.293)
    box(ivory, -0.192, h + 0.146, 0.001, 0.148, 0.056, 0.074)
  } else if (map === 0 && (style === 2 || level >= 3)) {
    tube(c, 0, h + 0.171, 0, 0.633, 0.273, 0.26, 4, Math.PI / 4)
    box(c, 0, h + 0.033, 0, 0.878, 0.069, 0.859)
    box('#ffe4bc', 0, h + 0.285, 0, 0.401, 0.072, 0.393)
    box(c, 0, h + 0.335, 0, 0.334, 0.055, 0.331)
  } else {
    const height = map === 2 ? (style % 2 ? 0.314 : 0.386) : style === 0 ? 0.265 : 0.208,
      run = 0.419
    const length = Math.hypot(run, height)
    gable(wall, 0, h, 0, w, height, d)
    for (const k of [-1, 1]) {
      const r = -k * Math.atan2(height, run)
      box(c, (k * run) / 2, h + height / 2, 0, length + 0.041, 0.076, d + 0.152, 0.038, 0, r)
      if (map === 2)
        box(
          '#eafdff',
          k * (run / 2 + 0.024),
          h + height / 2 + 0.036,
          0,
          length + 0.046,
          0.066,
          d + 0.15,
          0.08,
          0,
          r,
        )
      else
        for (let j = -2; j <= 2; j++)
          box(c, (k * run) / 2, h + height / 2 + 0.039, j * 0.129, length + 0.012, 0.024, 0.032, 0.06, 0, r)
      box(trim, (k * run) / 2, h + height / 2, d / 2 + 0.074, length + 0.049, 0.066, 0.031, 0.03, 0, r)
    }
    box(map === 2 ? '#ffffff' : c, 0, h + height + 0.027, 0, 0.086, 0.091, d + 0.17)
    for (const k of [-1, 1]) {
      bud(trim, 0, h + 0.071, k * (d / 2 + 0.008), 0.083, 0.083, 0.029)
      bud(glass, 0, h + 0.071, k * (d / 2 + 0.029), 0.055, 0.055, 0.019)
    }
    box('#bf5633', 0.223, h + height * 0.616, -0.109, 0.102, height + 0.069, 0.106, 0.047)
    box('#fff1cd', 0.223, h + height + 0.075, -0.109, 0.146, 0.061, 0.137, 0.041)
    if (map === 2) {
      for (let j = -2; j <= 2; j++) {
        const size = 0.074 + 0.021 * Math.sin(j * 3.1 + style)
        bud('#f5fcff', -0.417, h + 0.041, j * 0.144, size, size * 0.813, size * 1.44)
        if (style !== 3) tube('#aff1ff', 0.421, h - 0.053, j * 0.143, 0.007, 0.098 + size * 0.4, 0.028, 5)
      }
    }
  }
  if (level) {
    const x = -0.281,
      y = h + 0.41 + (cyber ? 0.094 : 0)
    rod(ivory, x, h * 0.54, -0.181, x, y + 0.075, -0.181, 0.016)
    bud(gold, x, y + 0.08, -0.181, 0.031)
    box(c, x + 0.139, y - 0.022, -0.189, 0.26, 0.156, 0.031, 0.053)
    box(ivory, x + 0.135, y - 0.022, -0.169, 0.053, 0.053, 0.011, 0, 0, 0.785)
    if (level === 4) {
      box(gold, 0, h + 0.044, d * 0.5 + 0.052, 0.709, 0.139, 0.148, 0.114)
      for (let i = -2; i <= 2; i++)
        box(ivory, i * 0.118, h + 0.043, d * 0.5 + 0.131, 0.062, 0.062, 0.033, 0, 0, 0.785)
      for (const k of [-1, 1]) box(gold, k * 0.33, h / 2, 0.296, 0.038, h, 0.065, 0.024)
    }
  }
  return mesh()
}

function whiteCap(style: number) {
  return style % 2 ? '#fff9dc' : '#ffe7d9'
}
