import test from 'node:test'
import assert from 'node:assert/strict'
import { newRun, step } from '../shared/run.ts'
import { collect } from '../shared/rewards.ts'
import { advanceBullets, hit, hurt } from '../shared/combat.ts'
import { spawn } from '../shared/foes.ts'
import { B } from '../shared/state.ts'

const config={mode:'story' as const,difficulty:1,seed:'银鱼'}

test('护盾挡下的伤害与破盾后实际扣除的生命分开显示',()=>{
  const s=newRun(config,[{id:0,name:'澈',hero:0}])
  const p=s.players[0]
  p.shield=43
  p.inv=0
  hurt(s,p,22)
  assert.equal(p.hp,p.max)
  assert.equal(p.shield,21)
  assert.equal(s.fx.at(-1)?.label,'盾−22')
  p.inv=0
  hurt(s,p,22)
  assert.equal(p.hp,p.max-1)
  assert.equal(p.shield,0)
  assert.equal(s.fx.at(-1)?.label,'破盾 −1')
})

test('冲刺不会扣除原有的大额护盾，碎光仅在破盾的那次攻击触发',()=>{
  const s=newRun(config,[{id:0,name:'锚七',hero:1}])
  const p=s.players[0]
  for(const key of ['stone','lens','rudder','saw'] as const) collect(s,key)
  assert.deepEqual(s.stats.combos,['碎光','破浪'])
  step(s,[B.ult])
  assert.equal(p.shield,65)
  step(s,[B.dash])
  assert.equal(p.shield,65)
  for(let i=0;i<10;i++) step(s,[])
  assert.equal(s.bullets.filter(b=>b.style==='feather').length,6)
  const foe=spawn(s,13,p.x+83,p.y)
  p.inv=0
  hurt(s,p,88)
  assert.equal(p.shield,0)
  assert.ok(foe.stun>0)
  const after=foe.hp
  p.inv=0
  hurt(s,p,3)
  assert.equal(foe.hp,after)
})

test('暴击校时同时影响两项技能，穿透矛的连击不会递归制造长矛',()=>{
  const s=newRun(config,[{id:0,name:'澈',hero:0}])
  const p=s.players[0]
  s.bag={harpoon:1,spool:2,glass:15}
  p.skill=80
  p.ult=100
  p.hits=6
  const foe=spawn(s,13,p.x+90,p.y)
  for(let i=0;i<9;i++) spawn(s,0,p.x+i*18+10,p.y)
  hit(s,p,foe,12,true)
  assert.equal(p.skill,50)
  assert.equal(p.ult,85)
  assert.equal(s.bullets[0].style,'spear')
  for(let i=0;i<22;i++) advanceBullets(s)
  assert.equal(p.hits,7)
  assert.ok(s.foes.filter(e=>e.hp<=0).length>4)
})

test('多发命中按目标合并数字，保留暴击和每一发的实际伤害',()=>{
  const s=newRun(config,[{id:0,name:'澈',hero:0}])
  const p=s.players[0]
  const a=spawn(s,1,165,295,true), b=spawn(s,2,165,295,true)
  s.bag.glass=15
  hit(s,p,a,4,true)
  hit(s,p,b,3,true)
  hit(s,p,a,8,true)
  assert.equal(p.hits,3)
  assert.equal(p.damage,30)
  assert.equal(a.max-a.hp,24)
  assert.deepEqual(s.fx.map(f=>[f.target,f.type,f.label]),[[a.id,'crit','24'],[b.id,'crit','6']])
  for(let i=0;i<12;i++) step(s,[])
  hit(s,p,a,5,true)
  assert.deepEqual(s.fx.filter(f=>f.target===a.id).map(f=>f.label),['24','10'])
})

test('船医绷带加速救援，应急包在队友站起后才给双方加盾',()=>{
  const s=newRun(config,[{id:0,hero:2,name:'栖'},{id:1,hero:3,name:'铃'}])
  const [a,b]=s.players
  collect(s,'cross')
  collect(s,'wrap')
  b.hp=0
  for(let i=0;i<60;i++) step(s,[B.use])
  assert.ok(b.hp>0)
  assert.equal(a.shield,15)
  assert.equal(b.shield,15)
  assert.equal(a.rescues,1)
})
