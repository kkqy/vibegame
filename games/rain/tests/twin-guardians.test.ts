import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newRun, step } from '../shared/run.ts'
import { B } from '../shared/state.ts'
import { makeStage } from '../shared/world.ts'

test('无尽第十五段起副守卫先蓄力，首次双守卫战顺序不变',()=>{
  for(const [depth,windup] of [[10,160],[15,48],[25,48]]) {
    const s=newRun({mode:'endless',seed:'回廊5',difficulty:0},[{id:0,name:'澈',hero:0}])
    s.depth=depth
    s.stage=makeStage(s.seed,s.mode,depth)
    s.station.lit=2
    const gate=s.stage.sites.find(o=>o.kind==='gate')!
    s.players[0].x=gate.x
    s.players[0].y=gate.y
    step(s,[B.use])
    assert.deepEqual(s.foes.map(e=>e.cd),[75,windup-1])
    for(let frame=1;frame<windup;frame++) step(s,[])
    assert.equal(s.foes[1].wind,47)
  }
})
