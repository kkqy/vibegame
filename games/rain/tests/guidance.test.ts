import assert from 'node:assert/strict'
import test from 'node:test'
import { aboveGoal, cooldownText, dashWait, edgeDirection, interaction, playerTags, sameMark, spectateTarget, stampLanding, trialDirections } from '../client/guidance.ts'
import { danger, hurt } from '../shared/combat.ts'
import { relics } from '../shared/relics.ts'
import { collect, offer, reward } from '../shared/rewards.ts'
import { restoreFrame, snapshot } from '../shared/protocol.ts'
import { newRun, step } from '../shared/run.ts'
import { B } from '../shared/state.ts'
import { objective, waypoint } from '../shared/stations.ts'

const crew=[{id:0,hero:0,name:'甲'},{id:1,hero:1,name:'乙'}]
const voyage={mode:'story',difficulty:1,seed:'雾松'} as const

test('大钟上方能区分传回起点和下落，脚边有人待救时优先施救',()=>{
  const s=newRun(voyage,crew)
  s.relay=true
  s.station.lit=1
  const [p,q]=s.players
  const goal=waypoint(s,p)
  const lamp=s.stage.sites.find(o=>o.kind==='relay' && o.x===goal.x)!
  p.x=lamp.x
  p.y=lamp.y
  p.floor=s.stage.ground.findIndex(o=>o.y===p.y && p.x>=o.x && p.x<=o.x+o.w)
  assert.equal(interaction(s,p)?.text,'传送至起点')
  assert.ok(aboveGoal(s,p,goal))
  Object.assign(q,{x:p.x,y:p.y,hp:0})
  assert.ok(!aboveGoal(s,p,goal))
  q.hp=q.max
  step(s,[B.down])
  assert.ok(!aboveGoal(s,p,goal))
  for(let i=0;i<42;i++) step(s,[])
  assert.equal(interaction(s,p)?.action,'敲钟')
})

test('落地前预按跳跃却被击倒，读档获救后先站稳，再按才起跳',()=>{
  const s=newRun(voyage,crew)
  const p=s.players[0]
  p.hp=1
  danger(s,'pillar',p,174,16,20,14)
  for(let t=1;t<=174;t++) step(s,[[105,123,171].includes(t)?B.jump:0])
  assert.equal(p.hp,0)
  const resumed=restoreFrame(structuredClone(snapshot(s)))
  const [a,b]=resumed.players
  for(let i=0;i<74;i++) step(resumed,[0,B.use])
  assert.equal(b.rescues,1)
  step(resumed,[])
  assert.equal(a.y,resumed.stage.entrance)
  step(resumed,[B.jump])
  assert.ok(a.vy<0)
})

test('朔的破风突袭结束后才提示普通冲刺可用',()=>{
  const s=newRun(voyage,[{id:0,hero:4,name:'朔'}])
  const p=s.players[0]
  step(s,[B.skill])
  assert.equal(p.cd,0)
  assert.equal(dashWait(p),17)
  step(s,[B.dash])
  assert.equal(p.cd,0)
  for(let i=0;i<16;i++) step(s,[])
  assert.equal(dashWait(p),0)
  step(s,[B.dash])
  assert.equal(dashWait(p),p.cd)
  assert.ok(p.cd>0)
})

test('剩两帧时按下战技仍在冷却，倒计时不能提前归零',()=>{
  const s=newRun(voyage,crew)
  const p=s.players[1]
  p.skill=2
  assert.equal(cooldownText(p.skill),'0.1')
  step(s,[0,B.skill])
  assert.equal(p.skill,1)
  assert.equal(cooldownText(p.skill),'0.1')
  step(s,[0,0])
  assert.equal(cooldownText(p.skill),'')
  step(s,[0,B.skill])
  assert.ok(p.skill>1)
})

test('倒下的同伴不能用泉水复活，留到读档后还能给伤员疗养',()=>{
  const s=newRun(voyage,crew)
  const i=s.stage.sites.findIndex(o=>o.kind==='well')
  const [a,b]=s.players
  a.x=s.stage.sites[i].x
  a.y=s.stage.sites[i].y
  b.hp=0
  assert.equal(interaction(s,a)?.action,'')
  step(s,[B.use])
  assert.equal(s.found.includes(i),false)
  assert.equal(b.hp,0)
  const resumed=restoreFrame(structuredClone(snapshot(s)))
  const [p,q]=resumed.players
  q.hp=q.max-30
  step(resumed,[])
  assert.equal(interaction(resumed,p)?.action,'疗养')
  step(resumed,[B.use])
  assert.equal(q.hp,q.max)
  assert.ok(resumed.found.includes(i))
})

test('春雨航线只在还能补盾时消耗满血队伍的泉水',()=>{
  const s=newRun(voyage,crew)
  const i=s.stage.sites.findIndex(o=>o.kind==='well')
  const [a,b]=s.players
  a.x=s.stage.sites[i].x
  a.y=s.stage.sites[i].y
  s.tide='vial'
  a.shield=110
  b.shield=80
  step(s,[B.use])
  assert.equal(s.found.includes(i),false)
  step(s,[])
  b.shield=79
  assert.match(interaction(s,a)!.text,/护盾/)
  step(s,[B.use])
  assert.ok(s.found.includes(i))
  assert.equal(a.shield,110)
  assert.equal(b.shield,80)
})

test('精制宝箱的保底提示和实际三选一一致，低价补给箱不承诺保底',()=>{
  const s=newRun({...voyage,seed:'出海1'},crew)
  const p=s.players[0]
  const chests=s.stage.sites.filter(o=>o.kind==='chest')
  for(const o of chests) {
    p.x=o.x
    p.y=o.y
    const cue=interaction(s,p)!
    if(o.value!==2) {
      assert.equal(cue.detail,undefined)
      continue
    }
    assert.match(cue.text,/31 贝币.*差 11/)
    assert.match(cue.detail!,/三选一.*稀有/)
  }
  const fine=chests.find(o=>o.value===2)!
  p.x=fine.x
  p.y=fine.y
  s.gold=31
  step(s,[B.use])
  assert.equal(s.offer?.items.length,3)
  assert.ok(s.offer?.items.some(item=>relics[item][2]>=1))
})

test('达到敲钟要求后才提示额外邮站奖励，队友接单时仍优先显示当前任务',()=>{
  const s=newRun(voyage,crew)
  const p=s.players[0]
  const [a,b,c]=s.stage.sites.filter(site=>site.kind==='station')
  p.x=c.x
  p.y=c.y
  assert.equal(interaction(s,p)?.detail,undefined)
  s.station.lit=1
  s.found.push(s.stage.sites.indexOf(a))
  assert.match(interaction(s,p)!.detail!,/再点亮2站/)
  s.depth=2
  assert.equal(interaction(s,p)?.detail,undefined)
  s.station.active=s.stage.sites.indexOf(b)
  assert.equal(interaction(s,p)?.action,'')
  s.station.active=-1
  s.station.lit=2
  s.found.push(s.stage.sites.indexOf(b))
  assert.match(interaction(s,p)!.detail!,/再点亮1站.*史诗或传说/)
})

test('商店按实际折价提示差额，买前能看到可触发的组合',()=>{
  const s=newRun({...voyage,seed:'漂流1'},crew)
  const p=s.players[0]
  const shop=s.stage.sites.find(o=>o.kind==='shop' && o.item==='prism')!
  p.x=shop.x
  p.y=shop.y
  s.tide='map'
  s.gold=12
  collect(s,'fuse')
  const cue=interaction(s,p)!
  assert.equal(cue.action,'')
  assert.match(cue.text,/13 贝币.*差 1/)
  assert.equal(cue.detail,relics.prism[1])
  assert.match(cue.note!,/礼花/)
  s.gold++
  assert.equal(interaction(s,p)?.action,'购买')
  step(s,[B.use])
  assert.equal(s.gold,0)
  assert.deepEqual(s.stats.combos,['礼花'])
})

test('磁暴生效后，第二件风暴线圈预览与到手时都显示两次命中和叠加伤害',()=>{
  const s=newRun({...voyage,seed:'虹91'},crew)
  const p=s.players[0]
  const shop=s.stage.sites.find(o=>o.kind==='shop' && o.item==='storm')!
  p.x=shop.x
  p.y=shop.y
  s.gold=40
  collect(s,'storm')
  assert.match(interaction(s,p)!.detail!,/命中 4 次.*其他敌人.*72/)
  collect(s,'battery')
  const cue=interaction(s,p)!
  assert.match(cue.detail!,/命中 2 次.*其他敌人.*72/)
  step(s,[B.use])
  assert.equal(s.bag.storm,2)
  assert.ok(s.notices.some(n=>n.text==='获得「风暴线圈」 · '+cue.detail))
})

test('同屏在两家商店同时买锻潮锤，只付到第三把，余下一家提示已达上限',()=>{
  const s=newRun({...voyage,seed:'漂流17716'},crew)
  const shops=s.stage.sites.filter(o=>o.kind==='shop')
  s.bag.hammer=2
  s.gold=90
  for(const [i,p] of s.players.entries()) {
    p.x=shops[i].x
    p.y=shops[i].y
    assert.match(interaction(s,p)!.detail!,/25%/)
  }
  step(s,[B.use,B.use])
  assert.equal(s.gold,50)
  assert.equal(s.bag.hammer,3)
  assert.equal(s.found.length,1)
  assert.ok(s.notices.some(n=>n.text.includes('获得「锻潮锤」') && n.text.includes('25%')))
  const cue=interaction(s,s.players[1])!
  assert.equal(cue.action,'')
  assert.match(cue.text,/已达上限/)
})

test('队友先选了钢板，两颗宝珠充满 60 点护盾，同帧再买不会扣钱',()=>{
  const s=newRun({...voyage,seed:'铁壁133'},crew)
  const shop=s.stage.sites.find(o=>o.kind==='shop' && o.item==='pearl')!
  const buyer=s.players[1]
  buyer.x=shop.x
  buyer.y=shop.y
  s.gold=120
  s.bag.pearl=2
  s.rng.seed=11
  assert.equal(reward(s,2),'pearl')
  assert.match(interaction(s,buyer)!.detail!,/45 点护盾/)
  s.rng.seed=654
  offer(s,0,0)
  s.t=479
  step(s,[B.one,B.use])
  assert.equal(s.gold,120)
  assert.equal(s.bag.pearl,2)
  assert.equal(buyer.shield,60)
  const cue=interaction(s,buyer)!
  assert.equal(cue.action,'')
  assert.match(cue.detail!,/60 点护盾.*含铁壁/)
  s.rng.seed=11
  assert.equal(reward(s,2),'sun')
})

test('四人靠在屏幕边缘时按站位排开编号，离线和待救另排且不挤走其他信使',()=>{
  const s=newRun(voyage,[...crew,{id:2,hero:2,name:'丙'},{id:3,hero:3,name:'丁'}])
  const [a,b,c,d]=s.players
  for(const p of s.players) p.x=303
  c.x=300
  const row=playerTags(s.players,100,210)
  assert.deepEqual(row.map(tag=>tag.p.id),[2,0,1,3])
  assert.ok(row.every(({x,width},i)=>x+width/2<=210 && (!i || x-row[i-1].x>=width)))
  assert.deepEqual(s.players,[a,b,c,d])
  b.x=317
  d.x=344
  const left=playerTags(s.players,300,210)
  assert.ok(left.every(({x,width},i)=>x>=width/2 && (!i || x-left[i-1].x>=width)))
  b.hp=0
  d.online=false
  const statuses=playerTags(s.players,302,210).filter(tag=>tag.p!==a)
  assert.deepEqual(statuses.map(tag=>tag.p),[b,d])
  assert.ok(statuses[0].x>=statuses[0].width/2)
  assert.ok(statuses[1].x-statuses[0].x>=statuses[0].width)
})

test('同一地点的标记合并编号，另一处同名标记和失联玩家不计入',()=>{
  const s=newRun(voyage,[...crew,{id:2,hero:2,name:'丙'},{id:3,hero:3,name:'丁'}])
  const [a,b,c,d]=s.players
  for(const p of s.players) p.mark={title:'在此集合',x:160,y:290}
  c.mark!.y-=70
  d.online=false
  assert.deepEqual(sameMark(s.players,a.mark!),[a,b])
  assert.deepEqual(sameMark(s.players,c.mark!),[c])
})

test('叠加旧遗物后续玩，按最近拾取排序，图鉴和组合不重复解锁',()=>{
  const s=newRun(voyage,crew)
  collect(s,'tail')
  collect(s,'flag')
  collect(s,'tail')
  const resumed=restoreFrame(structuredClone(snapshot(s)))
  assert.deepEqual(resumed.loot,['flag','tail'])
  assert.deepEqual(resumed.bag,{tail:2,flag:1})
  assert.deepEqual(resumed.stats.combos,['白帆'])
})

test('黑潮指引按分屏选择最近的精英，邮袋目标仍由主线指路',()=>{
  const s=newRun({...voyage,seed:'挑战58'},crew)
  const [a,b]=s.players
  const trial=s.stage.sites.find(o=>o.kind==='trial')!
  a.x=trial.x
  a.y=b.y=trial.y
  b.x=trial.x+520
  assert.match(interaction(s,a)!.text,/两名精英.*史诗或传说/)
  step(s,[B.use])
  const targets=(p:typeof a)=>[...trialDirections(s,p,p.x-120,p.y-100,240,200)]
  const [left,right]=targets(a).sort((a,b)=>a.x-b.x)
  assert.ok(left.x<a.x && right.x>a.x)
  assert.deepEqual(targets(b),[right])
  s.station.target=right.id
  assert.deepEqual(targets(a),[left])
})

test('黑潮与委托同时完成，三条通知仍能认出两份不同的奖励',()=>{
  const s=newRun({...voyage,seed:'挑战1'},crew.slice(0,1))
  s.phase='clear'
  s.station.lit=1
  const p=s.players[0]
  const trial=s.stage.sites.find(o=>o.kind==='trial')!
  p.x=trial.x
  p.y=trial.y
  step(s,[B.use])
  for(let i=0;i<240 && s.trial>0;i++) step(s,[B.fire|B.skill|B.ult])
  assert.equal(s.loot.length,2)
  const [challenge,quest]=s.loot
  assert.equal(s.notices[0].text,'黑潮挑战成功 · '+relics[challenge][0])
  assert.match(s.notices[1].text,/委托完成/)
  assert.ok(s.notices[2].text.includes(relics[quest][0]))
})

test('邮戳在视野正上方或下方时，按当前分屏的纵向范围指路',()=>{
  const s=newRun(voyage,crew)
  const p=s.players[0]
  const station=s.stage.sites.find(o=>o.kind==='station' && o.value===2)!
  p.x=station.x
  p.y=station.y
  step(s,[B.use])
  s.station.marks=s.station.marks.slice(-1)
  const stamp=waypoint(s,p)
  const x=p.x-120
  assert.equal(edgeDirection(stamp,x,p.y-100,240,160),'up')
  assert.equal(edgeDirection(stamp,x,stamp.y-100,240,160),undefined)
  assert.equal(edgeDirection(stamp,x,stamp.y-180,240,160),'down')
})

test('最高一枚邮戳下方原地二段跳够不到，只有下层信使能看见中层起跳点',()=>{
  const s=newRun({mode:'endless',difficulty:1,seed:'长航9'},crew)
  const [a,b]=s.players
  Object.assign(a,{x:794,y:310})
  step(s,[B.use])
  const [,middle,top]=s.station.marks
  assert.equal(stampLanding(s,[a]),undefined)
  s.station.marks=[top]
  Object.assign(a,{x:top.x,y:310})
  Object.assign(b,{x:middle.x,y:235})
  assert.deepEqual(stampLanding(s,[a]),{x:778,y:235})
  assert.equal(stampLanding(s,[b]),undefined)
  s.station.marks=[middle]
  assert.equal(stampLanding(s,[a,b]),undefined)
})

test('队伍分开行动时观战附近同伴，开始施救后跟随真正的施救者',()=>{
  const s=newRun(voyage,[...crew,{id:2,hero:2,name:'丙'},{id:3,hero:3,name:'丁'}])
  const [leader,self,near,helper]=s.players
  leader.x=638
  self.hp=0
  near.x=self.x+8
  helper.x=self.x+35
  assert.equal(spectateTarget(s,self),near)
  step(s,[0,0,0,B.use])
  assert.equal(spectateTarget(s,self,near.id),helper)
  step(s,[])
  assert.equal(spectateTarget(s,self,helper.id),helper)
  near.online=false
  helper.x=self.x+62
  assert.equal(spectateTarget(s,self),helper)
  helper.online=false
  assert.equal(spectateTarget(s,self,helper.id),leader)
})

test('两侧同伴距离接近时不跳镜，有人赶到身边时转向他',()=>{
  const s=newRun(voyage,[...crew,{id:2,hero:2,name:'丙'}])
  const [left,self,right]=s.players
  self.hp=0
  self.x=600
  left.x=100
  right.x=1080
  assert.equal(spectateTarget(s,self,left.id),left)
  right.x=650
  assert.equal(spectateTarget(s,self,left.id),right)
})

test('同一补给箱旁施救优先，倒下者没有交互提示，复苏后恢复双人提示',()=>{
  const s=newRun(voyage,crew)
  const [a,b]=s.players
  a.x=b.x=s.stage.sites[0].x
  a.hp=0
  assert.equal(interaction(s,a),undefined)
  assert.equal(interaction(s,b)?.action,'施救')
  for(let i=0;i<37;i++) step(s,[0,B.use])
  assert.match(interaction(s,b)!.text,/50%/)
  assert.equal(s.offer,null)
  for(let i=0;i<37;i++) step(s,[0,B.use])
  assert.equal(interaction(s,a)?.target,s.stage.sites[0])
  assert.equal(interaction(s,b)?.target,s.stage.sites[0])
})

test('两人互换席位后，获救当帧按住交互和呼救都不会开箱或标记设施',()=>{
  for(const victim of [0,1]) {
    const s=newRun(voyage,crew)
    const down=s.players[victim],helper=s.players[1-victim]
    down.x=helper.x=s.stage.sites[0].x
    down.inv=0
    hurt(s,down,1000)
    const input=[0,0]
    input[helper.id]=B.use
    for(let i=0;i<73;i++) step(s,input)
    assert.match(interaction(s,helper)!.text,/98%/)
    input[down.id]=B.use|B.ping
    step(s,input)
    assert.equal(down.inv,126)
    assert.equal(helper.rescues,1)
    assert.equal(down.mark,undefined)
    assert.ok(!s.notices.some(n=>/倒下了|请求救援/.test(n.text)))
    step(s,input)
    assert.equal(s.offer,null)
    step(s,[])
    step(s,input)
    assert.ok(s.offer)
  }
})

test('另一人倒地时按距离分头施救，重合时保留正在施救的目标',()=>{
  for(const dx of [33,0]) {
    const s=newRun(voyage,[...crew,{id:2,name:'丙',hero:2},{id:3,name:'丁',hero:3}])
    const [a,b,c,d]=s.players
    c.x=d.x=s.stage.sites[0].x
    a.x=b.x=c.x-dx
    d.hp=0
    for(let i=0;i<72;i++) step(s,[0,0,B.use])
    b.hp=0
    assert.equal(interaction(s,a)?.target,dx?b:d)
    assert.equal(interaction(s,c)?.target,d)
    step(s,[0,0,B.use])
    assert.match(interaction(s,c)!.text,/4P 98%/)
    step(s,[B.use,0,B.use])
    assert.ok(d.hp>0)
    assert.equal(b.revive,dx?1:0)
    assert.equal(s.offer,null)
  }
})

test('断线等候后从快照接力，最后一帧第三人加入施救不会误敲钟',()=>{
  const s=newRun(voyage,[...crew,{id:2,name:'丙',hero:2}])
  const gate=s.stage.sites.find(o=>o.kind==='gate')!
  s.station.lit=1
  for(const p of s.players) {
    p.x=gate.x
    p.y=gate.y
  }
  s.players[1].hp=0
  for(let i=0;i<30;i++) step(s,[0,0,B.use])
  s.players[0].online=s.players[2].online=false
  for(let i=0;i<90;i++) step(s,[])
  const resumed=restoreFrame(structuredClone(snapshot(s)))
  const [a,b,c]=resumed.players
  a.online=c.online=true
  assert.equal(b.revive,30)
  for(let i=0;i<43;i++) step(resumed,[B.use])
  assert.match(interaction(resumed,c)!.text,/98%/)
  step(resumed,[B.use,0,B.use])
  step(resumed,[B.use,0,B.use])
  assert.ok(b.hp>0)
  assert.equal(a.rescues,1)
  assert.equal(c.rescues,0)
  assert.equal(resumed.phase,'roam')
})

test('守护提示与实际进度同步，离线队友无法维持信号',()=>{
  const s=newRun(voyage,crew)
  const [a,b]=s.players
  const station=s.stage.sites.find(o=>o.kind==='station' && o.value===0)!
  a.x=station.x
  a.y=station.y
  step(s,[B.use])
  a.x+=112
  b.x=station.x
  b.y=station.y
  step(s,[])
  assert.match(objective(s),/2P 守护中/)
  const progress=s.station.signal
  b.online=false
  step(s,[])
  assert.match(objective(s),/返回信号区/)
  assert.equal(s.station.signal,progress)
})

test('引路灯与渡口未接通时只说明条件，可使用后才显示相应动作',()=>{
  const s=newRun(voyage,crew)
  const p=s.players[0]
  const relay=s.stage.sites.find(o=>o.kind==='relay')!
  const gate=s.stage.sites.find(o=>o.kind==='gate')!
  p.x=relay.x
  p.y=relay.y
  assert.equal(interaction(s,p)?.action,'')
  assert.match(interaction(s,p)!.text,/渡口/)
  p.x=gate.x
  p.y=gate.y
  step(s,[])
  assert.equal(interaction(s,p)?.action,'')
  assert.match(interaction(s,p)!.text,/点亮/)
  s.station.lit=1
  assert.equal(interaction(s,p)?.action,'敲钟')
  s.phase='clear'
  assert.equal(interaction(s,p)?.action,'启航')
  p.x=relay.x
  p.y=relay.y
  assert.equal(interaction(s,p)?.action,'传送')
})

test('队友敲过三座音钟后读档，能分清还差同一座钟的第四声',()=>{
  const s=restoreFrame({...snapshot(newRun({...voyage,seed:'音钟3'},crew)),depth:2})
  const bells=s.stage.sites.filter(o=>o.kind==='bell')
  const [a,b]=s.players
  const star=bells.find(o=>o.value===2)!
  a.x=star.x
  a.y=star.y
  assert.equal(interaction(s,a)?.detail,undefined)
  for(const value of [0,1,2]) {
    const bell=bells.find(o=>o.value===value)!
    b.x=bell.x
    b.y=bell.y
    step(s,[])
    step(s,[0,B.use])
  }
  const after=restoreFrame(structuredClone(snapshot(s)))
  assert.equal(interaction(after,after.players[0])?.detail,'已敲 3/4 · 日→月→星→星')
  step(after,[B.use])
  assert.equal(after.solved,true)
  assert.equal(interaction(after,after.players[0])?.detail,undefined)
})

test('隐藏海域解谜后从渡口或黑帆离开会漏信，队友取信后只提醒未完的挑战',()=>{
  const s=restoreFrame({...snapshot(newRun(voyage,crew)),detour:10,phase:'clear'})
  const [a,b]=s.players
  const gate=s.stage.sites.find(o=>o.kind==='gate')!
  const sail=s.stage.sites.find(o=>o.kind==='sail')!
  const box=s.stage.sites.find(o=>o.kind==='altar')!
  a.x=gate.x
  a.y=gate.y
  b.x=sail.x
  b.y=sail.y
  assert.match(interaction(s,a)!.detail!,/左上黑帆.*精英.*史诗/)
  s.solved=true
  assert.match(interaction(s,a)!.detail!,/右侧.*回信/)
  assert.match(interaction(s,b)!.detail!,/右侧.*回信/)
  s.pausedTrial=1
  assert.match(interaction(s,a)!.detail!,/黑潮.*回信/)
  b.x=box.x
  b.y=box.y
  step(s,[0,B.use])
  assert.equal(s.letters,1)
  assert.equal(interaction(s,a)?.detail,'离开会放弃黑潮挑战')
})

test('通往末段的渡口没有黑帆，读档后仍只指向大钟',()=>{
  const s=restoreFrame({...snapshot(newRun(voyage,crew)),depth:4,phase:'clear'})
  const gate=s.stage.sites.find(o=>o.kind==='gate')!
  const p=s.players[0]
  p.x=gate.x
  p.y=gate.y
  assert.equal(objective(s),'回到渡口大钟')
  assert.equal(interaction(s,p)?.detail,undefined)
})

test('祭坛按生命上限扣除整数，显示的剩余生命与实际一致，护盾不代付',()=>{
  const s=newRun({...voyage,seed:'雨祭0'},crew)
  const shrine=s.stage.sites.find(o=>o.kind==='shrine')!
  const [a,b]=s.players
  Object.assign(a,{x:shrine.x,y:shrine.y,hp:31,shield:60})
  Object.assign(b,{x:shrine.x,y:shrine.y,hp:50.5,max:169})
  assert.equal(interaction(s,a)?.detail,'生命 31→1')
  assert.equal(interaction(s,b)?.detail,'生命 51→9')
  step(s,[B.use,B.use])
  assert.deepEqual([a.hp,a.shield,b.hp,s.loot.length],[1,60,50.5,1])
  assert.ok(relics[s.loot[0]][2]>=1)
})

test('同屏献祭按各自生命判断，联机队友选遗物期间暂停拆信提示',()=>{
  const s=newRun({...voyage,seed:'海星16'},crew)
  const [a,b]=s.players
  const shrine=s.stage.sites.find(o=>o.kind==='shrine')!
  a.x=b.x=shrine.x
  a.y=b.y=shrine.y
  a.hp=a.max*.25
  assert.equal(interaction(s,a)?.action,'')
  assert.equal(interaction(s,b)?.action,'献祭')
  const [box,letter]=s.stage.sites
  a.x=box.x
  a.y=box.y
  b.x=letter.x
  b.y=letter.y
  assert.equal(interaction(s,a)?.action,'开箱')
  step(s,[B.use])
  assert.equal(interaction(s,b)?.action,'')
  assert.match(interaction(s,b)!.text,/1P.*遗物.*15 秒/)
  a.online=false
  assert.equal(interaction(s,b)?.action,'拆信')
  a.online=true
  step(s,[B.one])
  assert.equal(interaction(s,b)?.action,'拆信')
})

test('队友读信时先说明邮站条件，能敲钟后才显示剩余时间，离开渡口即消失',()=>{
  const s=newRun(voyage,crew)
  const [a,b]=s.players
  const gate=s.stage.sites.find(o=>o.kind==='gate')!
  a.x=gate.x
  a.y=gate.y
  b.x=s.stage.sites[1].x
  b.y=s.stage.sites[1].y
  step(s,[0,B.use])
  assert.match(interaction(s,a)!.text,/点亮/)
  s.station.lit=1
  assert.match(interaction(s,a)!.text,/2P.*回信.*30 秒/)
  step(s,[B.use])
  assert.equal(s.phase,'roam')
  assert.ok(!s.notices.some(n=>n.text.includes('等待同伴')))
  a.x-=62
  assert.equal(interaction(s,a),undefined)
  a.x=gate.x
  s.offer!.ttl=61
  assert.match(interaction(s,a)!.text,/2 秒/)
  step(s,[])
  assert.match(interaction(s,a)!.text,/1 秒/)
  step(s,[0,B.confirm])
  assert.equal(interaction(s,a)?.action,'敲钟')
})
