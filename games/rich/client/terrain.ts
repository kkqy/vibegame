import * as T from 'three'
import { boards, maps, type Point } from '../shared/world.ts'

// 岛心地标的位置与尺寸。坐标从路网外框的左上角起算。
export const landmarks = [
  [6.53, 6.31, 0.765],
  [6, 3.19, 0.936],
  [6.51, 2.89, 0.705],
  [7.5, 6.25, 0.762],
  [6, 6.16, 0.842],
  [6, 2.31, 0.751],
  [6, 6.259, 0.819],
  [6, 3.648, 0.61],
]
// 每个控制点给出水道中心和宽度，路径与道路相交处铺桥。
const streams = [
  [
    [10, -2, 0.8],
    [10, 1, 0.69],
    [11.1, 2.5, 0.9],
    [10.97, 4, 1.14],
    [9.3, 4.93, 0.8],
    [8.36, 5.32, 0.39],
  ],
  [
    [-2, 3, 0.56],
    [2.17, 3.3, 0.87],
    [2.5, 4.85, 0.64],
    [4, 5, 0.62],
    [5.8, 5.76, 0.41],
  ],
  [
    [-2, 4, 0.89],
    [1.39, 4.25, 1.03],
    [2, 3, 0.65],
    [2, 1.26, 0.76],
    [1, -2, 0.68],
  ],
  [
    [5, -2, 0.81],
    [5, 1, 0.633],
    [5, 3, 0.58],
    [4.02, 4, 0.8],
    [3, 5, 0.61],
  ],
  [
    [2.7, 2.34, 0.82],
    [2.8, 3.49, 1.17],
    [4, 4.8, 0.77],
  ],
  [
    [-2, 3, 0.72],
    [2.8, 3, 0.73],
    [3.93, 3.96, 0.88],
    [4, 5, 0.54],
  ],
  [
    [10, 2, 0.54],
    [10, 3.66, 1.06],
    [9.56, 4.8, 0.83],
    [8.2, 5.47, 0.46],
  ],
  [
    [-2, 1, 1.18],
    [1, 2, 0.69],
    [2.53, 3.87, 1.06],
    [4, 4.89, 1.05],
    [5, 5, 0.55],
  ],
]
const skies = ['#7ce9f0', '#a5eeec', '#97dcff', '#ffc7d7', '#75d2df', '#526ee3', '#79e8da', '#716acf']
const grass = ['#74c93e', '#75be41', '#afe2f9', '#ffc587', '#f2b458', '#474481', '#71be39', '#5f55b4']
const terrace = ['#cb823e', '#b6634a', '#4eafed', '#be6955', '#a9572c', '#1b1b51', '#884124', '#403897']
const sand = ['#ffdf8c', '#ffcfac', '#d1f4ff', '#ff91bb', '#feba4d', '#63d6fc', '#dcab5f', '#a291ff']
const clamp = (v: number) => Math.min(1, Math.max(0, v))

export function terrain(id: number, fast: boolean) {
  const tiles = boards[id]
  const rx = Math.max(...tiles.map((t) => t.x)),
    rz = Math.max(...tiles.map((t) => t.z))
  const [mx, mz, size] = landmarks[id],
    x0 = mx - rx,
    z0 = mz - rz
  const map = maps[id]
  const centers: Point[] = []
  const plots = tiles.flatMap((t) => (t.plot ? [t.plot] : []))
  const main = tiles.filter((t) => !t.lane)
  for (let z = -rz; z <= rz; z++)
    for (let x = -rx; x <= rx; x++) {
      let inside = false
      for (let i = 0; i < main.length; i++) {
        const a = main[i],
          b = main[(i + 1) % main.length]
        if (a.z > z !== b.z > z && a.x > x) inside = !inside
      }
      if (inside) centers.push({ x, z })
    }
  const dry = centers.concat(tiles, plots)
  const stream = streams[id]
  function distance(x: number, z: number, points: Point[]) {
    let d = 4000
    for (const p of points) d = Math.min(d, (p.x - x) ** 2 + (p.z - z) ** 2)
    return Math.sqrt(d)
  }
  function water(x: number, z: number) {
    let river = 9
    const px = x + rx,
      pz = z + rz
    for (let i = 1; i < stream.length; i++) {
      const [ax, az, r] = stream[i - 1],
        [bx, bz, s] = stream[i]
      const dx = bx - ax,
        dz = bz - az
      const v = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz))
      river = Math.min(river, Math.hypot(px - ax - v * dx, pz - az - v * dz) - r - (s - r) * v)
    }
    return river
  }
  function shore(x: number, z: number) {
    const noise =
      0.103 * Math.sin(x * 2.45 + z * 4.1) +
      0.154 * Math.cos(x * 1.74 - z * 2.18) +
      0.07 * Math.sin(4 * x + z)
    const land = 1.278 + noise - distance(x, z, dry)
    const channel = water(x, z) + noise * 0.31
    return Math.max(Math.min(channel, land), 0.823 - distance(x, z, plots))
  }
  // 按离岸距离塑造浅滩、沙岸与圆钝的草坡，岛内用顶点色表现沙地与草地过渡。
  const turf = new T.Color(map.land),
    shade = new T.Color(grass[id]),
    beach = new T.Color(sand[id])
  const shallow = new T.Color(skies[id]),
    cliff = new T.Color(terrace[id])
  const dune = new T.Color('#ecaa51')
  const color = new T.Color()
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const grid = fast ? 7 : 9,
    nx = (2 * rx + 6) * grid,
    nz = (2 * rz + 6) * grid
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = (i - nx / 2) / grid,
        z = (j - nz / 2) / grid
      const d = shore(x, z)
      const f = Math.sin(x * 2.26 + z) * 0.09 + Math.sin(z * 3.14 - x * 1.77) * 0.17 + 0.36
      const angle = (x - x0) ** 2 + (z - z0) ** 2
      let y = -0.067
      if (d < -0.13) {
        y = -0.593 - Math.max(0, -d - 0.17) * 0.94
        color.copy(shallow)
      } else if (d < 0.06) {
        y = -0.592 + (d + 0.13) * 1.553
        color.copy(cliff).lerp(shallow, clamp((-d + 0.068) * 9))
      } else if (d < 0.23) {
        y = -0.297 + (d - 0.06) * 0.639
        color.copy(beach).lerp(cliff, clamp((0.109 - d) * 11))
      } else if (d < 0.376) {
        y = -0.188 + (d - 0.23) * 0.831
        color.copy(beach).lerp(turf, clamp((d - 0.268) * 9))
      } else {
        const plaza = clamp(1 - (Math.sqrt(angle) - size * 0.956) * 1.73 - f * 0.63)
        color.copy(turf).lerp(shade, f)
        if (id === 0 || id === 1 || id === 6) color.lerp(beach, plaza)
        if (id === 5 || id === 7) color.lerp(shallow, i % grid === 0 || j % grid === 0 ? 0.133 : 0)
        color.multiplyScalar(0.812 + 0.188 * clamp((distance(x, z, tiles) - 0.38) * 3.42))
      }
      if (id === 4 && d < 0.06 && water(x, z) > 0.17) color.lerp(dune, clamp((0.06 - d) * 8))
      positions.push(x, y, z)
      colors.push(color.r, color.g, color.b)
      if (i && j) {
        const p = i + j * (nx + 1)
        if (
          y > -0.601 ||
          positions[(p - 1) * 3 + 1] > -0.601 ||
          positions[(p - nx - 1) * 3 + 1] > -0.601 ||
          positions[(p - nx - 2) * 3 + 1] > -0.601
        )
          indices.push(p, p - nx - 1, p - 1, p - 1, p - nx - 1, p - nx - 2)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setIndex(indices)
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  const ground = new T.Mesh(
    geo,
    fast
      ? new T.MeshLambertMaterial({ vertexColors: true })
      : new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 }),
  )
  ground.receiveShadow = true
  return { ground, shore, water, rx, rz, x0, z0, size, plots }
}
