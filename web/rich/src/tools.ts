import * as T from 'three'
import type { Game } from '../shared/game.ts'
import type { Tile } from '../shared/world.ts'
import type { Tools } from './models.ts'
import type { impact } from './effects.ts'

// 道具都有自己的轴心。锤子绕握把挥动，炮管沿目标方向后坐。
export function cardProps(s: Tools, world: T.Scene, tiles: Tile[], shock: ReturnType<typeof impact>) {
  const yellow = '#ffca21',
    orange = '#e37b08',
    red = '#ff4034',
    blue = '#2868e6',
    iron = '#394578',
    pale = '#e6faff'
  s.box('#994121', 0, 0.434, 0, 0.12, 0.919, 0.134)
  for (let i = 0; i < 4; i++) s.box(i % 2 ? iron : blue, 0, 0.079 * i, 0, 0.148, 0.079, 0.165)
  s.box(orange, 0, 0.756, 0, 0.511, 0.407, 0.438)
  s.box(yellow, 0, 0.796, 0, 0.465, 0.396, 0.449)
  for (const k of [-1, 1]) {
    s.box(iron, k * 0.245, 0.777, 0, 0.111, 0.46, 0.501)
    s.box('#88beee', k * 0.34, 0.777, 0, 0.143, 0.505, 0.552)
    s.box(pale, k * 0.421, 0.777, 0, 0.036, 0.421, 0.468)
  }
  s.box('#fff8b3', 0, 0.793, 0.224, 0.191, 0.191, 0.038, 0, 0, 0.785)
  const hammer = s.mesh()

  s.box(red, 0, 0.156, 0, 0.543, 0.187, 0.68)
  for (const k of [-1, 1]) {
    s.rod(iron, k * 0.261, 0.144, 0, k * 0.38, 0.144, 0, 0.167)
    s.rod(yellow, k * 0.38, 0.144, 0, k * 0.414, 0.144, 0, 0.081)
  }
  s.rod(iron, 0, 0.314, -0.339, 0, 0.63, 0.451, 0.257, 0.185)
  s.rod(yellow, 0, 0.476, 0.068, 0, 0.511, 0.157, 0.224)
  s.rod(red, 0, 0.57, 0.326, 0, 0.655, 0.538, 0.25)
  s.rod('#242446', 0, 0.655, 0.538, 0, 0.662, 0.545, 0.166)
  const cannon = s.mesh()
  s.ball(iron, 0, 0, 0, 0.179)
  s.bud('#84cafb', 0, 0.102, 0.119, 0.053)
  const ball = s.mesh()
  const embers = new T.InstancedMesh(new T.OctahedronGeometry(0.112), new T.MeshBasicMaterial(), 9)
  embers.frustumCulled = false
  for (let i = 0; i < 9; i++) embers.setColorAt(i, new T.Color(i % 2 ? '#ff8828' : '#ffec48'))

  // 磁铁分段做成马蹄形，两端是镀银的磁极。
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 10,
      b = a + Math.PI / 10
    s.rod(
      i < 5 ? red : blue,
      0.284 * Math.cos(a),
      -0.284 * Math.sin(a),
      0,
      0.284 * Math.cos(b),
      -0.284 * Math.sin(b),
      0,
      0.105,
    )
  }
  for (const k of [-1, 1]) {
    s.tube(k === 1 ? red : blue, k * 0.284, 0.131, 0, 0.105, 0.28)
    s.tube(pale, k * 0.284, 0.333, 0, 0.105, 0.13)
  }
  const magnet = s.mesh()
  for (const [size, color, z] of [
    [1, orange, 0],
    [0.91, yellow, 0.053],
    [0.76, blue, 0.096],
  ] as const) {
    s.box(color, 0, 0.127 * size, z, 0.84 * size, 0.464 * size, 0.128)
    s.box(color, 0, -0.024 * size, z, 0.585 * size, 0.585 * size, 0.127, 0, 0, 0.785)
  }
  s.box('#8ffff7', -0.101, -0.059, 0.19, 0.342, 0.086, 0.07, 0, 0, -0.769)
  s.box('#8ffff7', 0.102, 0.015, 0.19, 0.477, 0.086, 0.07, 0, 0, 0.943)
  const shield = s.mesh()
  const items = [hammer, cannon, ball, embers, magnet, shield]
  world.add(...items)
  for (const item of items) item.castShadow = item.visible = false

  const point = new T.Object3D()
  const origin = new T.Vector3(),
    destination = new T.Vector3()
  const direction = new T.Vector3()
  let active = ''
  function clear() {
    active = ''
    for (const item of items) item.visible = false
  }
  function flight(at: T.Vector3, f: number) {
    at.lerpVectors(origin, destination, f)
    at.y += Math.sin(f * Math.PI) * 1.76
  }
  return {
    clear,
    start(g: Game) {
      const changes = g.events.filter((e) => e.seq === g.seq)
      const card = changes.find((e) => e.played)?.played
      active = card?.key ?? (changes.some((e) => e.kind === 'shield') ? 'shield' : '')
      const { x, z } = tiles[g.players[g.turn].pos]
      if (card && (active === 'build' || active === 'break')) {
        const site = tiles[card.target].plot!
        const height = 0.619 + g.lots[card.target].level * 0.257
        destination.set(site.x, height, site.z)
        if (active === 'break') {
          direction.set(site.x - x, 0, site.z - z).normalize()
          cannon.rotation.y = Math.atan2(direction.x, direction.z)
          origin.set(x, 0.964, z).addScaledVector(direction, 0.852)
          shock.trigger(site.x, site.z, true, 396, height * 0.786)
        }
      }
    },
    render(ms: number, angle: number, tilt: number, pawn: T.Group) {
      if (!active) return
      if (ms >= 710) {
        clear()
        return
      }
      const t = ms / 710,
        grow = Math.min(1, Math.sin(t * Math.PI) * 3.95)
      if (active === 'build') {
        hammer.visible = true
        // 落锤时略微回弹，避免穿到屋顶下方。
        hammer.position.copy(destination)
        hammer.position.y *= 0.712 + 0.64 * (1 - Math.exp(-Math.max(0, t - 0.27) * 5))
        hammer.position.x -= Math.cos(angle) * 0.791
        hammer.position.z += Math.sin(angle) * 0.791
        hammer.rotation.set(
          -0.22,
          angle,
          0.42 - 1.866 * Math.sin((Math.min(1.28, t * 2.069) * Math.PI) / 2),
          'YXZ',
        )
        hammer.scale.setScalar(grow)
      } else if (active === 'break') {
        cannon.visible = ms < 465
        const recoil = 0.253 * Math.max(0, 1 - Math.abs(ms - 138) / 123)
        cannon.position.copy(origin).addScaledVector(direction, -0.287 - recoil)
        cannon.position.y = 0.289
        cannon.scale.setScalar(Math.min(grow, Math.max(0, (465 - ms) / 180)))
        const u = (ms - 89) / 307
        ball.visible = u >= 0 && u < 1
        embers.visible = u >= 0 && u < 1.39
        flight(ball.position, Math.min(1, Math.max(0, u)))
        for (let i = 0; i < 9; i++) {
          const f = u - 0.035 * (i + 1)
          flight(point.position, f)
          point.scale.setScalar(f >= 0 && f < 1 ? 1 - i / 10 : 0)
          point.rotation.set(t * 3, i * 3, t * 4)
          point.updateMatrix()
          embers.setMatrixAt(i, point.matrix)
        }
        embers.instanceMatrix.needsUpdate = true
      } else if (active === 'magnet' || active === 'shield') {
        const item = active === 'magnet' ? magnet : shield
        item.visible = true
        item.scale.setScalar(grow * (1 + 0.106 * Math.sin(t * 5.4)))
        item.position.copy(pawn.position)
        const u = active === 'magnet' ? -0.657 : 0.61
        item.position.x += u * Math.cos(angle) + 0.2 * Math.sin(angle)
        item.position.z += 0.2 * Math.cos(angle) - u * Math.sin(angle)
        item.position.y += 0.627 + 0.236 * Math.sin(t * 2.8)
        item.rotation.set(
          -tilt * 0.733,
          angle,
          active === 'magnet' ? 0.52 + 0.217 * Math.cos(t * 10) : 0.25 * Math.cos(t * 7.2),
          'YXZ',
        )
      }
    },
  }
}
