import assert from 'node:assert/strict'
import test from 'node:test'
import { newRun } from '../shared/run.ts'

test('旧图鉴重看跨房结算不重复，回到准备室再出发才算下一轮',async()=>{
  const log={lastRound:'QAD24-1',runs:1,chests:1,kills:8}
  const textContent=JSON.stringify({id:1,saves:{log},matches:['WEX67','QAD24']})
  // 按页面会话的格式读写图鉴，测试不访问在线账号。
  Object.assign(globalThis,{
    document:{getElementById:()=>({textContent}),createElement:()=>({style:{},remove(){}})},
    location:{pathname:'/rain/'},localStorage:{getItem:()=>null},
    addEventListener(){},setInterval(){},matchMedia:()=>({matches:false}),fetch:async()=>({ok:true})
  })
  const { player, readSave }=await import('#platform/session')
  const { logRun }=await import('../client/profile.ts')
  const s=newRun({mode:'story',seed:'潮汐',difficulty:2},[{id:0,name:'澈',hero:0}])
  s.phase='lost'
  s.stats.chests=1
  s.kills=5
  logRun(s,true,'WEX67-1')
  player.matches=['QAD24']
  s.kills=8
  logRun(s,true,'QAD24-1')
  const totals=()=>{
    const {runs,chests,kills}=readSave<typeof log>('log')!
    return [runs,chests,kills]
  }
  assert.deepEqual(totals(),[2,2,13])
  logRun(s,true,'QAD24-2')
  logRun(s,true,'QAD24-2')
  assert.deepEqual(totals(),[3,3,21])
  assert.deepEqual(readSave<{rounds:string[]}>('log')!.rounds,['QAD24-2'])
})
