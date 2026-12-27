import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from '../shared/foes.ts'
import { hurt } from '../shared/combat.ts'
import { newDrill, newRun, step } from '../shared/run.ts'
import { B } from '../shared/state.ts'
import { areaSkillReady, weaponFace } from '../shared/weapons.ts'

test('重锤和线圈在各自边界的提示与实际命中一致，冷却时不再提示',()=>{
  for(const [hero,range,hit] of [[1,151,true],[1,152,false],[3,219,true],[3,220,false]] as const) {
    const s=newDrill(0,1,{id:0,name:'甲',hero})
    const [p]=s.players
    Object.assign(s.foes[0],{x:p.x+range,y:p.y})
    assert.equal(areaSkillReady(s,p),hit)
    step(s,[B.skill])
    assert.equal(p.damage>0,hit)
    assert.ok(p.skill>0)
    assert.equal(areaSkillReady(s,p),false)
  }
})

test('红月轮舞期间敲钟再落水，只扣落水的生命，守卫不能提前打伤朔',()=>{
  const s=newRun({mode:'story',seed:'红月0',difficulty:1},[{id:0,hero:4,name:'朔'}])
  const p=s.players[0]
  const gate=s.stage.sites.find(o=>o.kind==='gate')!
  s.station.lit=2
  p.x=gate.x
  p.y=gate.y
  step(s,[B.ult])
  step(s,[B.use])
  assert.equal(s.phase,'boss')
  assert.ok(p.inv>=p.active)
  step(s,[B.down])
  while(p.active>0) step(s,[])
  assert.equal(p.hp,p.max-Math.ceil(p.max*.1))
})

test('朔在红月轮舞中使用破风突袭，免伤持续到绝技结束',()=>{
  const s=newRun({mode:'story',seed:'潮',difficulty:1},[{id:0,hero:4,name:'朔'}])
  const p=s.players[0]
  step(s,[B.ult])
  step(s,[B.skill])
  assert.ok(p.dash>0)
  while(p.active>0) {
    hurt(s,p,20)
    step(s,[])
  }
  assert.equal(p.hp,p.max)
  step(s,[])
  hurt(s,p,20)
  assert.ok(p.hp<p.max)
})

test('倒退射击保持六帧发射朝向，不改变跑跳方向',()=>{
  const s=newRun({mode:'story',seed:'回望',difficulty:0},[{id:0,hero:0,name:'澈'}])
  const p=s.players[0]
  spawn(s,0,p.x-40,p.y)
  step(s,[B.right|B.fire])
  for(let i=0;i<6;i++) {
    assert.equal(p.anim,i-6)
    assert.equal(weaponFace(s,p),-1)
    assert.ok(p.vx>0)
    step(s,[B.right])
  }
  assert.equal(p.anim,0)
  assert.equal(p.face,1)
  assert.equal(weaponFace(s,p),1)
  step(s,[B.right|B.fire])
  assert.equal(p.anim,0)
  assert.equal(weaponFace(s,p),-1)
  step(s,[B.right|B.fire|B.dash])
  assert.equal(weaponFace(s,p),1)
})
