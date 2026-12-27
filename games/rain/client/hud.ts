import { contracts, heroes, regions, sidearms } from '../shared/catalog.ts'
import { pingMessage } from '../shared/combat.ts'
import { mail } from '../shared/mail.ts'
import { refinePrice } from '../shared/rewards.ts'
import { pingReadyAt, reviveGoal } from '../shared/run.ts'
import { gems, grades, pairings, relicEffect, relics, tides, type Relic, type Tide } from '../shared/relics.ts'
import { dangerLevel, living, rescueWindow, threshold, type Player, type Run } from '../shared/state.ts'
import { objective } from '../shared/stations.ts'
import { expressRoutes } from '../shared/world.ts'
import { areaSkillReady } from '../shared/weapons.ts'
import { hintKey, usingPad } from './input.ts'
import { cooldownText, dashWait, sameMark } from './guidance.ts'
import { icon } from './icons.ts'
import { courier } from './heroes.ts'
import { relicIcon } from './objects.ts'
import { book, duration, settings } from './profile.ts'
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
  const status=!p.online?'已离线':p.hp>0?`${Math.ceil(p.hp)}/${p.max}${p.shield?' +'+p.shield:''}`:
    s.waiting?'等待重连':p.revive?'救援中':'等待救援'
  return `<div class="vitals" style="--tint:${h.color}">
    <canvas width="34" height="35" data-hero="${p.hero}"></canvas><div>
    <div class="numbers"><b>${s.players.length>1?p.id+1+'P <em>'+name+'</em>':name}</b><span>${status}</span></div>
    <div class="bar"><i style="width:${Math.ceil(p.hp/p.max*100)}%"></i></div>
    <div class="xp"><i style="width:${Math.floor(s.xp/threshold(s)*100)}%"></i></div>
    </div></div>`
}

function skills(s:Run,p:Player,slot:number,numbered:boolean) {
  const h=heroes[p.hero]
  if(!p.hp) {
    const status=p.revive?'救援中':p.ping>pingReadyAt?'已呼救':`[${hintKey(slot,9)}] 呼救`
    return `<div class="rescue">${p.id+1}P · ${status}</div>`
  }
  const inRange=settings.hints && areaSkillReady(s,p)
  return `<div class="skillbar" style="--tint:${h.color}">${numbered?'<b>'+(p.id+1)+'P</b>':''}${[0,p.skill,p.ult,dashWait(p)].map((n,i)=>
    `<div class="ability ${n?'cooling':i===1 && inRange?'in-range':''}" title="${!i && p.alt?sidearms[p.hero].name:h.skills[i]??'冲刺'}">
      <span>${['普攻','战技','绝技','冲刺'][i]}</span>
      <b>${n?cooldownText(n)+'s':hintKey(slot,4+i)}</b>
    </div>`).join('')}</div>`
}

export function drawHud(s:Run,local:boolean,id:number,connection:string,watching?:Player) {
  const self=s.players.find(p=>p.id===id)??s.players[0]
  const team=local?s.players:[self]
  const duo=team.length===2
  const rescue=self.revive?'救援中 '+Math.floor(self.revive/reviveGoal*100)+'%':'等待救援'
  const spectate=s.waiting?'等待同伴重连 · '+Math.ceil((rescueWindow-s.waiting)/60)+' 秒':
    watching?rescue+' · 观战 '+(watching.id+1)+'P':''
  const map=s.stage
  const region=regions[map.region]
  const danger=dangerLevel(s)
  const bosses=s.foes.filter(e=>e.boss)
  const [,action,goal]=contracts[map.contract]
  // 联机背包的键按名称排序。按拾取记录展示最近八种，跳过已消耗的归航星。
  const tab=s.loot.filter(item=>s.bag[item]).slice(-8)
  const intro=s.time<210 && s.phase==='roam'
  // 同点的标记已经合在队伍标牌上。有人施救时也不再重复呼救。
  const notices=s.notices.filter(n=>!s.players.some(p=>{
    if(p.revive && n.text===pingMessage(p,'请求救援')) return true
    return p.mark && n.text===pingMessage(p,p.mark.title) && sameMark(s.players,p.mark).length>1
  }))
  // 同屏两人都在操作时，窄横屏只收起叠在一起的遗物效果。还剩一条就显示全文。
  const visible=s.waiting?[]:intro?notices.slice(-1):notices
  const brief=settings.touch && duo && notices.length>1 && innerWidth>innerHeight && innerHeight<=420
  const messages=visible.map(({text,color})=>{
    if(brief && /^(获得|组合)「/.test(text)) text=text.split(' · ')[0]
    return `<span style="color:${color}">${escape(text)}</span>`
  }).join('')
  let target=s.phase==='boss'?'':`<div class="objective">${objective(s)}</div>`
  if(s.trial>0) target+=`<div class="objective trial">◆ 黑潮 · 击败精英 ${2-s.trial}/2</div>`
  if(s.express) {
    const route=map.express!
    const remaining=Math.ceil((s.express.until-s.t)/60)
    target+=`<div class="objective race${remaining<=5?' last-call':''}">${expressRoutes[map.sites[route.site].value].title}　${s.express.next} / ${route.rings.length}　${remaining} 秒</div>`
  }
  const focus=watching??self
  const other=local || s.players.length===1?'':s.players.filter(p=>p!==self).map(p=>{
    const dx=p.x-focus.x,dy=p.y-focus.y
    let arrow=''
    if(p.online && Math.max(Math.abs(dx),Math.abs(dy))>=70) {
      arrow=Math.abs(dx)>Math.abs(dy)?(dx<0?'←':'→'):(dy<0?'↑':'↓')
    }
    const name=`${arrow}${p.id+1}P`
    const color=heroes[p.hero].light
    if(!living(p)) return `<span style="color:${color}">${name} ${!p.online?'离线':p.revive?'救援中':'倒下'}</span>`
    const shield=p.shield?` <b>+${p.shield}</b>`:' HP'
    return `<span class="ally" style="color:${color};--life:${Math.ceil(p.hp/p.max*100)}%">${name} ${Math.ceil(p.hp)}${shield}</span>`
  }).join('')
  const location=`<div><span class="gold">${s.drill?'演练':s.detour?'隐藏':s.black?'黑帆 '+s.depth:s.mode==='story'?s.depth+' / 5':'∞ '+s.depth}</span> · ${region.name}</div>
      <div class="clock">${duration(s.t)} <span>潮位 ${Math.floor(danger*10+1)}</span></div>`
  if(location!==lastLocation) {
    position.innerHTML=lastLocation=location
    mapButton.title=mapButton.ariaLabel=s.drill?'演练提示 · Tab':'地图与背包 · Tab'
  }
  const html=`<div class="health">${team.map(p=>vitals(p,s)).join('')}
    <div class="currency"><span>Lv. ${s.level}</span><span class="gold">◈ ${s.gold}</span><span>击败 ${s.kills}</span></div>
    ${other?'<div class="allies">'+other+'</div>':''}</div>
    <div class="task">${target}${s.phase==='roam'&&!s.charge&&!s.express?`<small>委托 · ${action}　${s.quest}/${goal}</small>`:''}
    ${connection?'<small>'+connection+'</small>':''}</div>
    ${bosses.length?`<div class="bosshp">${bosses.map(boss=>`<div class="${boss.phase===2?'rage':''}">${regions[boss.kind].boss}${boss.phase===2?' · 狂潮':''} · <span>${Math.ceil(boss.hp/boss.max*100)}%</span><div class="bar"><i style="width:${Math.max(0,boss.hp/boss.max*100)}%"></i></div></div>`).join('')}</div>`:''}
    ${s.waiting?'':!settings.touch?`<div class="actions${duo?' duo':''}">${team.map((p,i)=>skills(s,p,i,duo)).join('')}</div>`:
      duo?`<div class="actions partner">${skills(s,team[1],1,true)}</div>`:''}
    <div class="gear">${tab.map(item=>`<i style="border-color:${gems[relics[item][2]]}">${itemImage(item)}${s.bag[item]!>1?'<b>'+s.bag[item]+'</b>':''}</i>`).join('')}</div>
    <div class="notices">${messages}</div>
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

export function drawOffer(s:Run,online:boolean,wait:string,cursor:number) {
  const o=s.offer!
  const owner=s.players.find(p=>p.id===o.player)
  const price=refinePrice(s)
  const slot=online?0:o.player
  const pad=usingPad[slot]
  // 同款件数和组合会改变卡片。队友拿到无关遗物时，保留正在按下的按钮和阅读位置。
  const matches=o.items.map(item=>pairings(s.bag,item))
  const stock=o.items.map((item,i)=>item+(s.bag[item]??0)+':'+matches[i].length)
  const key=[...stock,o.rolls,o.letter,o.tide,o.player,s.players.length>1,price,pad].join('-')
  if (layer.querySelector('.offer')?.getAttribute('data-key')!==key) {
    const region=o.letter
    const letter=region===undefined?undefined:mail[region]
    const sent=region===undefined?[]:[0,1].map(i=>book.replies.includes(region*2+i) || s.replies.includes(region*2+i))
    const touch=settings.touch && slot===0 && !pad
    const keyboard=!pad && !touch
    const duo=!online && s.players.length===2
    const picker=(duo?(slot+1)+'P ':'')+escape(owner?.name??'')
    const direction=duo && keyboard?hintKey(slot,0)+' / '+hintKey(slot,1)+' ':'左右'
    const guide=touch?'轻点卡片确认':direction+'选择 · '+(pad?'A':hintKey(slot,8))+' 确认'
    layer.innerHTML=`<div class="scrim"></div><section class="sheet offer${letter?' letter':o.tide?' tide':''}" data-key="${key}">
      <h2>${o.tide?icon('endless')+'选择航线':letter?icon('mail')+letter.title:icon('star')+'挑选一件遗物'}${tool('pause','pause','游戏菜单 · Esc')}</h2>
      ${o.tide?'<p>下一座灯塔换航线，赠品本局保留。</p>':''}
      ${letter?`<p>${letter.from}</p><div class="letter-text">${letter.text}</div>`:''}
      <p>${s.players.length>1?picker+' 选择 · 全队共享':o.tide?'下一座灯塔将由双守卫镇守':letter?'寄出回信，收下赠礼':'本次航程持续生效'}</p>
      <div class="picks${letter?' replies':''}">${o.items.map((item,i)=>{
        const [name,,g]=relics[item]
        const count=s.bag[item]??0
        const effect=relicEffect(item,s,count+1)
        const shortcut=keyboard?'<kbd>'+(i+1)+'</kbd>':''
        const links=s.bag[item]?'':matches[i].map(([name,,,tip])=>
          `<span class="match">组合 · ${name}<br>${tip}</span>`).join('')
        if(o.tide) {
          const [title,tip]=tides[item as Tide]
          return `<button data-action="choose:${i}" style="--gem:#ffdb88">
            ${itemImage(item)}<strong>${title}</strong><span>${tip}</span>
            <span class="gift">赠${name}${count?' · 已有 ×'+count:''}<br>${effect}</span>${links}${shortcut}</button>`
        }
        return `<button data-action="choose:${i}" style="--gem:${gems[g]}">
          ${letter?`<b>${letter.replies[i][0]}${sent[i]&&!sent[1-i]?' <em>寄过</em>':''}</b>`:`<small>${grades[g]}</small>`}${itemImage(item)}
          <strong>${name}${count?' <em>已有 ×'+count+'</em>':''}</strong>
          <span>${effect}</span>${links}${shortcut}
          </button>`
      }).join('')}</div><div class="offer-foot">
      ${o.rolls?button('reroll','免费刷新'+(touch?'':' · '+(pad?'View':'R'))+'　×'+o.rolls):''}
      <div>${price?'<div id="wallet"><span></span><span></span></div>':''}${online?'<span id="countdown"></span>':guide}</div>
      ${price?button('refine',`<span>精选重抽 · ${price} 贝币${touch?'':' <kbd>'+(pad?'Y':'0')+'</kbd>'}</span><small>每段一次 · 保底史诗</small>`,'refine'):''}
      </div></section>`
    itemImages(layer)
  }
  const clock=layer.querySelector('#countdown')
  if(clock) clock.textContent=wait || Math.ceil(o.ttl/60)+' 秒后自动确认'
  const reroll=layer.querySelector<HTMLButtonElement>('[data-action="reroll"]')
  if(reroll) reroll.disabled=!!wait
  if(price) {
    const left=s.gold-price
    layer.querySelector<HTMLButtonElement>('.refine')!.disabled=!!wait || left<0
    const [balance,crown]=layer.querySelectorAll('#wallet span')
    balance.textContent=(s.players.length>1?'全队':'持有')+' '+s.gold+' 贝币'
    crown.textContent=s.bag.crown && left>=0 && left<400?'皇冠将降至 +'+Math.floor(left/20)*5*s.bag.crown+'%':''
  }
  const cards=layer.querySelectorAll<HTMLButtonElement>('.picks button')
  for(const card of cards) card.disabled=!!wait
  const selected=cards[cursor]
  // 切到最后一张时顺带显示刷新和倒计时。光标不动时允许手动滚动阅读。
  if(!selected.classList.contains('chosen')) {
    cards.forEach(el=>el.classList.toggle('chosen',el===selected))
    const sheet=layer.querySelector('.offer')!
    if(!cursor) sheet.scrollTop=0
    else if(cursor===cards.length-1) sheet.scrollTop=sheet.scrollHeight
    selected.scrollIntoView({block:'nearest'})
  }
}
