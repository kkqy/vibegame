import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { colors } from '../shared/world.ts'

// 模型以地块边长为单位。同一组中不会相对运动的零件合成一次绘制。
export function studio(fast = false) {
  const shapes = new Map<string, T.BufferGeometry>()
  const material = fast
    ? new T.MeshLambertMaterial({ vertexColors: true })
    : new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.74 })
  const parts: T.BufferGeometry[] = []
  const up = new T.Vector3(0, 1, 0)
  function part(
    key: string,
    make: () => T.BufferGeometry,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rot?: T.Euler | T.Quaternion,
  ) {
    let shape = shapes.get(key)
    if (!shape) {
      shape = make()
      shape.deleteAttribute('uv')
      // 每种基本形状只焊接一次，共用的位置与法线无需在每一面重复上传。
      if (!shape.index) shape = mergeVertices(shape)
      shapes.set(key, shape)
    }
    const geo = shape.clone()
    geo.scale(w, h, d)
    if (rot) geo.applyQuaternion(rot instanceof T.Euler ? new T.Quaternion().setFromEuler(rot) : rot)
    geo.translate(x, y, z)
    const n = geo.attributes.position.count
    const rgb = new T.Color(color)
    const c = new Float32Array(n * 3)
    // 底部压暗，让树冠、屋檐与衣服的交界有柔和的明暗变化。
    const pos = geo.attributes.position
    for (let i = 0; i < n; i++) {
      const t = Math.min(1, Math.max(0, 0.5 + (pos.getY(i) - y) / h))
      const light = 0.54 + 0.48 * Math.sqrt(t)
      c[i * 3] = rgb.r * light
      c[i * 3 + 1] = rgb.g * light
      c[i * 3 + 2] = rgb.b * (0.75 + 0.25 * t)
    }
    geo.setAttribute('color', new T.BufferAttribute(c, 3))
    parts.push(geo)
  }
  function box(
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0.09,
    ry = 0,
    rz = 0,
  ) {
    if (Math.min(w, h, d) < 0.076 || r < 0.046) r = 0
    part(
      'b' + r,
      () => (r ? new RoundedBoxGeometry(1, 1, 1, 1, r) : new T.BoxGeometry()),
      c,
      x,
      y,
      z,
      w,
      h,
      d,
      new T.Euler(0, ry, rz),
    )
  }
  function ball(c: string, x: number, y: number, z: number, w: number, h = w, d = w, rz = 0, ry = 0) {
    if (Math.max(w, h, d) <= 0.149) return bud(c, x, y, z, w, h, d, rz, ry)
    part('s', () => new T.SphereGeometry(1, 12, 9), c, x, y, z, w, h, d, new T.Euler(0, ry, rz))
  }
  function bud(c: string, x: number, y: number, z: number, w: number, h = w, d = w, rz = 0, ry = 0) {
    const small = Math.max(w, h, d) <= 0.052
    part(
      small ? 'point' : 'bud',
      () => (small ? new T.IcosahedronGeometry(1) : new T.SphereGeometry(1, 8, 5)),
      c,
      x,
      y,
      z,
      w,
      h,
      d,
      new T.Euler(0, ry, rz),
    )
  }
  // 三角形山墙，正面朝向道路。瓦片和屋脊在两侧独立铺设。
  function gable(c: string, x: number, y: number, z: number, w: number, h: number, d: number) {
    part(
      'gable',
      () => {
        const g = new T.BufferGeometry()
        g.setAttribute(
          'position',
          new T.Float32BufferAttribute(
            [-0.5, 0, 0.5, 0.5, 0, 0.5, 0, 1, 0.5, -0.5, 0, -0.5, 0.5, 0, -0.5, 0, 1, -0.5],
            3,
          ),
        )
        g.setIndex([0, 1, 2, 3, 5, 4, 0, 2, 5, 0, 5, 3, 1, 4, 5, 1, 5, 2, 0, 3, 4, 0, 4, 1])
        const roof = g.toNonIndexed()
        roof.computeVertexNormals()
        return roof
      },
      c,
      x,
      y,
      z,
      w,
      h,
      d,
    )
  }
  function place(x: number, y: number, z: number, scale: number, angle: number, draw: () => void) {
    const start = parts.length
    draw()
    for (let i = start; i < parts.length; i++) {
      const p = parts[i]
      p.scale(scale, scale, scale)
      p.rotateY(angle)
      p.translate(x, y, z)
    }
  }
  function tube(c: string, x: number, y: number, z: number, r: number, h: number, top = r, n = 16, ry = 0) {
    const f = top / r
    part(
      't' + f + 'n' + n,
      () => new T.CylinderGeometry(f, 1, 1, n),
      c,
      x,
      y,
      z,
      r,
      h,
      r,
      new T.Euler(0, ry, 0),
    )
  }
  function rod(
    c: string,
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    d: number,
    r: number,
    top = r,
  ) {
    const v = new T.Vector3(a - x, b - y, d - z)
    part(
      'r' + top / r,
      () => new T.CylinderGeometry(top / r, 1, 1, 10),
      c,
      (x + a) / 2,
      (y + b) / 2,
      (z + d) / 2,
      r,
      v.length(),
      r,
      new T.Quaternion().setFromUnitVectors(up, v.normalize()),
    )
  }
  function planet(x: number, z: number, r: number, axis: number, tone: string, band: string) {
    const angle = new T.Euler(0, 0, axis)
    const layers = [0, 0.782, 1.043, 1.133, 1.329, 1.451, 1.967, 2.12, Math.PI]
    const palette = [tone, band, tone, '#fff3d3', band, tone, band, tone]
    palette.forEach((color, i) => {
      const start = layers[i],
        length = layers[i + 1] - start
      part(
        'latitude' + i,
        () => new T.SphereGeometry(1, 22, Math.ceil(length * 6), 0, Math.PI * 2, start, length),
        color,
        x,
        -0.05,
        z,
        r,
        r,
        r,
        angle,
      )
    })
    for (const [i, ratio] of [0.84, 0.97].entries()) {
      const outer = r * (i ? 1.683 : 1.517)
      part(
        'ring' + i,
        () => new T.RingGeometry(ratio, 1, 44).rotateX(-Math.PI / 2),
        i ? '#fff9ed' : band,
        x,
        -0.05,
        z,
        outer,
        r,
        outer,
        angle,
      )
    }
  }
  function mesh() {
    const geo = mergeGeometries(parts.splice(0))
    const m = new T.Mesh(geo, material)
    m.castShadow = m.receiveShadow = true
    return m
  }
  return { box, ball, bud, gable, tube, rod, place, planet, mesh }
}
export type Tools = ReturnType<typeof studio>
const white = '#fff9e8',
  pink = '#ff8b91',
  black = '#302332',
  red = '#ff393b',
  gold = '#ffbd25'
export function figure(s: Tools, id: number, seat: number) {
  const { box, ball, tube, rod, mesh } = s
  const coat = ['#f88c28', white, white, '#9e5c38', '#a299b8', '#203756'][id]
  const scarf = [red, '#ff579a', '#69c627', gold, '#8250ee', red][id]
  const ear = [coat, white, black, coat, coat, black][id]
  const group = new T.Group()
  tube(colors[seat], 0, 0.052, 0, 0.38, 0.104)
  tube(white, 0, 0.105, 0, 0.34, 0.035)
  tube(colors[seat], 0, 0.13, 0, 0.31, 0.035)
  const base = mesh()
  group.add(base)
  ball(coat, 0, 0.31, 0, 0.225, 0.255, 0.18)
  ball(white, 0, 0.305, 0.125, 0.143, 0.161, 0.077)
  tube(scarf, 0, 0.45, 0, 0.238, 0.092, 0.227)
  ball(gold, 0, 0.431, 0.225, 0.053)
  for (const k of [-1, 1]) {
    const paw = id === 5 ? gold : id === 2 ? black : id === 3 ? coat : white
    ball(paw, k * 0.119, 0.167, 0.078, 0.092, 0.08, 0.132)
  }
  if (id === 4) {
    rod(coat, 0, 0.231, -0.117, 0.204, 0.272, -0.298, 0.058)
    rod(coat, 0.204, 0.272, -0.298, 0.213, 0.467, -0.354, 0.058, 0.04)
    ball('#61556e', 0.211, 0.461, -0.35, 0.05)
  } else if (id !== 5) ball(id === 1 ? white : coat, 0, 0.244, -0.2, 0.092, 0.091, 0.089)
  for (const k of [-1, 1]) box(scarf, -0.08 + k * 0.052, 0.37, -0.202, 0.09, 0.19, 0.043, 0.09, 0, k * 0.18)
  const body = mesh()
  group.add(body)
  // 肩、头和眼睛各有自己的转轴，招手、走路和眨眼可以同时进行。
  const arms = [-1, 1].map((k) => {
    const fur = id === 2 ? black : coat
    ball(fur, 0, -0.093, 0, 0.079, 0.141, 0.081)
    ball([0, 1, 4].includes(id) ? white : fur, 0, -0.181, 0.01, 0.084, 0.081, 0.086)
    const arm = mesh()
    arm.position.set(k * 0.188, 0.435, 0)
    arm.rotation.z = k * 0.42
    body.add(arm)
    return arm
  })
  ball(coat, 0, 0.754, 0, 0.39, 0.338, 0.337)
  for (const k of [-1, 1]) {
    if (id === 0 || id === 4) {
      rod(ear, k * 0.22, 0.919, 0, k * 0.316, 1.215, 0.03, 0.152, 0.03)
      rod(pink, k * 0.232, 0.97, 0.073, k * 0.303, 1.17, 0.073, 0.094, 0.015)
    } else if (id === 1) {
      ball(ear, k * 0.322, 0.822, 0, 0.137, 0.31, 0.131, k * 0.36)
      ball('#ffbed2', k * 0.367, 0.81, 0.08, 0.085, 0.227, 0.068, k * 0.36)
    } else if (id !== 5) {
      ball(ear, k * 0.266, 1.01, 0, 0.147, 0.153, 0.119)
      ball(id === 3 ? '#753525' : '#463346', k * 0.276, 1.03, 0.069, 0.096, 0.097, 0.069)
    }
    if (id === 0 || id === 5) ball(white, k * 0.125, 0.695, 0.224, 0.206, 0.19, 0.12)
    if (id === 2) ball(black, k * 0.146, 0.755, 0.282, 0.096, 0.119, 0.069, k * -0.5)
    if (id === 4) ball('#61556e', k * 0.315, 0.76, 0.19, 0.065, 0.026, 0.037, k * -0.36)
    ball(pink, k * 0.231, 0.668, 0.279, 0.049, 0.025, 0.02)
  }
  if (id === 0) ball(white, 0, 0.792, 0.307, 0.07, 0.171, 0.04)
  if (id === 3) ball('#ffe0b2', 0, 0.679, 0.293, 0.148, 0.113, 0.064)
  if (id !== 5) {
    for (const k of [-1, 1]) ball(white, 0.047 * k, 0.677, 0.337, 0.072, 0.044, 0.026)
    ball(id === 1 ? pink : black, 0, 0.712, 0.361, 0.048, 0.031, 0.035)
  } else ball('#ff9625', 0, 0.697, 0.34, 0.078, 0.046, 0.077)
  if (id === 0) {
    box('#804320', 0, 0.943, 0.07, 0.724, 0.068, 0.379)
    for (const k of [-1, 1]) {
      const x = k * 0.144
      ball(gold, x, 0.969, 0.228, 0.148, 0.131, 0.082)
      ball('#075274', x, 0.969, 0.249, 0.12, 0.106, 0.083)
      ball('#20d7ee', x, 0.986, 0.272, 0.105, 0.084, 0.066)
      ball(white, x - 0.038, 1.021, 0.329, 0.031, 0.014, 0.012, -0.5)
    }
  } else if (id === 1) {
    for (const k of [-1, 1]) ball(scarf, 0.19 + k * 0.096, 1.034, 0.17, 0.109, 0.122, 0.066, k * -0.45)
    ball(red, 0.19, 1.034, 0.215, 0.063)
  } else if (id === 2) {
    rod('#3da531', 0, 1, 0, 0, 1.26, 0, 0.021)
    for (const k of [-1, 1]) ball('#76d624', k * 0.083, 1.228, 0, 0.12, 0.049, 0.09, k * 0.46)
  } else if (id === 3) {
    ball(gold, 0, 0.99, 0, 0.361, 0.203, 0.34)
    tube('#ffab00', 0, 0.954, 0.025, 0.387, 0.055)
    box('#ffe15a', 0, 1.12, 0.02, 0.079, 0.186, 0.465)
  } else if (id === 4) {
    tube('#6931ca', 0, 1, 0, 0.39, 0.054)
    rod('#8950fa', 0, 1, 0, -0.1, 1.408, 0, 0.29, 0.018)
    ball(gold, -0.115, 1.413, 0, 0.06)
    tube(gold, 0, 1.046, 0, 0.27, 0.05, 0.244)
  } else {
    ball(red, 0, 1, 0, 0.334, 0.24, 0.302)
    tube(white, 0, 0.962, 0, 0.36, 0.095)
    ball(white, 0, 1.24, 0, 0.105)
  }
  const head = mesh()
  head.geometry.translate(0, -0.754, 0)
  head.rotation.x = -0.31
  head.position.set(0, 0.728, 0)
  for (const k of [-1, 1]) {
    ball(black, k * 0.137, 0, 0.324, 0.046, 0.06, 0.035)
    ball('#ffffff', k * 0.137 - 0.012, 0.021, 0.355, 0.017)
  }
  const eyes = mesh()
  eyes.position.y = 0.014
  ball(black, 0, 0, 0.345, 0.067, 0.059, 0.025)
  ball('#ff6065', 0, -0.017, 0.364, 0.041, 0.028, 0.01)
  const mouth = mesh()
  mouth.position.y = -0.122
  head.add(eyes, mouth)
  group.add(head)
  return { group, head, body, eyes, arms, mouth }
}
