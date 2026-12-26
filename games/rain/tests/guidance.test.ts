import assert from 'node:assert/strict'
import test from 'node:test'
import { edgeDirection, interaction } from '../client/guidance.ts'
import { newRun, step } from '../shared/run.ts'
import { B } from '../shared/state.ts'
import { objective, waypoint } from '../shared/stations.ts'

const crew=[{id:0,hero:0,name:'甲'},{id:1,hero:1,name:'乙'}]
const voyage={mode:'story',difficulty:1,seed:'雾松'} as const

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
