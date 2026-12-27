import { contracts, heroes, regions } from './catalog.ts'
import { aim, bullet, burst, danger, nearest, restore, revive } from './combat.ts'
import { mail } from './mail.ts'
import { spawn } from './foes.ts'
import { combos, gems, relicEffect, relicLimit, relics, rewardCaps, tides, type Relic, type Tide } from './relics.ts'
import { B, cost, cursorMask, distance, effect, living, notice, shield, threshold, type Run } from './state.ts'
import { prize, roll } from './world.ts'

export function collect(s: Run, item: Relic) {
  s.bag[item] = (s.bag[item] ?? 0) + 1
  // 图鉴记录拿过的种类，背包按最近一次拾取的顺序排列。
  const previous=s.loot.indexOf(item)
  if(previous>=0) s.loot.splice(previous,1)
  s.loot.push(item)
  if (item === 'heart') {
    for (const p of s.players) {
      p.max += 22
      if (p.hp) p.hp += 22
    }
  }
  const desc=relicEffect(item,s,s.bag[item])
  notice(s,'获得「'+ relics[item][0] +'」 · '+desc,gems[relics[item][2]],243)
  for (const p of s.players.filter(living)) effect(s,'loot',p,gems[relics[item][2]],relics[item][0])
  for (const [name,a,b,desc] of combos) {
    if (!s.bag[a] || !s.bag[b] || s.stats.combos.includes(name)) continue
    s.stats.combos.push(name)
    notice(s,'组合「'+name+'」 · '+desc,'#ffd273',310)
  }
}

// 只筛选新抽取的奖励。商店、隐秘邮袋和已经展示的选项保留原物品。
export function reward(s: Run, floor: number, avoid: Relic[] = []) {
  for (const item of Object.keys(rewardCaps) as Relic[]) {
    if ((s.bag[item]??0)>=relicLimit(item,s.bag)) avoid=[...avoid,item]
  }
  return prize(s.rng,floor,avoid)
}

export function offer(s: Run, player: number, floor: number, rolls = s.bag.coin ?? 0) {
  const items = [reward(s,floor)]
  for (let i=0;i<2;i++) items.push(reward(s,0,items))
  s.offer = { player, items, floor, rolls, ttl:900, cursor:0 }
}

export function refinePrice(s:Run) {
  if (s.mode!=='endless' || s.depth<6 || s.refinedDepth===s.depth || s.offer?.floor!==1 || s.offer.rolls) return 0
  return 630+66*(s.depth-6)
}

export function choose(s: Run, pressed: number) {
  const o = s.offer
  if (!o) return
  const count=o.items.length
  // 只响应看见选项后发出的指令。开箱前后的跑跳和射击可能在选项出现后才送达。
  const position=(pressed & cursorMask)/B.cursor
  if(position && position<=count) o.cursor=position-1
  if (pressed & B.reroll && o.rolls>0) {
    offer(s,o.player,o.floor,o.rolls-1)
    return
  }
  if (pressed & B.refine) {
    const price=refinePrice(s)
    if (!price || s.gold<price) return
    s.gold-=price
    s.refinedDepth=s.depth
    offer(s,o.player,2,0)
    if (s.players.length>1) notice(s,(o.player+1)+'P 精选重抽 · 全队花费 '+price+' 贝币')
    return
  }
  const index = pressed & B.one ? 0 : pressed & B.two ? 1 : pressed & B.three ? 2 :
    pressed & B.confirm || o.ttl <= 0 ? o.cursor : -1
  if (index >= 0 && index < count) {
    collect(s,o.items[index])
    if(o.tide) {
      s.tide=o.items[index] as Tide
      notice(s,'转入'+tides[s.tide][0]+' · '+tides[s.tide][1],'#ffdd8d',360)
    }
    if (o.letter!==undefined) {
      const id=o.letter*2+index
      if(!s.replies.includes(id)) s.replies.push(id)
      notice(s,mail[o.letter].replies[index][2],'#fff2bd',480)
    }
    s.offer = null
  }
}

export function reap(s: Run) {
  const dead = s.foes.filter(e=>e.hp<=0)
  if (!dead.length) return
  let guardians=s.foes.filter(e=>e.boss).length
  s.foes = s.foes.filter(e=>e.hp>0)
  for (const e of dead) {
    // 没人命中的引信鱼自爆只计入全队。击破连锁仍由离它最近的队员施放。
    const personal = e.credit>=0
    let player = s.players.find(p=>p.id===e.credit)
    if (!player) {
      const allies = s.players.filter(living)
      if (!allies.length) continue
      player = personal ? allies[0] : allies.reduce((a,b)=>distance(a,e)<distance(b,e)?a:b)
    }
    effect(s,'blast',e,e.boss?'#ffe39b':'#ff9f7b','',e.size*1.65)
    s.kills++
    if (personal) {
      player.kills++
      if (s.stage.contract===2 && player.floor<0) s.quest++
    }
    if (s.stage.contract===0 || (s.stage.contract===5 && e.elite)) s.quest++
    if (e.elite) {
      s.stats.elite++
      if(s.bag.moss) for(const ally of s.players) restore(s,ally,ally.max*.18*s.bag.moss)
    }
    if (s.bag.bounty && s.kills%(s.bag.stamp?3:6)===0) {
      s.gold+=8*s.bag.bounty
      effect(s,'coin',player,'#ffda72','悬赏 +'+8*s.bag.bounty)
    }
    if(s.bag.shoal) {
      const target=nearest(s,e,330)
      if(target) for(let i=-1;i<=1;i++) bullet(s,player.id,e,aim(e,target,1)+i*.54,278,24*s.bag.shoal,'feather','#c9ffff',80,0,4,.095)
    }
    if (!e.boss && !s.bestiary.includes(e.kind)) s.bestiary.push(e.kind)
    s.xp += Math.round((e.boss?72:e.elite?24:10)*(1+0.15*(s.bag.note??0)))
    const gold = cost(s,e.boss?45:e.elite?(s.stage.weather===6?24:12):4+Math.floor(roll(s.rng)*3))
    s.drops.push({id:s.uid++,x:e.x,y:e.y-8,age:0,type:'gold',value:Math.round(gold*(s.stage.weather===3?1.5:1)*(e.elite && s.tide==='map'?2:1))})
    if (roll(s.rng)<0.16 || e.elite || e.boss) s.drops.push({id:s.uid++,x:e.x+11,y:e.y-7,age:0,type:'hp',value:e.boss?40:13})
    if (personal && s.bag.soda) restore(s,player,s.bag.soda,false)
    if (s.bag.fuse) {
      const mult = s.bag.prism ? 1.5 : 1
      burst(s,player,e,58*mult,30*s.bag.fuse*mult,'#ffa56a')
    }
    if (s.rule===3 && !e.boss && s.phase!=='clear') {
      burst(s,player,e,59,34,'#ffcf71')
      danger(s,'pulse',e,53,51,15,6)
    }
    if (!e.boss && e.kind===9 && s.phase!=='clear') {
      spawn(s,0,e.x-13,e.y)
      spawn(s,0,e.x+13,e.y)
    }
    if (e.boss) {
      s.bosses++
      if(--guardians>0) {
        notice(s,regions[e.kind].boss+' 已击败 · 还有一名守卫','#a3f5ef')
        continue
      }
      s.foes = []
      s.bullets = []
      s.dangers = []
      if(s.drill) {
        s.phase='won'
        return
      }
      s.phase = 'clear'
      for(const p of s.players) if(p.online && !s.stats.mastery.includes(p.hero)) s.stats.mastery.push(p.hero)
      if (s.black) s.stats.sails++
      const sail=s.stage.sites.some(o=>o.kind==='sail')
      notice(s,regions[e.kind].boss+' 已击败 · '+(sail?'敲钟启程，或到左侧高台选择黑帆航线':'再次敲钟即可启程'),'#86ffdf',350)
      for (const p of s.players) {
        if (!p.hp) revive(s,p,Math.ceil(p.max/2),120)
        restore(s,p,p.max*0.25)
      }
      collect(s,reward(s,2))
      if(s.mode==='endless' && s.stage.region===8) {
        const pool=(Object.keys(tides) as Tide[]).filter(item=>item!==s.tide)
        const items=Array.from({length:3},()=>pool.splice(Math.floor(roll(s.rng)*pool.length),1)[0])
        const captain=living(player)?player:s.players.find(living)!
        s.offer={player:captain.id,tide:true,items,floor:0,rolls:0,ttl:1500,cursor:0}
      }
    }
  }
  while (s.xp >= threshold(s)) {
    s.xp -= threshold(s)
    s.level++
    for (const p of s.players) {
      p.max+=6
      restore(s,p,12+(s.bag.cross??0)*p.max*0.25)
      effect(s,'ring',p,heroes[p.hero].light,'',46)
    }
    notice(s,'全队升至 '+s.level+' 级 · 生命上限 +6 · 基础伤害 +11%','#94ffdb')
  }
}

export function pickups(s: Run, departing=false) {
  const allies = s.players.filter(living)
  if (!allies.length) return
  const reach=19
  for (const a of s.drops) {
    a.age++
    let p = allies.reduce((p,q)=>distance(p,a)<distance(q,a)?p:q)
    const d = distance(a,p)
    if (departing || d<reach) {
      if (a.type==='gold') {
        s.gold+=a.value+(s.bag.stamp??0)
        effect(s,'coin',p,'#ffdb84')
        if(s.bag.compass && s.bag.magnet) p.skill=Math.max(0,p.skill-12)
      } else {
        // 最近的人用不上生命球时，才让给同样伸手可及的伤员。
        const canShield=s.tide==='vial' && p.shield<80 || s.bag.compass && p.shield<60
        if (d<reach && p.hp===p.max && !canShield) {
          let best=reach
          for (const q of allies) {
            if (q.hp===q.max) continue
            const gap=distance(a,q)
            if (gap<best) { best=gap; p=q }
          }
        }
        restore(s,p,a.value)
        if(s.bag.compass) shield(p,5*s.bag.compass)
      }
      a.age=999
    } else if (a.age>9 && (d<108+80*(s.bag.magnet??0) || a.age>190 || s.phase==='clear')) {
      a.x+=(p.x-a.x)*0.19
      a.y+=(p.y-a.y)*0.19
    }
  }
  s.drops = s.drops.filter(a=>a.age<999)
  const [name,,goal] = contracts[s.stage.contract]
  if (s.quest>=goal && s.charge===0) {
    s.charge=1
    s.gold+=cost(s,30)
    notice(s,'委托完成 · '+name+' · 获得 '+cost(s,30)+' 枚贝币','#99ffeb',247)
    collect(s,reward(s,1))
  }
}
