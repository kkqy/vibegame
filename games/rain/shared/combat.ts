import { landing, abyss } from './motion.ts'
import { difficulties, heroes } from './catalog.ts'
import { leechLimited } from './relics.ts'
import { roll, type Point } from './world.ts'
import { dangerLevel, distance, effect, living, notice, shield, type Bullet, type Danger, type Enemy, type Player, type Run } from './state.ts'

export function restore(s: Run, p: Player, amount: number, show = true) {
  if (!p.hp) return
  const before = p.hp
  const hp=before + amount * (1 + 0.3 * (s.bag.vial ?? 0)) * (s.rule===7?1.75:1)
  if(s.tide==='vial' && hp>p.max) shield(p,Math.floor(hp-p.max),80)
  p.hp = Math.min(p.max, hp)
  if (show && p.hp - before >= 1) effect(s, 'heal', p, '#84ffb0', '+' + Math.round(p.hp - before))
}

export function enemyDamage(s: Run) {
  return (1 + 0.24 * dangerLevel(s)) * difficulties[s.difficulty].power * (s.rule===1?1.5:1) * (s.stage.weather === 7 ? 1.28 : 1)
}

function downMessage(p:Player) {
  return (p.id+1)+'P '+p.name+' 倒下了 · 靠近并按住交互施救'
}

export function pingMessage(p:Player,title:string) {
  return (p.id+1)+'P '+p.name+' · '+title
}

export function clearRescueNotices(s:Run,p:Player) {
  const down=downMessage(p),call=pingMessage(p,'请求救援')
  s.notices=s.notices.filter(n=>n.text!==down && n.text!==call)
}

export function revive(s:Run,p:Player,hp:number,inv:number) {
  p.hp=hp
  p.inv=inv
  p.revive=0
  // 倒地期间缓冲不会倒计时，站起来后不再执行倒下前预按的跳跃。
  p.jumpBuffer=0
  clearRescueNotices(s,p)
}

export function hurt(s: Run, p: Player, amount: number) {
  if (p.inv > 0 || !living(p)) return
  const damage = Math.max(1, Math.round(amount * enemyDamage(s) * 0.72 ** (s.bag.anchor ?? 0) - 2 * (s.bag.plate ?? 0)))
  const blocked=Math.min(damage,p.shield)
  const before=Math.ceil(p.hp)
  p.hp=Math.max(0,p.hp-(damage-blocked))
  p.shield-=blocked
  p.inv = 41 + 21 * (s.bag.watch ?? 0)
  if(blocked===damage) effect(s,'down',p,'#8deafd','盾−'+damage)
  else effect(s,'down',p,'#ff696e',(blocked?'破盾 ':'')+'−'+(before-Math.ceil(p.hp)))
  if (blocked && !p.shield && s.bag.lens && s.bag.stone) burst(s,p,p,116,62,'#8deafd',68)
  if (s.bag.flare) {
    for(let i=0;i<6;i++) bullet(s,p.id,p,i*Math.PI/3,270,16*s.bag.flare,'orb','#ff925c',75,0,4,.09)
  }
  if (s.bag.thorn) burst(s, p, p, 91, 45 * s.bag.thorn, '#ff928e')
  if (p.hp <= 0) {
    // 倒下后落在脚下的平台，队友可站在旁边持续施救。
    delete p.mark
    p.ping=p.ride=p.vx=p.vy=p.dash=0
    p.floor=landing(s.stage,p,abyss)
    if(p.floor<0) {
      p.x=p.spawn.x
      p.y=p.spawn.y
      p.floor=landing(s.stage,p,p.y)
    } else p.y=s.stage.ground[p.floor].y
    p.dead++
    p.revive = 0
    notice(s, downMessage(p), '#ff9d98')
  }
}

export function nearest(s: Run, at: Point, radius: number, face = 0): Enemy | undefined {
  let target: Enemy | undefined
  let min = radius
  for (const e of s.foes) {
    if (e.hp <= 0 || (e.kind === 12 && !e.boss && e.wind > 12)) continue
    const d = Math.hypot(at.x - e.x, at.y - e.y + e.size / 2) * ((e.x - at.x) * face < 0 ? 1.42 : 1)
    if (d < min) {
      min = d
      target = e
    }
  }
  return target
}

// 同一目标在 0.2 秒内的多发命中共用一个数字，仍逐发结算伤害、暴击和命中特效。
export function impact(s:Run,e:Enemy,amount:number,crit=false,color='#ffffff') {
  const n=s.fx.find(f=>f.target===e.id && f.ttl>30)
  if(n) {
    n.id=s.uid++
    n.label=String(Number(n.label)+amount)
    if(crit) { n.type='crit'; n.color='#ffcd56' }
    return
  }
  s.fx.push({id:s.uid++,target:e.id,type:crit?'crit':'hit',color:crit?'#ffcd56':color,
    x:e.x,y:e.y-e.size,dx:0,dy:0,label:String(amount),ttl:42})
}

// 点燃和毒雨共用持续伤害。刷新时保留下一跳的时间和已有的更长效果。
function ignite(e: Enemy, owner: number, delay: number, count: number) {
  const next = e.burn ? (e.burn - 1) % 30 + 1 : delay
  const duration = next + 30 * (count - 1)
  if (duration > e.burn) {
    e.burn = duration
    e.burnBy = owner
  }
}

export function hit(s: Run, p: Player, e: Enemy, base: number, proc = false) {
  if (e.hp <= 0) return
  const b = s.bag
  const far=b.sight && distance(p,e)>180
  const crit = roll(s.rng) < 0.05 + (far && b.scope ? 0.2 : 0) + 0.07 * (b.glass ?? 0) + (b.wing && b.ribbon && p.floor < 0 ? 0.25 : 0)
  let power = 1 + 0.11 * (s.level - 1) + 0.12 * (b.shell ?? 0) + 0.35 * (b.letter ?? 0)
  if (b.lens && p.shield>0) power+=.18*b.lens
  if (far) power+=.24*b.sight!
  if (b.blade && distance(p, e) < 110) power += 0.25 * b.blade
  if (b.ribbon && p.floor < 0) power += 0.26 * b.ribbon
  if (b.flute && (e.elite || e.boss)) power += 0.25 * b.flute
  if (b.crown) power += Math.min(1, 0.05 * Math.floor(s.gold / 20)) * b.crown
  if (crit) {
    power *= 2 + 0.6 * (b.scope ?? 0)
    if (b.spool) {
      p.skill=Math.max(0,p.skill-15*b.spool)
      if(b.glass) p.ult=Math.max(0,p.ult-15)
    }
  }
  if (!e.boss && e.kind === 13 && e.wind) power *= 0.3
  if (b.ember && b.frost) power *= 1.2
  if (s.stage.weather === 7) power *= 1.28
  if (s.rule===1) power*=1.5
  if (s.rule===4 && (e.boss || e.elite)) power*=1.35
  const damage = Math.round(base * power)
  const before = e.hp
  e.hp -= damage
  e.credit = p.id
  e.hit = 5
  if (b.hammer && e.hp / e.max < Math.min(0.25, b.hammer * 0.1)) e.hp = 0
  p.damage += before - Math.max(0, e.hp)
  if (b.leech) {
    const drain = leechLimited(s) ? Math.min(damage, base * 1.5) : damage
    restore(s, p, drain * 0.02 * b.leech, false)
  }
  impact(s,e,damage,crit)
  if (!proc) return
  if (b.frost) e.slow = 60 * b.frost
  if (b.ember) ignite(e, p.id, 25, 5)
  p.hits++
  if (b.harpoon && p.hits%7===0) {
    const at={x:p.x,y:p.y-12}
    bullet(s,p.id,at,aim(at,e,p.face),580,53*b.harpoon,'spear','#ffdf91',62,10,6)
  }
  const thunder = b.storm && p.hits % (b.battery ? 2 : 4) === 0
  if (thunder || p.hero === 3) {
    let n = thunder ? 4 : 2
    for (const other of s.foes) {
      if (e === other || other.hp <= 0 || distance(other, e) > 123) continue
      effect(s, 'line', e, '#a2efff', '', other.x, other.y)
      hit(s, p, other, thunder ? 36 * b.storm! : 10)
      if (!--n) break
    }
  }
}

export function burst(s: Run, p: Player, at: Point, radius: number, power: number, color: string, stun = 0) {
  effect(s, 'blast', at, color, '', radius)
  for (const e of s.foes) {
    if (e.hp <= 0 || distance(e, at) > radius + e.size) continue
    hit(s, p, e, power)
    if (!e.boss) e.stun = Math.max(e.stun, stun)
  }
}

export function aim(at: Point, target: Enemy | undefined, face: number) {
  return target ? Math.atan2(target.y - target.size * 0.6 - at.y, target.x - at.x) : face === 1 ? 0 : Math.PI
}

export function bullet(s: Run, owner: number, at: Point, angle: number, speed: number, damage: number,
  style: Bullet['style'], color: string, ttl = 60, pierce = 0, size = 3, seek = 0) {
  if(owner<0 && s.tide==='watch') speed*=.65
  s.bullets.push({ id: s.uid++, owner, x: at.x, y: at.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
    ttl, damage, style, pierce, size, color, hits: [], seek })
}

export function danger(s: Run, shape: Danger['shape'], at: Point, time: number, radius: number,
  damage: number, life = 1, owner = -1) {
  s.dangers.push({ id: s.uid++, shape, x: at.x, y: at.y, time, radius, damage, life, owner })
}

export function advanceBullets(s: Run) {
  for (const a of s.bullets) {
    a.ttl--
    if(a.style==='disc' && a.ttl<=48) {
      if(a.ttl===48) a.hits=[]
      const owner=s.players.find(p=>p.id===a.owner)!
      const dx=owner.x-a.x, dy=owner.y-12-a.y
      const d=Math.hypot(dx,dy)
      if(d<11) {a.ttl=0;continue}
      a.vx=485*dx/d
      a.vy=485*dy/d
    }
    if (a.seek) {
      const e = nearest(s, a, 315)
      if (e) {
        const speed = Math.hypot(a.vx, a.vy)
        const rad = aim(a, e, 1)
        a.vx += (Math.cos(rad) * speed - a.vx) * a.seek
        a.vy += (Math.sin(rad) * speed - a.vy) * a.seek
      }
    }
    a.x += a.vx / 60
    a.y += a.vy / 60
    if (a.owner < 0) {
      for (const p of s.players) {
        if (!living(p) || p.inv || Math.hypot(a.x - p.x, a.y - p.y + 10) > a.size + 8) continue
        hurt(s,p,a.damage)
        if (a.style === 'ice') p.slow = 93
        a.ttl = 0
        break
      }
      continue
    }
    const p = s.players.find(p => p.id === a.owner)
    if (!p) { a.ttl = 0; continue }
    for (const e of s.foes) {
      if (e.hp <= 0 || a.hits.includes(e.id)) continue
      if (Math.hypot(a.x - e.x, a.y - e.y + e.size * 0.6) > a.size + e.size) continue
      if (a.style === 'toxin') ignite(e, p.id, 30, 9)
      hit(s, p, e, a.damage, a.style!=='spear')
      if (a.style==='hook' && !e.boss && !e.elite && e.size<15) {
        e.x+=(p.x-e.x)*.56
        e.stun=Math.max(e.stun,33)
        effect(s,'line',p,'#87ffed','',e.x,e.y)
      }
      if (a.style === 'bomb') burst(s, p, a, 49, a.damage * 0.53, '#ffb760')
      if (a.pierce-- === 0) {
        a.ttl = 0
        break
      }
      a.hits.push(e.id)
    }
  }
  s.bullets = s.bullets.filter(b => b.ttl > 0 && b.x > -30 && b.x < s.stage.width + 30 && b.y < 585 && b.y > -90)
}

export function advanceDangers(s: Run) {
  for (const a of s.dangers) {
    if (--a.time > 0) continue
    a.life--
    if (a.owner >= 0) {
      const p = s.players.find(p => p.id === a.owner)
      if (!p) { a.life = 0; continue }
      if (a.shape === 'turret' || a.shape === 'beacon') {
        if (a.life % (a.shape === 'beacon' ? 8 : 15) === 0) {
          const e = nearest(s, a, a.radius)
          if (e) bullet(s, p.id, a, aim(a,e,1), 380, a.damage, 'orb', heroes[p.hero].light, 66, 1, 4, 0.12)
        }
      } else if (a.shape==='pillar') {
        effect(s,'line',a,'#8fffe2','',a.x,-36)
        for(const e of s.foes) if(Math.abs(e.x-a.x)<=a.radius+e.size) hit(s,p,e,a.damage)
      } else burst(s,p,a,a.radius,a.damage,heroes[p.hero].color)
      continue
    }
    if (!a.time) effect(s, 'blast', a, '#ff616b', '', a.radius)
    for (const p of s.players) {
      if (!living(p)) continue
      const close = a.shape === 'pillar' ? Math.abs(a.x - p.x) < a.radius
        : a.shape === 'tide' ? Math.abs(p.y - 10 - a.y) < a.radius + 7
        : a.shape === 'shock' ? Math.abs(a.x - p.x) < a.radius && Math.abs(p.y - a.y) < 23
        : Math.hypot(a.x - p.x, a.y - p.y + 8) < a.radius
      if (close) hurt(s, p, a.damage)
    }
  }
  s.dangers = s.dangers.filter(a => a.life > 0)
}
