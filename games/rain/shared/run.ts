import { dispatchId, dispatches, heroes, regions, weather } from './catalog.ts'
import { advanceBullets, advanceDangers, danger, restore } from './combat.ts'
import { advanceFoes, spawn, spawnNear } from './foes.ts'
import { mail } from './mail.ts'
import { move } from './motion.ts'
import { relics, tides } from './relics.ts'
import { choose, collect, offer, pickups, reap } from './rewards.ts'
import { B, cost, dangerLevel, effect, living, near, notice, passingParcel, rescueWindow, shield, type Player, type Run, type Seat, type Voyage } from './state.ts'
import { advanceJobs, beginJob, jobs, stationGoal } from './stations.ts'
import { weapons } from './weapons.ts'
import { expressRoutes, hashSeed, makeStage, prize, roll, siteNames, sounds, wiring, type Site } from './world.ts'

export function newPlayer(seat: Seat): Player {
  const max = heroes[seat.hero].hp
  return {
    ...seat, hp:max, max, x:80,y:372, vx:0,vy:0,face:1, ride:0,input:0,online:true,
    jumps:1,jumpBuffer:0,floor:0,coyote:0,through:-1,inv:60,dash:0,cd:0,skill:0,ult:0,aurora:0,
    volley:0,shot:0,hits:0,haste:0,shield:0,active:0,slow:0,revive:0,shots:0,boost:0,
    spawn:{x:80,y:372},ping:0,dead:0,damage:0,kills:0,rescues:0,anim:0
  }
}

export function newRun(config: Voyage, seats: Seat[]): Run {
  const run: Run = {
    ...config,t:0,time:0,rule:dispatchId(config.seed),rng:{seed:hashSeed(config.seed)},uid:1,depth:1,detour:0,black:false,
    stage:makeStage(config.seed,config.mode,1),players:seats.map(newPlayer),
    foes:[],bullets:[],dangers:[],drops:[],fx:[],bag:{},gold:20,xp:0,level:1,growth:0,kills:0,
    airmail:[],charts:0,lights:0,vaultSeen:false,progress:0,quest:0,solved:false,lens:[0,0,0],found:[],letters:0,phase:'roam',offer:null,
    nextSpawn:200,notices:[],trial:0,visited:[],diary:[],replies:[],bestiary:[],loot:[],secrets:0,
    station:{active:-1,lit:0,signal:0,marks:[],target:-1},relay:false,readNote:false,waiting:0,alerted:[],
    bosses:0,charge:0,stats:{mastery:[],chests:0,sails:0,elite:0,combos:[]}
  }
  enter(run)
  return run
}

function enter(s: Run) {
  const map = s.stage
  s.time = s.quest = s.progress = s.charge = s.trial = 0
  s.solved = false
  s.airmail=[]
  delete s.express
  s.vaultSeen=false
  s.lights=map.vault?.lights??0
  s.found = []
  s.station = {active:-1,lit:0,signal:0,marks:[],target:-1}
  s.relay = s.readNote = false
  s.alerted = []
  s.lens = [0,0,0]
  s.foes = []
  s.drops = []
  s.dangers = []
  s.bullets = []
  s.fx = []
  s.notices = []
  s.phase = 'roam'
  s.nextSpawn = 213
  s.offer = null
  if (s.t) {
    s.growth += (s.bag.seed??0)*15
    s.gold += (s.bag.map??0)*35
  }
  if (!s.visited.includes(map.region)) s.visited.push(map.region)
  for (const [i,p] of s.players.entries()) {
    p.x = 54+i*33
    p.y = map.entrance
    p.spawn = {x:p.x,y:p.y}
    p.max = heroes[p.hero].hp + 6*(s.level-1) + 22*(s.bag.heart??0) + s.growth
    if (!p.hp) p.hp = p.max*0.5
    p.hp = Math.min(p.max, p.hp + Math.ceil(p.max*0.25))
    p.vx=p.vy=p.dash=p.ride=p.slow=p.aurora=p.active=p.revive=p.volley=p.floor=p.jumpBuffer=p.boost=0
    delete p.mark
    p.ping=0
    p.inv=115
    p.through=-1
    p.skill=p.cd=0
  }
  if(s.rule && !s.t) notice(s,'今日特派 · '+dispatches[s.rule].join('　'),'#81ffe3',445)
  if(s.tide) notice(s,tides[s.tide].join(' · '),'#ffe09b',330)
  if(map.partner>=0) notice(s,'双守卫 · '+regions[map.partner].boss+'正赶往灯塔','#ffc0aa',460)
  if(s.black) notice(s,'黑帆航线 · 起点补给箱内有史诗或传说遗物','#edbbff',400)
  notice(s, weather[map.weather][0]+' · '+weather[map.weather][1],'#b7f4ff',230)
}

export function focusSite(s: Run, p: Player) {
  return s.stage.sites.find((o,i)=>o.kind!=='spring' && !(o.kind==='sail' && s.phase!=='clear') && !(o.kind==='station' && s.phase==='clear')
    && !s.found.includes(i) && near(p,o,o.kind==='lamp'?22:34,29))
}

export const reviveGoal=74
export const pingReadyAt=210

export function rescueTarget(s:Run,p:Player) {
  return s.players.find(q=>!q.hp && q.online && near(p,q,45,39))
}

export function siteCost(s: Run, o: Site) {
  const factor=s.tide==='map'?.5:1
  if (o.kind==='chest') return Math.ceil(cost(s,[0,18,31][o.value])*factor*(1-Math.min(0.72,(s.bag.key??0)*0.12)))
  if (o.kind==='shop') return Math.ceil(cost(s,[16,26,40,65][relics[o.item!][2]])*factor)
  return 0
}

export function siteHint(s: Run, site: Site) {
  const { kind, value } = site
  switch (kind) {
    case 'express': {
      const route=expressRoutes[value]
      return s.express?'萤火专递进行中':'专递 · '+route.title+' · '+route.seconds+' 秒穿过 '+route.path.length+' 环'
    }
    case 'tram': return (value>0?'向东':'向西')+'滑行 · 空中邮包 '+s.airmail.length+'/3'
    case 'diary': return '拆信 · '+mail[s.stage.region].title
    case 'sail': return '前往'+regions[value].name+' · 精英更多，首箱保底史诗'
    case 'chest': return s.black && !value ? '黑帆补给 · 保底史诗' : (value===0 ? '免费补给' : value===1?'补给箱':'精制宝箱')+' · '+(value ? siteCost(s,site)+' 贝币':'三选一')
    case 'shop': return relics[site.item!][0]+' · '+siteCost(s,site)+' 贝币'
    case 'shrine': return '献出 25% 生命换取遗物'
    case 'bell': return '敲响「'+sounds[value]+'」'
    case 'lamp': return '拨动第 '+(value+1)+' 盏灯'
    case 'station': return s.station.active<0 ? '接通邮站 · '+jobs[value] : '进行中 · '+jobs[s.stage.sites[s.station.active].value]
    case 'gate':
      if(s.station.active>=0) return '先完成邮站任务'
      if(s.station.lit<stationGoal(s)) return '还需点亮 '+(stationGoal(s)-s.station.lit)+' 座邮站'
      if(s.stage.partner>=0 && s.phase==='roam') return '敲响渡口大钟 · 迎战双守卫'
      return s.phase==='clear' ? (s.depth===5 && s.mode==='story' ? '投递最后一封信':'前往'+regions[value].name) : '敲响渡口大钟 · 迎战守卫'
    case 'secret': return s.solved ? '驶向「'+regions[s.stage.hidden].name+'」' : '有三个音符的凹槽'
    case 'relay': return s.relay?'传送至'+(site.x<200?'渡口':'起点'):'到达渡口后接通'
    case 'lens': return value ? '旋转星盘 · '+sounds[s.lens[value-1]] : '阅读倒影碑文'
    case 'trial': return '召来精英 · 获胜得到宝物'
    case 'well': return '疗养泉 · 全队恢复 45%'
    case 'altar': return s.solved ? '取出海底回信' : '回信匣 · 三座星盘未对齐'
    default: return siteNames[kind]
  }
}

function go(s: Run, detour = 0, black=false) {
  if (!detour && s.mode==='story' && s.depth===5) {
    s.phase='won'
    return
  }
  if (!detour) s.depth++
  s.detour=detour
  s.black=black
  s.stage=makeStage(s.seed,s.mode,s.depth,detour,black)
  enter(s)
}

export function melody(s: Run) {
  return s.stage.puzzle.map(i=>sounds[i]).join(' → ')
}

function beginFight(s:Run,site:Site) {
  const map=s.stage
  s.phase='boss'
  delete s.express
  s.foes=[]
  s.bullets=[]
  s.dangers=[]
  s.trial=0
  for (const [i,ally] of s.players.entries()) {
    ally.x=site.x-103+i*26
    ally.y=site.y
    ally.ride=ally.vx=ally.vy=ally.dash=0
    ally.spawn={x:ally.x,y:ally.y}
    delete ally.mark
    ally.ping=0
    ally.inv=78
  }
  const boss=spawn(s,map.region,site.x+126,site.y-65,true)
  if(map.partner>=0) {
    const ally=spawn(s,map.partner,site.x-191,site.y-138,true)
    ally.cd=160
    for(const enemy of [boss,ally]) enemy.hp=enemy.max=Math.ceil(enemy.max*.68)
    notice(s,'双守卫 · '+regions[map.region].boss+'与'+regions[map.partner].boss,'#ff9384',148)
  } else notice(s,'守卫现身 · '+regions[map.region].boss,'#ff9384',148)
}

// 演练共用渡口战斗，固定晴空、初始装备和第一段潮位，便于反复熟悉同一套招式。
export function newDrill(region:number,difficulty:number,player:Seat) {
  const s=newRun({mode:'story',seed:'演练·'+regions[region].name,difficulty},[player])
  s.drill=true
  s.stage.region=region
  s.stage.weather=0
  s.notices=[]
  s.charge=1
  beginFight(s,s.stage.sites.find(o=>o.kind==='gate')!)
  return s
}

function interact(s: Run, p: Player, site: Site) {
  const map = s.stage
  const {kind,value} = site
  const price = siteCost(s,site)
  if (s.gold < price) {
    notice(s,'还差 '+(price-s.gold)+' 枚贝币','#ffab8b')
    return
  }
  switch (kind) {
    case 'express': {
      if(s.express) return
      const route=expressRoutes[value]
      s.express={next:0,until:s.t+route.seconds*60}
      notice(s,'萤火专递 · 依次穿过金环，冲刺立即可用。队友可接力。','#fff191',280)
      effect(s,'ring',site,'#fff191','',36)
      return
    }
    case 'tram':
      p.ride=p.face=value
      p.x=site.x
      p.y=site.y
      p.vy=p.dash=p.coyote=p.jumpBuffer=0
      p.floor=p.through=-1
      p.jumps=1+(s.bag.feather??0)+Number(s.rule===2)+Number(s.tide==='ribbon')
      notice(s,'经过金色邮包时按交互收取 · 跳跃可中途离开','#aafff4',176)
      return
    case 'lamp': {
      s.vaultSeen=true
      s.lights^=wiring[value]
      effect(s,'ring',site,s.lights & 1<<value?'#8bffdf':'#e38779','',22)
      if (s.lights!==15) {
        notice(s,'四灯全亮即可取图 · 每盏灯会带动左右相邻的灯')
        return
      }
      for (const [i,o] of map.sites.entries()) if (o.kind==='lamp') s.found.push(i)
      s.charts++
      s.secrets++
      collect(s,prize(s.rng,2))
      const text=['第一张星图 · 海底还有一条邮路。','第二张星图 · 把航线画在海底回信上。','三张星图已集齐 · 带上海底回信，去找灯塔。']
      notice(s,text[s.charts-1]??'灯阵复明 · 收到了灯塔的谢礼','#93ffe2',475)
      return
    }
    case 'sail': go(s,0,true);return
    case 'station': beginJob(s,site); return
    case 'gate': {
      if (s.phase==='clear') { go(s); return }
      if (s.phase!=='roam') return
      if (s.station.active>=0 || s.station.lit<stationGoal(s)) {
        notice(s,siteHint(s,site))
        return
      }
      beginFight(s,site)
      return
    }
    case 'relay': {
      if (!s.relay) {notice(s,'引路灯未亮 · 先到达东边的渡口');return}
      const dest = map.sites.find(o=>o.kind==='relay' && o!==site)!
      p.x=dest.x
      p.y=dest.y
      p.vx=p.vy=0
      p.inv=65
      effect(s,'ring',p,'#78ecd8','',63)
      return
    }
    case 'secret':
      if (!s.solved) notice(s,'出发地的谱子藏着暗门的旋律。')
      else if (s.phase!=='clear') notice(s,'门在共鸣。先击败守卫。')
      else go(s,map.hidden)
      return
    case 'note':
      s.readNote=true
      notice(s,'潮音谱 · '+melody(s)+'　依次敲响沿途音钟','#ede1ae',600)
      return
    case 'bell':
      if (s.solved) { notice(s,'暗潮之门已打开'); return }
      effect(s,'ring',site,'#80ffe5',sounds[value],39)
      if (value===map.puzzle[s.progress]) {
        s.progress++
        s.solved=s.progress===map.puzzle.length
        if (s.solved) {
          notice(s,'潮音和鸣 · 渡口以东出现了一扇门','#a3ffdf',379)
          s.secrets++
        } else notice(s,'音钟共鸣 · '+s.progress+' / '+map.puzzle.length)
      } else {
        s.progress=0
        notice(s,'走音了 · 从头演奏「'+melody(s)+'」','#ffca96')
      }
      return
    case 'lens': {
      const target = map.puzzle.slice(0,3).reverse()
      if (!value) {
        notice(s,'海面是一面镜子。把「'+map.puzzle.slice(0,3).map(i=>sounds[i]).join('、')+'」的顺序倒过来。','#baffed',550)
        return
      }
      s.lens[value-1]=(s.lens[value-1]+1)%3
      s.solved=target.every((v,i)=>s.lens[i]===v)
      effect(s,'ring',site,'#a1fcee',sounds[s.lens[value-1]],33)
      notice(s,s.solved?'回信匣已打开':'星盘 · '+s.lens.map(i=>sounds[i]).join('   '))
      return
    }
    case 'altar':
      if (!s.solved) { notice(s,'起点的碑上倒映着三个字。'); return }
      s.letters++
      s.secrets++
      collect(s,'letter')
      notice(s,regions[map.region].log,'#b0ffff',580)
      break
    case 'diary':
      if (s.offer) { notice(s,'等待同伴选好回信或遗物');return }
      if (!s.diary.includes(map.region)) s.diary.push(map.region)
      s.offer={player:p.id,letter:map.region,items:mail[map.region].replies.map(r=>r[1]),floor:0,rolls:0,ttl:1800,cursor:0}
      break
    case 'well':
      for (const ally of s.players) restore(s,ally,ally.max*0.45)
      break
    case 'trial':
      s.trial=2
      for (let i=0;i<2;i++) spawnNear(s,p,true)
      notice(s,'黑潮挑战 · 击败两名精英')
      break
    case 'cache':
      s.secrets++
      collect(s,site.item!)
      break
    case 'shop': collect(s,site.item!); break
    case 'shrine':
      if (p.hp<=p.max*0.25) { notice(s,'生命不足，无法献祭'); return }
      p.hp-=Math.floor(p.max*0.25)
      collect(s,prize(s.rng,1))
      break
    case 'chest':
      if (s.offer) { notice(s,'等待同伴选好回信或遗物'); return }
      offer(s,p,s.black && !value?2:Math.max(0,value-1))
      if (map.contract===1) s.quest++
      s.stats.chests++
      if (s.bag.stamp && s.bag.key) s.gold+=5
      if (s.bag.wrap) for(const q of s.players) {
        restore(s,q,10*s.bag.wrap)
        if (s.bag.cross) shield(q,15)
      }
      break
  }
  s.gold-=price
  s.found.push(map.sites.indexOf(site))
}

function waves(s: Run, allies: Player[]) {
  if (!allies.length || s.phase==='clear') return
  const map = s.stage
  if (s.phase==='roam') {
    const level = dangerLevel(s)
    if (s.time>=s.nextSpawn) {
      s.nextSpawn=s.time+Math.max(65, Math.round(215 - 19*level - s.difficulty*16))
      if (s.foes.length < 15+allies.length*5) {
        const n = Math.min(5, 1 + Math.floor(level/2) + Math.floor(roll(s.rng)*allies.length))
        if(s.rule===2) {
          const p=allies[Math.floor(roll(s.rng)*allies.length)]
          spawn(s,1,p.x+133,p.y-95)
        }
        for (let i=0;i<n;i++) spawnNear(s,allies[Math.floor(roll(s.rng)*allies.length)])
      }
    }
    for (const point of map.hazard) {
      if ((s.time+point.x)%185===0 && allies.some(p=>near(p,point,177,167))) {
        danger(s,'pillar',point,59,18,14,14)
      }
    }
  }
  if (s.time%297===0) {
    for (const p of allies) {
      if (map.weather===1) danger(s,'fire',p,58,36,18,132)
      if (map.weather===4) danger(s,'pillar',p,54,23,17,12)
      if (map.weather===5) restore(s,p,8)
    }
  }
}

export function step(s: Run, controls: number[], edges: number[] = []) {
  if (s.phase==='won' || s.phase==='lost' || !s.players.some(p=>p.online)) return
  if (!s.players.some(living) && s.players.some(p=>p.hp>0) && !s.bag.star) {
    if (++s.waiting>=rescueWindow) s.phase='lost'
    return
  }
  s.waiting=0
  s.t++
  s.time++
  s.notices=s.notices.filter(n=>n.until>s.t)
  s.fx=s.fx.filter(f=>--f.ttl>0).slice(-105)
  if (s.offer) {
    s.offer.ttl--
    if (!s.players.some(p=>p.id===s.offer?.player && p.hp)) s.offer.ttl=0
    if (s.offer.ttl<=0) choose(s,0)
  }
  const healing = new Set<number>()
  for (const p of s.players) {
    const input = controls[p.id]??0
    const pressed = (input & ~p.input) | (edges[p.id]??0)
    p.input = input
    if(p.ping && !--p.ping) delete p.mark
    if(p.online && (pressed & B.ping) && p.ping<=pingReadyAt) {
      const spot=p.hp && !p.ride && s.phase!=='boss'?focusSite(s,p):undefined
      const {x,y}=spot??p
      const title=!p.hp?'请求救援':spot?siteNames[spot.kind]:s.phase==='boss'?'集中攻击':'在此集合'
      if(p.hp) p.mark={x,y,title}
      p.ping=300
      const color=p.hp?heroes[p.hero].light:'#ff9790'
      notice(s,(p.id+1)+'P '+p.name+' · '+title,color,210)
      effect(s,'ping',{x,y},color,'')
    }
    if (!living(p)) continue
    if (p.inv) p.inv--
    if (p.skill) p.skill--
    if (p.ult) p.ult--
    if (p.cd) p.cd--
    if (p.shot) p.shot--
    if (p.slow) p.slow--
    if (p.haste) p.haste--
    if (p.anim) p.anim--
    if (s.offer?.player===p.id) {
      p.inv=Math.max(2,p.inv)
      choose(s,pressed)
      continue
    }
    const down = rescueTarget(s,p)
    if (p.ride) {
      if (pressed & B.use) {
        const slot=passingParcel(s,p)
        if (slot>=0) {
          s.airmail.push(slot)
          s.gold+=cost(s,8)
          effect(s,'coin',p,'#ffce6f','空中邮包 '+s.airmail.length+' / 3')
          if (s.airmail.length===3) {
            collect(s,prize(s.rng,2))
            notice(s,'空中邮路完工 · 三封信都赶上了末班车','#ffda83')
          }
        }
      }
    } else if (down && input & B.use) {
      healing.add(down.id)
      down.revive+=1+0.25*(s.bag.wrap??0)
      if (down.revive>=reviveGoal) {
        down.hp=Math.ceil(down.max*0.46)
        down.inv=126
        down.revive=0
        p.rescues++
        if (s.bag.wrap && s.bag.cross) for(const ally of s.players) shield(ally,15)
        effect(s,'revive',down,'#9dffce','重新出发')
      }
    } else if (pressed & B.use && s.phase!=='boss') {
      const site = focusSite(s,p)
      if (site) {
        if (s.offer && (site.kind==='gate' || site.kind==='secret'||site.kind==='sail')) {
          notice(s,'等待同伴选好回信或遗物')
        } else {
          interact(s,p,site)
          if (!s.time || (s.phase as string)==='won') return
          if (s.offer) continue
        }
      }
    }
    const jumped=move(s,p,input,pressed)
    weapons(s,p,input,pressed,jumped)
  }
  for (const p of s.players) if (!healing.has(p.id)) p.revive=0
  const allies=s.players.filter(living)
  const vault=s.stage.vault
  if(vault && !s.vaultSeen && allies.some(p=>near(p,vault,85,28))) {
    s.vaultSeen=true
    notice(s,'发现藏星舱 · 拨动一盏灯会改变相邻灯。让四盏灯同时亮起。','#acf8f3',490)
  }
  advanceJobs(s,allies)
  waves(s,allies)
  advanceBullets(s)
  advanceFoes(s)
  advanceDangers(s)
  const elite=s.stats.elite
  reap(s)
  if (s.trial>0) {
    s.trial-=s.stats.elite-elite
    if (s.trial<=0) {
      collect(s,prize(s.rng,2))
      notice(s,'黑潮挑战成功','#ffe59d')
    }
  }
  pickups(s)
  if (!s.players.some(living)) {
    if (s.bag.star) {
      if (!--s.bag.star) delete s.bag.star
      for (const p of s.players) {
        p.hp=Math.ceil(p.max*0.6)
        p.inv=145
      }
      notice(s,'归航星发出光芒 · 全队复苏','#ffe294')
    } else if (!s.players.some(p=>p.hp>0)) {
      s.phase='lost'
    }
  }
}
