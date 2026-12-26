import { contracts, heroes, regions, sidearms } from '../shared/catalog.ts'
import { mail } from '../shared/mail.ts'
import { pingReadyAt } from '../shared/run.ts'
import { gems, grades, pairings, relics, tides, type Relic, type Tide } from '../shared/relics.ts'
import { dangerLevel, living, rescueWindow, threshold, type Player, type Run } from '../shared/state.ts'
import { objective } from '../shared/stations.ts'
import { expressRoutes } from '../shared/world.ts'
import { hintKey, updateTouch } from './input.ts'
import { interaction } from './guidance.ts'
import { icon } from './icons.ts'
import { courier } from './heroes.ts'
import { relicIcon } from './objects.ts'
import { duration, settings } from './profile.ts'
import { escape, hud, layer, tool } from './ui.ts'
import { button } from './screens.ts'

let last='',lastLocation=''
hud.innerHTML=`<div class="readout"></div><div class="status">
  <div class="location"></div>${tool('inventory','book','地图与背包 · Tab')}${tool('pause','pause','游戏菜单 · Esc')}
  </div>`
const readout=hud.querySelector<HTMLElement>('.readout')!
const position=hud.querySelector<HTMLElement>('.location')!
const mapButton=hud.querySelector<HTMLButtonElement>('[data-action="inventory"]')!
export function itemImage(item:Relic) {
  return `<canvas width="10" height="10" data-relic="${item}"></canvas>`
}
export function itemImages(el:HTMLElement) {
  for(const pic of el.querySelectorAll<HTMLCanvasElement>('canvas[data-relic]')) {
    relicIcon(pic.getContext('2d')!,pic.dataset.relic as Relic,5,5)
  }
}

function vitals(p:Player,s:Run) {
  const h=heroes[p.hero]
  const name=s.players.length>1?escape(p.name):h.name
  const status=p.online?(p.hp>0?`${Math.ceil(p.hp)} / ${p.max}${p.shield?' +'+p.shield:''}`:'等待救援'):'已离线'
  return `<div class="vitals" style="--tint:${h.color}">
    <canvas width="34" height="35" data-hero="${p.hero}"></canvas><div>
    <div class="numbers"><b>${s.players.length>1?p.id+1+'P  ':''}${name}</b><span>${status}</span></div>
    <div class="bar"><i style="width:${Math.ceil(p.hp/p.max*100)}%"></i></div>
    <div class="xp"><i style="width:${Math.floor(s.xp/threshold(s)*100)}%"></i></div>
    </div></div>`
}

function skills(p:Player,slot:number) {
  const h=heroes[p.hero]
  if(!p.hp) {
    const status=p.revive?'救援中':p.ping>pingReadyAt?'已呼救':`[${hintKey(slot,9)}] 呼救`
    return `<div class="rescue">${p.id+1}P · ${status}</div>`
  }
  return `<div class="skillbar" style="--tint:${h.color}">${[0,p.skill,p.ult,p.cd].map((n,i)=>
    `<div class="ability ${n?'cooling':''}" title="${!i && p.alt?sidearms[p.hero].name:h.skills[i]??'冲刺'}">
      <span>${['普攻','战技','绝技','冲刺'][i]}</span>
      <b>${n?(n/60).toFixed(1)+'s':hintKey(slot,4+i)}</b>
    </div>`).join('')}</div>`
}

export function drawHud(s:Run,local:boolean,id:number,connection:string) {
  const self=s.players.find(p=>p.id===id)??s.players[0]
  const team=local?s.players:[self]
  const watching=!local && !self.hp?s.players.find(living):undefined
  const spectate=s.waiting?'等待同伴重连 · '+Math.ceil((rescueWindow-s.waiting)/60)+' 秒':
    watching?'等待救援 · 观战 '+(watching.id+1)+'P':''
  const map=s.stage
  const region=regions[map.region]
  const danger=dangerLevel(s)
  const bosses=s.foes.filter(e=>e.boss)
  const [quest,,goal]=contracts[map.contract]
  const tab=Object.keys(s.bag) as Relic[]
  const intro=s.time<210 && s.phase==='roam'
  let target=s.phase==='boss'?'':`<div class="objective">${objective(s)}</div>`
  if(s.express) {
    const route=map.express!
    const remaining=Math.ceil((s.express.until-s.t)/60)
    target+=`<div class="objective race${remaining<=5?' last-call':''}">${expressRoutes[map.sites[route.site].value].title}　${s.express.next} / ${route.rings.length}　${remaining} 秒</div>`
  }
  const other=!local && s.players.length>1?s.players.filter(p=>p!==self).map(p=>`<span style="color:${heroes[p.hero].light}">${p.id+1}P ${living(p)?Math.ceil(p.hp)+' HP':p.online?'倒下':'离线'}</span>`).join(''):''
  if(settings.touch) updateTouch(self,s.players.length>1,interaction(s,self)?.action??'')
  const location=`<div><span class="gold">${s.drill?'演练':s.detour?'隐藏':s.black?'黑帆 '+s.depth:s.mode==='story'?s.depth+' / 5':'∞ '+s.depth}</span> · ${region.name}</div>
      <div class="clock">${duration(s.t)} <span>潮位 ${Math.floor(danger*10+1)}</span></div>`
  if(location!==lastLocation) {
    position.innerHTML=lastLocation=location
    mapButton.title=mapButton.ariaLabel=s.drill?'演练提示 · Tab':'地图与背包 · Tab'
  }
  const html=`<div class="health">${team.map(p=>vitals(p,s)).join('')}
    <div class="currency"><span>Lv. ${s.level}</span><span class="gold">◈ ${s.gold}</span><span>击败 ${s.kills}</span></div>
    ${other?'<div class="allies">'+other+'</div>':''}</div>
    <div class="task">${target}${s.phase==='roam'&&!s.charge&&!s.express?`<small>${quest}　${s.quest}/${goal}</small>`:''}
    ${connection?'<small>'+connection+'</small>':''}</div>
    ${bosses.length?`<div class="bosshp">${bosses.map(boss=>`<div class="${boss.phase===2?'rage':''}">${regions[boss.kind].boss}${boss.phase===2?' · 狂潮':''} · ${Math.ceil(boss.hp/boss.max*100)}%<div class="bar"><i style="width:${Math.max(0,boss.hp/boss.max*100)}%"></i></div></div>`).join('')}</div>`:''}
    ${!settings.touch?`<div class="actions">${team.map((p,i)=>skills(p,i)).join('')}</div>`:''}
    <div class="gear">${tab.slice(-8).map(item=>`<i style="border-color:${gems[relics[item][2]]}">${itemImage(item)}${s.bag[item]!>1?'<b>'+s.bag[item]+'</b>':''}</i>`).join('')}</div>
    <div class="notices">${(intro?s.notices.slice(-1):s.notices).map(n=>`<span style="color:${n.color}">${escape(n.text)}</span>`).join('')}</div>
    ${intro?`<div class="chapter"><b>${map.region>=9?'秘密航线':s.black?'黑帆航线 '+s.depth:s.mode==='story'?'第 '+s.depth+' 章':'无尽航线 '+s.depth}</b>
       <strong>${region.name}</strong><span>${region.line}</span></div>`:''}
    ${spectate && s.phase!=='lost'?`<div class="spectate">${spectate}</div>`:''}
    ${self.hp>0 && settings.hints && !settings.touch && !s.express && s.depth===1 && !s.detour && s.time>211 && s.time<1100 && !bosses.length && s.notices.length<2?
      `<div class="tips">${hintKey(0,0)} / ${hintKey(0,1)} 移动　${hintKey(0,2)} 二段跳　${hintKey(0,4)} 按住射击　${hintKey(0,8)} 交互</div>`:''}`
  if (last===html) return
  last=html
  readout.innerHTML=html
  for (const face of hud.querySelectorAll<HTMLCanvasElement>('[data-hero]')) {
    courier(face.getContext('2d')!,Number(face.dataset.hero),16,34,0)
  }
  itemImages(hud)
}

export function drawOffer(s:Run,online:boolean) {
  const o=s.offer!
  const owner=s.players.find(p=>p.id===o.player)
  const letter=o.letter===undefined?undefined:mail[o.letter]
  const key=o.items.join(',')+'-'+o.rolls+'-'+o.letter+'-'+o.tide+'-'+o.player+'-'+s.loot.length
  if (layer.querySelector('.offer')?.getAttribute('data-key')!==key) {
    layer.innerHTML=`<div class="scrim"></div><section class="sheet offer" data-key="${key}">
      <h2>${o.tide?icon('endless')+'选择下一轮航线':letter?icon('mail')+letter.title:icon('star')+'挑选一件遗物'}</h2>
      ${o.tide?'<p>航线效果持续到下次击败灯塔守卫，附赠的遗物会保留。</p>':''}
      ${letter?`<p>${letter.from}</p><div class="letter-text">${letter.text}</div>`:''}
      <p>${s.players.length>1?escape(owner?.name??'')+' 选择 · 全队共享':o.tide?'下一座灯塔将由双守卫镇守':letter?'寄出回信，收下赠礼':'本次航程持续生效'}</p>
      <div class="picks${letter?' replies':''}">${o.items.map((item,i)=>{
        const [name,desc,g]=relics[item]
        const links=s.bag[item]?'':pairings(s.bag,item).map(([name,,,tip])=>
          `<span class="match">组合 · ${name}<br>${tip}</span>`).join('')
        if(o.tide) {
          const [title,tip]=tides[item as Tide]
          return `<button data-action="choose:${i}" style="--gem:#ffdb88">
            ${itemImage(item)}<strong>${title}</strong><span>${tip}<br>赠送 · ${name}</span>${links}<kbd>${i+1}</kbd></button>`
        }
        return `<button data-action="choose:${i}" style="--gem:${gems[g]}">
          ${letter?`<b>${letter.replies[i][0]}</b>`:`<small>${grades[g]}</small>`}${itemImage(item)}<strong>${name}</strong>
          <span>${desc}</span>${links}<kbd>${i+1}</kbd>${s.bag[item]?'<em>已有 ×'+s.bag[item]+'</em>':''}
          </button>`
      }).join('')}</div><div class="offer-foot">${o.rolls?button('reroll','刷新 · R　×'+o.rolls):''}
      ${online?'<span id="countdown"></span>':'<span>左右选择 · 交互键确认</span>'}</div></section>`
    itemImages(layer)
  }
  layer.querySelectorAll('.picks button').forEach((el,i)=>el.classList.toggle('chosen',o.cursor===i))
  const clock=layer.querySelector('#countdown')
  if(clock) clock.textContent=Math.ceil(o.ttl/60)+' 秒后自动确认'
}
