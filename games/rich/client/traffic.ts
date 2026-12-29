import * as T from 'three'
import type { Tools } from './models.ts'

const white = '#fffdf2',
  red = '#fa473e',
  navy = '#163255',
  sun = '#ffbe14',
  blue = '#19c6fa',
  wood = '#a65827'

// 动景在港外、河道或地标旁活动，不占用道路与建筑用地。
export function traffic(
  s: Tools,
  id: number,
  world: T.Scene,
  center: { x: number; z: number },
  rx: number,
  rz: number,
): (time: number) => void {
  const { box, bud, ball, rod, tube } = s
  function object() {
    const m = s.mesh()
    m.castShadow = false
    world.add(m)
    return m
  }
  if (id === 0) {
    ball('#ba472c', 0, 0, 0, 0.586, 0.169, 0.212)
    ball(white, 0, 0.052, 0, 0.604, 0.123, 0.215)
    ball('#a76937', 0, 0.139, 0, 0.38, 0.054, 0.134)
    rod(wood, 0, 0.03, 0, 0, 1.028, 0, 0.021)
    box('#ff5134', 0.115, 0.984, 0, 0.235, 0.107, 0.029)
    for (let i = 0; i < 16; i++) {
      const w = 0.411 - 0.024 * i
      box(
        i % 5 < 2 ? '#ff6332' : white,
        w / 2,
        0.241 + i * 0.041,
        0.026 * Math.sin(i * 0.22),
        w,
        0.043,
        0.039,
        0.02,
      )
      box(white, -w * 0.5 - 0.044, 0.211 + i * 0.035, 0, w, 0.038, 0.031, 0.02)
    }
    const boat = object()
    bud(white, 0, 0, 0, 0.123, 0.071, 0.066)
    bud(white, 0.081, 0.049, 0, 0.061)
    rod(sun, 0.127, 0.045, 0, 0.21, 0.031, 0, 0.034, 0.006)
    bud(navy, 0.099, 0.066, 0.048, 0.01)
    bud(navy, 0.099, 0.066, -0.048, 0.01)
    const gull = object()
    for (const k of [-1, 1]) {
      bud('#fffefa', -0.008, 0.022, k * 0.107, 0.082, 0.041, 0.147)
      bud('#deefff', -0.045, 0.027, k * 0.276, 0.054, 0.026, 0.129)
      bud('#566787', -0.072, 0.026, k * 0.371, 0.044, 0.021, 0.058)
      const wing = object()
      wing.userData.k = k
      gull.add(wing)
    }
    const flock = [gull, gull.clone(), gull.clone()]
    world.add(...flock.slice(1))
    return (t) => {
      boat.position.set(Math.sin(t * 0.175) * 4.15, -0.48 + 0.034 * Math.sin(t * 2.48), -rz - 2.36)
      boat.rotation.z = 0.069 * Math.sin(t * 2.35)
      boat.rotation.y = 0.287 * Math.sin(t * 0.357)
      flock.forEach((bird, i) => {
        const a = t * 0.234 - i * 0.086
        const side = i % 2 ? 1 : -1
        bird.position.set(
          (rx + 2.72 + side * 0.362) * Math.sin(a),
          0.931 + i * 0.091 + 0.154 * Math.sin(a * 7),
          (rz + 2.38 + side * 0.412) * Math.cos(a),
        )
        bird.rotation.y = a
        bird.rotation.z = 0.081 * Math.sin(t * 2.07 + i)
        for (const wing of bird.children)
          wing.rotation.x = -wing.userData.k * (0.233 + 0.485 * Math.sin(8.4 * t + i))
      })
    }
  }
  if (id === 1) {
    // 河上的纸灯有细木架和莲座，一对一对顺水漂过红桥。
    tube(wood, 0, 0.026, 0, 0.168, 0.049, 0.159, 8)
    tube('#ffe783', 0, 0.165, 0, 0.125, 0.241, 0.113, 8)
    tube(red, 0, 0.301, 0, 0.146, 0.045, 0.118, 8)
    bud(sun, 0, 0.349, 0, 0.043)
    for (const k of [-1, 1]) {
      rod('#aa432d', 0.098 * k, 0.05, 0.081, 0.083 * k, 0.29, 0.071, 0.012)
      rod('#aa432d', 0.098 * k, 0.05, -0.081, 0.083 * k, 0.29, -0.071, 0.012)
    }
    const lamp = object()
    const lamps = [lamp, lamp.clone(), lamp.clone(), lamp.clone(), lamp.clone()]
    world.add(...lamps.slice(1))
    return (t) => {
      for (const [i, m] of lamps.entries()) {
        const u = (t * 0.052 + i * 0.2) % 1
        const q = i % 2 ? 1 : -1
        m.position.set(
          -rx - 2.25 + 5.31 * u,
          -0.581 + 0.036 * Math.sin(t * 3 + i),
          4.1 - rz + 0.6 * Math.sin(2 * u) + 0.134 * q,
        )
        m.rotation.y = t * 0.35 + i
        m.rotation.z = 0.082 * Math.sin(t * 2.43 + i)
        m.scale.setScalar(Math.min(1, u * 18, (1 - u) * 23))
      }
    }
  }
  if (id === 2) {
    tube('#71cedf', 0, 0.024, 0, 0.649, 0.142, 0.634, 8)
    tube('#effeff', 0, 0.084, 0, 0.648, 0.111, 0.581, 8)
    for (const [x, z, k] of [
      [-0.159, -0.017, 0.9],
      [0.223, 0.065, 0.62],
    ]) {
      s.place(x, 0.132, z, k, x * 0.6, () => {
        ball(navy, 0, 0.317, 0, 0.211, 0.318, 0.188)
        ball(white, 0, 0.261, 0.111, 0.175, 0.23, 0.116)
        ball(navy, 0, 0.527, 0.018, 0.189, 0.175, 0.18)
        for (const j of [-1, 1]) {
          bud(white, 0.062 * j, 0.531, 0.141, 0.089, 0.098, 0.069)
          bud('#15213e', 0.066 * j, 0.543, 0.209, 0.018)
          bud(sun, 0.09 * j, 0.023, 0.105, 0.092, 0.046, 0.12)
          bud(navy, 0.214 * j, 0.304, 0, 0.069, 0.177, 0.076, 0.529 * j)
        }
        bud('#f5941b', 0, 0.49, 0.192, 0.067, 0.043, 0.082)
        tube(x > 0 ? blue : red, 0, 0.424, 0, 0.192, 0.058)
      })
    }
    const floe = object()
    return (t) => {
      floe.position.set(
        -rx - 2.212 + 0.278 * Math.sin(0.518 * t),
        -0.556 + 0.069 * Math.sin(1.877 * t),
        -0.762 + 2.71 * Math.cos(0.22 * t),
      )
      floe.rotation.y = -0.412 + 0.654 * Math.sin(0.7 * t)
      floe.rotation.z = 0.053 * Math.sin(t * 2.21)
    }
  }
  if (id === 3) {
    // 缎带与吊篮随热气球绕糖果岛飞行。
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI * 0.2
      ball(
        i % 2 ? white : i % 4 === 0 ? '#fa4382' : '#ffd128',
        0.245 * Math.sin(a),
        1.074,
        0.245 * Math.cos(a),
        0.231,
        0.582,
        0.226,
      )
    }
    tube('#fd8953', 0, 0.626, 0, 0.134, 0.212, 0.239)
    for (const k of [-1, 1])
      for (const j of [-1, 1]) rod(wood, 0.093 * k, 0.151, j * 0.075, 0.098 * k, 0.562, j * 0.085, 0.012)
    box('#ab5536', 0, 0.09, 0, 0.242, 0.208, 0.2)
    box('#f99b36', 0, 0.181, 0, 0.274, 0.048, 0.243)
    bud('#fff99e', 0, 0.49, 0, 0.063, 0.129, 0.066)
    const balloon = object()
    return (t) => {
      const a = t * 0.138
      balloon.position.set(
        (rx + 3.43) * Math.sin(a),
        0.27 + 0.378 * Math.sin(t * 0.609),
        (rz + 2.855) * Math.cos(a),
      )
      balloon.rotation.z = 0.053 * Math.sin(t * 1.727)
      balloon.rotation.y = 0.118 * t
    }
  }
  if (id === 4) {
    // 商队行走时对角的腿同时摆动，背篓随步伐起伏。
    const tan = '#d68a34',
      foot = '#924635'
    ball(tan, 0, 0.423, 0, 0.32, 0.162, 0.143)
    bud(tan, 0.013, 0.54, 0, 0.184, 0.168, 0.125)
    rod(tan, 0.185, 0.402, 0, 0.309, 0.776, 0, 0.124, 0.061)
    bud(tan, 0.349, 0.797, 0, 0.139, 0.087, 0.096)
    bud('#ffd499', 0.449, 0.769, 0, 0.096, 0.051, 0.096)
    for (const k of [-1, 1]) {
      bud(foot, 0.276, 0.87, k * 0.054, 0.035, 0.063, 0.023, 0.432)
      bud(navy, 0.371, 0.819, k * 0.091, 0.019)
      box('#19aba7', 0, 0.467, k * 0.136, 0.321, 0.172, 0.033)
      box(wood, 0, 0.467, k * 0.174, 0.229, 0.126, 0.065)
      box('#ffd668', 0, 0.47, k * 0.215, 0.049, 0.127, 0.02)
    }
    rod(foot, -0.284, 0.466, 0, -0.374, 0.323, 0, 0.019)
    bud(foot, -0.374, 0.302, 0, 0.039, 0.051, 0.034)
    const camel = object()
    const herd = [camel, camel.clone(), camel.clone()]
    world.add(...herd.slice(1))
    for (const [i, m] of herd.entries()) {
      for (const j of [-1, 1])
        for (const k of [-1, 1]) {
          rod(tan, 0, 0, 0, 0, -0.296, 0, 0.048, 0.035)
          bud(foot, 0.016, -0.294, 0, 0.073, 0.038, 0.046)
          const leg = object()
          leg.userData.stride = k * j
          leg.position.set(j * 0.194, 0.329, k * 0.077)
          m.add(leg)
        }
      m.scale.setScalar(i === 1 ? 0.83 : 1)
    }
    return (t) => {
      for (const [i, m] of herd.entries()) {
        const phase = t * 4.48 + i * 1.78
        const a = t * 0.148 - i * 0.146
        m.position.set(
          6.68 * Math.sin(a),
          -0.58 + 0.028 * Math.sin(phase * 2),
          rz + 1.998 + 0.257 * Math.cos(a),
        )
        m.rotation.y = Math.atan2(0.257 * Math.sin(a), 6.68 * Math.cos(a))
        m.rotation.z = 0.045 * Math.sin(phase * 2)
        for (const leg of m.children) leg.rotation.z = leg.userData.stride * Math.sin(phase) * 0.477
      }
    }
  }
  if (id === 5) {
    // 环湾快线穿过远处的楼群，车厢和站台共用同一条轨道。
    const z = -rz - 2.58
    box(navy, 0, -0.179, z, 26, 0.214, 0.482)
    for (const k of [-1, 1]) {
      box('#5bcbee', 0, -0.066, z + k * 0.171, 26, 0.036, 0.043)
      box('#fa57c3', 0, -0.188, z + k * 0.244, 26, 0.05, 0.027)
    }
    for (let i = -5; i <= 5; i++) {
      tube('#544f8e', i * 2, -0.424, z, 0.108, 0.449, 0.168)
      box('#332968', i * 2, -0.292, z, 0.62, 0.068, 0.533)
    }
    object()
    for (const i of [-1, 0, 1]) {
      const x = i * 0.994
      box('#afd0ff', x, 0.126, 0, 0.954, 0.291, 0.389, 0.163)
      box('#355aaf', x, 0.082, 0, 0.954, 0.092, 0.411)
      box('#7f98db', x, 0.281, 0, 0.537, 0.037, 0.221)
      for (const k of [-1, 1]) {
        for (let j = -2; j <= 2; j++)
          box(Math.abs(j) === 1 ? '#ffbf47' : '#135ba2', x + j * 0.164, 0.185, k * 0.195, 0.118, 0.097, 0.014)
        box('#64f5fc', x, 0.051, k * 0.203, 0.962, 0.025, 0.019)
      }
    }
    for (const k of [-1, 1]) {
      bud(white, k * 1.455, 0.104, 0, 0.167, 0.135, 0.181)
      bud(blue, k * 1.464, 0.156, 0, 0.158, 0.082, 0.15)
      bud(sun, k * 1.609, 0.086, 0, 0.039, 0.034, 0.123)
    }
    const train = object()
    return (t) => {
      train.position.set(Math.sin(t * 0.303) * 13.08, 0, z)
    }
  }
  if (id === 6) {
    bud('#ffb422', 0, 0, 0, 0.133, 0.097, 0.103)
    bud('#803833', -0.059, 0, 0, 0.055, 0.092, 0.096)
    bud('#803833', 0.024, 0, 0, 0.031, 0.098, 0.102)
    bud('#ffcb31', 0.108, 0.012, 0, 0.084)
    for (const k of [-1, 1]) {
      bud(navy, 0.164, 0.04, k * 0.056, 0.018)
      rod(navy, 0.142, 0.044, 0.025 * k, 0.183, 0.134, 0.054 * k, 0.006)
    }
    const bee = object()
    for (const k of [-1, 1]) {
      bud('#ccf8ff', -0.023, 0, 0.124 * k, 0.089, 0.026, 0.129)
      const wing = object()
      wing.userData.k = k
      wing.position.y = 0.065
      bee.add(wing)
    }
    const swarm = [bee, bee.clone(), bee.clone()]
    world.add(...swarm.slice(1))
    return (t) => {
      for (const [i, m] of swarm.entries()) {
        const a = t * (0.726 + 0.04 * i) + i * 2.096
        m.position.set(
          center.x + 1.262 * Math.sin(a),
          1.062 + 0.336 * Math.sin(a * 3 + i),
          center.z + 1.012 * Math.cos(a),
        )
        m.rotation.y = a
        for (const wing of m.children)
          wing.rotation.x = -wing.userData.k * (0.386 + 0.497 * Math.sin(38 * t + i))
      }
    }
  }
  ball('#79caff', 0, 0.17, 0, 0.337, 0.328, 0.337)
  ball('#bedaef', 0, 0, 0, 0.704, 0.183, 0.694)
  tube('#514ba9', 0, -0.091, 0, 0.428, 0.11, 0.694)
  tube('#4becff', 0, -0.176, 0, 0.289, 0.089, 0.424)
  for (let i = 0; i < 10; i++)
    bud(i % 2 ? '#fff558' : '#ff4fe5', 0.669 * Math.sin(i * 0.628), 0, 0.669 * Math.cos(i * 0.628), 0.046)
  const ship = object()
  return (t) => {
    ship.position.set(
      -rx - 2.41 + Math.sin(t * 0.617) * 0.422,
      0.568 + Math.sin(t * 1.89) * 0.225,
      Math.cos(t * 0.348) * 2.581,
    )
    ship.rotation.y = t * 0.766
    ship.rotation.z = 0.126 * Math.sin(t * 0.923)
  }
}
