import test from 'node:test'
import assert from 'node:assert/strict'
import { interaction } from '../client/guidance.ts'
import { restoreFrame, snapshot } from '../shared/protocol.ts'
import { newRun, step } from '../shared/run.ts'
import { B } from '../shared/state.ts'

test('黑潮挑战结算当帧的击败，续玩时只在挑战者附近补上跑远的精英',()=>{
  const s=newRun({mode:'story',seed:'挑战97',difficulty:1},[
    {id:0,hero:1,name:'甲'},{id:1,hero:0,name:'乙'}
  ])
  s.phase='clear'
  const site=s.stage.sites.find(o=>o.kind==='trial')!
  const p=s.players[1]
  p.x=site.x
  p.y=site.y
  step(s,[0,B.use])
  assert.equal(s.trial,2)
  s.foes[0].hp=0
  s.foes[1].x=site.x-1000
  step(s,[])
  assert.equal(s.trial,1)
  assert.equal(s.foes.length,0)
  const resumed=restoreFrame(structuredClone(snapshot(s)))
  step(resumed,[])
  assert.equal(resumed.foes.length,1)
  assert.ok(resumed.foes[0].elite && Math.abs(resumed.foes[0].x-p.x)<770)
  resumed.foes[0].hp=0
  step(resumed,[])
  step(resumed,[])
  assert.equal(resumed.trial,0)
  assert.equal(resumed.foes.length,0)
  assert.equal(resumed.loot.length,1)
})

test('同伴敲钟后可以启航，也可以读档继续黑潮，已结算的精英不重生',()=>{
  const s=newRun({mode:'story',seed:'钟声6',difficulty:1},[
    {id:0,hero:0,name:'甲'},{id:1,hero:1,name:'乙'}
  ])
  const trial=s.stage.sites.find(o=>o.kind==='trial')!
  const gate=s.stage.sites.find(o=>o.kind==='gate')!
  const [a,b]=s.players
  a.x=gate.x
  a.y=gate.y
  b.x=trial.x
  b.y=trial.y
  step(s,[0,B.use])
  s.foes[0].hp=0
  step(s,[])
  assert.equal(s.trial,1)
  assert.equal(interaction(s,a)?.detail,undefined)
  s.station.lit=1
  assert.match(interaction(s,a)!.detail!,/黑潮暂停/)
  step(s,[B.use])
  assert.equal(s.phase,'boss')
  assert.equal(s.trial,0)
  assert.equal(s.pausedTrial,1)
  s.foes[0].hp=0
  step(s,[])
  assert.equal(s.phase,'clear')
  const resumed=restoreFrame(structuredClone(snapshot(s)))
  a.x=gate.x
  a.y=gate.y
  assert.match(interaction(s,a)!.detail!,/放弃黑潮挑战/)
  step(s,[B.use])
  assert.equal(s.depth,2)
  assert.equal(s.pausedTrial,undefined)

  const p=resumed.players[1]
  p.x=trial.x
  p.y=trial.y
  assert.match(interaction(resumed,p)!.text,/还需击败 1 名精英/)
  const elite=resumed.stats.elite
  const total=()=>Object.values(resumed.bag).reduce((sum,n)=>sum+n,0)
  const relics=total()
  step(resumed,[0,B.use])
  assert.equal(resumed.foes.length,1)
  assert.equal(resumed.pausedTrial,undefined)
  resumed.foes[0].hp=0
  step(resumed,[])
  step(resumed,[0,B.use])
  assert.equal(resumed.trial,0)
  assert.equal(resumed.stats.elite,elite+1)
  assert.equal(total(),relics+1)
})
