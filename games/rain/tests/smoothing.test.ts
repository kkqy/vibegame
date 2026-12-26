import test from 'node:test'
import assert from 'node:assert/strict'
import { smoothFrame } from '../client/smoothing.ts'
import { newRun,step } from '../shared/run.ts'
import { B } from '../shared/state.ts'

test('联机画面在同一地图内插值，本机预演不会改变权威快照和战利品',()=>{
  const current=newRun({mode:'story',difficulty:1,seed:'测试航线'},[
    {id:0,hero:0,name:'甲'},{id:1,hero:2,name:'乙'}
  ])
  const prev={...structuredClone(current),stage:current.stage}
  for(let i=0;i<3;i++) step(current,[B.right,B.right|B.jump])
  const snapshot=structuredClone(current)
  const visual=smoothFrame(current,prev,25,80,0,B.right|B.dash|B.jump)
  assert.ok(visual.players[0].x>current.players[0].x)
  assert.equal(visual.players[1].y,(current.players[1].y+prev.players[1].y)/2)
  assert.deepEqual(current,snapshot)
  current.players[1].x+=900
  assert.equal(smoothFrame(current,prev,13,30,0,B.left).players[1].x,current.players[1].x)
  assert.equal(smoothFrame(current,structuredClone(prev),13,50,0,B.jump),current)
})
