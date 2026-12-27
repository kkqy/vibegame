import assert from 'node:assert/strict'
import test from 'node:test'
import { snapshot, type ServerPacket } from '../shared/protocol.ts'
import { newRun, step } from '../shared/run.ts'
import { B } from '../shared/state.ts'

async function connect(id:number) {
  const textContent=JSON.stringify({id:1,saves:{},matches:[]})
  Object.assign(globalThis,{
    document:{getElementById:()=>({textContent}),createElement:()=>({style:{}})},
    location:new URL('http://localhost/rain/'),sessionStorage:{setItem(){},removeItem(){}},
    window:{setInterval(){}},addEventListener(){},
    WebSocket:class {static OPEN=1;readyState=1;send(){}close(){}}
  })
  const {Connection}=await import('../client/network.ts')
  const room=new Connection(()=>{})
  room.open({type:'resume',code:'QAD24'})
  const receive=(packet:ServerPacket)=>room.socket!.onmessage!(new MessageEvent('message',{data:JSON.stringify(packet)}))
  const welcome=()=>receive({type:'welcome',code:'QAD24',id})
  welcome()
  return {room,receive,welcome}
}

test('队友重连补发同一帧或延迟突降时，保留本机跑跳和短按冲刺',async()=>{
  const {room,receive}=await connect(0)
  const s=newRun({mode:'story',difficulty:1,seed:'穿云'},[
    {id:0,hero:0,name:'甲'},{id:1,hero:1,name:'乙'}
  ])
  const sync=()=>receive({type:'state',frame:snapshot(s),ack:[1,0]})
  const delta=(ack:number)=>{
    const {t,time,uid,rng,waiting,players,foes,bullets,fx,dangers,drops,offer}=s
    const station=s.station.active>=0?{station:s.station}:{}
    receive({type:'delta',frame:{t,time,uid,rng,waiting,players,foes,bullets,fx,dangers,drops,offer,...station},ack:[ack,0]})
  }
  s.players[1].online=false
  room.latency=160
  sync()
  const initial=room.run!
  room.input(B.right)
  for(let i=0;i<3;i++) step(s,[B.right])
  delta(1)
  assert.deepEqual(room.run,s)
  assert.equal(initial.t,0)
  assert.equal(room.run!.stage,initial.stage)
  const now=room.arrived+20
  room.input(B.right|B.jump,now)
  const before=room.display(now)
  assert.ok(before.players[0].x>s.players[0].x+20 && before.players[0].vy<0)
  s.players[1].online=true
  sync()
  const after=room.display(now)
  assert.ok(after.players[1].online)
  assert.deepEqual(after.players[0],before.players[0])
  receive({type:'pong',stamp:performance.now()-45})
  assert.deepEqual(room.display(now).players[0],before.players[0])
  room.input(B.right|B.dash,now+1)
  room.input(B.right,now+1)
  assert.ok(room.display(now+1).players[0].dash>0)
  for(let i=0;i<3;i++) step(s,[B.right])
  delta(room.seq)
  assert.deepEqual(room.pending,[])
  assert.ok(room.predictionLatency>=160-1000/60 && room.predictionLatency<160)
  s.station.active=2
  sync()
  s.station.signal=45
  delta(room.seq)
  assert.equal(room.run!.station.signal,45)
  s.station.active=-1
  s.pausedTrial=1
  sync()
  delta(room.seq)
  assert.equal(room.run!.pausedTrial,1)
  delete s.pausedTrial
  s.trial=1
  sync()
  assert.equal(room.run!.pausedTrial,undefined)
  assert.equal(room.run!.trial,1)
  room.close()
})

test('按下施救后画面还没更新，收到获救快照也不能把这次交互当成开箱',async()=>{
  const {room,receive}=await connect(3)
  const s=newRun({mode:'endless',difficulty:2,seed:'归队27'},
    [0,1,2,1].map((hero,id)=>({id,hero,name:'信使'})))
  const sync=()=>receive({type:'state',frame:snapshot(s),ack:[0,0,0,0]})
  const down=s.players[2]
  down.hp=0
  down.revive=73
  sync()
  room.display(room.arrived)
  step(s,[0,B.use])
  assert.ok(down.hp>0)
  sync()
  let mask=0
  room.socket!.send=raw=>{mask=JSON.parse(String(raw)).mask}
  room.input(B.use)
  assert.equal(mask,B.use|B.rescueOnly)
  step(s,[0,0,0,mask],[0,0,0,mask])
  room.display(room.arrived)
  room.input(B.use|B.fire)
  step(s,[0,0,0,mask])
  assert.equal(s.offer?.player,undefined)
  room.input(0)
  step(s,[])
  room.input(B.use)
  step(s,[0,0,0,mask])
  assert.equal(s.offer?.player,3)
  room.close()
})

test('选卡不被较早的光标回执重置，重抽未扣款或断线重连也能继续选',async()=>{
  const {room,receive,welcome}=await connect(1)
  const s=newRun({mode:'endless',difficulty:1,seed:'纸9'},[
    {id:0,hero:0,name:'甲'},{id:1,hero:1,name:'乙'}
  ])
  s.depth=6
  s.gold=630
  s.offer={player:1,items:['prism','oil','stamp'],floor:1,rolls:0,ttl:900,cursor:0}
  const sync=(ack:number)=>receive({type:'state',frame:snapshot(s),ack:[42,ack]})
  sync(0)
  room.input(B.cursor*2)
  room.input(B.cursor*3)
  assert.equal(room.offerCursor,2)
  s.offer.cursor=1
  sync(1)
  assert.equal(room.offerCursor,2)
  s.offer.cursor=2
  sync(2)
  room.input(B.refine)
  room.input(0)
  s.gold=580
  sync(2)
  assert.equal(room.refreshSeq,3)
  sync(4)
  assert.equal(room.refreshSeq,0)
  assert.deepEqual(room.run!.offer,s.offer)
  s.offer.rolls=1
  sync(2)
  room.input(B.reroll)
  assert.equal(room.refreshSeq,5)
  welcome()
  assert.equal(room.offerWait,'正在重连…','确认归队时画面上还是断线前的旧卡')
  sync(0)
  assert.equal(room.offerWait,'')
  assert.equal(room.refreshSeq,0)
  room.close()
})

test('准备室连续换人后立即查看新武器，不被较早的消息切回',async()=>{
  const {room,receive,welcome}=await connect(1)
  const lobby=(hero:number,alt=false,ready=false)=>receive({type:'lobby',lobby:{
    code:'QAD24',mode:'story',difficulty:1,seed:'纸9',host:0,round:0,underway:false,
    crew:[
      {id:0,hero:0,name:'甲',online:true,ready:true},
      {id:1,hero,alt,name:'乙',online:true,ready}
    ]
  }})
  const gear=()=>{
    const p=room.lobby!.crew[1]
    return [p.hero,p.alt,p.ready]
  }
  lobby(0,false,true)
  room.select(1,false)
  assert.deepEqual(gear(),[1,false,false])
  room.select(0,false)
  room.select(0,true)
  lobby(1)
  lobby(0)
  assert.deepEqual(gear(),[0,true,false])
  lobby(0,true)
  lobby(0,true,true)
  assert.deepEqual(gear(),[0,true,true])
  room.select(2,false)
  welcome()
  lobby(0,true)
  assert.deepEqual(gear(),[0,true,false])
  room.close()
})
