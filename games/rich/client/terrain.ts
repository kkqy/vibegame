import * as T from 'three'
import { boards, maps, type Point } from '../shared/world.ts'
import { channels, landmarks } from './geography.ts'

const skies = ['#7ce9f0', '#a5eeec', '#97dcff', '#ffc7d7', '#75d2df', '#526ee3', '#79e8da', '#716acf']
const grass = ['#41b970', '#6bc17a', '#9acef2', '#ffb57c', '#f2b458', '#383978', '#3baf65', '#474395']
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
  // 同一行的顶点共用 z，每列只需保留最近格子的纵向距离平方。
  function distanceTo(points: Point[]) {
    const offset = rx + 1 // 道路外侧还可建一列房屋
    const dz2 = new Float64Array(2 * offset + 1)
    let row: number
    return (x: number, z: number) => {
      if (z !== row) {
        row = z
        dz2.fill(Infinity)
        for (const p of points) {
          const i = p.x + offset
          dz2[i] = Math.min(dz2[i], (p.z - z) ** 2)
        }
      }
      let d = 4000
      for (let i = 0; i < dz2.length; i++) d = Math.min(d, (i - offset - x) ** 2 + dz2[i])
      return Math.sqrt(d)
    }
  }
  const dryDistance = distanceTo(centers.concat(tiles, plots))
  const plotDistance = distanceTo(plots)
  const roadDistance = distanceTo(tiles)
  const streams = channels(id)
  function water(x: number, z: number) {
    let river = 9
    const px = x + rx,
      pz = z + rz
    for (const stream of streams) {
      for (let i = 1; i < stream.length; i++) {
        const [ax, az, r] = stream[i - 1],
          [bx, bz, s] = stream[i]
        const dx = bx - ax,
          dz = bz - az
        const v = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz))
        river = Math.min(river, Math.hypot(px - ax - v * dx, pz - az - v * dz) - r - (s - r) * v)
      }
    }
    return river
  }
  function shore(x: number, z: number) {
    const noise =
      0.103 * Math.sin(x * 2.45 + z * 4.1) +
      0.154 * Math.cos(x * 1.74 - z * 2.18) +
      0.07 * Math.sin(4 * x + z)
    const land = 1.31 + noise - dryDistance(x, z)
    const channel = water(x, z) + noise * 0.31
    return Math.max(Math.min(channel, land), 0.823 - plotDistance(x, z))
  }
  // 按离岸距离塑造浅滩、沙岸与圆钝的草坡，岛内用顶点色表现沙地与草地过渡。
  const turf = new T.Color(map.land),
    shade = new T.Color(grass[id]),
    beach = new T.Color(sand[id])
  const shallow = new T.Color(skies[id]),
    cliff = new T.Color(terrace[id])
  const dune = new T.Color('#ecaa51'), foam = new T.Color('#eafffb')
  const night = id === 5 || id === 7
  const color = new T.Color()
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = []
  const grid = fast ? 8 : 13,
    nx = (2 * rx + 6) * grid,
    nz = (2 * rz + 6) * grid
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = (i - nx / 2) / grid,
        z = (j - nz / 2) / grid
      const d = shore(x, z)
      const f = 0.48 + Math.sin(x * 1.46 + z) * 0.19 + Math.sin(z * 2.18 - x * 1.7) * 0.18
      const hill = clamp(0.37 * Math.cos(z * 1.86) - 0.6 * Math.sin(x + z * 1.11) + 0.42)
      let y = -0.067
      if (d < -0.13) {
        // 潮线只沿近岸分布。远处逐渐潜入动态海面。
        y = -0.586 - Math.max(0, -d - 0.17) * (night ? 0.18 : 0.065)
        color.copy(shallow)
        if (!night) color.lerp(foam, clamp(1 - Math.abs(d + 0.22) * 12) * 0.82)
      } else if (d < 0.06) {
        y = -0.586 + (d + 0.13) * 1.52
        color.copy(cliff).lerp(shallow, clamp((-d + 0.01) * 9))
      } else if (d < 0.23) {
        y = -0.297 + (d - 0.06) * (0.639 + hill * 0.24)
        color.copy(beach).lerp(cliff, clamp((0.109 - d) * 11))
      } else if (d < 0.376) {
        y = -0.188 + (d - 0.23) * 0.831 + hill * (0.376 - d) * 0.28
        color.copy(beach).lerp(turf, clamp((d - 0.268) * 9 + hill * 0.37))
      } else {
        const plaza = clamp(1 - (Math.hypot(x - x0, z - z0) - size) * 1.5 - f * 0.56)
        const margin = Math.min(roadDistance(x, z), plotDistance(x, z))
        y += 0.115 * hill * clamp((margin - 0.55) * 1.9) * (1 - plaza) * clamp((d - 0.376) * 4)
        color.copy(turf).lerp(shade, f)
        if (id === 0 || id === 1 || id === 6) color.lerp(beach, plaza)
        if (night) color.lerp(shallow, i % grid === 0 || j % grid === 0 ? 0.21 : 0)
        color.multiplyScalar(0.68 + 0.32 * clamp((margin - 0.34) * 2.83))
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
