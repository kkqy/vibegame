import test from 'node:test'
import assert from 'node:assert/strict'
import { wiring, type ObjectKind } from '../shared/world.ts'
import { B, ending, type Run } from '../shared/state.ts'
import { focusSite, newDrill, newRun, step } from '../shared/run.ts'
import { stationGoal, waypoint } from '../shared/stations.ts'
import { advanceFoes, spawn, signatures } from '../shared/foes.ts'
import { regions } from '../shared/catalog.ts'

// 只读战局、只发按键，沿三条不同路线走完故事。全程不改角色位置、战利品或敌人生命。
for(const goal of [0,1,2]) test('仅凭信使的按键走到结局「'+['晚安，灯塔','归航','明天的邮路'][goal]+'」',()=>{
  const s=newRun({mode:'story',seed:'晨光',difficulty:1},[{name:'澈',hero:0,id:0}])
  const p=s.players[0]
  let climbed=false,readMirror=false
  const missions=new Set<number>()
  function controls(s:Run) {
    if (s.offer) return B.one
    let buttons=B.fire
    if(s.phase==='boss') {
      const boss=s.foes.find(e=>e.boss)!
      const dx=boss.x-p.x
      if (Math.abs(dx)>103) buttons|=dx>0?B.right:B.left
      if (p.floor>=0 && s.t%49<4 || p.vy>0 && p.jumps && boss.y<p.y-90) buttons|=B.jump
      if (!p.ult) buttons|=B.ult
      if (!p.cd && Math.abs(dx)<62) buttons|=B.dash
      if (!p.skill) buttons|=B.skill
      return buttons
    }
    const o=focusSite(s,p)
    const {sites,vault,puzzle}=s.stage
    const site=(kind:ObjectKind,n?:number)=>sites.find(a=>a.kind===kind && (n===undefined||n===a.value))!
    const job=sites[s.station.active]
    const chart=vault && goal===2 && s.depth<=3 && s.lights!==15 && !job && s.station.lit>=stationGoal(s)
    let target=waypoint(s,p)
    if(s.detour && !s.letters) {
      if(!readMirror) target=site('lens',0)
      else if(!s.solved) target=site('lens',1+puzzle.slice(0,3).reverse().findIndex((v,i)=>s.lens[i]!==v))
      else target=site('altar')
    } else if(!s.detour && s.depth===1 && goal && !s.readNote) target=site('note')
    else if(chart) {
      if(!s.vaultSeen) target=vault
      else for(let set=1;set<16;set++) {
        const lights=wiring.reduce((m,w,i)=>set&(1<<i)?m^w:m,s.lights)
        if(lights===15) {
          target=site('lamp',wiring.findIndex((_,i)=>set&(1<<i)))
          break
        }
      }
    } else if(!s.detour && s.depth===1 && goal && !s.solved && !job && s.station.lit>=stationGoal(s)) {
      target=site('bell',puzzle[s.progress])
    }
    if(p.input&B.use) return buttons
    if(o && (o===target && o.kind!=='station'||o.kind==='chest' && (!o.value||s.gold>65)||o.kind==='well' && p.hp<p.max*.8)) {
      if(o.kind==='lens' && !o.value) readMirror=true
      return B.use
    }
    if (o?.kind==='station' && s.station.active===-1 && s.station.lit<stationGoal(s)) {
      missions.add(o.value)
      climbed=false
      return B.use
    }
    if (s.station.marks.includes(target)) {
      const stair=s.stage.ground.find(b=>b.y<job.y && Math.abs(b.x+b.w/2-job.x)<119 && b.kind!=='ground')!
      if(p.floor>=0) climbed=p.y<=stair.y
      if(stair.y>target.y+56 && !climbed) target={x:stair.x+stair.w/2,y:stair.y}
    }
    const dx=target.x-p.x,dy=target.y-p.y
    const tile=s.stage.ground[p.floor]
    if(s.foes.some(e=>Math.abs(e.x-p.x)<142) && !p.skill) buttons|=B.skill
    if(job?.value===0) return buttons
    if(job?.value===1) return buttons | (Math.abs(dx)>85 ? dx>0 ? B.right : B.left : 0)
    if(Math.abs(dx)>4) buttons|=dx>0?B.right:B.left
    if(tile) {
      const edge=dx>0?tile.x+tile.w-p.x:p.x-tile.x
      if(Math.abs(dx)<12 && target===vault) buttons|=B.down
      else if(Math.abs(dx)<31 && dy>16 && tile.kind!=='ground') buttons|=B.down
      else if(tile.kind==='cave' && !chart || Math.abs(dx)<180 && dy<-30 || Math.abs(dx)>edge && edge<30) buttons|=B.jump
    } else if (p.jumps && p.vy>0 && (dy<-12 || p.y>410 && !chart)) buttons|=B.jump
    return buttons
  }
  for(let i=0;i<60*300 && s.phase!=='lost' && s.phase!=='won';i++) step(s,[controls(s)])
  assert.equal(s.phase,'won','第 '+s.depth+' 章 · '+s.phase+' · 横坐标 '+p.x)
  assert.equal(s.bosses,goal?6:5)
  assert.equal(ending(s),goal)
  assert.equal(missions.size,3)
  assert.ok(s.stats.chests>0)
})

test('十一场演练直接迎战对应守卫，胜利不结算航程战利品或解锁武器',()=>{
  for(const region of regions.keys()) {
    const s=newDrill(region,0,{name:'澈',hero:0,id:0,alt:true})
    assert.equal(s.phase,'boss')
    assert.equal(s.stage.region,region)
    assert.equal(s.foes[0].kind,region)
    const p=s.players[0]
    for(let i=0;i<60*85 && s.phase==='boss';i++) {
      const boss=s.foes.find(e=>e.boss)!
      const dx=boss.x-p.x
      const move=Math.abs(dx)>76?dx>0?B.right:B.left:0
      const dodge=i%77===0?B.jump:i%116===4?B.dash:0
      step(s,[B.fire|move|dodge|(!p.skill?B.skill:0)|(!p.ult?B.ult:0)])
    }
    assert.equal(s.phase,'won',regions[region].boss)
    assert.equal(s.bosses,1)
    assert.deepEqual(s.stats.mastery,[])
    assert.deepEqual(s.loot,[])
  }
})

test('每位守卫半血时先预警再出招，同一次狂潮不会重复叠加',()=>{
  const patterns=new Set<string>()
  for (const kind of regions.keys()) {
    const s=newRun({mode:'story',seed:'回声',difficulty:1},[{name:'朔',hero:4,id:0}])
    s.phase='boss'
    const p=s.players[0]
    p.x=s.stage.goal
    p.y=s.stage.sites.find(o=>o.kind==='gate')!.y
    const boss=spawn(s,kind,p.x+119,p.y-65,true)
    boss.hp=boss.max/2
    advanceFoes(s)
    assert.equal(boss.phase,2)
    assert.ok(s.notices.at(-1)!.text.endsWith(signatures[kind]))
    assert.ok(s.dangers.length && s.dangers.every(a=>a.time>=60))
    patterns.add(JSON.stringify(s.dangers))
    const count=s.dangers.length
    for(let i=0;i<40;i++) advanceFoes(s)
    assert.equal(s.dangers.length,count)
    assert.ok(boss.wind>0)
  }
  assert.equal(patterns.size,regions.length)
})
