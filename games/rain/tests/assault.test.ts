import test from 'node:test'
import assert from 'node:assert/strict'
import { smoothFrame, type PendingInput } from '../client/smoothing.ts'
import { spawn } from '../shared/foes.ts'
import { newRun, step } from '../shared/run.ts'
import { B } from '../shared/state.ts'

test('联机突袭优先按移动方向，无明确方向才跟随普攻转身',()=>{
  for(const [first,face] of [[B.skill,1],[B.fire|B.skill,-1],[B.dash|B.skill,1],
    [B.right|B.fire|B.skill,1],[B.left|B.right|B.fire|B.skill,-1]]) {
    const s=newRun({mode:'story',seed:'穿云',difficulty:1},[
      {id:0,hero:0,name:'甲'},{id:1,hero:4,name:'朔'}
    ])
    const p=s.players[1]
    spawn(s,6,20,p.y)
    s.tide='battery'
    for(let i=0;i<12;i++) step(s,[])
    const previous={...structuredClone(s),stage:s.stage}
    for(let i=0;i<3;i++) step(s,[])
    const base={...structuredClone(s),stage:s.stage}
    const snapshot=structuredClone(base)
    const pending:PendingInput[]=[]
    const latency=80
    for(let i=0;i<4;i++) step(s,[])
    for(const mask of [first,0,B.skill,0,B.ult,B.skill,0,0,0,0,0]) {
      // 同一帧收到按下和松开，房间仍会保留这次按键。
      if(mask) {
        pending.push({seq:pending.length+1,tick:s.t+1,before:0,mask})
        pending.push({seq:pending.length+1,tick:s.t+1,before:mask,mask:0})
      }
      step(s,[0,mask],[0,mask])
      const age=(s.t-base.t)/.06-latency-1
      const view=smoothFrame(base,{previous,delay:0},age,latency,1,0,pending)
      for(const key of ['x','y','face','dash','cd','shot','skill','ult'] as const) {
        assert.equal(view.players[1][key],p[key],'第 '+s.t+' 帧 '+key)
      }
      assert.equal(view.foes[0].hp,base.foes[0].hp)
      assert.deepEqual(view.bullets,base.bullets)
    }
    assert.equal(p.face,face)
    assert.deepEqual(base,snapshot)
  }
})
