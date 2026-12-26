import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advanceBullets } from '../shared/combat.ts'
import { spawn } from '../shared/foes.ts'
import { newRun, step } from '../shared/run.ts'
import { B } from '../shared/state.ts'
import { weapons } from '../shared/weapons.ts'

const config={seed:'风铃',mode:'story' as const,difficulty:1}

test('飞轮来回各命中一次，折返后向移动中的主人靠拢',()=>{
  const s=newRun(config,[{hero:0,id:0,name:'澈',alt:true}])
  const p=s.players[0]
  const e=spawn(s,0,p.x+106,p.y)
  e.hp=e.max=600
  weapons(s,p,B.fire,0,false)
  for(let i=0;i<25;i++) advanceBullets(s)
  assert.equal(p.hits,1)
  p.x+=42
  for(let i=0;i<28;i++) advanceBullets(s)
  assert.equal(p.hits,2)
  assert.equal(s.bullets.length,0)
})

test('锚炮牵引小型敌人，精英与守卫留在原处',()=>{
  const s=newRun(config,[{hero:1,id:0,name:'锚七',alt:true}])
  const p=s.players[0]
  const x=p.x+99
  const small=spawn(s,0,x,p.y)
  small.elite=0
  const elite=spawn(s,0,x,p.y,false,true)
  const boss=spawn(s,0,x,p.y,true)
  weapons(s,p,B.fire,0,false)
  for(let i=0;i<20;i++) advanceBullets(s)
  assert.ok(small.x<x && small.stun)
  assert.equal(elite.x,x)
  assert.equal(boss.x,x)
})

test('守卫被击败时只为当场在队的信使登记武器解锁',()=>{
  const s=newRun(config,[{hero:2,id:0,name:'栖'},{hero:5,id:1,name:'弥'},{hero:4,id:2,name:'朔'}])
  s.players[1].online=false
  s.phase='boss'
  spawn(s,0,s.stage.goal,s.stage.entrance,true).hp=0
  step(s,[])
  assert.deepEqual(s.stats.mastery,[2,4])
})
