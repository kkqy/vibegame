import { difficulties, regions } from './catalog.ts'
import { bullet, danger, hurt, impact } from './combat.ts'
import { gravity, landing } from './motion.ts'
import { clamp, dangerLevel, distance, effect, living, notice, type Enemy, type Player, type Run } from './state.ts'
import { roll, type Point } from './world.ts'

export const eliteNames = ['', '炽燃', '凝霜', '雷鸣']
export const eliteColors = ['', '#ff8747', '#6ae4ff', '#ea9cff']
export const flying = new Set([1,4,5,7,10,12,14,15])
const hp = [38,28,41,46,32,50,110,32,69,84,78,68,71,115,86,83]
const speeds = [44,40,24,42,48,44,35,56,28,41,42,31,50,34,45,42]
const delay = [70,82,107,78,83,129,156,52,137,111,116,139,105,145,137,133]

export function spawn(s: Run, kind: number, x: number, y: number, boss = false, rare = false) {
  const level = dangerLevel(s)
  const rate = (s.rule===4?0.32:0.036) + 0.036 * s.difficulty + Math.min(0.25, level * 0.03) + (s.stage.weather === 6 ? 0.22 : 0)
  const elite = !boss && (rare || roll(s.rng) < rate) ? 1 + Math.floor(roll(s.rng)*3) : 0
  const allies = s.players.filter(living).length
  const base = boss ? 1720 + 540 * level + (kind === 8 ? 1080 : 0) : hp[kind] * (1 + 0.41 * level)
  const team = 1 + Math.max(0, allies - 1) * (boss ? 0.83 : 0.28)
  const max = Math.ceil(base * (s.rule===7?1.3:1) * difficulties[s.difficulty].life * team * (elite ? 2.1 : 1) * (1 + 0.065 * level * level))
  const size = boss ? 31 : ([6,9,13].includes(kind) ? 15 : 10) + (elite ? 3 : 0)
  const e: Enemy = {
    id: s.uid++, x, y, hp:max, max, vx:0, vy:0, face:-1, size, kind, elite, boss, age:0, cd:boss ? 76 : 36 + Math.floor(roll(s.rng)*58),
    wind:0, move:0, tx:x, ty:y, slow:0, burn:0, stun:0, hit:0, credit:-1, action:0, phase:1, cycle:0
  }
  s.foes.push(e)
  return e
}

export function spawnNear(s: Run, player: Player, rare = false) {
  const types = regions[s.stage.region].foes
  const kind = types[Math.floor(roll(s.rng)*types.length)]
  const ground = s.stage.ground.filter(o=>o.kind==='ground' && Math.abs(o.x+o.w/2-player.x)<420)
  const away = ground.filter(o=>Math.abs(o.x+o.w/2-player.x)>147)
  const tiles = away.length ? away : ground
  const tile = tiles[Math.floor(roll(s.rng)*tiles.length)]
  const x = clamp(tile.x + 20 + roll(s.rng)*(tile.w - 40), 20, s.stage.width - 20)
  spawn(s,kind,x, tile.y - (flying.has(kind)?65:0),false,rare)
}

function spray(s: Run, e: Enemy, count: number, angle: number, spread: number, speed: number, power: number, ice = false) {
  const at = {x:e.x,y:e.y-e.size*0.6}
  for (let i=0;i<count;i++) {
    const a = angle + (i - (count - 1)/2) * spread
    bullet(s,-1,at,a,speed,power,ice ? 'ice' : 'enemy',ice?'#8adfff':'#ff5067',171,0,e.boss?5:4)
  }
}

function windup(e: Enemy, target: Point, frames: number) {
  e.wind = frames
  e.tx = target.x
  e.ty = target.y - 10
}

const patterns = [
  [0,1,2,1], [2,3,1,4], [4,3,5,2], [3,6,1,3],
  [5,0,2,1], [6,3,2,4], [1,6,5,4], [0,4,6,2],
  [6,1,4,3,5,0], [4,2,5,6], [0,3,6,1]
]
export const bossMoves = ['撞击','震地','齐射','星环','呼援','火雨','光柱']

export const signatures = [
  '双钳合拢','回声浪','孢子牧场','万花盐镜','炉膛喷发','冰脊交错',
  '三声丧钟','逆流瀑布','扫海灯阵','死信退回','午夜列车'
]

// 每座渡口的宽度一致。所有伤害区域从出现时就参与预警，给玩家留出起跳和转向时间。
function signature(s:Run,e:Enemy,p:Player,y:number) {
  const x=s.stage.goal
  e.move=7
  windup(e,p,65)
  notice(s,regions[e.kind].boss+' · '+signatures[e.kind],'#ffac8c',120)
  effect(s,'ring',e,'#ff6558','',105)
  switch(e.kind) {
    case 0:
      for (const d of [-1,1]) danger(s,'shock',{x:x+d*159,y},65,131,23,15)
      danger(s,'pillar',{x,y},109,51,22,11)
      break
    case 1:
      danger(s,'tide',{x,y:y-11},65,18,19,18)
      danger(s,'tide',{x,y:y-92},108,22,21,17)
      break
    case 2:
      for(let i=-2;i<=2;i++) danger(s,'fire',{x:x+i*109,y:y-(i%2?63:13)},65+8*Math.abs(i),39,17,132)
      break
    case 3:
      for(const d of [-1,1]) for(let i=0;i<3;i++) {
        danger(s,'pillar',{x:x+d*(227-i*90),y},64+i*23,22,18,11)
      }
      break
    case 4:
      for(let i=-3;i<=3;i++) danger(s,'fire',{x:x+i*79,y:y-4},65+10*(3+i),45,19,96)
      break
    case 5:
      for(let i=-3;i<=3;i++) danger(s,'pillar',{x:x+i*76,y},i%2?65:103,21,20,13)
      break
    case 6:
      for(let i=0;i<3;i++) danger(s,'shock',{x,y:y-[0,69,143][i]},66+i*26,320,21,14)
      break
    case 7:
      for(let i=0;i<3;i++) danger(s,'tide',{x,y:y-[27,111,195][i]},65+i*18,23,17,11)
      break
    case 8:
      for(let i=0;i<8;i++) danger(s,'pillar',{x:x+e.face*(i*73-258),y},61+i*12,30,23,11)
      danger(s,'tide',{x,y:y-9},126,17,24,14)
      break
    case 9:
      for(const target of s.players.filter(living)) {
        danger(s,'pulse',{x:target.x,y:target.y-12},65,78,22,12)
        danger(s,'pulse',{x:x*2-target.x,y:y-33},102,73,23,12)
      }
      break
    case 10:
      danger(s,'tide',{x,y:y-19},66,31,21,18)
      danger(s,'tide',{x,y:y-164},66,32,21,18)
      danger(s,'tide',{x,y:y-88},117,42,23,22)
      break
  }
}

function bossStep(s: Run, e: Enemy, p: Player) {
  const map = s.stage
  const y = map.sites.find(o=>o.kind==='gate')!.y
  if (e.hp <= e.max/2 && e.phase === 1) {
    e.phase = 2
    e.cycle=0
    e.action=0
    e.vx=e.vy=0
    signature(s,e,p,y)
    return
  }
  const rage = e.phase === 2
  if (e.action) {
    e.action--
    e.x = clamp(e.x + e.vx/60,map.goal-265,map.width-36)
    e.y += e.vy/60
    e.y = clamp(e.y,y-184,y)
    if (!e.action) e.vx = e.vy = 0
  } else if (e.wind) {
    if (--e.wind) return
    if (e.move===7) {
      e.cd=72
      if (e.kind===5) spray(s,e,12,0,Math.PI/6,129,14,true)
      return
    }
    const a = Math.atan2(e.ty-e.y+18,e.tx-e.x)
    switch (e.move) {
      case 0:
        e.vx = Math.cos(a)*425
        e.vy = Math.sin(a)*425
        e.action = rage ? 47 : 35
        break
      case 1:
        danger(s,'shock',{x:e.tx,y},36,rage?205:162,25,14)
        if (rage) danger(s,'pulse',{x:e.tx,y:y-99},51,45,17,6)
        break
      case 2: spray(s,e,rage?9:5,a,0.215,rage?173:142,16); break
      case 3: {
        const n = rage?18:12
        spray(s,e,n,e.age*0.085,Math.PI*2/n,113,14,e.kind===5)
        break
      }
      case 4:
        for(let i=0;i<(rage?3:2);i++) {
          const types = regions[e.kind].foes
          const kind = types[Math.floor(roll(s.rng)*types.length)]
          spawn(s,kind,map.goal + (i-1)*157,y-(flying.has(kind)?100:0))
        }
        break
      case 5:
        for(let i=-2;i<=2;i++) danger(s,'fire',{x:e.tx+80*i,y:p.y},34+9*(i+2),34,19,rage?135:62)
        break
      case 6:
        for(let i=-1;i<=1;i++) danger(s,'pillar',{x:e.tx+106*i,y},42+8*(1+i),rage?25:19,22,14)
    }
    e.cd = rage ? 44 : 72
    if (rage && e.move !== 2) spray(s,e,3,a,0.33,139,12)
  } else {
    e.face = Math.sign(p.x-e.x) || 1
    const hover = [0,4,6].includes(e.kind) ? 20 : 80
    const dest = map.goal + 142*Math.cos(e.age*0.018+e.kind)
    e.x += clamp(dest-e.x,-1.53,1.53)
    e.y += (y-hover-Math.sin(e.age*0.044)*16-e.y)*0.051
    if (--e.cd<=0) {
      const moves = patterns[e.kind]
      if (rage && e.cycle===moves.length) {
        e.cycle=0
        signature(s,e,p,y)
        return
      }
      e.move = moves[e.cycle++ % moves.length]
      windup(e,p,rage ? 35 : 47)
    }
  }
}

function monsterStep(s: Run, e: Enemy, p: Player) {
  const d = distance(p,e)
  const air = flying.has(e.kind)
  const speed = speeds[e.kind] * (e.slow ? 0.45 : 1) * (e.elite ? 1.18 : 1)
  if (e.action) {
    e.action--
    if (e.kind === 10 && e.action % 9 === 0) spray(s,e,1,Math.atan2(p.y-e.y,p.x-e.x),0,188,12)
  } else if (e.wind) {
    e.vx = 0
    if (air) e.vy = 0
    if (--e.wind === 0) {
      const a = Math.atan2(e.ty-e.y+6,e.tx-e.x)
      e.cd = delay[e.kind]
      if (e.elite === 3) danger(s,'pillar',{x:e.tx,y:e.ty},51,15,14,6)
      switch (e.kind) {
        case 0: case 3: case 9:
          e.vx = clamp((e.tx-e.x)*1.75,-218,218)
          e.vy = e.kind===0?-191:-338
          e.action = 34
          break
        case 1: case 4: case 13:
          e.vx = Math.cos(a)*238
          if (air) e.vy = Math.sin(a)*238
          e.action = e.kind===1 ? 23 : 43
          break
        case 2: spray(s,e,1,a,0,159,14); break
        case 5: spray(s,e,3,a,0.26,131,13); break
        case 6: danger(s,'shock',e,20,77,23,10); break
        case 7: danger(s,'pulse',e,7,53,22); e.hp = 0; break
        case 8:
          for (const other of s.foes) if (!other.boss && other.hp>0 && distance(e,other)<156) {
            other.hp = Math.min(other.max,other.hp+other.max*0.24)
            effect(s,'heal',other,'#a8ff94','+')
          }
          break
        case 10: e.action = 27; break
        case 11: danger(s,'pillar',{x:e.tx,y:e.ty},42,19,17,9); break
        case 12: e.x = e.tx + (e.face>0?-34:34); e.y = e.ty; break
        case 14: spray(s,e,8,a,Math.PI/4,122,12,true); break
        case 15: danger(s,'fire',{x:e.tx,y:e.ty},40,38,17,102); break
      }
    }
  } else {
    const ranged = [2,5,8,10,11,14,15].includes(e.kind)
    e.face = Math.sign(p.x-e.x) || 1
    const dx = p.x-e.x
    const limit = ranged ? 117 : 7
    e.vx = Math.abs(dx) > limit ? e.face*speed : 0
    if (air) {
      const dy = p.y-e.y + Math.sin(e.age*0.046+e.id)*17 - (ranged?89:9)
      e.vy = clamp(dy*1.6,-speed,speed)
    } else if (e.vy===0 && Math.abs(dx)>12) {
      const ahead = { x: e.x+e.face*11, y: e.y }
      if (e.y - p.y > 42 || landing(s.stage,ahead,e.y+22)<0) {
        e.vy = -356
        e.vx = e.face * 139
        e.action = 40
      } else if (p.y > e.y+54) {
        e.y += 3
      }
    }
    e.cd--
    const range = e.kind===7?37:e.kind===6?74:ranged?276:147
    if (e.cd<=0 && d<range) windup(e,p,e.kind===7?36:24)
  }
  e.x = clamp(e.x + e.vx/60, 8, s.stage.width-8)
  if (air) e.y = clamp(e.y + e.vy/60,27,488)
  else {
    e.vy += gravity/60
    const index = landing(s.stage,e,e.y+e.vy/60)
    if (index>=0) {
      e.y=s.stage.ground[index].y
      e.vy=0
    } else e.y+=e.vy/60
  }
}

export function advanceFoes(s: Run) {
  const targets = s.players.filter(living)
  if (!targets.length) return
  for (const e of s.foes) {
    if (e.hp<=0) continue
    e.age++
    if (e.hit) e.hit--
    if (e.slow) e.slow--
    if (e.burn && --e.burn%30===0) {
      const damage = 6*(s.bag.ember ?? 1)
      // 普通命中会更新击败归属，持续伤害仍记给实际点燃或延长效果的队员。
      const owner = s.players.find(p=>p.id===(e.burnBy??e.credit))
      if (owner) owner.damage += Math.min(damage,e.hp)
      if (!e.burn) delete e.burnBy
      e.hp -= damage
      impact(s,e,damage,false,'#ff9669')
      if (e.hp<=0) continue
    }
    if (e.stun) { e.stun--; continue }
    const target = targets.reduce((a,b)=>distance(e,a) < distance(e,b)?a:b)
    if (e.boss) bossStep(s,e,target)
    else monsterStep(s,e,target)
    if (e.elite === 1 && e.age%91===0) danger(s,'fire',e,18,27,11,68)
    if (e.elite === 2 && e.age%159===0) spray(s,e,6,e.age,Math.PI/3,100,9,true)
    for (const p of targets) {
      if (e.age<41 || Math.hypot(p.x-e.x,p.y-10-e.y+e.size*0.6) > e.size+6) continue
      hurt(s,p,e.boss?21:e.elite?17:12)
    }
  }
  s.foes = s.foes.filter(e=>e.boss || e.id===s.station.target || e.y<530 && targets.some(p=>distance(e,p)<770))
}
