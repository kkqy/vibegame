import { dispatchId, dispatches, heroes, regions, weather } from './catalog.ts'
import { advanceBullets, advanceDangers, clearRescueNotices, danger, pingMessage, restore, revive } from './combat.ts'
import { advanceFoes, spawn, spawnNear } from './foes.ts'
import { mail } from './mail.ts'
import { move } from './motion.ts'
import { relicLimit, relics, tides } from './relics.ts'
import { choose, collect, offer, pickups, reap, reward } from './rewards.ts'
import { B, cost, cursorMask, dangerLevel, distance, effect, living, near, notice, passingParcel, rescueWindow, shield, type Player, type Run, type Seat, type Voyage } from './state.ts'
import { advanceJobs, beginJob, jobs, stationGoal } from './stations.ts'
import { weapons } from './weapons.ts'
import { expressRoutes, hashSeed, makeStage, roll, siteNames, sounds, wiring, type Site } from './world.ts'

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
  delete s.pausedTrial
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
  if(s.rule && !s.t) notice(s,'特派 · '+dispatches[s.rule].join('　'),'#81ffe3',445)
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
  // 先救身边的人。倒在同一处时接着救，避免队友归队把已有进度清掉。
  let target:Player|undefined
  let best=Infinity
  for(const q of s.players) {
    if(q.hp || !q.online || !near(p,q,45,39)) continue
    const d=distance(p,q)
    if(!target || d<best || (d===best && q.revive>target.revive)) {
      target=q
      best=d
    }
  }
  return target
}

export function siteCost(s: Run, o: Site) {
  const factor=s.tide==='map'?.5:1
  if (o.kind==='chest') return Math.ceil(cost(s,[0,18,31][o.value])*factor*(1-Math.min(0.72,(s.bag.key??0)*0.12)))
  if (o.kind==='shop') return Math.ceil(cost(s,[16,26,40,65][relics[o.item!][2]])*factor)
  return 0
}

function shopFull(s:Run,site:Site) {
  return site.kind==='shop' && (s.bag[site.item!]??0)>=relicLimit(site.item!,s.bag)
}

function needsWell(s:Run) {
  return s.players.some(p=>p.hp>0 && (p.hp<p.max || s.tide==='vial' && p.shield<80))
}

export function shrineCost(p:Player) {
  return Math.floor(p.max*.25)
}

export function siteHint(s: Run, p: Player, site: Site): [action:string, text:string] {
  const { kind, value } = site
  switch (kind) {
    case 'express': {
      if(s.express) return ['', '萤火专递进行中']
      const route=expressRoutes[value]
      return ['接单', '专递 · '+route.title+' · '+route.seconds+' 秒穿过 '+route.path.length+' 环']
    }
    case 'tram': return ['滑行', (value>0?'向东':'向西')+'滑行 · 空中邮包 '+s.airmail.length+'/3']
    case 'diary': return ['拆信', '来信 · '+mail[s.stage.region].title]
    case 'sail': return ['启航', '黑帆 · 前往'+regions[value].name+' · 精英更多，首箱保底史诗']
    case 'chest': return ['开箱', s.black && !value ? '黑帆补给 · 保底史诗' : (value===0 ? '免费补给' : value===1?'补给箱':'精制宝箱')+' · '+(value ? siteCost(s,site)+' 贝币':'三选一')]
    case 'shop': return shopFull(s,site)?['',relics[site.item!][0]+'已达上限']:['购买', relics[site.item!][0]+' · '+siteCost(s,site)+' 贝币']
    case 'shrine': return p.hp<=p.max*.25 ? ['', '生命高于 25% 才能献祭'] : ['献祭', '随机遗物 · 至少稀有']
    case 'bell': return s.solved ? ['', '暗潮之门已打开'] : ['敲钟', '敲响「'+sounds[value]+'」']
    case 'lamp': return ['拨灯', (value+1)+' 号灯 · '+[0,1,2,3].map(i=>s.lights & 1<<i?'●':'○').join('')]
    case 'station': return s.station.active<0 ? ['接通', '邮站 · '+jobs[value]] : ['', '先完成「'+jobs[s.stage.sites[s.station.active].value]+'」']
    case 'gate':
      if(s.phase==='clear') return s.depth===5 && s.mode==='story' ? ['投递', '投递最后一封信'] : ['启航', '前往'+regions[value].name]
      if(s.station.active>=0) return ['', '先完成邮站任务']
      if(s.station.lit<stationGoal(s)) return ['', '还需点亮 '+(stationGoal(s)-s.station.lit)+' 座邮站']
      return ['敲钟', (s.trial>0 || s.express?'':'敲响渡口大钟 · ')+'迎战'+(s.stage.partner>=0?'双守卫':'守卫')]
    case 'secret':
      if(!s.solved) return ['查看', '有三个音符的凹槽']
      return s.phase==='clear' ? ['启航', '驶向「'+regions[s.stage.hidden].name+'」'] : ['', '先击败渡口守卫']
    case 'relay': return s.relay ? ['传送', '传送至'+(site.x<200?'渡口':'起点')] : ['', '到达东边的渡口后接通']
    case 'lens':
      if(!value) return ['阅读', '倒影碑文']
      return s.solved ? ['', '星盘已对齐'] : ['旋转', '第 '+value+' 座星盘 · '+sounds[s.lens[value-1]]]
    case 'trial': return s.pausedTrial?['继续','还需击败 '+s.pausedTrial+' 名精英 · 史诗或传说遗物']:['挑战', '击败两名精英 · 史诗或传说遗物']
    case 'well':
      if(!needsWell(s)) return ['', '疗养泉 · 暂时无需恢复']
      return ['疗养', s.tide==='vial' ? '疗养泉 · 多余治疗转为护盾' : '疗养泉 · 全队恢复 45%']
    case 'altar': return s.solved ? ['取信', '取出海底回信'] : ['查看', '回信匣 · 三座星盘未对齐']
    case 'note': return ['阅读', siteNames[kind]]
    case 'cache': return ['拾取', siteNames[kind]]
    case 'spring': return ['', siteNames[kind]]
  }
}

function go(s: Run, detour = 0, black=false) {
  // 战后掉落都会自动飞向队员。启航前按当前位置收完，免得换区时丢在上一张地图。
  pickups(s,true)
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

export function melody(s: Run, separator=' → ') {
  return s.stage.puzzle.map(i=>sounds[i]).join(separator)
}

export function mirrorClue(s: Run) {
  return '把「'+s.stage.puzzle.slice(0,3).map(i=>sounds[i]).join('、')+'」的顺序倒过来'
}

function beginFight(s:Run,site:Site) {
  const map=s.stage
  s.phase='boss'
  delete s.express
  s.foes=[]
  s.bullets=[]
  s.dangers=[]
  // 敲钟会清场。战后可在原处接着挑战，已经结算的精英不再生成。
  if(s.trial>0) {
    s.pausedTrial=s.trial
    s.found=s.found.filter(i=>map.sites[i].kind!=='trial')
  }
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
    // 从第二场双守卫战起，副守卫抢先蓄力，仍保留完整的招式预警。
    ally.cd=s.depth>=15?48:160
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
  if(s.offer && ['chest','diary','gate','secret','sail'].includes(kind)) return
  if(shopFull(s,site)) {
    notice(s,relics[site.item!][0]+'已达上限')
    return
  }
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
      collect(s,reward(s,2))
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
        notice(s,siteHint(s,p,site)[1])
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
      if (!value) {
        s.readNote=true
        notice(s,'海面是一面镜子。'+mirrorClue(s)+'。','#baffed',550)
        return
      }
      if (s.solved) return
      const target = map.puzzle.slice(0,3).reverse()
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
      if (!s.diary.includes(map.region)) s.diary.push(map.region)
      s.offer={player:p.id,letter:map.region,items:mail[map.region].replies.map(r=>r[1]),floor:0,rolls:0,ttl:1800,cursor:0}
      break
    case 'well':
      if(!needsWell(s)) {
        notice(s,'暂时无需恢复，泉水留着稍后用')
        return
      }
      for (const ally of s.players) restore(s,ally,ally.max*0.45)
      break
    case 'trial':
      s.trial=s.pausedTrial??2
      delete s.pausedTrial
      for (let i=0;i<s.trial;i++) spawnNear(s,p,true)
      break
    case 'cache':
      s.secrets++
      collect(s,site.item!)
      break
    case 'shop': collect(s,site.item!); break
    case 'shrine':
      if (p.hp<=p.max*0.25) { notice(s,'生命不足，无法献祭'); return }
      p.hp-=shrineCost(p)
      collect(s,reward(s,1))
      break
    case 'chest':
      offer(s,p.id,s.black && !value?2:Math.max(0,value-1))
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
      // 追击邮袋太久时给队伍时间清场。照常计时，恢复后不补刷。
      const chaseBreak=s.station.target>=0 && s.foes.some(e=>e.id===s.station.target && e.age>=30*60 && e.age<45*60)
      if (!chaseBreak && s.foes.length < 15+allies.length*5) {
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

function reviveOrLose(s: Run) {
  if (!s.bag.star) {
    s.phase='lost'
    return
  }
  s.waiting=0
  if (!--s.bag.star) delete s.bag.star
  for (const p of s.players) if (!p.hp) revive(s,p,Math.ceil(p.max*0.6),145)
  notice(s,'归航星发出光芒 · 全队复苏','#ffe294')
}

export function step(s: Run, controls: number[], edges: number[] = []) {
  if (s.phase==='won' || s.phase==='lost' || !s.players.some(p=>p.online)) return
  if (!s.players.some(living) && s.players.some(p=>p.hp>0)) {
    if (++s.waiting>=rescueWindow) reviveOrLose(s)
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
  // 所有人都按本帧开始时的倒地状态操作。读完按键再站起，避免把施救误当成开箱或敲钟。
  const healing = new Map<Player,Player>()
  for (const p of s.players) {
    const input = controls[p.id]??0
    let pressed = (input & ~p.input) | (edges[p.id]??0)
    // 施救键到达前同伴可能已经站起来。保留按住施救，不把这次按下用在设施上。
    if(input & B.rescueOnly) pressed &= ~B.use
    p.input = input & ~(cursorMask|B.rescueOnly)
    if(p.ping && !--p.ping) delete p.mark
    if(p.online && (pressed & B.ping) && p.ping<=pingReadyAt) {
      const spot=p.hp && !p.ride && s.phase!=='boss'?focusSite(s,p):undefined
      const {x,y}=spot??p
      const title=!p.hp?'请求救援':spot?siteNames[spot.kind]:s.phase==='boss'?'集中攻击':'在此集合'
      if(p.hp) p.mark={x,y,title}
      p.ping=300
      const color=p.hp?heroes[p.hero].light:'#ff9790'
      notice(s,pingMessage(p,title),color,210)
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
    if (p.anim) p.anim-=Math.sign(p.anim)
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
            collect(s,reward(s,2))
            notice(s,'空中邮路完工 · 三封信都赶上了末班车','#ffda83')
          }
        }
      }
    } else if (down && input & B.use) {
      if (down.revive<reviveGoal) {
        if (!down.revive) clearRescueNotices(s,down)
        healing.set(down,p)
        down.revive+=1+0.25*(s.bag.wrap??0)
      }
    } else if (pressed & B.use && s.phase!=='boss') {
      const site = focusSite(s,p)
      if (site) {
        interact(s,p,site)
        if (!s.time || (s.phase as string)==='won') return
        // 只停下正在选择的人。开箱或拆信的当帧也要挡住随后结算的攻击。
        if (s.offer?.player===p.id) {
          p.inv=Math.max(1,p.inv)
          continue
        }
      }
    }
    const jumped=move(s,p,input,pressed)
    weapons(s,p,input,pressed,jumped)
  }
  for (const down of s.players) {
    const helper=healing.get(down)
    if (!helper) down.revive=0
    else if (down.revive>=reviveGoal) {
      revive(s,down,Math.ceil(down.max*0.46),126)
      helper.rescues++
      if (s.bag.wrap && s.bag.cross) for(const ally of s.players) shield(ally,15)
      effect(s,'revive',down,'#9dffce','重新出发')
    }
  }
  const allies=s.players.filter(living)
  const vault=s.stage.vault
  if(vault && !s.vaultSeen && allies.some(p=>near(p,vault,85,28))) {
    s.vaultSeen=true
    notice(s,'发现藏星舱 · 拨动一盏灯会改变相邻灯。让四盏灯同时亮起。','#acf8f3',490)
  }
  advanceJobs(s,allies)
  waves(s,allies)
  // 精英掉海或跑远消失后，在挑战点附近的队员身边补齐。尚未结算的击败也计入现有数量。
  if (s.trial>0 && allies.length) {
    let missing=s.trial
    for (const e of s.foes) if (e.elite) missing--
    if (missing>0) {
      const site=s.stage.sites.find(o=>o.kind==='trial')!
      const player=allies.reduce((a,b)=>distance(a,site)<distance(b,site)?a:b)
      for (let i=0;i<missing;i++) spawnNear(s,player,true)
    }
  }
  advanceBullets(s)
  advanceFoes(s)
  advanceDangers(s)
  const elite=s.stats.elite
  reap(s)
  if (s.trial>0) {
    s.trial-=s.stats.elite-elite
    if (s.trial<=0) {
      const item=reward(s,2)
      collect(s,item)
      notice(s,'黑潮挑战成功 · '+relics[item][0],'#ffe59d')
    }
  }
  pickups(s)
  if (!s.players.some(p=>p.hp>0)) reviveOrLose(s)
}
