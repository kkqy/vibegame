import { focusSite, melody, rescueTarget, reviveGoal, shrineCost, siteCost, siteHint } from '../shared/run.ts'
import { pairings, relicEffect, relicLimit } from '../shared/relics.ts'
import { B, clamp, distance, living, passingParcel, type Enemy, type Player, type Run } from '../shared/state.ts'
import { jobs, letterBox, stampSteps, stationGoal, waypoint } from '../shared/stations.ts'
import { siteNames, type Point } from '../shared/world.ts'

// 剩两帧时按键还不能施放，冷却结束前不显示 0.0。
export function cooldownText(frames:number) {
  return frames?Math.max(.1,frames/60).toFixed(1):''
}

// 朔的破风突袭不消耗普通冲刺，但突袭途中也不能再次冲刺。
export function dashWait(p:Player) {
  return Math.max(p.cd,p.dash)
}

// 两侧同伴来回跑动时，除非有人开始施救或明显更近，否则不来回切镜头。
export function spectateTarget(s:Run,self:Player,watching?:number) {
  let target:Player|undefined
  let closest=Infinity
  for(const p of s.players) {
    if(!living(p)) continue
    if(self.revive && (p.input&B.use) && !p.ride && s.offer?.player!==p.id && rescueTarget(s,p)===self) return p
    const gap=distance(self,p)-(p.id===watching?120:0)
    if(gap<closest) {
      target=p
      closest=gap
    }
  }
  return target
}

export function routeTarget(s:Run,p:Player) {
  const aim=waypoint(s,p)
  const active=s.stage.sites[s.station.active]
  const name=active?['信号区','邮袋','邮戳'][active.value]:s.express?'金环':
    'kind' in aim && typeof aim.kind==='string'?siteNames[aim.kind]:'目标'
  return {aim,name,active}
}

// 邮站和渡口上方常有商店或引路灯。只在脚下确实能穿台、横向已对准时提示下落。
export function aboveGoal(s:Run,p:Player,aim:Point) {
  return 'kind' in aim && (aim.kind==='station' || aim.kind==='gate') && s.station.active<0 &&
    living(p) && !p.ride && p.floor>=0 && s.stage.ground[p.floor].kind!=='ground' &&
    Math.abs(p.x-aim.x)<=34 && p.y<aim.y-29 && !rescueTarget(s,p)
}

// 最后一枚在高台上时，原地二段跳可能够不到。只给仍在下方的信使标出中层。
export function stampLanding(s:Run,targets:Player[]) {
  if(s.station.marks.length!==1) return
  const post=s.stage.sites[s.station.active]
  const [mid,top]=stampSteps(s,post)
  if(s.station.marks[0].y<top.y && targets.some(p=>living(p) && p.y>mid.y && p.y<=post.y && Math.abs(p.x-post.x)<112)) return mid
}

// 四音的最后一声可能要再敲同一座钟。三座钟都亮了，也要能看出还差几声。
export function chimeScore(s:Run,title:string) {
  if(s.detour || !(s.readNote || s.progress || s.solved)) return ''
  return title+' '+s.progress+'/'+s.stage.puzzle.length+' · '+melody(s,'→')
}

// 滑索上只能收件，落地后优先施救。触屏按钮与画面使用同一条提示。
export function interaction(s:Run,p:Player) {
  if(!living(p) || s.offer?.player===p.id) return
  if(p.ride) {
    const ready=passingParcel(s,p)>=0
    return {target:p,action:ready?'收件':'',text:ready?'收取邮包':'邮包 '+s.airmail.length+'/3',height:64}
  }
  const down=rescueTarget(s,p)
  if(down) {
    const progress=down.revive?' '+Math.floor(down.revive/reviveGoal*100)+'%':''
    return {target:down,action:'施救',text:'按住施救 '+(down.id+1)+'P'+progress,height:66}
  }
  if(s.phase==='boss') return
  const site=focusSite(s,p)
  if(!site || site===s.stage.sites[s.station.active]) return
  const height=site.kind==='gate'?84:site.kind==='station'?73:64
  let [action,text]=siteHint(s,p,site)
  const missing=siteCost(s,site)-s.gold
  if(action && missing>0) {
    action=''
    text+='（差 '+missing+'）'
  }
  // 先提示钱不够、邮站未接通等条件，只有能操作的设施才需要等同伴。
  const departure=site.kind==='gate' || site.kind==='sail' || site.kind==='secret' && s.solved
  const pending=s.offer
  if(action && pending && (departure || site.kind==='chest' || site.kind==='diary') &&
    s.players.some(q=>q.id===pending.player && q.online)) {
    const type=pending.tide?'航线':pending.letter!==undefined?'回信':'遗物'
    const wait='等 '+(pending.player+1)+'P 选'+type+' · '+Math.ceil(pending.ttl/60)+' 秒后自动确认'
    return {target:site,action:'',text:wait,height}
  }
  if(site.kind==='chest' && site.value===2) {
    return {target:site,action,text,detail:'三选一 · 至少一件稀有或更好',height:80}
  }
  if(site.kind==='shrine' && action) {
    const hp=Math.ceil(p.hp)
    return {target:site,action,text,detail:'生命 '+hp+'→'+(hp-shrineCost(p)),height:80}
  }
  if(site.kind==='bell' && action) {
    const detail=chimeScore(s,'已敲')
    if(detail) return {target:site,action,text,detail,height:80}
  }
  if(site.kind==='tram' && s.airmail.length<3) {
    return {target:site,action,text,detail:'收齐得史诗或传说遗物',height:80}
  }
  if(site.kind==='station' && action && s.station.lit>=stationGoal(s)) {
    const detail='再点亮'+(3-s.station.lit)+'站得史诗或传说遗物'
    return {target:site,action,text:'可选 · '+jobs[site.value],detail,height:80}
  }
  const trial=s.trial>0 || !!s.pausedTrial
  if(action && departure && s.phase==='clear' && s.detour && s.solved && letterBox(s)) {
    const detail=trial?'离开会放弃黑潮挑战和回信':'离开会错过右侧的回信'
    return {target:site,action,text,detail,height}
  }
  if(action && departure && (trial || s.express)) {
    const task=trial && s.express?'黑潮和专递':trial?'黑潮挑战':'萤火专递'
    const detail=s.phase==='clear'?'离开会放弃'+task:
      trial && s.express?'黑潮暂停 · 专递需重接':trial?'黑潮暂停 · 战后可继续':'专递中断 · 战后可重接'
    return {target:site,action,text,detail,height}
  }
  if(site.kind==='gate' && s.phase==='clear' && s.stage.sites.some(o=>o.kind==='sail')) {
    return {target:site,action,text,detail:'左上黑帆 · 精英更多，首箱保底史诗',height}
  }
  if(site.kind==='shop') {
    const item=site.item!
    const count=s.bag[item]??0
    const combo=!count && pairings(s.bag,item)[0]
    const note=combo?'组合「'+combo[0]+'」':count?'已有 ×'+count:''
    const detail=relicEffect(item,s,Math.min(count+1,relicLimit(item,s.bag)))
    return {target:site,action,text,detail,note,height:80}
  }
  return {target:site,action,text,height}
}

export function edgeDirection(at:Point,x:number,y:number,w:number,h:number) {
  const dx=at.x-x,dy=at.y-y
  if(dx<13) return 'left'
  if(dx>w-13) return 'right'
  if(dy<17) return 'up'
  if(dy>h-4) return 'down'
}

// 同格的编号横向排开，脚下的待救或离线提示另排一行。保持角色本身的坐标和席位顺序。
export function playerTags(players:Player[],left:number,width:number) {
  const rows:{members:Player[],gap:number}[]=[]
  const visible=players.filter(p=>p.x>=left && p.x<=left+width).sort((a,b)=>a.x-b.x)
  for(const p of visible) {
    const gap=living(p)?24:64
    const row=rows.find(r=>gap===r.gap && r.members.some(q=>Math.abs(q.y-p.y)<20))
    if(row) row.members.push(p)
    else rows.push({members:[p],gap})
  }
  return rows.flatMap(({members,gap})=>{
    let start=gap/2
    return members.map((p,i)=>{
      // 两个编号相挤时各让一半，贴边时给右侧余下的编号留够宽度。
      let x=p.x-left
      for(let j=i+1;j<members.length;j++) x=Math.min(x,(p.x+members[j].x-(j-i)*gap)/2-left)
      x=clamp(x,start,width-(members.length-i-.5)*gap)
      start=x+gap
      return {p,x,width:gap}
    })
  })
}

// 标在同一处的设施合并编号，不合并同名但位置不同的集合点。
export function sameMark(players:Player[],at:NonNullable<Player['mark']>) {
  return players.filter(p=>living(p) && p.mark?.x===at.x && p.mark.y===at.y && p.mark.title===at.title)
}

// 任意精英都计入挑战。每个方向只指向最近的一只，带邮袋的精英沿用主任务标记。
export function trialDirections(s:Run,watch:Player,x:number,y:number,w:number,h:number) {
  const edges=new Map<string,Enemy>()
  for(const e of s.foes) {
    if(!e.elite || e.hp<=0 || e.id===s.station.target) continue
    const side=edgeDirection(e,x,y,w,h)
    if(!side) continue
    const prev=edges.get(side)
    if(!prev || distance(watch,e)<distance(watch,prev)) edges.set(side,e)
  }
  return edges.values()
}
