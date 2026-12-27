import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advanceBullets, bullet, hit } from '../shared/combat.ts'
import { advanceFoes, spawn } from '../shared/foes.ts'
import { collect } from '../shared/rewards.ts'
import { newDrill, newRun, step } from '../shared/run.ts'
import { B, rescueWindow } from '../shared/state.ts'

const config = { mode: 'story' as const, seed: '风铃', difficulty: 1 }

test('归航星等最后的幸存者重连，超时只救起倒下的队员', () => {
  const s = newRun(config, [{ id: 0, hero: 1, name: '锚七' }, { id: 1, hero: 2, name: '栖' }])
  const [a,b] = s.players
  s.bag.star = 1
  b.hp = 0
  a.online = false
  for (let i=1;i<rescueWindow;i++) step(s,[])
  assert.equal(s.t,0)
  assert.equal(s.bag.star,1)
  const resumed = structuredClone(s)
  resumed.players[0].online = true
  step(resumed,[])
  assert.equal(resumed.waiting,0)
  assert.equal(resumed.bag.star,1)
  step(s,[])
  assert.equal(s.waiting,0)
  assert.equal(s.bag.star,undefined)
  assert.equal(a.hp,a.max)
  assert.equal(b.hp,Math.ceil(b.max*.6))
  assert.equal(s.phase,'roam')
})

test('引信鱼自行引爆计入队伍，只有命中过它的队员获得个人击败和汽水罐回复', () => {
  for (const attacked of [false,true]) {
    const s = newRun(config, [{ id: 0, hero: 1, name: '甲' }, { id: 1, hero: 0, name: '乙' }])
    const [a,b] = s.players
    b.x = 310
    a.hp -= 10
    b.hp -= 10
    s.bag.soda = 1
    s.stage.contract = 2
    const fish = spawn(s,7,b.x,b.y)
    if (attacked) hit(s,b,fish,1)
    fish.wind = 1
    step(s,[B.jump,B.jump])
    assert.equal(s.kills,1)
    assert.equal(a.kills,0)
    assert.equal(a.hp,a.max-10)
    assert.equal(b.kills,Number(attacked))
    assert.equal(b.hp,b.max-10+Number(attacked))
    assert.equal(s.quest,Number(attacked))
  }
})

test('余烬灯芯持续命中时仍按原节奏灼烧', () => {
  function health(ember: boolean) {
    const s = newRun(config, [{ id: 0, hero: 0, name: '澈' }])
    if (ember) s.bag.ember = 1
    const p = s.players[0]
    const boss = spawn(s, 0, p.x + 90, p.y, true)
    for (let i = 0; i < 100; i++) step(s, [B.fire])
    assert.ok(p.hits >= 7)
    return boss.hp
  }
  assert.equal(health(false) - health(true), 18)
})

test('重复拾取冷冻胶囊和余烬灯芯后，提示显示实际减速时间和每秒灼烧量', () => {
  const s = newRun(config, [{ id: 0, hero: 0, name: '澈' }])
  const p = s.players[0]
  const e = spawn(s, 6, p.x + 130, p.y)
  for (const item of ['frost','ember','frost','ember'] as const) collect(s,item)
  hit(s,p,e,1,true)
  assert.ok(s.notices.some(n=>n.text.includes('减速 '+e.slow/60+' 秒')))
  const before = e.hp
  for (let i=0;i<60;i++) advanceFoes(s)
  assert.ok(s.notices.some(n=>n.text.includes('每秒造成 '+(before-e.hp)+' 点伤害')))
})

test('队友的灯芯命中不会缩短毒雨，也不会推迟已经到期的伤害', () => {
  const s = newRun(config, [{ id: 0, hero: 2, name: '栖' }, { id: 1, hero: 0, name: '澈' }])
  s.bag.ember = 1
  const e = spawn(s, 0, 144, s.players[0].y, true)
  bullet(s, 0, e, 0, 0, 18, 'toxin', '#ffffff')
  advanceBullets(s)
  assert.equal(e.burn, 270)
  for (let i = 0; i < 29; i++) advanceFoes(s)
  hit(s, s.players[1], e, 12, true)
  assert.equal(e.burn, 241)
  const hp = e.hp
  const [poison, shot] = s.players.map(p=>p.damage)
  advanceFoes(s)
  assert.equal(e.hp, hp - 6)
  assert.equal(s.players[0].damage, poison + 6)
  assert.equal(s.players[1].damage, shot)
  assert.equal(e.credit, 1)
})

test('栖的演练结算包含毒雨持续伤害，锻潮锤击破的剩余生命不额外吸血',()=>{
  const s=newDrill(0,1,{id:0,hero:2,name:'栖'})
  const p=s.players[0],boss=s.foes[0]
  step(s,[B.skill])
  for(let i=0;i<314;i++) step(s,[])
  assert.equal(p.damage,boss.max-boss.hp)
  boss.hp=100
  p.hp=50
  s.bag.hammer=s.bag.leech=1
  const before=p.damage
  hit(s,p,boss,10)
  assert.equal(p.damage-before,100)
  assert.ok(p.hp>50 && p.hp<51)
})

test('铃的战技和飞来的锚炮都保留钢铁港湾的长眩晕', () => {
  const s = newRun(config, [{ id: 0, hero: 1, name: '锚七', alt: true }, { id: 1, hero: 3, name: '铃' }])
  s.depth = 9
  const p = s.players[0]
  const e = spawn(s, 14, p.x + 90, p.y)
  step(s, [B.fire | B.ult, B.skill])
  assert.equal(e.stun, 139)
  for (let i = 1; i < 20; i++) step(s, [])
  assert.equal(p.hits, 1)
  assert.equal(e.stun, 120)
})
