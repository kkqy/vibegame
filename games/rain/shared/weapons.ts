import { heroes, sidearms } from './catalog.ts'
import { aim, bullet, burst, danger, hit, nearest, restore } from './combat.ts'
import { pearlCharge } from './relics.ts'
import { B, distance, effect, living, shield, type Player, type Run } from './state.ts'

const hammerRadius=120
const coilRadius=220

// 重锤的冲击波碰到敌人边缘就算命中，线圈要等敌人的中心进入范围。
export function areaSkillReady(s:Run,p:Player) {
  if(p.skill || !living(p) || p.hero!==1 && p.hero!==3) return false
  return s.foes.some(e=>e.hp>0 && (p.hero===1?distance(p,e)<=hammerRadius+e.size:distance(p,e)<coilRadius))
}

export function skillCooldown(hero:number,rule:number,gear=0) {
  return Math.round(heroes[hero].cd * (rule===5?0.5:1) / (1 + 0.16 * gear))
}

export function shotInterval(s: Run, p: Player) {
  const b = s.bag
  const speed = (s.tide==='ribbon' && p.floor<0?1.5:1) + 0.12 * (b.oil ?? 0) + (p.haste ? 0.6 * (b.flag ?? 0) : 0)
  const weapon = p.alt ? sidearms[p.hero] : heroes[p.hero]
  return Math.max(3, Math.round(weapon.interval * (s.rule===5?1.4:1) / speed))
}

export function shotAim(s:Run,p:Player) {
  const target=nearest(s,p,380,p.face)
  const face=target ? (target.x>=p.x ? 1 : -1) : p.face
  return {target,face}
}

// 出手时保持枪口方向，连射间隔继续瞄准。冲刺优先，残影始终在身后。
export function weaponFace(s:Run,p:Player) {
  if(!living(p) || p.dash) return p.face
  if(p.anim) return Math.sign(p.anim)
  return p.input & B.fire ? shotAim(s,p).face : p.face
}

// 联机预演只改变本机角色的朝向、位移和冷却。攻击、伤害和免伤由正式战斗结算。
export function startSkill(s: Run, p: Player, pressed: number) {
  if (!(pressed & B.skill) || p.skill) return false
  p.skill = skillCooldown(p.hero,s.rule,s.bag.gear)
  if (s.bag.flag) p.haste = 180
  if (p.hero === 4) {
    // 普攻可向身后出剑，突袭仍按移动方向。没有明确方向时沿用当前朝向。
    const dir=p.input & (B.left|B.right)
    if (dir===B.left) p.face=-1
    if (dir===B.right) p.face=1
    p.dash = 17
  }
  return true
}

export function startUltimate(s: Run, p: Player, pressed: number) {
  if (!(pressed & B.ult) || p.ult) return false
  if (s.tide==='battery') p.skill=0
  p.ult = Math.round(heroes[p.hero].ult * (s.tide==='battery'?.5:1) / (1 + 0.2 * (s.bag.battery ?? 0)))
  return true
}

function fire(s: Run, p: Player) {
  const h = heroes[p.hero]
  const {target,face} = shotAim(s,p)
  if (!p.dash) p.face=face
  const at = {x: p.x, y: p.y - 12}
  const angle = aim(at, target, p.face)
  // 射击姿态的正负号记录开火方向，绝对值是剩余帧数。移动和冲刺仍看 face。
  p.anim = 6 * face
  effect(s, 'spark', at, h.light, '', Math.cos(angle), Math.sin(angle))
  if (p.alt) {
    const power=sidearms[p.hero].attack
    switch(p.hero) {
      case 0:
        bullet(s,p.id,at,angle,455,power,'disc',h.light,77,40,8)
        break
      case 1:
        bullet(s,p.id,at,angle,438,power,'hook',h.light,42,2,7)
        break
      case 2: {
        const others=s.foes.filter(e=>e!==target && e.hp>0 && distance(e,p)<315)
          .sort((a,b)=>distance(a,p)-distance(b,p))
        for(let i=0;i<3;i++) {
          const aimAt=i===0?target:others[i-1]
          const dir=aimAt?aim(at,aimAt,p.face):angle+(i===1?-.075:.075)
          bullet(s,p.id,at,dir,457,power,'arrow',i?h.light:h.color,51,0,3,aimAt?0:.055)
        }
        break
      }
      case 3: {
        const x=target?.x??p.x+p.face*115
        const y=target?.y??p.y
        bullet(s,p.id,{x,y:Math.max(-70,y-151)},Math.PI/2,795,power,'bolt',h.light,32,7,12)
        break
      }
      case 4:
        effect(s,'slash',p,h.light,'',p.shots%2?1:-1)
        if(p.shots%3===2) {
          effect(s,'ring',p,h.color,'',102)
          for(const e of s.foes) if(distance(p,e)<102) hit(s,p,e,power*2,true)
          const remote=nearest(s,p,200)
          if(remote && distance(p,remote)>=102) {
            effect(s,'line',at,h.light,'',remote.x,remote.y-8)
            effect(s,'slash',remote,h.color,'',-p.face)
            hit(s,p,remote,power*3,true)
          }
        } else {
          for(const e of s.foes) if(distance(p,e)<71) hit(s,p,e,power,true)
        }
        break
      case 5:
        for(const d of [-1,1]) bullet(s,p.id,at,angle+d*.72,310,power,'bomb',h.light,87,0,5,.125)
        break
    }
  } else switch (p.hero) {
    case 0:
      bullet(s,p.id,at,angle,478,h.attack,'shot',h.light,52,0,3,0.075)
      break
    case 1:
      for (let i = -2; i <= 2; i++) bullet(s,p.id,at,angle + 0.112*i,426,h.attack,'shell',h.light,29,0,3)
      break
    case 2:
      bullet(s,p.id,at,angle,540,h.attack,'arrow',h.light,60,5,4)
      break
    case 3:
      bullet(s,p.id,at,angle,477,h.attack,'arc',h.light,51,0,5,0.055)
      break
    case 4:
      effect(s,'slash',p,h.light,'',p.face)
      bullet(s,p.id,at,angle,360,h.attack,'wave',h.color,25,6,13)
      for (const e of s.foes) if (distance(p,e) < 55) hit(s,p,e,15)
      break
    case 5:
      bullet(s,p.id,at,angle,302,h.attack,'bomb',h.color,70,0,5,0.022)
      break
  }
  for (let i = 0; i < (s.bag.prism ?? 0); i++) {
    bullet(s,p.id,at,angle + (i%2 ? 1 : -1) * (0.19 + 0.09*i),390,(p.alt?sidearms[p.hero]:h).attack/2,'orb','#76faff',55,0,3,0.12)
  }
}

export function weapons(s: Run, p: Player, input: number, pressed: number, jumped: boolean) {
  const h = heroes[p.hero]
  const b = s.bag
  const at = {x: p.x, y: p.y - 12}
  if ((input & B.fire) && !p.shot) {
    p.shot = shotInterval(s,p)
    fire(s,p)
    if (++p.shots % 5 === 0) for (let i = 0; i < (b.echo ?? 0); i++) fire(s,p)
  }
  if (startSkill(s,p,pressed)) {
    if (s.stage.contract === 3) s.quest++
    effect(s, 'ring', p, h.color, '', 37)
    switch (p.hero) {
      case 0: p.volley = 11; break
      case 1: burst(s,p,p,hammerRadius,118,h.light,98); break
      case 2: {
        const angle = aim(at, nearest(s,p,420,p.face), p.face)
        for(let i=-4;i<=4;i++) bullet(s,p.id,at,angle+i*0.15,365,18,'toxin',h.light,70,2,5,0.065)
        break
      }
      case 3:
        for (const e of s.foes) if (distance(p,e)<coilRadius) {
          hit(s,p,e,95)
          if (!e.boss) e.stun = Math.max(e.stun, 90)
          effect(s,'line',p,h.light,'',e.x,e.y)
        }
        break
      case 4: p.inv = Math.max(p.inv,29); p.volley = p.dash; break
      case 5: danger(s,'turret',p,1,261,18,377,p.id); break
    }
  }
  if (p.volley) {
    if (p.hero === 0 && (p.volley === 11 || p.volley === 1)) {
      const angle = aim(at, nearest(s,p,421,p.face), p.face)
      for (let i=-3;i<=3;i++) bullet(s,p.id,at,angle+i*0.14,464,17,'shot',h.color,55,3,4,0.026)
    }
    if (p.hero === 4 && p.volley % 4 === 1) burst(s,p,p,52,43,h.light)
    p.volley--
  }
  if (startUltimate(s,p,pressed)) {
    if (b.aurora) p.aurora=b.moon?540:360
    effect(s,'ring',p,h.light,'',116)
    effect(s,'text',p,h.light,h.skills[2])
    for (const ally of s.players.filter(living)) {
      if (b.moon) restore(s, ally, 0.3 * ally.max * b.moon)
      if (p.hero === 1) shield(ally,65,110)
      if (p.hero === 2) restore(s, ally, 0.42 * ally.max)
    }
    switch (p.hero) {
      case 0: p.active = 246; break
      case 1: burst(s,p,p,214,222,h.color,140); break
      case 2:
        for (let i=0;i<30;i++) bullet(s,p.id,at,i*Math.PI/15,288,19,'toxin',h.light,80,2,5,0.066)
        break
      case 3: p.active = 140; break
      case 4: p.active = 150; break
      case 5: p.active = 170; break
    }
  }
  if (p.active) {
    if (p.hero === 0 && p.active % 10 === 0) {
      const phase = p.active / 17
      const from = {x:p.x + 26*Math.cos(phase), y:p.y - 15 + 23*Math.sin(phase)}
      bullet(s,p.id,from,aim(from,nearest(s,p,340),p.face),340,16,'orb',h.light,71,1,4,0.15)
    }
    if (p.hero === 3 && p.active % 20 === 0) {
      const target = s.foes.filter(e=>e.hp>0 && distance(e,p)<326).sort((a,b)=>b.hp-a.hp)[0]
      if (target) {
        effect(s,'line',target,h.light,'',target.x,-60)
        burst(s,p,target,64,69,h.color,40)
      }
    }
    if (p.hero === 4) {
      // 传送、敲钟和落水会重新设置保护时间，轮舞期间仍要免受攻击。
      p.inv = Math.max(p.inv,p.active)
      if (p.active % 9 === 0) {
        effect(s,'slash',p,h.light,'',p.active%2?1:-1)
        burst(s,p,p,79,34,h.color)
      }
    }
    if (p.hero === 5 && p.active % 14 === 0) {
      const e = nearest(s, p, 430, p.face)
      if (e) danger(s,'missile', e,20,76,39,1,p.id)
    }
    p.active--
  }
  if (p.aurora) {
    if (p.aurora%45===0) {
      const target=nearest(s,p,420)
      if (target) danger(s,'pillar',target,15,34,59*b.aurora!,1,p.id)
    }
    p.aurora--
  }
  if (b.rudder && p.dash===1) {
    const angle=aim(at,nearest(s,p,360),p.face)
    const n=b.saw?6:3
    for(let i=0;i<n;i++) bullet(s,p.id,at,angle+(i-(n-1)/2)*.24,307,13*b.rudder,'feather','#73fdde',65,0,3,.1)
  }
  if (b.gun && s.t % 35 === 0) {
    const e = nearest(s,p,293)
    const from = {x:p.x-17*p.face,y:p.y-32}
    if (e) for (let i=0;i<b.gun;i++) bullet(s,p.id,from,aim(from,e,1)+i*0.13,315,13,'orb','#69f3ff',60,0,3,0.08)
  }
  if (b.saw && p.dash && p.dash % 6 === 0) burst(s,p,p,39,80*b.saw,'#ffc36a')
  if(s.tide==='sun' && s.t%240===0) burst(s,p,p,185,95,'#ffed9d',50)
  if (b.sun && s.t % 26 === 0) burst(s,p,p,68,22*b.sun,'#ffc668')
  if (b.wing && jumped) {
    for (let i=0;i<8;i++) bullet(s,p.id,at,i*Math.PI/4,260,9*b.wing,'feather','#b2f0ff',60,0,4,0.12)
  }
  if (s.t % 180 === 0 && b.tea) restore(s,p,2*b.tea+(b.seed?6:0))
  if (s.t % 60 === 0 && b.letter) restore(s,p,b.letter,false)
  if (s.t % 480 === 0 && b.pearl) shield(p,pearlCharge(b,b.pearl))
}
