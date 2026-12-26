import { maps, boards, districts } from '../shared/world.ts'
import type { Tools } from './models.ts'
import type { WindowLight } from './effects.ts'
import { terrain } from './terrain.ts'
const white = '#fff9ed',
  red = '#ff4746',
  blue = '#2883b9',
  yellow = '#ffc423',
  wood = '#af613b'
const tau = 2 * Math.PI
export function island(s: Tools, map: number, fast = false) {
  const { ball, bud, tube, rod, box, place } = s,
    m = maps[map],
    tiles = boards[map]
  const { ground, shore, water, rx, rz, x0, z0, size, plots } = terrain(map, fast)
  const night = map === 5 || map === 7
  const lamps: WindowLight[] = []
  const lamp = (x: number, y: number, z: number, size: number, color: string) =>
    lamps.push({ x, y, z, size, color })
  function palm(x: number, z: number, h: number, tilt = 1) {
    const dx = x + tilt * 0.21 * h
    rod(wood, x, -0.385, z, dx, h * 0.68, z, 0.104 * h, 0.062 * h)
    for (let i = 0; i < 9; i++) {
      const a = (i * tau) / 9,
        raised = i % 3 === 1
      ball(
        raised ? '#a6e629' : i % 2 ? '#67cf21' : '#19ab43',
        dx + Math.cos(a) * 0.238 * h,
        (raised ? 0.83 : 0.697) * h + Math.cos(a * 3) * 0.046,
        z + Math.sin(a) * 0.238 * h,
        0.356 * h,
        0.065 * h,
        0.139 * h,
        raised ? 0.268 : -0.37,
        -a,
      )
    }
    for (let i = 0; i < 3; i++)
      ball(
        '#a75128',
        dx + 0.091 * h * Math.cos(i * 2.1),
        0.58 * h,
        z + 0.091 * h * Math.sin(i * 2.1),
        0.083 * h,
      )
  }
  function bush(x: number, z: number, r: number, c = '#53be39') {
    ball(c, x, -0.088, z, r, r * 0.87, r * 0.93)
    ball('#8bd830', x + 0.57 * r, -0.097, z + 0.31 * r, r * 0.75)
    for (let i = 0; i < 3; i++)
      ball(
        i === 0 ? white : yellow,
        x + Math.sin(5 * i) * r * 0.48,
        r * 0.52,
        z + r * 0.35 * Math.cos(5 * i),
        0.049,
      )
  }
  function pine(x: number, z: number, h: number) {
    rod(wood, x, -0.2, z, x, 0.34, z, 0.094)
    for (let i = 0; i < 3; i++) {
      const r = h * (0.31 - i * 0.058)
      tube('#198576', x, (0.29 + 0.22 * i) * h, z, r, h * 0.5, 0.008, 9)
      tube('#f5fcff', x, (0.338 + 0.22 * i) * h, z, r * 0.94, h * 0.45, 0.006, 9)
    }
  }
  function sakura(x: number, z: number, h: number) {
    rod('#8c4947', x, -0.16, z, x, 0.71 * h, z, 0.088 * h, 0.052 * h)
    for (let i = 0; i < 6; i++) {
      const a = (tau * i) / 6
      ball(
        i % 2 ? '#ff91b8' : '#ffb6c8',
        x + Math.cos(a) * h * 0.266,
        0.679 * h,
        z + Math.sin(a) * h * 0.236,
        h * 0.286,
        h * 0.28,
        h * 0.287,
      )
    }
    ball('#ffcddd', x, 0.86 * h, z, 0.356 * h)
  }
  function rock(x: number, z: number, size: number) {
    const c = map === 2 ? '#e6f9ff' : map === 3 ? '#ffd4e8' : '#90a6af'
    ball(c, x, -0.61, z, size, size * 0.608, size * 0.87)
    ball(c, x + 0.66 * size, -0.62, z + 0.42 * size, size * 0.66, size * 0.51, size * 0.67)
    ball(c, x + 0.86 * size, -0.61, z - 0.53 * size, size * 0.37)
    ball('#b7f6ff', x, -0.59, z, size * 1.27, 0.025, size * 1.12)
  }
  place(x0, 0.068, z0, size, 0.083, () => {
    if (map === 0) {
      // 椰风海岸的螺旋灯塔与观景台。
      tube('#d3b793', 0, -0.02, 0, 0.85, 0.26, 0.77)
      for (let j = 0; j < 5; j++)
        tube(j % 2 ? red : white, 0, 0.28 + j * 0.33, 0, 0.63 - 0.048 * j, 0.34, 0.58 - 0.048 * j)
      tube('#31598b', 0, 1.8, 0, 0.62, 0.115)
      for (let i = 0; i < 12; i++) {
        const a = (i * tau) / 12,
          b = ((i + 1) * tau) / 12
        const x = 0.57 * Math.sin(a),
          z = 0.57 * Math.cos(a)
        rod(white, x, 1.84, z, x, 2.023, z, 0.018)
        rod(white, x, 2.023, z, 0.57 * Math.sin(b), 2.023, 0.57 * Math.cos(b), 0.019)
      }
      tube('#ffe967', 0, 2.05, 0, 0.35, 0.408)
      for (let i = 0; i < 8; i++) {
        const x = 0.362 * Math.sin((i * Math.PI) / 4),
          z = 0.362 * Math.cos((i * Math.PI) / 4)
        rod('#824031', x, 1.85, z, x, 2.294, z, 0.024)
      }
      tube(red, 0, 2.407, 0, 0.533, 0.344, 0.07)
      ball(yellow, 0, 2.62, 0, 0.091)
      rod(white, 0, 2.63, 0, 0, 3.123, 0, 0.023)
      box('#ff3438', 0.223, 2.981, 0, 0.439, 0.236, 0.031)
      ball(yellow, 0.21, 2.981, 0.022, 0.066, 0.066, 0.013)
      for (const k of [-1, 1]) {
        box(blue, k * 0.33, 0.64, 0.35, 0.128, 0.225, 0.143)
        box(blue, k * 0.36, 1.27, 0.22, 0.118, 0.173, 0.116)
      }
      box(wood, 0, 0.32, 0.6, 0.251, 0.386, 0.054)
      for (const k of [-1, 1]) {
        box('#ffecca', k * 0.163, 0.319, 0.584, 0.051, 0.448, 0.089)
      }
      tube('#d9cab1', 0, 0.109, 0.68, 0.265, 0.051)
      bud(yellow, 0.068, 0.307, 0.634, 0.025)
      box('#ffecca', 0, 0.544, 0.549, 0.413, 0.067, 0.141)
      lamp(x0, 2.116 * size + 0.068, z0 + 0.322 * size, 1.331 * size, '#ffbc39')
    } else if (map === 1) {
      for (let i = 0; i < 3; i++) {
        const h = i * 0.61
        box(white, 0, h + 0.16, 0, 1.42 - 0.15 * i, 0.59, 1.34 - 0.15 * i)
        for (const k of [-1, 1]) box(red, k * (0.62 - 0.077 * i), h + 0.18, 0, 0.103, 0.602, 1.38 - 0.15 * i)
        for (let j = -1; j <= 1; j++)
          box('#773843', j * 0.31, h + 0.189, 0.683 - 0.074 * i, 0.136, 0.33, 0.044)
        tube('#273b66', 0, h + 0.608, 0, 1.5 - 0.14 * i, 0.383, 0.422, 4, Math.PI / 4)
        box('#dc3936', 0, h + 0.4, 0, 2.15 - 0.22 * i, 0.098, 2.15 - 0.22 * i)
        const span = 1.068 - i * 0.106
        for (const k of [-1, 1])
          for (const j of [-1, 1]) {
            rod('#43507b', k * 0.28, h + 0.802, j * 0.28, k * span, h + 0.434, j * span, 0.041)
            rod('#3b4f78', k * span * 0.75, h + 0.465, j * span, k * span, h + 0.586, j * span, 0.051)
            bud(yellow, k * span, h + 0.59, j * span, 0.046)
            if (i === 0) {
              rod(
                '#713731',
                k * (span - 0.096),
                h + 0.418,
                j * (span - 0.072),
                k * (span - 0.096),
                h + 0.226,
                j * (span - 0.072),
                0.021,
              )
              bud(red, k * (span - 0.096), h + 0.169, j * (span - 0.072), 0.087, 0.108, 0.087)
            }
          }
      }
      tube(yellow, 0, 2.28, 0, 0.113, 0.693, 0.013)
      for (let i = 0; i < 4; i++) tube(yellow, 0, 2.111 + i * 0.121, 0, 0.175 - i * 0.028, 0.044, 0.113)
      for (const k of [-1, 1]) {
        rod(red, k * 0.543, -0.17, 1.57, k * 0.543, 1.02, 1.57, 0.068)
      }
      box(red, 0, 0.719, 1.57, 1.506, 0.09, 0.09)
      box(red, 0, 1, 1.57, 1.72, 0.14, 0.184)
      box('#383259', 0, 1.103, 1.57, 1.858, 0.071, 0.2)
    } else if (map === 2) {
      for (let j = -2; j <= 2; j++) {
        const h = [1.964, 1.18, 1.587][Math.abs(j)],
          x = j * 0.567,
          z = Math.abs(j) * 0.259 - 0.396
        tube('#9ce6ff', x, h / 2 - 0.15, z, 0.401, h, 0.328, 8)
        tube(white, x, h - 0.162, z, 0.408, 0.184, 0.443, 8)
        tube('#508cff', x, h + 0.317, z, 0.435, 0.829, 0.017, 8)
        ball(yellow, x, h + 0.731, z, 0.065)
        box(blue, x, h * 0.65, z + 0.332, 0.15, 0.311, 0.021)
        for (let n = 0; n < 8; n++) {
          const a = n * Math.PI * 0.25
          const u = x + 0.38 * Math.sin(a),
            v = z + 0.38 * Math.cos(a)
          tube(white, u, h - 0.016, v, 0.075, 0.168, 0.065, 6)
          rod('#91d3ff', u, h - 0.028, v, x, h + 0.731, z, 0.021, 0.009)
        }
        if (j === 0) lamp(x0, h * size + size * 0.717, z0 + z * size, 0.854, '#6ff5ff')
      }
      box('#3067ae', 0, 0.135, 0.049, 0.387, 0.51, 0.327)
      for (let i = 0; i < 3; i++) box('#9dddf6', 0, -0.111, 0.357 + i * 0.181, 0.714, 0.112, 0.173)
    } else if (map === 3) {
      for (let j = 0; j < 3; j++) {
        const y = j * 0.525,
          r = 1.42 - j * 0.373
        tube(j % 2 ? '#ffdc91' : '#ff8ea8', 0, y + 0.125, 0, r, 0.55)
        tube(white, 0, y + 0.405, 0, r + 0.017, 0.12)
        for (let i = 0; i < 18; i++) {
          const a = (i * tau) / 18
          ball(white, Math.cos(a) * r, y + 0.345, Math.sin(a) * r, r * 0.15, 0.177, r * 0.15)
          if (i % 2 === 0)
            ball('#ff3555', Math.cos(a) * (r - 0.171), y + 0.536, Math.sin(a) * (r - 0.171), 0.101)
        }
      }
      ball('#e92648', 0, 1.875, 0, 0.346)
      rod('#52bb34', 0, 2.161, 0, 0.202, 2.584, 0, 0.042)
      ball('#7dc332', 0.196, 2.397, 0, 0.203, 0.087, 0.123, 0.386)
    } else if (map === 4) {
      for (const [x, z, r] of [[0, -0.08, 1.815]]) {
        tube('#ffb84b', x, r * 0.54 - 0.15, z, r, r * 1.09, 0, 4, Math.PI / 4)
        tube(yellow, x, r * 0.95 - 0.144, z, r * 0.259, r * 0.28, 0, 4, Math.PI / 4)
        for (let i = 1; i <= 4; i++) {
          const w = r * (1 - i * 0.17)
          box('#e69741', x, r * i * 0.187 - 0.153, z, w * 1.428, 0.029, w * 1.428, 0)
        }
      }
      for (const k of [-1, 1]) {
        tube('#cb8532', 0.54 * k, 0.036, 1.362, 0.156, 0.382, 0.086, 4)
        tube(yellow, 0.54 * k, 0.282, 1.362, 0.129, 0.138, 0, 4)
        for (let j = 0; j < 2; j++)
          ball('#eeb561', k * (0.27 + Math.sin(j * 9) * 0.108), -0.137, 1.19 + j * 0.266, 0.095, 0.042, 0.056)
        box('#c88030', k * 0.325, 0.17, 1.217, 0.141, 0.431, 0.247)
        box(yellow, k * 0.325, 0.338, 1.217, 0.172, 0.071, 0.26)
        lamp(x0 + size * 0.545 * k, 0.44, z0 + size * 1.362, 0.586, '#ffaa21')
      }
      box('#75392d', 0, 0.117, 1.237, 0.522, 0.469, 0.18)
      box('#ef9a33', 0, 0.388, 1.195, 0.964, 0.146, 0.324)
      box('#00babe', 0, 0.403, 1.365, 0.123, 0.123, 0.046, 0, 0, 0.785)
      for (let i = 0; i < 3; i++)
        box('#f8b14c', 0, 0.077 - i * 0.043, 1.399 + i * 0.102, 0.557 + 0.055 * i, 0.066, 0.138, 0)
    } else if (map === 5) {
      for (let i = -2; i <= 2; i++) {
        const h = 1 + 1.14 * (0.5 + 0.5 * Math.cos(i * 5)),
          x = i * 0.881,
          z = 0.62 * Math.sin(i * 11) + 0.02
        const neon = ['#fb56bf', '#38f5ff', '#ffbc47'][Math.abs(i) % 3]
        if (i === 0) {
          tube('#ee71b7', 0, 1, 0, 0.329, 2, 0.11)
          tube('#294092', 0, 1.91, 0, 0.635, 0.347, 0.504)
          tube('#e154ae', 0, 1.696, 0, 0.469, 0.122, 0.59)
          tube('#ff87c8', 0, 2.109, 0, 0.496, 0.117, 0.435)
          tube('#63f7ff', 0, 1.95, 0, 0.646, 0.079)
          tube('#ffa9df', 0, 2.525, 0, 0.12, 1, 0)
          lamp(x0, 2.03 * size, z0 + 0.472 * size, 1.97 * size, '#35cfff')
          lamp(x0, 3.036 * size, z0, 0.85, '#ff57ac')
          continue
        }
        box(i % 2 ? '#3848ab' : '#6762d3', x, h / 2 - 0.15, z, 0.722, h, 0.794, 0.025)
        box(neon, x, h - 0.148, z, 0.738, 0.088, 0.822)
        box('#343582', x, h - 0.05, z, 0.406, 0.113, 0.354)
        rod(neon, x, h, z, x, h + 0.211, z, 0.022)
        lamp(x0 + x * size, h * size + 0.22, z0 + z * size, 0.805, neon)
        for (let j = 0; j < Math.floor(h / 0.273) - 1; j++) {
          box(neon, x, 0.161 + j * 0.243, z + 0.405, 0.498, 0.084, 0.015)
          box('#b9b2ff', x + 0.363, 0.161 + j * 0.243, z, 0.022, 0.088, 0.596)
        }
      }
    } else if (map === 6) {
      for (const [x, z, h] of [
        [0, 0, 1.61],
        [-1.14, 0.743, 0.51],
        [1.07, 0.517, 0.589],
      ]) {
        tube('#fff2c9', x, h * 0.294 - 0.11, z, 0.471 * h, h * 0.633, 0.367 * h)
        ball('#ff443b', x, h * 0.71, z, 0.711 * h, 0.461 * h, 0.699 * h)
        for (let i = 0; i < 9; i++) {
          const a = (tau * i) / 9
          ball(
            white,
            x + 0.585 * h * Math.sin(a),
            h * 0.944,
            z + 0.575 * h * Math.cos(a),
            0.108 * h,
            0.079 * h,
            0.106 * h,
          )
        }
        box(wood, x, 0.133 * h, z + 0.444 * h, 0.297 * h, 0.42 * h, 0.077)
        for (const k of [-1, 1]) {
          ball('#39b5e6', x + 0.31 * k * h, h * 0.308, z + 0.282 * h, 0.106 * h)
          if (x === 0)
            rod('#90502e', k * 0.161 * h, 0, z + 0.437 * h, k * 0.161 * h, h * 0.314, z + 0.437 * h, 0.036)
        }
        if (!x) {
          ball('#b8522e', 0, 0.306 * h, 0.446 * h, 0.147 * h, 0.134 * h, 0.035 * h)
          for (let j = -2; j <= 2; j++) box('#f29542', j * 0.081, 0.235, 0.758, 0.016, 0.498, 0.026)
          bud(yellow, 0.114, 0.229, 0.811, 0.047)
          box('#b06634', 0, -0.065, 0.834, 0.782, 0.081, 0.293)
          for (let i = 0; i < 5; i++) {
            bud(
              white,
              0.259 * Math.cos(i * 1.257),
              h * 1.154,
              0.23 * Math.sin(i * 1.257),
              0.086,
              0.044,
              0.097,
            )
          }
          rod('#662b17', -0.498, h * 0.749, 0.138, -0.622, h * 1.27, 0.124, 0.141)
          tube('#954328', -0.626, h * 1.276, 0.119, 0.196, 0.147, 0.183)
        }
      }
    } else {
      tube('#6465ae', 0, -0.073, 0, 1.312, 0.245)
      tube('#70eafb', 0, 0.043, 0, 1.081, 0.072)
      tube(white, 0, 1.103, 0, 0.547, 1.524, 0.421)
      tube(red, 0, 2.207, 0, 0.439, 0.7, 0.035)
      for (const k of [-1, 1]) rod(red, k * 0.698, 0.118, 0, k * 0.413, 0.973, 0, 0.201, 0.074)
      ball(yellow, 0, 1.313, 0.452, 0.28, 0.283, 0.086)
      ball('#33b7ef', 0, 1.319, 0.49, 0.201, 0.211, 0.065)
      for (const k of [-1, 1]) {
        tube('#b5c9ff', k * 0.723, 0.072, 0.614, 0.094, 0.291, 0.074)
        rod(white, k * 0.723, 0.174, 0.614, k * 0.723, 0.513, 0.614, 0.027)
        box('#41489c', k * 0.723, 0.488, 0.614, 0.398, 0.273, 0.041, 0.028)
        for (let j = -1; j <= 1; j++) box('#61ebff', 0.723 * k + j * 0.124, 0.49, 0.637, 0.027, 0.26, 0.024)
        lamp(x0 + 0.794 * k * size, 0.283, z0 + 0.219, 0.876, '#23deff')
      }
      tube(red, 0, 0.559, 0, 0.547, 0.132, 0.543)
      tube(blue, 0, 0.677, 0, 0.541, 0.061, 0.536)
      for (let i = 0; i < 12; i++) {
        const x = 1.175 * Math.cos((i * tau) / 12),
          z = 1.175 * Math.sin((i * tau) / 12)
        ball('#dcfaff', x, 0.068, z, 0.068)
      }
    }
  })
  const landmark = s.mesh()
  // 在每处房产前留一条有街区颜色的门廊。玩家和路障始终站在门外的路面。
  for (const [i, t] of tiles.entries()) {
    const { x, z, plot } = t
    if (t.kind === 'portal') lamp(x, 0.225, z, 0.989, '#62daff')
    if (plot) {
      const direction = Math.atan2(x - plot.x, z - plot.z)
      place(plot.x, 0, plot.z, 1, direction, () => {
        const base = night ? '#505697' : map === 2 ? '#f0fbff' : map === 4 ? '#eab16b' : '#f1d2a2'
        box(base, 0, -0.042, 0, 0.965, 0.11, 0.956, 0.093)
        box(night ? '#737dc2' : map === 2 ? '#d8f6ff' : '#ffedc3', 0, 0.006, 0, 0.865, 0.033, 0.821, 0.066)
        box(districts[t.zone], 0, 0.034, 0.456, 0.54, 0.041, 0.121, 0.04)
        if (!night) {
          for (const k of [-1, 1]) {
            const tone = map === 2 ? white : map === 3 ? '#fa7bb7' : '#3fb141'
            bud(tone, 0.363 * k, 0.095, 0.359, 0.111, 0.106, 0.096)
            bud(
              map === 2 ? '#aad8fc' : map === 3 ? '#9a72f8' : '#8cd422',
              0.31 * k,
              0.074,
              0.397,
              0.106,
              0.067,
              0.074,
            )
            if ((i + k) % 3 !== 1) bud(i % 2 ? white : '#ffbd26', 0.359 * k, 0.188, 0.354, 0.041)
          }
        } else for (const k of [-1, 1]) box('#72edf8', 0.358 * k, 0.036, 0.418, 0.173, 0.043, 0.058, 0)
      })
    }
    const bridge = water(x, z) < 0.24
    const woodwork =
      map === 1 ? '#c92c33' : map === 2 ? '#7a8ab3' : map === 3 ? '#ad6045' : night ? '#382f7f' : '#af6334'
    const trim = night ? '#45f7fc' : map === 1 ? '#ff5c52' : '#ffe4ad'
    // 连续的路肩沿实际相连的边铺设，岔道处不设路缘。
    for (const n of t.next) {
      const q = tiles[n]
      box(
        night ? '#8681c3' : '#c5a282',
        (x + q.x) / 2,
        -0.029,
        (z + q.z) / 2,
        x === q.x ? 0.87 : 0.285,
        0.101,
        x === q.x ? 0.285 : 0.87,
        0.027,
      )
    }
    const joined = [...t.next, ...t.back].map((n) => tiles[n])
    if (bridge) box(woodwork, x, -0.111, z, 0.995, 0.198, 0.995, 0.044)
    for (const [dx, dz] of [
      [0, 1],
      [0, -1],
      [-1, 0],
      [1, 0],
    ]) {
      if (joined.some((v) => v.x === x + dx && v.z === z + dz)) continue
      if (plot && plot.x === x + dx && plot.z === z + dz) continue
      place(x, 0, z, 1, Math.atan2(dx, dz), () => {
        if (bridge) {
          box(woodwork, 0, 0.133, 0.485, 0.99, 0.069, 0.068, 0.029)
          for (const k of [-1, 1]) {
            box(woodwork, k * 0.375, -0.172, 0.486, 0.105, 0.864, 0.113, 0.031)
            box(trim, k * 0.375, 0.258, 0.486, 0.125, 0.073, 0.13, 0.069)
          }
          box(trim, 0, 0.206, 0.482, 1, 0.039, 0.046, 0.025)
        } else {
          box(night ? '#555282' : '#ecc691', 0, 0.004, 0.471, 0.893, 0.099, 0.074, 0.043)
          if (i % 3 === 0 && !t.plot) {
            for (let j = -1; j <= 1; j++)
              box(night ? '#71fcff' : white, j * 0.282, 0.061, 0.473, 0.219, 0.032, 0.081, 0.021)
          }
        }
      })
    }
  }

  function palmGarden(x: number, z: number, n: number) {
    palm(x - 0.032, z, 0.743 + n * 0.243, n > 0.48 ? 1 : -1)
    bush(x + 0.198, z + 0.13, 0.184)
    bud('#ff7256', x + 0.217, 0.129, z + 0.19, 0.039)
  }
  function lantern(x: number, z: number, h: number) {
    rod(wood, x, -0.12, z, x, h, z, 0.031)
    box('#854834', x + 0.116, h, z, 0.424, 0.054, 0.063, 0.05)
    tube(yellow, x + 0.25, h - 0.063, z, 0.064, 0.045)
    bud(red, x + 0.25, h - 0.178, z, 0.116, 0.141, 0.114)
    tube(yellow, x + 0.25, h - 0.31, z, 0.064, 0.038)
    lamp(x + 0.25, h - 0.172, z + 0.12, 0.598, '#ff7944')
  }
  function snowman(x: number, z: number) {
    ball('#deefff', x, 0.129, z, 0.226)
    ball(white, x, 0.409, z, 0.18)
    tube(red, x, 0.3, z, 0.19, 0.067)
    for (const k of [-1, 1]) bud('#313860', x + k * 0.071, 0.423, z + 0.149, 0.029)
    rod('#ff8812', x, 0.371, z + 0.167, x, 0.35, z + 0.305, 0.04, 0)
    tube(blue, x, 0.616, z, 0.169, 0.127, 0.123)
    bud(white, x, 0.734, z, 0.061)
  }
  function lollipop(x: number, z: number, h: number, i: number) {
    rod(white, x, -0.13, z, x, h, z, 0.045)
    ball(['#f764a8', '#65c5f8', '#a474ed'][i % 3], x, h, z, 0.33, 0.33, 0.124)
    for (let j = 0; j < 24; j++)
      bud(white, x + 0.011 * j * Math.cos(j * 0.51), h + 0.011 * j * Math.sin(j * 0.51), z + 0.118, 0.035)
    bud('#fb73a8', x + 0.102, -0.013, z, 0.195)
  }
  function fruitTree(x: number, z: number, h: number) {
    rod(wood, x, -0.155, z, x, 0.727 * h, z, 0.099, 0.071)
    ball('#27a645', x, 0.734 * h, z, 0.422 * h, 0.408 * h, 0.374 * h)
    ball('#7fc632', x + 0.105, 0.987 * h, z, 0.329 * h)
    for (let j = 0; j < 3; j++)
      bud('#ff4844', x + 0.218 * (j - 1), (0.944 - 0.201 * (j % 2)) * h, z + 0.302 * h, 0.072)
  }
  function crystal(x: number, z: number, h: number) {
    for (const k of [-1, 0, 1]) {
      const v = h * (k ? 0.56 : 1)
      tube(k ? '#40e3ef' : '#a184f9', x + k * 0.184, v / 2 - 0.081, z + k * 0.131, 0.139, v, 0.113, 6)
      tube(k ? '#77fafd' : '#cd8cfa', x + k * 0.184, v - 0.016, z + k * 0.131, 0.113, 0.135, 0, 6)
    }
    lamp(x, h + 0.096, z, 0.764, '#9f65fc')
  }
  function streetlight(x: number, z: number, h: number) {
    tube('#322f65', x, h / 2, z, 0.053, h, 0.031, 7)
    tube('#6869c6', x, h, z, 0.165, 0.122, 0.09, 8)
    bud('#f6fc9c', x, h - 0.056, z, 0.139, 0.053, 0.136)
    tube('#75def7', x, 0.083, z, 0.087, 0.102, 0.074, 8)
    lamp(x, h - 0.021, z + 0.071, 0.712, '#89f3ff')
  }
  function parasol(x: number, z: number, k: number) {
    rod(wood, x, -0.08, z, x, 0.61, z, 0.023)
    for (let i = 0; i < 8; i++)
      ball(
        i % 2 ? white : k ? yellow : red,
        x + 0.177 * Math.cos((i * Math.PI) / 4),
        0.615,
        z + 0.177 * Math.sin((i * Math.PI) / 4),
        0.219,
        0.072,
        0.119,
        -0.39,
        (-i * Math.PI) / 4,
      )
    bud(yellow, x, 0.727, z, 0.037)
    box(white, x + 0.072, -0.011, z + 0.208, 0.416, 0.079, 0.528, 0.08, -0.34)
    for (const j of [-1, 1])
      box(
        k ? '#ff7e48' : '#38bdff',
        x + 0.072 - 0.33 * j * 0.172,
        0.026,
        z + 0.208 + 0.94 * j * 0.172,
        0.416,
        0.019,
        0.066,
        0.01,
        -0.34,
      )
  }
  const busy = tiles.map(({ x, z }) => ({ x, z })).concat(plots)
  let counter = 0
  for (let z = -rz - 1; z <= rz + 1; z++)
    for (let x = -rx - 1; x <= rx + 1; x++) {
      const blocked = busy.some((p) => p.x === x && p.z === z)
      if (blocked || shore(x, z) < 0.413 || Math.hypot(x - x0, z - z0) < (map === 5 ? 2.263 : size * 1.552))
        continue
      const n = 0.5 + 0.5 * Math.cos(11.2 * x + 3.76 * z),
        i = counter++
      // 不在重要格子下方和竖屏的前景栽种高树。
      if (
        tiles.some((t) => ((t.x === x && t.z === z - 1) || (t.x === x + 1 && t.z === z)) && t.kind !== 'land')
      ) {
        if (night) crystal(x, z, 0.267)
        else if (map === 2) bud(white, x, -0.032, z, 0.291, 0.196, 0.23)
        else if (map === 3) bud('#ff839a', x, -0.038, z, 0.223, 0.233, 0.219)
        else bush(x, z, 0.261)
        continue
      }
      if (map === 0) {
        if ((i % 4 === 1 || i % 5 === 2) && z > 0) parasol(x, z, i % 2)
        else if (n > 0.265) palmGarden(x, z, n)
        else bush(x, z, 0.344)
      } else if (map === 1) {
        if (i % 4) sakura(x, z, 0.788 + 0.313 * n)
        else lantern(x - 0.082, z, 0.82)
      } else if (map === 2) {
        if (i % 5 === 1) snowman(x, z)
        else pine(x, z, 0.791 + 0.565 * n)
      } else if (map === 3) {
        if (n < 0.657) lollipop(x, z, 0.649 + 0.28 * n, i)
        else
          for (const k of [-1, 1])
            bud(k > 0 ? '#ffc8e5' : '#ef8ca3', x + k * 0.195, -0.016, z, 0.25, 0.262, 0.281)
      } else if (map === 4) {
        if (n > 0.379) palmGarden(x, z, n)
        else {
          tube('#d38839', x, 0.214, z, 0.311, 0.54, 0.217, 5)
          tube(yellow, x, 0.593, z, 0.252, 0.223, 0.01, 5)
        }
      } else if (map === 5) streetlight(x, z, 0.655 + 0.312 * n)
      else if (map === 6) {
        if (n > 0.314) fruitTree(x, z, 0.78 + n * 0.38)
        else bush(x, z, 0.33)
      } else crystal(x, z, 0.528 + n * 0.418)
    }
  // 岸边的草簇、贝壳和碎石沿等高线分布。
  for (let i = 0; i < 1100; i++) {
    const x = Math.sin(i * 61.148) * (rx + 2.32),
      z = Math.sin(i * 31.734) * (rz + 2.32)
    const d = shore(x, z)
    if (d < 0.106 || d > 0.699 || busy.some((q) => Math.abs(q.x - x) < 0.547 && Math.abs(q.z - z) < 0.547))
      continue
    if (d < 0.209) {
      bud(i % 3 ? m.rim : white, x, -0.243, z, 0.063, 0.027, 0.051)
    } else if (d > 0.394) {
      const c = night
        ? '#81faff'
        : map === 2
          ? '#b9daff'
          : map === 3
            ? '#f87082'
            : map === 4
              ? '#d59045'
              : '#55af32'
      for (let j = -1; j <= 1; j++) bud(c, x + j * 0.045, -0.037, z, 0.019, 0.063, 0.026, -j * 0.477)
      if (i % 6 === 0) bud(i % 2 ? white : yellow, x + 0.026, 0.042, z, 0.046)
    }
  }
  // 视野外仍有可随镜头旋转看到的小岛、码头和礁石。
  for (let i = 0; i < 75; i++) {
    const a = i * 2.4,
      r = 1.113 + (i % 6) * 0.107
    const x = Math.cos(a) * (rx + 1.286) * r,
      z = Math.sin(a) * (rz + 1.562) * r
    if (shore(x, z) > -0.344) continue
    if (night) bud(i % 3 ? '#ffffff' : '#ffce77', x, -0.512, z, 0.019 + (i % 5) * 0.008)
    else if (map === 4) tube('#e39952', x, -0.57, z, 0.153 + (i % 4) * 0.172, 0.564, 0, 5)
    else if (i % 3 === 0) rock(x, z, 0.197 + (i % 3) * 0.11 + (i % 7) * 0.039)
  }
  const spots = [
    [-9.37, 3.76],
    [8.98, -4.559],
    [9.761, -0.368],
    [-8.182, -5.248],
    [5.742, 6.169],
    [-4.466, -6.467],
  ]
  for (const [i, [x, z]] of spots.entries()) {
    const width = 0.738 + 0.282 * Math.cos(i * 17)
    if (map === 7) {
      // 行星有独立的轴倾角，环带与彩色云层围着同一转轴。
      const axis = 0.355 * Math.sin(i * 3.45 + 1)
      const tone = ['#7467be', '#f97541', '#3483c6', '#da66b3', '#8c79c9', '#ec9746'][i]
      s.planet(x, z, width, axis, tone, i % 2 ? '#ffaa51' : '#b58ce8')
      const moon = 1.76 * width
      bud('#fff6d7', x + moon * Math.cos(i + 0.11), 0.054, z + moon * Math.sin(i + 0.11), 0.103 * width)
      lamp(x, 0.31, z, width * 1.716, tone)
      continue
    }
    if (map === 5) {
      box('#5755b6', x, -0.39, z, 1.58, 0.655, 1.55)
      for (let j = -1; j <= 1; j++) {
        const h = (z > 0 ? 0.967 : 1.94) + ((i + j) % 3) * 0.422
        box('#364682', x + j * 0.47, h / 2 - 0.161, z, 0.452, h, 0.713, 0.059)
        for (let k = 0; k < h / 0.34; k++)
          box(j ? '#f8cc63' : '#5df4ff', x + j * 0.47, k * 0.309, z + 0.356, 0.379, 0.068, 0.021, 0)
      }
      continue
    }
    const sand =
      map === 1 ? '#ffdab0' : map === 3 ? '#fff0ce' : map === 2 ? '#d9f9ff' : map === 6 ? '#edaa61' : m.rim
    const cap = map === 2 ? white : map === 4 ? '#ffbb4f' : map === 3 ? '#fba0c9' : '#8fd13e'
    const length = width + 0.439,
      depth = width + 0.271
    if (map !== 4) {
      ball(map === 3 ? '#ffe6f7' : '#95f1fb', x, -0.614, z, length + 0.111, 0.053, depth + 0.103)
      ball(sand, x, -0.683, z, length, 0.464, depth)
      ball(cap, x - 0.064, -0.378, z - 0.094, length * 0.722, 0.241, depth * 0.713)
      for (let n = 0; n < 8; n++) {
        const a = (i + n) * 2.321
        bud(
          n % 2 ? '#e6edec' : sand,
          x + Math.sin(a) * length * 0.815,
          -0.415,
          z + Math.cos(a) * depth * 0.841,
          0.083,
          0.041,
          0.064,
        )
      }
    } else {
      ball('#e39a43', x, -0.73, z, length + 0.485, 0.669, depth + 0.072)
      ball('#ffba59', x + 0.2, -0.476, z, length, 0.376, depth)
    }
    if (map === 2) {
      pine(x, z, 1.364)
      snowman(x + 0.473, z + 0.287)
    } else if (map === 1) {
      sakura(x, z, 1.373)
      lantern(x + 0.412, z + 0.21, 0.632)
    } else if (map === 3) {
      lollipop(x, z, 0.842, i)
      bud('#ff6095', x - 0.449, -0.126, z + 0.259, 0.206)
      bud('#7fe1fc', x + 0.401, -0.145, z + 0.319, 0.174)
    } else if (map === 6) {
      fruitTree(x, z, 1.181)
      for (const k of [-1, 1]) {
        tube(white, x + 0.369 * k, -0.081, z + 0.327, 0.068, 0.219)
        bud(k === 1 ? yellow : red, x + 0.369 * k, 0.058, z + 0.327, 0.168, 0.137, 0.159)
      }
    } else {
      palm(x, z, 1.266, Math.sign(x))
      if (i % 2 === 0 && map !== 4) parasol(x - 0.47, z + 0.267, i === 2 ? 1 : 0)
      else bush(x - 0.409, z + 0.171, 0.238)
      bush(x + 0.414, z + 0.041, 0.219)
      if (map === 0) {
        for (const k of [-1, 1]) {
          bud(k === 1 ? '#fffbe8' : '#ff8a75', x + 0.172 * k, -0.227, z + 0.555, 0.074, 0.062, 0.083)
          bud('#f79e4d', x + 0.163 * k, -0.219, z + 0.607, 0.028, 0.041, 0.037)
        }
      }
    }
  }
  if (map === 0) {
    // 带系缆桩和救生圈的小码头。
    place(-4.991, -0.164, 4.014, 1, -0.072, () => {
      for (let j = 0; j < 14; j++)
        box(j % 3 ? '#d7904d' : '#e4a562', 0, 0, j * 0.156, 1.049, 0.115, 0.147, 0.036)
      for (const k of [-1, 1])
        for (const j of [0, 1, 2]) {
          tube(wood, k * 0.508, -0.137, j, 0.076, 0.674)
          tube('#fff0be', k * 0.508, 0.151, j, 0.081, 0.054)
        }
      for (let i = 0; i < 12; i++) {
        const a = (i * tau) / 12
        bud(
          i % 3 ? red : white,
          0.49,
          0.141 + 0.132 * Math.sin(a),
          1.553 + 0.132 * Math.cos(a),
          0.049,
          0.056,
          0.056,
        )
      }
      box('#bd743a', -0.283, 0.225, 1.741, 0.315, 0.325, 0.316, 0.04)
      for (const k of [-1, 1]) box('#efae5a', -0.283 + k * 0.117, 0.222, 1.741, 0.061, 0.348, 0.328, 0.034)
    })
  }
  const center = {
    x: x0,
    z: z0,
    height: [3.06, 2.67, 2.73, 2.624, 2.07, 3.09, 1.972, 2.62][map] * size,
    width: [0.632, 1.198, 1.493, 1.14, 1.024, 1.82, 1.093, 0.608][map] * size,
  }
  return { ground, landmark, decor: s.mesh(), center, lamps }
}
