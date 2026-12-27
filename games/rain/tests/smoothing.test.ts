import test from 'node:test'
import assert from 'node:assert/strict'
import { smoothFrame } from '../client/smoothing.ts'
import { danger } from '../shared/combat.ts'
import { newDrill,newRun,step } from '../shared/run.ts'
import { B } from '../shared/state.ts'

test('重连首包确认前只预演持续动作，松开再按的跳跃仍能起跳',()=>{
  const s=newRun({mode:'story',difficulty:1,seed:'穿云'},[{id:2,hero:0,name:'丙'}])
  const previous={...structuredClone(s),stage:s.stage}
  for(let i=0;i<3;i++) step(s,[])
  const held=B.jump|B.dash|B.skill|B.right
  const first={seq:1,tick:s.t+2,before:held,mask:held}
  const view=smoothFrame(s,{previous,delay:0},30,80,2,held,[first],held).players[0]
  assert.ok(view.x>s.players[0].x)
  assert.equal(view.y,s.players[0].y)
  assert.equal(view.cd,0)
  assert.equal(view.skill,0)
  const pending=[first,{seq:2,tick:s.t+3,before:held,mask:0},{seq:3,tick:s.t+3,before:0,mask:B.jump}]
  assert.ok(smoothFrame(s,{previous,delay:0},30,80,2,B.jump,pending,held).players[0].vy<0)
  assert.equal(s.players[0].input,0)
})

test('联机同帧换向按仍按住的方向预演短按冲刺',()=>{
  const s=newRun({mode:'story',difficulty:1,seed:'穿云'},[{id:0,hero:0,name:'甲'}])
  const previous={...s}
  step(s,[])
  const pending=[B.right,0,B.left|B.dash,B.left].map((mask,i,all)=>({
    seq:i+1,tick:s.t+1,before:all[i-1]??0,mask
  }))
  const p=smoothFrame(s,{previous,delay:0},0,0,0,B.left,pending).players[0]
  assert.ok(p.dash>0 && p.x<s.players[0].x)
  assert.equal(p.input,B.left|B.dash)
})

test('联机画面在同一地图内插值，本机预演不会改变权威快照和战利品',()=>{
  const current=newRun({mode:'story',difficulty:1,seed:'测试航线'},[
    {id:0,hero:0,name:'甲'},{id:1,hero:2,name:'乙'}
  ])
  const prev={...structuredClone(current),stage:current.stage}
  for(let i=0;i<3;i++) step(current,[B.right,B.right|B.jump])
  const snapshot=structuredClone(current)
  const visual=smoothFrame(current,{previous:prev,delay:0},25,80,0,B.right|B.dash|B.jump)
  assert.ok(visual.players[0].x>current.players[0].x)
  assert.equal(visual.players[1].y,(current.players[1].y+prev.players[1].y)/2)
  assert.deepEqual(current,snapshot)
  current.players[1].x+=900
  assert.equal(smoothFrame(current,{previous:prev,delay:0},13,30,0,B.left).players[1].x,current.players[1].x)
  assert.equal(smoothFrame(current,{previous:structuredClone(prev),delay:0},13,50,0,B.jump),current)
})

test('延迟下按实际顺序预演二段跳、落台前起跳、短按冲刺和转身',()=>{
  const s=newRun({mode:'story',difficulty:1,seed:'穿云'},[{id:0,hero:0,name:'甲'}])
  const changes=[
    [16,B.jump],[17,0],[37,B.jump],[38,0],[90,B.jump],[91,0],
    [147,B.right],[160,B.right|B.dash],[160,B.right],[177,B.left],[188,0]
  ].map(([tick,mask],i,all)=>({tick,mask,seq:i+1,before:i?all[i-1][1]:0}))
  const states=[{...structuredClone(s),stage:s.stage}]
  let held=0
  for(let tick=1;tick<=200;tick++) {
    let pressed=0
    for(const change of changes) if(change.tick===tick) {
      pressed|=change.mask & ~held
      held=change.mask
    }
    step(s,[held|pressed],[pressed])
    states.push({...structuredClone(s),stage:s.stage})
  }
  assert.equal(states[93].players[0].floor,0)
  assert.ok(states[94].players[0].vy<0)
  for(const latency of [0,80,160]) {
    for(let tick=16;tick<=200;tick++) {
      const stamp=Math.floor((tick-1-latency*.06)/3)*3
      const age=(tick-stamp-.5)/.06-latency
      const pending=changes.filter(c=>c.tick>stamp && c.tick<=tick)
      const input=changes.findLast(c=>c.tick<=tick)!.mask
      const view=smoothFrame(states[stamp],{previous:states[stamp-3],delay:0},age,latency,0,input,pending)
      for(const key of ['x','y','floor','face','jumps','dash'] as const) {
        assert.equal(view.players[0][key],states[tick].players[0][key],latency+' 毫秒，第 '+tick+' 帧 '+key)
      }
    }
  }
})

test('连续补到两包时，同伴和地面敌人沿上一段移动，缺包时停在已知位置',()=>{
  const s=newRun({mode:'story',difficulty:1,seed:'穿云'},[
    {id:0,hero:0,name:'甲'},{id:1,hero:0,name:'乙'}
  ])
  const advance=(ticks:number)=>{
    for(let i=0;i<ticks;i++) step(s,[B.right,B.right])
    return {...structuredClone(s),stage:s.stage}
  }
  const older=advance(72)
  const previous=advance(3)
  const current=advance(3)
  const history={older,previous,delay:20}
  const early=smoothFrame(current,history,-5,80,0,B.right)
  assert.equal(early.players[1].x,(older.players[1].x+previous.players[1].x)/2)
  assert.equal(early.foes[0].x,(older.foes[0].x+previous.foes[0].x)/2)
  assert.deepEqual(early.players[0],smoothFrame(current,{previous,delay:0},-5,80,0,B.right).players[0])
  const late=smoothFrame(current,history,200,80,0,B.right)
  assert.equal(late.players[1].x,current.players[1].x)
  assert.equal(late.foes[0].x,current.foes[0].x)
})

test('同伴断线、倒下、传送或换区后，不再插入上一段的坐标',()=>{
  const s=newRun({mode:'story',difficulty:1,seed:'穿云'},[
    {id:0,hero:0,name:'甲'},{id:1,hero:0,name:'乙'}
  ])
  const frame=(t:number,x:number)=>({...s,t,players:[s.players[0],{...s.players[1],x}]})
  const older=frame(3,100)
  const previous=frame(6,108)
  const current=frame(9,116)
  const view=()=>smoothFrame(current,{older,previous,delay:20},-5,80,0,0).players[1]
  current.players[1].online=false
  assert.equal(view().x,116)
  current.players[1].online=true
  previous.players[1].hp=0
  assert.equal(view().x,116)
  previous.players[1].hp=10
  older.players[1].x=500
  assert.equal(view().x,108)
  older.players[1].x=100
  older.stage=structuredClone(s.stage)
  assert.equal(view().x,108)
})

test('联机躲避按操作送达时刻亮起预警，保留锁定点且不提前出招',()=>{
  const s=newDrill(0,1,{id:0,hero:1,name:'锚七'})
  while(!s.foes[0].wind && s.t<90) step(s,[])
  assert.equal(s.foes[0].move,0)
  while(s.foes[0].wind>30) step(s,[])
  const previous={...structuredClone(s),stage:s.stage}
  for(let i=0;i<3;i++) step(s,[])
  const boss=s.foes[0]
  assert.equal(boss.wind,27)
  for(const time of [27,3,0,-3]) danger(s,'pillar',boss,time,18,21,14)
  danger(s,'pillar',boss,12,18,21,1,0)
  const snapshot=structuredClone(s)
  const view=smoothFrame(s,{previous,delay:20},5,160,0,B.right)
  assert.equal(view.foes[0].wind,17)
  assert.equal(view.foes[0].tx,boss.tx)
  assert.equal(view.foes[0].ty,boss.ty)
  assert.deepEqual(view.dangers.map(a=>a.time),[17,1,0,-3,12])
  assert.deepEqual(s,snapshot)
})

test('队友落台才出现脚下的影子，缓冲里的冲刺和刚转身的射击各用自己的方向',()=>{
  const s=newRun({mode:'story',difficulty:1,seed:'穿云'},[
    {id:0,hero:0,name:'甲'},{id:1,hero:0,name:'乙'}
  ])
  const frame=(t:number,x:number,y:number,floor:number,face:number,dash:number)=>({
    ...s,t,players:[s.players[0],{...s.players[1],x,y,floor,face,dash}]
  })
  const older=frame(3,150,359,-1,-1,2)
  const previous=frame(6,126,372,0,-1,0)
  const current=frame(9,130,372,0,1,0)
  const view=(age:number)=>smoothFrame(current,{older,previous,delay:20},age,80,0,0).players[1]
  const mid=view(-5)
  assert.equal(mid.y,365.5)
  assert.equal(mid.floor,-1)
  assert.equal(mid.face,-1)
  assert.ok(mid.dash>0)
  assert.equal(view(20).floor,0)
  current.players[1].anim=6
  assert.equal(view(-5).face,1)
  assert.equal(view(-5).dash,0)
  assert.equal(current.players[1].floor,0)
})
