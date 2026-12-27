import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contracts, dispatchId, heroes, regions } from '../shared/catalog.ts'
import { B, ending, passingParcel, rescueWindow, type Run } from '../shared/state.ts'
import { newRun, siteHint, step } from '../shared/run.ts'
import { objective, stationGoal, waypoint } from '../shared/stations.ts'
import { restoreFrame, snapshot } from '../shared/protocol.ts'
import { bullet, hurt } from '../shared/combat.ts'
import { mail } from '../shared/mail.ts'
import { choose, collect, offer, pickups, refinePrice } from '../shared/rewards.ts'
import { relics } from '../shared/relics.ts'
import { makeStage, wiring, type ObjectKind } from '../shared/world.ts'

function start(mode: Run['mode'] = 'story', count = 1) {
  return newRun({mode,difficulty:1,seed:'雾松'},Array.from({length:count},(_,i)=>({id:i,hero:i,name:heroes[i].name})))
}

test('战后读档立即启航和等掉落飞到身边的收益一致，生命球给离它最近的队员',()=>{
  const s=start('story',2)
  const gate=s.stage.sites.find(o=>o.kind==='gate')!
  s.phase='clear'
  s.bag={stamp:3,compass:1}
  const [captain,mate]=s.players
  captain.x=gate.x
  captain.y=mate.y=gate.y
  mate.x=gate.x+110
  mate.hp=29
  s.drops=[
    {id:s.uid++,x:gate.x+180,y:gate.y-80,age:1,type:'gold',value:45},
    {id:s.uid++,x:gate.x+191,y:gate.y-75,age:1,type:'hp',value:40}
  ]
  for(const wait of [0,40]) {
    const run=restoreFrame(structuredClone(snapshot(s)))
    for(let i=0;i<wait;i++) step(run,[])
    step(run,[B.use])
    assert.equal(run.depth,2)
    assert.equal(run.gold,68)
    assert.equal(run.players[1].hp,111)
    assert.equal(run.players[1].shield,5)
    assert.equal(run.drops.length,0)
  }
})
test('满血队友只在不能加盾时把生命球让给同样够得着的最近伤员',()=>{
  const s=start('story',4)
  const [captain,far,near,away]=s.players
  for(const p of s.players) p.y=100
  captain.x=15.75
  far.x=18
  near.x=16.22
  away.x=14
  away.online=false
  far.hp=near.hp=away.hp=10
  const take=()=>{
    s.drops.push({id:s.uid++,x:0,y:100,age:20,type:'hp',value:13})
    pickups(s)
  }
  s.bag.compass=1
  take()
  assert.equal(captain.shield,5)
  captain.shield=60
  s.tide='vial'
  take()
  assert.equal(captain.shield,73)
  captain.shield=80
  take()
  assert.deepEqual([far.hp,near.hp,near.shield,away.hp],[10,23,5,10])
  // 用球飞向队员之前的位置判定，不把刚好站在范围外的队友算进去。
  near.hp=0
  far.x=19
  take()
  assert.deepEqual([far.hp,near.hp,s.drops.length],[10,0,0])
})

function use(s: Run, kind: ObjectKind, value?: number) {
  step(s,[])
  const site=s.stage.sites.find(o=>o.kind===kind && (value===undefined || o.value===value))!
  const p=s.players[0]
  p.x=site.x
  p.y=site.y
  p.vx=p.vy=0
  step(s,[B.use])
}
function stamps(s:Run) {
  use(s,'station',2)
  assert.equal(s.station.marks.length,3)
  for(const mark of s.station.marks) {
    Object.assign(s.players[0],mark,{vx:0,vy:0})
    step(s,[])
  }
  assert.equal(s.station.active,-1)
}
function thief(s:Run) {
  use(s,'station',1)
  const target=s.foes.find(e=>e.id===s.station.target)!
  target.hp=0
  step(s,[])
  assert.equal(s.station.active,-1)
}
function clear(s: Run) {
  if (stationGoal(s)) stamps(s)
  if (stationGoal(s)>1) thief(s)
  use(s,'gate')
  assert.equal(s.phase,'boss')
  s.foes[0].hp=0
  step(s,[])
  if(s.stage.partner>=0) {
    assert.equal(s.phase,'boss')
    assert.equal(s.foes.find(f=>f.boss)?.kind,s.stage.partner)
    assert.equal(objective(s),'击败'+regions[s.stage.partner].boss)
    assert.equal(s.offer,null)
    s.foes.find(f=>f.boss)!.hp=0
    step(s,[])
  }
  assert.equal(s.phase,'clear')
}

test('标记留在设施处，空中倒下能落地呼救并被救起',()=>{
  const s=start('story',2)
  const [p,q]=s.players
  const chest=s.stage.sites[0]
  p.x=chest.x
  step(s,[B.ping])
  for(let i=0;i<15;i++) step(s,[B.right])
  assert.equal(p.mark?.x,chest.x)
  assert.equal(p.mark?.title,'补给箱')
  assert.ok(p.x>chest.x+20)
  p.y=226
  p.x=98
  p.inv=0
  hurt(s,p,1000)
  assert.equal(p.hp,0)
  assert.equal(p.y,227)
  assert.equal(p.mark,undefined)
  step(s,[B.ping])
  assert.ok(s.notices.at(-1)?.text.endsWith('请求救援'))
  q.x=p.x
  q.y=p.y
  for(let i=0;i<75;i++) step(s,[0,B.use])
  assert.ok(p.hp>0)
  assert.equal(q.rescues,1)
})

test('萤火专递按顺序接力，超时可重试，存档恢复后两人同帧抵达只领奖一次',()=>{
  let s=start('story',2)
  const {site,rings}=s.stage.express!
  use(s,'express')
  assert.deepEqual(waypoint(s,s.players[0]),rings[0])
  Object.assign(s.players[1],rings[1])
  step(s,[])
  assert.equal(s.express!.next,0)
  s.t=s.express!.until
  step(s,[])
  assert.equal(s.express,undefined)
  assert.ok(!s.found.includes(site))
  use(s,'express')
  for(const [i,mark] of rings.entries()) {
    if(i===2) s=restoreFrame(JSON.parse(JSON.stringify(snapshot(s))))
    const runner=s.players[i%2]
    Object.assign(runner,mark,{vx:0,vy:0,cd:40})
    if(i===rings.length-1) Object.assign(s.players[1],mark,{vx:0,vy:0})
    step(s,[])
    assert.equal(runner.cd,0)
    if(i+1<rings.length) assert.equal(s.express?.next,i+1)
  }
  assert.equal(s.express,undefined)
  assert.equal(s.found.filter(i=>i===site).length,1)
  assert.equal(s.stats.races,1<<s.stage.sites[site].value)
  assert.equal(s.loot.length,1)
  assert.ok(relics[s.loot[0]][2]>=2)
  use(s,'express')
  assert.equal(s.express,undefined)
})

test('滑索半途存档保留浮点坐标和进度，重建地形后继续滑向相同位置',()=>{
  const s=start()
  use(s,'tram',1)
  for(let i=0;i<17;i++) step(s,[])
  const saved=snapshot(s)
  assert.ok(!('stage' in saved))
  const resumed=restoreFrame(JSON.parse(JSON.stringify(saved)))
  for(let i=0;i<56;i++) {
    step(s,[i===28?B.use:0])
    step(resumed,[i===28?B.use:0])
  }
  assert.deepEqual(s,resumed)
})

test('滑索到站再读档，落水回到终点下方主岛，普通高台也能更新落水位置',()=>{
  const s=start()
  s.players[0].inv=1200
  use(s,'tram',1)
  const startX=s.players[0].spawn.x
  for(let i=0;i<550 && s.players[0].ride;i++) step(s,[])
  const resumed=restoreFrame(JSON.parse(JSON.stringify(snapshot(s))))
  const p=resumed.players[0]
  const end=s.stage.track[1]
  const shore=s.stage.ground.find(o=>o.kind==='ground' && end.x>o.x && end.x<o.x+o.w)!
  assert.notEqual(end.x,startX)
  assert.deepEqual(p.spawn,{x:end.x,y:shore.y})
  Object.assign(p,{floor:-1,y:524,vy:300})
  step(resumed,[])
  assert.deepEqual([p.x,p.y,p.hp],[end.x,shore.y,p.max-Math.ceil(p.max*.1)])
  const platform=s.stage.ground.find(o=>o.kind==='ruin' && o.x>400)!
  const x=platform.x+platform.w/2
  Object.assign(p,{x,y:platform.y-1,vy:90})
  step(resumed,[])
  assert.equal(p.spawn.x,x)
  assert.ok(p.spawn.y>platform.y)
})

test('双人同帧收件只记一次，反向滑行能补收，途中可跳下',()=>{
  const s=start('story',2)
  const [a,b]=s.stage.track
  for(const p of s.players) Object.assign(p,a,{inv:1200})
  const [p,q]=s.players
  step(s,[B.use,B.use])
  assert.equal(p.ride,1)
  let caught=false
  for(let i=0;i<550 && p.ride;i++) {
    const use=!caught && passingParcel(s,p)===0
    if(use) caught=true
    step(s,use?[B.use,B.use]:[])
  }
  assert.deepEqual(s.airmail,[0])
  assert.equal(p.x,b.x)
  assert.equal(p.y,b.y)
  assert.ok(p.floor>=0)
  step(s,[B.use,B.use])
  assert.equal(q.ride,-1)
  step(s,[0,B.jump])
  assert.equal(q.ride,0)
  assert.ok(q.vy<0)
  for(let i=0;i<550 && p.ride;i++) step(s,[passingParcel(s,p)>=0?B.use:0])
  assert.equal(p.x,a.x)
  assert.deepEqual(s.airmail,[0,2,1])
  assert.equal(s.loot.length,1)
  assert.ok(relics[s.loot[0]][2]>=2)
})

test('追回邮袋超过半分钟，读档后仍保留喘息时间，结束只来一波增援',()=>{
  const s=start('endless',2)
  s.seed='长航1'
  s.depth=12
  s.stage=makeStage(s.seed,s.mode,s.depth,0,false)
  s.alerted=s.stage.patrols.map((_,i)=>i)
  use(s,'station',1)
  const thief=s.foes.find(e=>e.id===s.station.target)!
  // 第十二段双人追击的实际计时。两人暂不开火，保留邮袋精英直到常规增援恢复。
  Object.assign(s,{t:27198,time:2407,nextSpawn:2423})
  thief.age=30*60
  for(const p of s.players) p.inv=1200
  for(let i=0;i<360;i++) step(s,[])
  const resumed=restoreFrame(structuredClone(snapshot(s)))
  for(let i=360;i<900;i++) step(resumed,[])
  assert.deepEqual(resumed.foes.map(e=>e.id),[thief.id])
  assert.equal(resumed.foes[0].age,45*60)
  const next=resumed.nextSpawn
  assert.ok(next>resumed.time && next<=resumed.time+65)
  while(resumed.time<next) step(resumed,[])
  assert.equal(resumed.foes.length,6)
  assert.equal(resumed.nextSpawn,next+65)
})

test('邮站任务可选顺序，守护进度可中断，点亮整条邮路有额外奖励',()=>{
  const s=start('story',2)
  const [a,b]=s.players
  use(s,'relay')
  assert.equal(a.x,92)
  use(s,'gate')
  assert.equal(s.phase,'roam')
  assert.equal(s.relay,true)
  assert.ok(waypoint(s,a).x<a.x)
  use(s,'note')
  assert.ok(s.readNote)
  use(s,'station',0)
  const index=s.station.active
  const signal=s.station.signal
  use(s,'station',1)
  assert.equal(s.station.active,index)
  assert.equal(s.station.signal,signal+1)
  const site=s.stage.sites[index]
  b.x=site.x
  b.y=site.y
  b.inv=610
  for(let i=0;i<600;i++) step(s,[B.fire,B.fire])
  assert.equal(s.station.lit,1)
  assert.ok(s.found.includes(index))
  stamps(s)
  use(s,'station',1)
  const target=s.station.target
  use(s,'gate')
  assert.equal(s.phase,'roam')
  assert.ok(s.foes.some(e=>e.id===target))
  const before=s.loot.length
  s.foes.find(e=>e.id===target)!.hp=0
  step(s,[])
  assert.equal(s.station.lit,3)
  assert.ok(s.loot.length>before)
  use(s,'gate')
  assert.equal(s.phase,'boss')
})

test('沿门缝下落进入藏星舱，重复拨动可撤销，灯阵只奖励一次，星图与回信共同决定结局',()=>{
  const s=start('story',2)
  const p=s.players[0]
  for(let depth=1;depth<=3;depth++) {
    const v=s.stage.vault!
    p.x=v.x
    p.y=v.y-76
    p.vx=p.vy=0
    step(s,[])
    assert.ok(!s.vaultSeen)
    step(s,[B.down])
    for(let f=0;f<26;f++)step(s,[])
    assert.equal(p.y,v.y)
    assert.equal(s.vaultSeen,true)
    const initial=s.lights
    use(s,'lamp',0)
    use(s,'lamp',0)
    assert.equal(s.lights,initial)
    const keys=Array.from({length:16},(_,i)=>i).find(n=>wiring.reduce((l,w,i)=>n & 1<<i?l^w:l,initial)===15)!
    for(let i=0;i<4;i++) if(keys & 1<<i) use(s,'lamp',i)
    assert.equal(s.lights,15)
    use(s,'lamp',3)
    assert.equal(s.charts,depth)
    assert.equal(s.secrets,depth)
    assert.equal(ending(s),0)
    clear(s)
    use(s,'gate')
    assert.ok(!s.vaultSeen)
  }
  s.letters=1
  assert.equal(ending(s),2)
})

test('谜题、暗门、倒影和回信使隐藏航线回到正确的章节', () => {
  const s=start()
  const melody=s.stage.puzzle
  use(s,'bell',melody[0])
  use(s,'bell',melody[0])
  assert.equal(s.progress,0)
  for (const i of melody) use(s,'bell',i)
  assert.ok(s.solved)
  use(s,'secret')
  assert.equal(s.detour,0)
  const branch=s.stage.hidden
  clear(s)
  use(s,'secret')
  assert.equal(s.detour,branch)
  assert.equal(s.depth,1)
  use(s,'altar')
  assert.equal(s.letters,0)
  assert.equal(s.readNote,false)
  use(s,'lens',0)
  assert.equal(s.readNote,true)
  for(const [i,n] of s.stage.puzzle.slice(0,3).reverse().entries()) {
    for (let j=0;j<n;j++) use(s,'lens',i+1)
  }
  const after=restoreFrame(structuredClone(snapshot(s)))
  clear(after)
  const dial=after.stage.sites.find(o=>o.kind==='lens' && o.value===1)!
  assert.deepEqual(siteHint(after,after.players[0],dial),['','星盘已对齐'])
  use(after,'lens',1)
  assert.deepEqual(after.lens,s.lens)
  assert.equal(objective(after),'取出海底回信')
  assert.equal(waypoint(after,after.players[0]),after.stage.sites.find(o=>o.kind==='altar'))
  use(after,'altar')
  assert.equal(objective(after),'在渡口选择航线')
  use(s,'altar')
  assert.equal(s.letters,1)
  assert.equal(s.bag.letter,1)
  assert.equal(objective(s),'敲响渡口大钟')
  clear(s)
  use(s,'gate')
  assert.equal(s.depth,2)
  assert.equal(s.detour,0)
  assert.equal(s.readNote,false)
  for(let i=2;i<=5;i++) {clear(s);use(s,'gate')}
  assert.equal(s.phase,'won')
  assert.equal(s.bosses,6)
  assert.equal(ending(s),1)
})

test('黑帆只在胜利后可选，改变下一片海域和地形，奖励及危险限于当段',()=>{
  const s=start()
  const route=s.stage.sites.find(o=>o.kind==='sail')!
  const gate=s.stage.sites.find(o=>o.kind==='gate')!
  use(s,'sail')
  assert.equal(s.depth,1)
  clear(s)
  const chart=structuredClone(s)
  use(chart,'gate')
  use(s,'sail')
  assert.equal(chart.stage.region,gate.value)
  assert.equal(s.stage.region,route.value)
  assert.notEqual(chart.stage.region,s.stage.region)
  assert.notDeepEqual(chart.stage.ground,s.stage.ground)
  assert.equal(s.black,true)
  assert.equal(s.stage.weather,6)
  assert.deepEqual(s.stage,makeStage(s.seed,s.mode,s.depth,s.detour,s.black))
  use(s,'chest',0)
  assert.ok(relics[s.offer!.items[0]][2]>=2)
  step(s,[B.one])
  clear(s)
  use(s,'gate')
  assert.equal(s.stats.sails,1)
  assert.equal(s.black,false)
  assert.deepEqual(s.stage,makeStage(s.seed,s.mode,3))
  for (const depth of [4,5]) assert.ok(!makeStage(s.seed,s.mode,depth).sites.some(o=>o.kind==='sail'))
  assert.ok(makeStage(s.seed,'endless',5).sites.some(o=>o.kind==='sail'))
})

test('无尽模式跨过第五段仍生成关卡，保留遗物成长',()=>{
  const s=start('endless')
  collect(s,'seed')
  for(let i=1;i<=11;i++) {
    clear(s)
    if(i%5===0) {
      assert.ok(s.offer?.tide)
      const items=s.offer.items
      assert.equal(new Set(items).size,3)
      assert.ok(!s.tide || !items.includes(s.tide))
      const old=s.bag[items[1]]??0
      step(s,[B.two])
      assert.equal(s.tide,items[1])
      assert.equal(s.bag[items[1]],old+1)
    }
    const selected=s.tide
    use(s,'gate')
    assert.equal(s.tide,selected)
  }
  assert.equal(s.bosses,12)
  assert.equal(s.depth,12)
  assert.equal(s.phase,'roam')
  assert.ok(s.growth>=165)
  assert.ok(s.players[0].max>=heroes[0].hp+165)
})

test('无尽灯塔两位守卫同一帧倒下只结算一次航线奖励',()=>{
  const s=start('endless')
  s.depth=10
  s.stage=makeStage(s.seed,s.mode,s.depth)
  s.station.lit=3
  use(s,'gate')
  assert.equal(s.foes.length,2)
  assert.notEqual(s.foes[0].kind,s.foes[1].kind)
  for(const e of s.foes) e.hp=0
  step(s,[])
  assert.equal(s.bosses,2)
  assert.equal(s.phase,'clear')
  assert.equal(Object.values(s.bag).reduce((a,b)=>a+b,0),1)
  assert.ok(s.offer?.tide)
  step(s,[B.three])
  assert.equal(Object.values(s.bag).reduce((a,b)=>a+b,0),2)
})

test('联机最后一位存活信使掉线后暂停战局，回来能救人，超时后正常结算',()=>{
  const s=start('story',2)
  const [a,b]=s.players
  a.hp=0
  b.online=false
  for(let i=0;i<rescueWindow-2;i++)step(s,[])
  assert.equal(s.t,0)
  assert.equal(s.phase,'roam')
  const abandoned=structuredClone(s)
  step(abandoned,[])
  step(abandoned,[])
  assert.equal(abandoned.phase,'lost')
  b.online=true
  for(let i=0;i<76;i++)step(s,[0,B.use])
  assert.ok(a.hp>0)
  assert.equal(b.rescues,1)
  assert.equal(s.waiting,0)
})

test('开箱当帧保护选取人，另一人在箱子旁的跳跃照常生效',()=>{
  for(const paid of [false,true]) {
    const s=start('story',2)
    const [owner,mate]=s.players
    const box=s.stage.sites.find(o=>o.kind==='chest' && o.value===2)!
    const other=s.stage.sites.find(o=>o.kind==='chest' && o.value===1)!
    Object.assign(owner,{x:box.x,y:box.y,hp:1,inv:0})
    Object.assign(mate,{x:other.x,y:other.y})
    s.gold=paid?500:0
    bullet(s,-1,{x:box.x-15,y:box.y-10},0,300,17,'enemy','#fff')
    step(s,[B.use,B.use|B.jump])
    assert.equal(owner.hp,paid?1:0)
    assert.equal(s.offer?.player,paid?owner.id:undefined)
    assert.ok(mate.vy<0)
  }
})

test('迟到的跑跳、射击和交互不代选遗物，迟到的确认也不会拆信',()=>{
  const s=start('story',2)
  use(s,'chest',0)
  const item=s.offer!.items[1]
  step(s,[B.right|B.jump])
  step(s,[B.fire|B.use])
  assert.equal(s.offer?.cursor,0)
  step(s,[2*B.cursor|B.confirm])
  assert.equal(s.bag[item],1)
  step(s,[])
  const letter=s.stage.sites.find(o=>o.kind==='diary')!
  s.players[0].x=letter.x
  s.players[0].y=letter.y
  step(s,[B.confirm])
  assert.equal(s.diary.length,0)
  step(s,[B.use])
  assert.equal(s.offer!.letter,s.stage.region)
})

test('来信只有两个回复，第三个快捷键不消耗选项，选择与回音记录随存档恢复',()=>{
  const s=start('story',2)
  use(s,'diary')
  const area=s.stage.region
  assert.equal(s.offer!.items.length,2)
  step(s,[B.three,B.two])
  assert.ok(s.offer)
  step(s,[3*B.cursor])
  assert.equal(s.offer!.cursor,0)
  step(s,[2*B.cursor])
  assert.equal(s.offer!.cursor,1)
  const after=structuredClone(s)
  step(after,[B.confirm])
  const [,gift,echo]=mail[area].replies[1]
  assert.equal(after.bag[gift],1)
  assert.equal(after.offer,null)
  assert.equal(after.notices.at(-1)!.text,echo)
  assert.deepEqual(after.replies,[area*2+1])
  use(after,'diary')
  assert.equal(after.offer,null)
})

test('委托送出第三把锤后只筛选新奖励，不替换队友正在看的选项',()=>{
  const s=start('endless',2)
  s.bag.hammer=2
  s.rng.seed=240
  offer(s,1,2)
  s.quest=contracts[s.stage.contract][2]
  s.rng.seed=2032
  pickups(s)
  assert.equal(s.bag.hammer,3)
  assert.deepEqual(s.offer!.items,['storm','hammer','feather'])
  choose(s,B.one)
  s.charge=0
  s.rng.seed=2032
  pickups(s)
  assert.equal(s.bag.saw,1)
  assert.equal(s.rng.seed,2528093858)
  s.rng.seed=240
  offer(s,1,2)
  assert.deepEqual(s.offer!.items,['storm','saw','feather'])
})

test('长途叠满的遗物换成同品级奖励，回信仍能寄出和收下原礼物',()=>{
  const s=newRun({mode:'endless',difficulty:1,seed:'空邮0'},[{id:0,hero:0,name:'澈'}])
  s.bag={key:6,spring:6,sole:10,glass:14}
  use(s,'diary')
  const after=restoreFrame(JSON.parse(JSON.stringify(snapshot(s))))
  assert.deepEqual(after.offer!.items,['key','tail'])
  choose(after,B.one)
  assert.equal(after.bag.key,7)
  assert.deepEqual(after.replies,[0])
  assert.ok(after.notices.some(n=>n.text==='获得「黄铜钥匙」 · 已达上限，效果不再叠加'))
  // 这个种子原会同时抽出弹簧、防水鞋和钥匙。
  after.rng.seed=1852
  offer(after,0,0)
  assert.deepEqual(after.offer!.items,['magnet','tea','plate'])
  assert.equal(after.rng.seed,1642109154)
})

test('精选与免费刷新分开，共用余额和本段次数，读档后不重置',()=>{
  const s=start('endless',2)
  s.depth=5
  s.gold=1000
  s.bag={coin:1,hammer:3,key:6}
  s.tide='map'
  offer(s,1,1,0)
  assert.equal(refinePrice(s),0)
  s.depth=6
  for(const floor of [0,2]) {
    offer(s,1,floor,0)
    assert.equal(refinePrice(s),0)
  }
  offer(s,1,1)
  choose(s,B.refine)
  assert.equal(s.offer!.rolls,1)
  choose(s,B.reroll)
  assert.equal(s.offer!.floor,1)
  assert.equal(refinePrice(s),630)
  const original=structuredClone(s.offer)
  choose(s,B.reroll)
  assert.equal(s.gold,1000)
  s.gold=629
  choose(s,B.refine)
  assert.deepEqual(s.offer,original)
  assert.equal(s.gold,629)
  s.gold=1000
  // 该种子未排除满级锻潮锤时，唯一的史诗就是第四把锤。
  s.rng.seed=26
  choose(s,B.refine)
  assert.deepEqual(s.offer!.items,['echo','soda','oil'])
  assert.equal(s.offer!.player,1)
  assert.equal(s.offer!.rolls,0)
  assert.equal(s.gold,370)
  const after=restoreFrame(structuredClone(snapshot(s)))
  choose(after,B.one)
  assert.equal(after.bag.echo,1)
  assert.equal(after.bag.coin,1)
  offer(after,0,1,0)
  assert.equal(refinePrice(after),0)
  after.depth++
  assert.equal(refinePrice(after),696)
})

test('同屏共享奖励、刷新与选择隔离、按住施救、全队覆灭复苏一次',()=>{
  const s=start('story',2)
  collect(s,'coin')
  use(s,'chest',0)
  assert.equal(new Set(s.offer!.items).size,3)
  step(s,[B.reroll,B.two])
  assert.equal(s.offer!.rolls,0)
  const item=s.offer!.items[1]
  step(s,[B.two])
  assert.equal(s.bag[item],item==='coin'?2:1)
  assert.equal(s.offer,null)
  const [a,b]=s.players
  b.hp=0
  b.x=a.x
  b.y=a.y
  for(let i=0;i<80;i++) step(s,[B.use,0])
  assert.equal(a.rescues,1)
  assert.ok(b.hp>0)
  s.bag.star=1
  a.hp=b.hp=0
  step(s,[])
  assert.ok(a.hp && b.hp)
  assert.equal(s.bag.star,undefined)
  a.hp=b.hp=0
  step(s,[])
  assert.equal(s.phase,'lost')
})

test('特派跨月连续七天各不相同，按旧日期重新建局仍用原地图与规则',()=>{
  const days=['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']
  const rules=new Set<number>()
  for(const day of days) {
    const seed='特派·'+day
    const s=newRun({seed,mode:'story',difficulty:1},[{id:0,hero:0,name:'澈'}])
    rules.add(s.rule)
    assert.equal(s.rule,dispatchId(seed))
    assert.deepEqual(s.stage,makeStage(seed,s.mode,1))
    step(s,[B.skill|B.fire])
    assert.equal(s.players[0].skill,s.rule===5?120:240)
    assert.equal(s.players[0].jumps,s.rule===2?2:1)
  }
  assert.equal(rules.size,7)
  assert.equal(dispatchId('2027-01-03'),0)
})

test('不同角色的战斗在还原快照后保持一致',()=>{
  for(let i=0;i<heroes.length;i++) {
    const a=newRun({mode:'story',difficulty:1,seed:'回声'+i},[{id:0,hero:i,name:'澈'}])
    const b=JSON.parse(JSON.stringify(a))
    for(let frame=0;frame<960;frame++) {
      const input = B.fire | (frame%91===0?B.jump:0) | (frame%245===20?B.skill:0) | (frame===156?B.ult:0) | (frame<173?B.right:0)
      step(a,[input])
      step(b,[input])
    }
    assert.deepEqual(a,b)
    assert.ok(a.kills>0)
  }
})

test('下落后马上跳回平台，落地时不会再次穿台掉血',()=>{
  const s=start()
  const p=s.players[0]
  step(s,[B.down])
  assert.ok(p.y>s.stage.entrance)
  step(s,[B.jump])
  assert.ok(p.y<s.stage.entrance)
  for(let i=0;i<60;i++) step(s,[])
  assert.equal(p.floor,0)
  assert.equal(p.hp,p.max)
})

test('落水返回上次站稳的主岛，二号玩家的动作不带动一号玩家',()=>{
  const s=start('story',2)
  const [a,b]=s.players
  for(let i=0;i<42;i++)step(s,[0,B.right])
  const shore=b.spawn.x
  step(s,[0,B.down])
  for(let i=0;i<42;i++)step(s,[])
  assert.equal(a.x,54)
  assert.equal(b.hp,b.max-Math.ceil(b.max*.1))
  assert.ok(s.fx.some(f=>f.label==='2P 落水'))
  assert.equal(b.x,shore)
  assert.ok(b.x>168)
  assert.equal(b.spawn.y,s.stage.entrance)
})

test('落水回岸后稍迟松开方向，能在同一座岛上停稳',()=>{
  const s=newRun({seed:'长航0',mode:'endless',difficulty:1},[{id:0,hero:0,name:'澈'}])
  const p=s.players[0]
  for(let i=0;i<157;i++) step(s,[B.right])
  assert.equal(p.hp,108)
  assert.ok(s.fx.some(f=>f.label==='落水'))
  // 回岸当帧读档，立即起跳仍可在半空再跳一次。
  const resumed=restoreFrame(structuredClone(snapshot(s)))
  step(resumed,[B.right|B.jump])
  for(let i=0;i<22;i++) step(resumed,[B.right])
  step(resumed,[B.right|B.jump])
  assert.ok(resumed.players[0].vy<-300)
  for(let i=0;i<15;i++) step(s,[B.right])
  for(let i=0;i<50;i++) step(s,[])
  assert.equal(p.floor,0)
  assert.equal(p.hp,108)
})

test('向左回岸避开弹簧，普通岸边仍能直接跳回上一座岛',()=>{
  for(const x of [425,968]) {
    const s=newRun({seed:'长航0',mode:'endless',difficulty:1},[{id:0,hero:0,name:'澈'}])
    const p=s.players[0]
    const island=s.stage.ground.find(o=>o.x===x && o.kind==='ground')!
    Object.assign(p,{spawn:{x:x+21,y:island.y},x:x-5,y:524,vy:430,floor:-1})
    step(s,[B.left])
    if(x===968) {
      step(s,[])
      assert.equal(p.boost,0)
      assert.equal(p.y,island.y)
    } else {
      step(s,[B.left|B.jump])
      for(let i=0;i<60 && p.floor<0;i++) step(s,[B.left])
      assert.equal(p.floor,0)
      assert.equal(p.hp,108)
    }
  }
})
