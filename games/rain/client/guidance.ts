import { focusSite, rescueTarget, reviveGoal, siteCost, siteHint } from '../shared/run.ts'
import { living, passingParcel, type Player, type Run } from '../shared/state.ts'
import { waypoint } from '../shared/stations.ts'
import { siteNames, type Point } from '../shared/world.ts'

export function routeTarget(s:Run,p:Player) {
  const aim=waypoint(s,p)
  const active=s.stage.sites[s.station.active]
  const name=active?['信号区','邮袋','邮戳'][active.value]:s.express?'金环':
    'kind' in aim && typeof aim.kind==='string'?siteNames[aim.kind]:'目标'
  return {aim,name,active}
}

// 滑索上只能收件，落地后优先施救。触屏按钮与画面使用同一条提示。
export function interaction(s:Run,p:Player) {
  if(!living(p)) return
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
  const height=site.kind==='gate'?105:site.kind==='station'?73:64
  const missing=siteCost(s,site)-s.gold
  const text=siteHint(s,site)
  if(missing>0) return {target:site,action:'',text:text+'（差 '+missing+'）',height}
  return {target:site,action:'交互',text,height}
}

export function edgeDirection(at:Point,x:number,y:number,w:number,h:number) {
  const dx=at.x-x,dy=at.y-y
  if(dx<13) return 'left'
  if(dx>w-13) return 'right'
  if(dy<17) return 'up'
  if(dy>h-4) return 'down'
}
