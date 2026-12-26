import { heroes } from './catalog.ts'
import { B, clamp, effect, near, shield, type Player, type Run } from './state.ts'
import { trackHeight, type Point, type Stage } from './world.ts'

export const jumpSpeed = 345
export const gravity = 870
export const abyss = 525

export function landing(stage: Stage, at: Point, newY: number, ignore = -1) {
  let index = -1
  let top = Infinity
  for (let i = 0; i < stage.ground.length; i++) {
    const tile = stage.ground[i]
    if (i !== ignore && at.x >= tile.x - 3 && at.x <= tile.x + tile.w + 3 &&
        at.y <= tile.y && newY >= tile.y && tile.y < top) {
      index = i
      top = tile.y
    }
  }
  return index
}

export function move(s: Run, p: Player, input: number, pressed: number) {
  const h = heroes[p.hero]
  const b = s.bag
  const map = s.stage
  const dir = Number(!!(input & B.right)) - Number(!!(input & B.left))
  if(p.ride) {
    if(p.dash || pressed & (B.jump|B.down|B.dash)) {
      p.ride=0
      p.vx=0
    } else {
      const [a,z]=map.track
      p.vx=p.ride*270
      p.x=clamp(p.x+p.vx/60,a.x,z.x)
      p.y=trackHeight(map.track,p.x)
      if(p.x===a.x || p.x===z.x) {
        p.ride=p.vx=0
        p.floor=landing(map,p,p.y)
      }
      return false
    }
  }
  let jumped = false
  if (dir && !p.dash) p.face = dir
  if (pressed & B.dash && p.cd <= 0 && !p.dash) {
    p.cd = Math.round((s.tide==='watch'?39:78) / (1 + (b.tail ?? 0) * 0.16))
    p.dash = 11
    p.inv = Math.max(16, p.inv)
    if (b.stone) shield(p,4*b.stone)
    if (b.flag && b.tail) p.haste = 180
    if (map.contract === 4) s.quest++
    effect(s, 'dash', p, h.color, '', p.face)
  }
  const onLand = p.floor >= 0
  if (onLand) {
    p.coyote = 6
    p.jumps = 1 + (b.feather ?? 0) + Number(s.rule===2)+Number(s.tide==='ribbon')
    if ((input & B.down) && (pressed & (B.jump | B.down))) {
      p.through = p.floor
      p.floor = -1
      p.coyote = p.jumpBuffer = 0
      p.y += 2
      p.vy = 64
    }
  }
  if ((pressed & B.jump) && !(input & B.down)) p.jumpBuffer = 7
  if (!p.dash && p.jumpBuffer && (p.coyote || p.jumps)) {
    if (!p.coyote) p.jumps--
    p.vy = -jumpSpeed * (1 + 0.08 * Math.min(6, b.spring ?? 0))
    p.floor = -1
    p.jumpBuffer = p.coyote = 0
    jumped = true
    effect(s, 'jump', p, p.jumps ? '#9ef5ee' : h.light)
  }
  if (p.coyote) p.coyote--
  if (p.jumpBuffer) p.jumpBuffer--
  if (p.boost) p.boost--
  if (p.through >= 0 && p.y > map.ground[p.through].y + 8) p.through = -1
  if (p.dash) {
    p.vx = 522 * p.face
    p.vy = 0
    p.dash--
  } else {
    const speed = h.speed * (s.rule===6?1.25:1) * (1 + Math.min(0.9, 0.09 * (b.sole ?? 0))) * (p.slow ? 0.58 : 1)
    p.vx += (dir * speed - p.vx) * (onLand ? 0.55 : 0.32)
    p.vy = Math.min(550, p.vy + gravity * (map.weather === 2 ? 0.75 : 1) / 60)
    if (!p.boost && map.sites.some(o => o.kind === 'spring' && near(p, o, 17, 12))) {
      p.vy = -581
      p.boost = 52
      p.jumps = 1 + (b.feather ?? 0) + Number(s.rule===2)+Number(s.tide==='ribbon')
      effect(s,'jump',p,'#6dffea')
    }
  }
  const minX = s.phase === 'boss' ? map.goal - 319 : 8
  p.x = clamp(p.x + p.vx / 60, minX, map.width - 8)
  const newY = p.y + p.vy / 60
  p.floor = landing(map, p, newY, p.through)
  if (p.floor >= 0) {
    const block = map.ground[p.floor]
    p.y = block.y
    p.vy = 0
    if (block.kind === 'ground' && p.x > block.x + 19 && p.x < block.x + block.w - 19) {
      p.spawn = {x: p.x, y: p.y}
    }
  } else {
    p.y = Math.max(24, newY)
  }
  if (p.y > abyss) {
    p.hp = Math.max(1, p.hp - Math.ceil(p.max * 0.1))
    p.x = p.spawn.x
    p.y = p.spawn.y
    p.vx = p.vy = 0
    p.inv = 78
    p.through = -1
    effect(s, 'text', p, '#ff9c79', '落水')
  }
  return jumped
}
