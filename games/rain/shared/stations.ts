import { regions } from './catalog.ts'
import { restore } from './combat.ts'
import { flying, spawn, spawnNear } from './foes.ts'
import { collect, reward } from './rewards.ts'
import { cost, distance, effect, living, near, notice, type Enemy, type Player, type Run } from './state.ts'
import { expressRoutes, roll, type Point, type Site } from './world.ts'

export const jobs=['守护信号','追回邮袋','收集邮戳']
export const stationGoal=(s:Run)=>s.detour?0:s.depth===1?1:2

export function signalKeeper(players:Player[],site:Site) {
  return players.find(p=>living(p) && near(p,site,111,100))
}

export function letterBox(s:Run) {
  return s.stage.sites.find((o,i)=>o.kind==='altar' && !s.found.includes(i))
}

export function objective(s:Run) {
  if(s.phase==='boss') return '击败'+s.foes.filter(e=>e.boss && e.hp>0).map(e=>regions[e.kind].boss).join('、')
  const station=s.station
  const site=s.stage.sites[station.active]
  if (s.detour) {
    const box=letterBox(s)
    if (s.solved && box) return '取出海底回信'
    if (s.phase!=='clear') return box?'寻找星盘或敲响大钟':'敲响渡口大钟'
  }
  if (s.phase==='clear') {
    if(s.solved && !s.detour) return '东侧暗门已开启'
    return s.stage.sites.some(o=>o.kind==='sail')?'在渡口选择航线':'回到渡口大钟'
  }
  if (site) {
    if(site.value===0) {
      const keeper=signalKeeper(s.players,site)
      const status=!keeper?'返回信号区':s.players.length>1?(keeper.id+1)+'P 守护中':'守护中'
      return status+' · '+Math.floor(station.signal/6)+'%'
    }
    if(site.value===1) return '击败携带邮袋的精英'
    return '收集发光邮戳 · '+(3-station.marks.length)+'/3'
  }
  const goal=stationGoal(s)
  if(station.lit<goal) return '点亮邮站　'+station.lit+' / '+goal
  return '向东寻找渡口大钟'
}

export function waypoint(s:Run,p:Player):Site|Enemy|Point {
  const {stage,station}=s
  if (station.active>=0) {
    const source=stage.sites[station.active]
    if (source.value===1) return s.foes.find(e=>e.id===station.target)??source
    if (station.marks.length) return station.marks.reduce((a,b)=>distance(p,a)<distance(p,b)?a:b)
    return source
  }
  if(s.express) return stage.express!.rings[s.express.next]
  if (station.lit<stationGoal(s)) {
    const stops=stage.sites.filter((o,i)=>o.kind==='station' && !s.found.includes(i))
    return stops.reduce((a,b)=>distance(p,a)<distance(p,b)?a:b)
  }
  if (s.detour && s.solved) {
    const altar=letterBox(s)
    if(altar) return altar
  }
  if (s.phase==='clear' && s.solved && !s.detour) return stage.sites.find(o=>o.kind==='secret')!
  return stage.sites.find(o=>o.kind==='gate')!
}

// 邮戳和起跳提示共用这两处落脚点，先中层，后高台。
export function stampSteps(s:Run,site:Site) {
  const above=s.stage.ground.filter(o=>o.y<site.y && Math.abs(o.x+o.w/2-site.x)<119 && o.kind!=='ground')
  return above.slice(0,2).map(o=>({x:o.x+o.w/2+(o.x>site.x-70?-33:33),y:o.y}))
}

export function beginJob(s:Run,site:Site) {
  const work=s.station
  if(work.active>=0) {notice(s,'请先完成当前邮站任务');return}
  const {x,y}=site
  work.active=s.stage.sites.indexOf(site)
  work.signal=0
  effect(s,'ring',site,'#74ffde','',86)
  if (site.value===0) {
    notice(s,'留在信号圈内 10 秒 · 离开时进度保留','#88ffe6',245)
  } else if(site.value===1) {
    const type=[4,5,10,14,15][Math.floor(roll(s.rng)*5)]
    const thief=spawn(s,type,x+126,y-83,false,true)
    thief.hp=thief.max=Math.ceil(thief.max*2.45)
    thief.size+=3
    work.target=thief.id
    notice(s,'追回邮袋 · 击败头顶有信封的精英','#ffda8a',226)
  } else {
    work.marks=[{x:x-67,y:y-18},...stampSteps(s,site).map(o=>({x:o.x,y:o.y-26}))]
    notice(s,'收集三枚邮戳 · 先落在中层，再往上跳','#ffda8a',210)
  }
}

export function advanceJobs(s:Run,allies:Player[]) {
  if(s.express) {
    const route=s.stage.express!
    const ring=route.rings[s.express.next]
    const runner=allies.find(p=>near(p,ring,27,30))
    if(s.t>s.express.until) {
      delete s.express
      notice(s,'专递超时 · 回到萤火旗可重试','#ffe899')
    } else if(runner) {
      runner.cd=0
      runner.jumps=Math.max(1,runner.jumps)
      const count=++s.express.next
      effect(s,'ring',ring,'#ffdf6d',count+' / '+route.rings.length,32)
      if(count===route.rings.length) {
        const type=s.stage.sites[route.site].value
        s.found.push(route.site)
        s.stats.races=(s.stats.races??0)|1<<type
        delete s.express
        collect(s,reward(s,2))
        notice(s,'萤火专递 · '+expressRoutes[type].title+'送达','#ffdd8d',245)
      }
    }
  }
  if (!allies.length || s.phase!=='roam') return
  if(!s.relay && allies.some(p=>Math.abs(p.x-s.stage.goal)<255)) {
    s.relay=true
    notice(s,'引路灯已接通 · 高台可往返起点','#a1eae0')
  }
  for (const [i,patrol] of s.stage.patrols.entries()) {
    if(s.alerted.includes(i)||!allies.some(p=>near(p,patrol,335,302))) continue
    s.alerted.push(i)
    spawn(s,patrol.kind,patrol.x,patrol.y-(flying.has(patrol.kind)?75:0))
  }
  const w=s.station
  const site=s.stage.sites[w.active]
  if(!site) return
  if (site.value===0) {
    const protectedBy=signalKeeper(allies,site)
    if(!protectedBy) return
    if(w.signal%153===0) {
      spawnNear(s,protectedBy)
      spawn(s,1,site.x+(w.signal%2?1:-1)*137,site.y-60)
    }
    if (++w.signal<600) return
  } else if (site.value===1) {
    if(s.foes.some(e=>e.id===w.target && e.hp>0)) return
  } else {
    w.marks=w.marks.filter(m=>{
      if (!allies.some(p=>near(m,{x:p.x,y:p.y-13},21,25))) return true
      effect(s,'coin',m,'#ffcf52')
      effect(s,'ring',m,'#ffde83','邮戳',26)
      return false
    })
    if (w.marks.length>0) return
  }
  w.lit++
  if(s.bag.moss) for(const p of allies) restore(s,p,p.max*.18*s.bag.moss)
  s.found.push(w.active)
  w.active=-1
  w.target=-1
  s.gold+=cost(s,18)
  if (w.lit===3) collect(s,reward(s,2))
  effect(s,'loot',site,'#8affe5','邮路接通')
  notice(s,w.lit===3?'全线点亮 · 额外获得史诗以上遗物':w.lit>=stationGoal(s)?
    '邮路接通 · 可以去敲响渡口大钟了':'邮站点亮 · 再接通一座邮站','#98ffdd',241)
}
