import * as T from 'three'
import type { Game } from '../shared/game.ts'
import { colors, type Tile } from '../shared/world.ts'
import type { Tools } from './models.ts'
import { collectedRent } from './forecast.ts'

// 每一盏灯使用同一张渐变，集合到一次绘制中。
export type WindowLight = { x: number; y: number; z: number; size: number; color: string }
export function illumination(world: T.Scene, lights: WindowLight[]) {
  const bitmap = document.createElement('canvas')
  bitmap.width = bitmap.height = 128
  const brush = bitmap.getContext('2d')!
  const glow = brush.createRadialGradient(64, 64, 0, 64, 64, 64)
  glow.addColorStop(0, '#ffffff')
  glow.addColorStop(0.23, '#ffffff99')
  glow.addColorStop(0.46, '#ffffff43')
  glow.addColorStop(1, '#ffffff00')
  brush.fillStyle = glow
  brush.fillRect(0, 0, 128, 128)
  const map = new T.CanvasTexture(bitmap)
  const material = new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  const lamps = new T.InstancedMesh(new T.PlaneGeometry(), material, lights.length)
  lamps.frustumCulled = false
  lights.forEach((lamp, i) => lamps.setColorAt(i, new T.Color(lamp.color)))
  lamps.renderOrder = 1
  world.add(lamps)
  const point = new T.Object3D()
  return {
    dispose: () => map.dispose(),
    render: (t: number, camera: T.Camera) => {
      if (!lights.length) return
      point.quaternion.copy(camera.quaternion)
      lights.forEach(({ x, y, z, size }, i) => {
        point.position.set(x, y, z)
        point.scale.setScalar(size * (1 + 0.094 * Math.sin(t * 2.737 + i * 3.606)))
        point.updateMatrix()
        lamps.setMatrixAt(i, point.matrix)
      })
      lamps.instanceMatrix.needsUpdate = true
      material.opacity = 0.636 + 0.07 * Math.sin(t * 4.82)
    },
  }
}

// 棋子上方的箭头始终面向屏幕，保持与当前玩家的座位同色。
export function pointer(world: T.Scene) {
  const textures = colors.map((color) => {
    const canvas = document.createElement('canvas')
    canvas.width = 96
    canvas.height = 74
    const pen = canvas.getContext('2d')!
    pen.lineJoin = 'round'
    pen.beginPath()
    pen.moveTo(11, 12)
    pen.lineTo(48, 22)
    pen.lineTo(85, 12)
    pen.lineTo(48, 60)
    pen.closePath()
    pen.strokeStyle = '#33365777'
    pen.lineWidth = 17
    pen.stroke()
    pen.strokeStyle = '#fffee9'
    pen.lineWidth = 11
    pen.stroke()
    pen.fillStyle = color
    pen.fill()
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    return map
  })
  const icon = new T.Sprite(new T.SpriteMaterial({ map: textures[0], depthWrite: false }))
  icon.scale.set(0.373, 0.288, 1)
  world.add(icon)
  return {
    icon,
    textures,
    dispose() {
      icon.material.dispose()
      textures.forEach((texture) => texture.dispose())
    },
  }
}

// 箭头放在两格之间，避开路面的价签。小旗随镜头转向。
export function guide(s: Tools, world: T.Scene, tiles: Tile[]) {
  for (const k of [-1, 1]) {
    s.box('#b65c0b', 0, 0, 0.069 * k, 0.266, 0.036, 0.131, 0, 0.785 * k)
    s.box('#fff12c', 0, 0.027, 0.069 * k, 0.244, 0.026, 0.084, 0, 0.785 * k)
  }
  const tip = s.mesh()
  const trail = new T.InstancedMesh(
    tip.geometry,
    new T.MeshBasicMaterial({ vertexColors: true }),
    tiles.length,
  )
  trail.frustumCulled = false
  s.tube('#aa441e', -0.3, 0, 0, 0.101, 0.074, 0.101, 12)
  s.tube('#fff9de', -0.3, 0.463, 0, 0.029, 0.93)
  s.ball('#ffcb00', -0.3, 0.965, 0, 0.066)
  s.box('#e32c26', -0.03, 0.719, 0, 0.525, 0.343, 0.077)
  s.box('#fff554', -0.035, 0.718, 0.044, 0.186, 0.186, 0.031, 0, 0, 0.785)
  const flag = s.mesh()
  flag.castShadow = false
  const end = new T.Mesh(
    new T.RingGeometry(0.403, 0.486, 36),
    new T.MeshBasicMaterial({ color: '#ffcb14' }),
  )
  end.rotation.x = -Math.PI / 2
  const group = new T.Group()
  group.add(trail, flag, end)
  group.visible = false
  world.add(group)
  const arrows = new T.Object3D()
  let points: number[] = []
  return {
    set(steps: number[], limit: number) {
      points = steps
      // 旗帜保留玩家选的终点，金色箭头只画到本段能走到的位置。
      trail.count = limit
      group.visible = steps.length > 1
      if (!group.visible) return
      const { x, z } = tiles[steps.at(-1)!]
      flag.position.set(x, 0.165, z)
      end.position.set(x, 0.143, z)
    },
    render(t: number, angle: number, reduced: boolean, atFork: boolean) {
      if (!group.visible) return
      flag.visible = !atFork
      flag.rotation.y = angle
      flag.position.y = reduced ? 0.165 : 0.173 + 0.024 * Math.sin(3.6 * t)
      for (let i = 0; i < trail.count; i++) {
        const a = tiles[points[i]],
          b = tiles[points[i + 1]]
        const u = reduced ? 0 : Math.max(0, Math.sin(t * 5.85 - i * 0.973))
        arrows.position.set((a.x + b.x) / 2, 0.211 + 0.04 * u, (a.z + b.z) / 2)
        arrows.rotation.y = Math.atan2(a.z - b.z, b.x - a.x)
        arrows.scale.setScalar(0.92 + 0.28 * u)
        arrows.updateMatrix()
        trail.setMatrixAt(i, arrows.matrix)
      }
      trail.instanceMatrix.needsUpdate = true
    },
  }
}

export function currency(s: Tools, world: T.Scene) {
  const orange = '#f39800',
    yellow = '#ffdb36'
  s.tube(orange, 0, 0, 0, 0.142, 0.045, 0.142, 16)
  for (const k of [-1, 1]) {
    s.tube(yellow, 0, k * 0.024, 0, 0.141, 0.015, 0.141, 16)
    s.tube('#ffac17', 0, k * 0.032, 0, 0.114, 0.012, 0.114, 16)
    s.box('#fff675', 0, k * 0.039, 0, 0.103, 0.021, 0.103, 0, Math.PI / 4)
  }
  const coin = s.mesh()
  const cash = new T.InstancedMesh(coin.geometry, coin.material, 9)
  cash.visible = false
  cash.frustumCulled = false
  world.add(cash)
  const point = new T.Object3D()
  let show = false,
    recipient = -1,
    donors: number[] = []
  return {
    start(g: Game, previous?: Game) {
      const changes = g.events.filter((e) => e.seq === g.seq)
      recipient = changes.find((e) => e.recipient !== undefined)?.recipient ?? -1
      donors = []
      if (recipient >= 0) {
        show = !g.players[g.turn].out || !!collectedRent(g, previous, recipient)
        return
      }
      if (previous && changes.some((e) => e.played?.key === 'magnet')) {
        donors = previous.players.flatMap((p, i) => (p.cash > g.players[i].cash ? [i] : []))
        recipient = g.turn
      }
      show = donors.length > 0 || changes.some((e) => e.kind === 'coin')
    },
    render(elapsed: number, g: Game, actors: T.Group[], angle: number, tilt: number) {
      cash.visible = show && elapsed < 1070
      if (!cash.visible) return
      const to = actors[recipient]?.position
      for (let i = 0; i < cash.count; i++) {
        const from = actors[donors.length ? donors[i % donors.length] : g.turn].position
        const u = T.MathUtils.clamp(
          (elapsed - (donors.length ? 23 : 43) * i) / (donors.length ? 508 : 719),
          0,
          1,
        )
        const height = Math.sin(u * Math.PI)
        const phase = (i * Math.PI * 2) / cash.count
        const dx = donors.length ? 0.2 * Math.sin(angle) - 0.657 * Math.cos(angle) : 0
        const dz = donors.length ? 0.2 * Math.cos(angle) + 0.657 * Math.sin(angle) : 0
        const x = to ? T.MathUtils.lerp(from.x, to.x + dx, u) : from.x + 0.627 * Math.cos(phase)
        const z = to ? T.MathUtils.lerp(from.z, to.z + dz, u) : from.z + 0.627 * Math.sin(phase)
        point.position.set(
          x,
          0.71 + height * (donors.length ? 0.986 : to ? 1.763 : 1.023 + 0.157 * (i % 3)),
          z,
        )
        point.scale.setScalar(Math.min(1, 4 * height))
        point.rotation.set(Math.PI / 2 - tilt, angle + u * 7.31 + i, 0.31 * phase, 'YXZ')
        point.updateMatrix()
        cash.setMatrixAt(i, point.matrix)
      }
      cash.instanceMatrix.needsUpdate = true
    },
  }
}

// 一对背负式火箭。喷焰的长短跟着起飞、巡航和降落改变。
export function jetpack(s: Tools, world: T.Scene) {
  const pack = new T.Group()
  for (const side of [-1, 1]) {
    const x = 0.402 * side
    s.box('#2063b1', side * 0.219, 0.422, -0.236, 0.469, 0.171, 0.149)
    s.tube('#e2f0ff', x, 0.452, -0.19, 0.139, 0.493, 0.139, 12)
    s.tube('#f74728', x, 0.757, -0.19, 0.14, 0.231, 0.021, 12)
    s.tube('#ff6428', x, 0.318, -0.19, 0.146, 0.089, 0.146, 12)
    s.tube('#2c467c', x, 0.174, -0.19, 0.127, 0.107, 0.088, 12)
    s.ball('#225db2', x, 0.525, -0.072, 0.081, 0.082, 0.033)
    s.bud('#40efff', x, 0.526, -0.048, 0.063, 0.065, 0.024)
  }
  pack.add(s.mesh())
  for (const side of [-1, 1]) {
    const x = 0.402 * side
    s.tube('#ff640a', x, -0.186, -0.19, 0.016, 0.409, 0.115, 10)
    s.tube('#ffea49', x, -0.128, -0.156, 0.015, 0.323, 0.107, 10)
    s.bud('#fffde2', x, -0.066, -0.108, 0.055, 0.086, 0.06)
  }
  const fire = s.mesh()
  fire.position.y = 0.135
  pack.add(fire)
  pack.traverse((o) => {
    o.castShadow = false
  })
  pack.visible = false
  world.add(pack)
  return { pack, fire }
}

// 同一时间只出现一对虫洞，入口收缩后从另一端展开。
export function wormhole(world: T.Scene, tiles: Tile[]) {
  let entry: Tile | undefined
  const gates = [tiles.find((t) => t.kind === 'portal')!, tiles[1]].map((tile, i) => {
    const group = new T.Group()
    group.position.set(tile.x, 0.162, tile.z)
    const disc = new T.Mesh(new T.RingGeometry(0, 0.491, 36), new T.MeshBasicMaterial({ color: '#5134c7' }))
    disc.rotation.x = -Math.PI / 2
    group.add(disc)
    for (let j = 0; j < 3; j++) {
      const shape = new T.RingGeometry(0.429, 0.53, 38, 1, 0, Math.PI * 1.55)
      const ring = new T.Mesh(
        shape,
        new T.MeshBasicMaterial({
          color: j === 1 ? '#fff8ad' : i ? '#63ffff' : '#ff80fb',
          side: T.DoubleSide,
        }),
      )
      ring.rotation.set(-Math.PI / 2, 0, j * 2.091)
      ring.scale.setScalar(1 - 0.17 * j)
      ring.position.y = 0.022 + 0.083 * j
      group.add(ring)
    }
    group.visible = false
    world.add(group)
    return group
  })
  return {
    start(previous: number | undefined, now: number) {
      entry =
        previous !== undefined && tiles[previous].kind === 'portal' && now === 1 ? tiles[previous] : undefined
    },
    render(ms: number) {
      const u = Math.min(1, ms / 665)
      for (const [i, gate] of gates.entries()) {
        const t = T.MathUtils.clamp(1.6 * u - 0.6 * i, 0, 1)
        gate.visible = !!entry && t > 0 && t < 1
        gate.scale.setScalar(0.22 + Math.sin(t * Math.PI))
        gate.rotation.y = t * 8.6 * (i ? 1 : -1)
      }
      if (!entry || u === 1) return
      const phase = T.MathUtils.clamp((u - 0.042) * 1.2, 0, 1)
      return {
        start: phase < 0.5 ? entry : undefined,
        angle: 2 * Math.PI * phase,
        scale: Math.max(0.001, Math.abs(Math.cos(Math.PI * phase))),
        lift: 0.375 * Math.abs(Math.sin(phase * 2 * Math.PI)),
      }
    },
  }
}

export function impact(s: Tools, world: T.Scene) {
  const source = new T.Group()
  const ring = new T.Mesh(
    new T.RingGeometry(0.89, 1, 36),
    new T.MeshBasicMaterial({
      color: '#fff59b',
      transparent: true,
      depthWrite: false,
    }),
  )
  ring.rotation.x = -Math.PI / 2
  source.add(ring)
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4
    s.bud(
      i % 3 ? '#fc6941' : '#ffe456',
      Math.cos(a) * 0.376,
      0.25 + (i % 2) * 0.145,
      Math.sin(a) * 0.376,
      0.282,
    )
  }
  const cloud = s.mesh()
  cloud.castShadow = false
  const dust = new T.InstancedMesh(new T.OctahedronGeometry(0.1), new T.MeshBasicMaterial(), 22)
  dust.frustumCulled = false
  for (let i = 0; i < dust.count; i++)
    dust.setColorAt(i, new T.Color(['#ffe846', '#ffa31d', '#fff9c9'][i % 3]))
  const point = new T.Object3D()
  source.add(cloud, dust)
  source.visible = false
  world.add(source)
  let mine = false,
    delay = 0
  return {
    trigger(x: number, z: number, blast: boolean, after = 0, height = 0.175) {
      mine = blast
      source.visible = after === 0
      delay = after
      source.position.set(x, height, z)
    },
    clear() {
      source.visible = false
      delay = 0
    },
    render(ms: number) {
      if (delay) {
        if (ms < delay) return 0
        ms -= delay
        source.visible = true
      }
      if (!source.visible) return 0
      const t = Math.min(ms / 683, 1)
      const impulse = Math.sin(t * Math.PI)
      const shock = 1 - (1 - t) ** 3
      source.visible = t < 1
      if (t === 1) delay = 0
      ring.scale.setScalar(0.32 + (mine ? 1.43 : 0.85) * shock)
      ring.material.opacity = 1 - t
      cloud.visible = mine && t < 0.67
      cloud.scale.setScalar(0.84 * Math.max(0, Math.sin(4.69 * t)))
      cloud.rotation.y = shock * 1.18
      for (let i = 0; i < dust.count; i++) {
        const reach = (0.44 + (i % 5) * 0.227) * shock
        point.position.set(
          reach * Math.cos(i * 2.4),
          impulse * (0.52 + (i % 3) * 0.46) + 0.13,
          reach * Math.sin(i * 2.4),
        )
        point.rotation.set(t * 6, i * 1.13, t * 3.161)
        point.scale.setScalar(impulse * (mine ? 1 : 0.72))
        point.updateMatrix()
        dust.setMatrixAt(i, point.matrix)
      }
      dust.instanceMatrix.needsUpdate = true
      return mine && !delay ? impulse : 0
    },
  }
}
