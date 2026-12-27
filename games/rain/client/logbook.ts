import { signatures } from '../shared/foes.ts'
import { contracts, difficulties, dispatches, endings, heroes, modes, monsters, regions, sidearms, weather } from '../shared/catalog.ts'
import { farewells, mail, prologue } from '../shared/mail.ts'
import { combos, gems, grades, relicEffect, relicIds, relicLimit, relics, tides, type Relic } from '../shared/relics.ts'
import { jobs, objective } from '../shared/stations.ts'
import { mirrorClue, siteHint } from '../shared/run.ts'
import { expressRoutes, sounds, trackHeight, type Point } from '../shared/world.ts'
import { clamp, cost, ending, living, type Run } from '../shared/state.ts'
import { creature, guardian, guardNotes } from './beasts.ts'
import { itemImage, itemImages } from './hud.ts'
import { icon } from './icons.ts'
import { chimeScore, routeTarget } from './guidance.ts'
import { cream, glint, gold, label, line, mint, rect, red, ring, type Pen } from './pixel.ts'
import { book, drillRecord, duration } from './profile.ts'
import { button, panel } from './screens.ts'
import { escape, layer } from './ui.ts'

function relicRow(item:Relic,s?:Run) {
  const bag=s?.bag
  const [name,desc,g]=relics[item]
  const count=bag?.[item]??0
  const limit=bag?relicLimit(item,bag):Infinity
  const stacks=Math.min(count,limit)
  let effect=desc
  if(s && ['leech','storm','harpoon','hammer','pearl','frost','ember'].includes(item)) {
    effect=relicEffect(item,s,stacks)
  } else if(count>1) {
    switch(item) {
      case 'anchor': effect='受到的伤害共降低约 '+((1-.72**count)*100).toFixed(1)+'%';break
      case 'key': effect='开箱费用共降低 '+stacks*12+'%';break
      case 'spring': effect='跳跃力度共提高 '+stacks*8+'%';break
      case 'sole': effect='移动速度共提高 '+stacks*9+'%';break
      case 'glass': effect='常驻暴击率 '+Math.min(100,5+stacks*7)+'%';break
      default: effect='单件 · '+desc
    }
  }
  if(count>=limit) effect+=' · 已达上限'
  const links=bag?combos.filter(([,a,b])=>item===a || item===b).map(([title,a,b,bonus])=>{
    const other=a===item?b:a
    return bag[other]?`<p class="match">${icon('check')}${title} · 与${relics[other][0]}搭配<br>${bonus}</p>`:
      `<p>搭配${relics[other][0]} → ${title}</p>`
  }).join(''):''
  return `<div class="entry"><div class="token" style="border-color:${gems[g]}">${itemImage(item)}</div><div>
    <h3 style="color:${gems[g]}">${name} <small>${bag?'×'+count:grades[g]}</small></h3><p>${effect}</p>${links}</div></div>`
}

function synergy(active:string[]) {
  return combos.map(([title,a,b,desc])=>
    `<div class="entry"><div><h3>${active.includes(title)?icon('check'):''}${title}</h3><small>${relics[a][0]} ＋ ${relics[b][0]}</small><p>${desc}</p></div></div>`).join('')
}

const achievements=()=>[
  ['整装出发','解锁六名信使的全部武器',book.mastery.length===heroes.length],
  ['第一封信','完成一趟航程',book.runs>=1],
  ['青铜钟声','击败一位守卫',book.bosses>=1],
  ['萤火接力','完成三条专递路线 · '+expressRoutes.map((v,i)=>(book.races & 1<<i?'✓ ':'')+v.title).join('、'),book.races===7],
  ['保管员','开启 20 个补给箱',book.chests>=20],
  ['远岸来客','抵达第五段航路',book.areas.includes(8)],
  ['漂流瓶','发现一处秘密',book.secrets>=1],
  ['重逢','完成一次队友救援',book.rescues>=1],
  ['行家','收集 24 种遗物',book.relics.length>=24],
  ['新搭档','触发任意遗物组合',book.combos.length>0],
  ['海洋学家','记录全部 16 种潮兽',book.foes.length===16],
  ['双星守望','在无尽模式突破双守卫，抵达第十一段',book.best>=11],
  ['世界尽头','在无尽模式抵达第十段',book.best>=10],
  ['黄昏值班员','达成结局「晚安，灯塔」',book.regularEnding],
  ['海底的声音','带着回信抵达灯塔',book.otherEnding||book.chartEnding],
  ['笔友','从每片海域寄出至少一封回信',new Set(book.replies.map(n=>Math.floor(n/2))).size===mail.length],
  ['另一种回答','读到全部 '+mail.length*2+' 种回音',book.replies.length===mail.length*2],
  ['特别来信','通关任意剧情特派',book.stamps.length>0],
  ['不休的信使','通关七种不同的剧情特派',book.stamps.length===dispatches.length-1],
  ['逐浪','征服一段黑帆航线',book.sails>0],
  ['给所有人','为回信画上完整的航线',book.chartEnding],
  ['邮路绘师','发现所有海域',book.areas.length===regions.length],
  ['传灯人','让六名信使都完成剧情',book.heroes.length===heroes.length],
  ['黄金年代','累计击败 1,000 个敌人',book.kills>=1000],
  ['失物招领','集齐 '+relicIds.length+' 件遗物',book.relics.length===relicIds.length]
] as const

function storyArt(index:number) {
  return `<div class="story-art" style="--row:${index*100/3}%" aria-hidden="true"></div>`
}

export function intro(part:number,replay:boolean) {
  const [title,opening,line,next]=prologue[part]
  const last=part===prologue.length-1
  panel('序章 · 无址信','mail',`<div class="intro">
    ${storyArt(0)}
    <div class="section-title"><h3>${title}</h3><small>${part+1} / ${prologue.length}</small></div>
    <p>${opening}</p><p>${line}</p>
    <div class="foot-actions">
      ${part?button('turn:'+(part-1),'上一页','','back'):''}
      ${!last && !replay?button('depart','跳过'):''}
      ${button(last?(replay?'back':'depart'):'turn:'+(part+1),last && replay?'返回图鉴':next,'primary',last?'check':'next')}
    </div></div>`,'medium')
}

export function archive(section=0) {
  const badges=achievements()
  const titles=['航程记录','遗物','组合','海域','潮兽','勋章','守卫']
  const guards=new Set([0,...book.areas])
  const counts=['',book.relics.length+'/'+relicIds.length,book.combos.length+'/'+combos.length,book.areas.length+'/'+regions.length,book.foes.length+'/'+monsters.length,badges.filter(b=>b[2]).length+'/'+badges.length,guards.size+'/'+regions.length]
  const nav=titles.map((name,i)=>button('archive:'+i,name,i===section?'active':'')).join('')
  let content=''
  const stats=[
    ['结束航程',book.runs],['送达灯塔',book.victories],['无尽最远',book.best+' 段'],['最快送达',book.fastest?duration(book.fastest):'—'],
    ['击败潮兽',book.kills],['击败守卫',book.bosses],['打开补给箱',book.chests],['队友救援',book.rescues],['发现秘密',book.secrets]
  ]
  const unknown=`<div class="entry unseen">${icon('lock')}<span>尚未发现</span></div>`
  if(section===0) {
    content=`<div class="records">${stats.map(([k,v])=>`<div><span>${k}</span><strong>${v}</strong></div>`).join('')}</div>
      <div class="entries"><button class="story-record" data-action="prologue">${storyArt(0)}<h3>序章 · 无址信 ${icon('play')}</h3><p>从那封多出来的信读起。</p></button>${endings.map(([name,text],i)=>[book.regularEnding,book.otherEnding,book.chartEnding][i]?
        `<div class="story-record">${storyArt(i+1)}<h3>${name}</h3><p>${text}</p></div>`:unknown).join('')}</div>`
  } else {
    let rows=''
    if(section===1) {
      const seen=book.relics.map(item=>relicRow(item)).join('')
      rows=seen+unknown.repeat(relicIds.length-book.relics.length)
    }
    if(section===2) rows=synergy(book.combos)
    if(section===3) rows=regions.map((r,i)=>book.areas.includes(i)?
      `<div class="entry region"><div class="thumb" style="background-image:url(${'art/'+['shore','storm','beyond'][Math.floor(i/4)]+'.png'});background-position:${i%2*100}% ${i%4>1?100:0}%"></div>
      <div><h3>${r.name} <small>${r.boss}</small></h3><p>${book.diary.includes(i)?r.log:'找到出发地高台上的来信以阅读。'}</p>
      ${mail[i].replies.map(([answer,,echo],j)=>book.replies.includes(i*2+j)?`<p class="echo">「${answer}」<br>${echo}</p>`:'').join('')}</div></div>`:unknown).join('')
    if(section===4) rows=monsters.map(([name,desc],i)=>book.foes.includes(i)?
      `<div class="entry"><canvas width="42" height="42" data-foe="${i}"></canvas><div><h3>${name}</h3><p>${desc}</p></div></div>`:unknown).join('')
    if(section===5) rows=badges.map(([name,goal,has])=>`<div class="entry badge ${has?'earned':''}">${icon(has?'star':'lock')}<div><h3>${name}</h3><p>${goal}</p></div></div>`).join('')
    if(section===6) rows=regions.map((r,i)=>guards.has(i)?
      `<button class="entry guard" data-action="drill:${i}">
        <canvas width="124" height="100" data-guard="${i}"></canvas>
        <div><h3>${r.boss} <small>${r.name}</small></h3><p>狂潮 · ${signatures[i]}</p>
        <span>${icon('play')} 单人演练</span></div></button>`:unknown).join('')
    content=`${section===6?'<p class="drill-tip">到访海域即可解锁对应守卫。演练只记录最快时间，不影响航程和武器解锁。</p>':''}<div class="entries">${rows}</div>`
  }
  panel('航海图鉴','book',`<div class="seg chapters">${nav}</div>
    <div class="rack" aria-label="${titles[section]}">${content}</div>`,'wide archive','back',
    `<small>${counts[section] || '随账号保存'}</small>`)
  itemImages(layer)
  for(const el of layer.querySelectorAll<HTMLCanvasElement>('.guard canvas')) {
    const c=el.getContext('2d')!
    const kind=Number(el.dataset.guard)
    c.translate(62,72)
    guardian(c,{kind,hit:0,wind:0,phase:1},0)
  }
  for(const el of layer.querySelectorAll<HTMLCanvasElement>('[data-foe]')) {
    const c=el.getContext('2d')!
    c.translate(20,34)
    creature(c,Number(el.dataset.foe),0)
  }
}

const mapSigns={target:'目标',gate:'渡口',station:'邮站',bell:'音钟 / 星盘',parcel:'滑索邮包',chest:'补给箱',fine:'精制宝箱',shop:'商店',well:'疗养泉',shrine:'祭坛'}

// 地图与图例用同样的像素标记。商店的条纹、泉水的十字和精制箱的菱形也能靠形状区分。
function mapSign(c:Pen,kind:string,x:number,y:number) {
  switch(kind) {
    case 'target': ring(c,gold,x,y,5,0,Math.PI*2,2);break
    case 'parcel':
      rect(c,'#071826',x-5,y-4,11,9)
      rect(c,gold,x-4,y-3,9,7)
      rect(c,'#ae4626',x-1,y-3,3,7)
      rect(c,cream,x-4,y,9,1)
      rect(c,'#74caff',x-3,y+4,7,2)
      break
    case 'well':
      rect(c,mint,x-1,y-4,3,9)
      rect(c,mint,x-4,y-1,9,3)
      break
    case 'shrine':
      ring(c,red,x,y-1,4)
      glint(c,cream,x,y-1,1)
      rect(c,red,x-4,y+4,9,2)
      break
    case 'shop':
      rect(c,gold,x-3,y+2,7,2)
      for(let i=0;i<5;i++) rect(c,i%2?'#ff6e76':cream,x-5+2*i,y-4,2,5)
      break
    case 'fine':
      for(let i=-4;i<=4;i++) rect(c,'#e6a1ff',x-4+Math.abs(i),y+i,9-2*Math.abs(i))
      break
    default: {
      const color=kind==='tram'?'#74caff':kind==='bell'||kind==='lens'?mint:kind==='station'?'#ea9cff':kind==='gate'?'#fb8868':kind==='chest'?gold:''
      if(color) rect(c,color,x-3,y-3,6,6)
    }
  }
}

// 联机时查看背包或打开菜单不会暂停选择。把倒计时放在滚动后仍可见的标题栏。
export function menuChoice(s:Run,id:number) {
  const o=s.offer
  const clock=layer.querySelector('.menu-choice')
  if(o?.player!==id) {
    clock?.remove()
    return
  }
  const text=(o.tide?'选航线':o.letter!==undefined?'回信':'选遗物')+' '+Math.ceil(o.ttl/60)+'秒'
  if(!clock) layer.querySelector('header')!.insertAdjacentHTML('afterbegin',button('continue',text,'menu-choice'))
  else if(clock.textContent!==text) clock.textContent=text
}

export function inventory(s:Run,id?:number) {
  const stage=s.stage
  if(s.drill) return panel('演练提示','book',`<div class="stack">
    <h3>${regions[stage.region].boss} · ${signatures[stage.region]}</h3>
    <p>守卫剩一半生命时进入狂潮。${guardNotes[stage.region]}</p>
    ${button('continue','继续演练','primary','play')}</div>`,'small')
  panel('航程','book',`<div class="section-title"><h3 class="map-area"></h3>
    <small>${id===undefined?'航程暂停':'联机中 · 战斗继续'}</small></div>
    <div class="map-task"><span></span><span class="score"></span><small class="map-quest"></small></div>
    <canvas id="map"></canvas>
    <div class="legend">${Object.entries(mapSigns).map(([kind,name])=>
      `<span><canvas width="14" height="14" data-sign="${kind}"></canvas>${name}</span>`).join('')}</div>
    <div class="map-shops"></div>
    <div class="map-notes"></div>
    <div class="pack"></div>`,'wide inventory','back',
    `<div class="seg">${button('jump:map','地图')}${button('jump:pack','背包')}</div>`)
  for(const canvas of layer.querySelectorAll<HTMLCanvasElement>('.legend canvas')) {
    mapSign(canvas.getContext('2d')!,canvas.dataset.sign!,7,7)
  }
  drawMap(s,id)
}

export function drawMap(s:Run,id?:number) {
  const el=layer.querySelector<HTMLCanvasElement>('#map')
  if(!el) return
  const stage=s.stage
  const [quest,action,goal]=contracts[stage.contract]
  const sail=stage.sites.find(o=>o.kind==='sail')
  // 清场后不再刷敌。未接过或暂停的黑潮仍能补做击败类委托。
  const hunt=!s.charge && (stage.contract===5 || s.phase==='clear' && [0,2].includes(stage.contract))
  const trial=stage.sites.find((o,i)=>o.kind==='trial' && !s.found.includes(i))
  const race=stage.express
  const note=chimeScore(s,'潮音谱')
  const area=layer.querySelector<HTMLElement>('.map-area')!
  const title=regions[stage.region].name+' · '+weather[stage.weather][0]
  if(area.textContent!==title) area.textContent=title
  const [task,score,contract]=layer.querySelectorAll('.map-task > *')
  const text=objective(s)+(s.express?'　金环 '+s.express.next+'/'+race!.rings.length+' · '+Math.ceil((s.express.until-s.t)/60)+' 秒':'')
  if(task.textContent!==text) task.textContent=text
  if(score.textContent!==note) score.textContent=note
  const reward=s.phase==='clear' && hunt && !trial && !s.trial && !s.foes.length?'已无敌人':cost(s,30)+' 贝币 + 稀有或更好的遗物'
  const progress=s.charge?`${quest} · 已完成`:
    `<span>${quest} · ${action} ${s.quest} / ${goal}</span><span class="gold">${reward}</span>`
  if(contract.innerHTML!==progress) contract.innerHTML=progress
  // 和图里的条纹摊位一一对应。队友买走一件后，地图和价目一起更新。
  const shops=stage.sites.filter((o,i)=>o.kind==='shop' && !s.found.includes(i)).sort((a,b)=>a.x-b.x)
  const market=layer.querySelector<HTMLElement>('.map-shops')!
  const prices=shops.length?`<span class="gold">${s.players.length>1?'全队':'持有'} ${s.gold} 贝币</span>`+
    shops.map((o,i)=>{
      const name=shops.length===1?'商店':i?'右店':'左店'
      return `<span>${name}　<span style="color:${gems[relics[o.item!][2]]}">${siteHint(s,s.players[0],o)[1]}</span></span>`
    }).join(''):''
  if(market.innerHTML!==prices) market.innerHTML=prices
  const notes=layer.querySelector<HTMLElement>('.map-notes')!
  const details=`${s.detour && s.readNote?`<p>倒影碑 · ${mirrorClue(s)}　<span class="dials">星盘 · ${s.lens.map(i=>sounds[i]).join('、')}</span></p>`:''}
    ${s.rule?`<p class="daily-effect">特派 · ${dispatches[s.rule].join('　')}</p>`:''}
    ${s.tide?`<p class="daily-effect">${tides[s.tide].join(' · ')}　至下一座灯塔</p>`:''}
    ${stage.partner>=0 && s.phase==='roam'?`<p>双守卫 · ${regions[stage.region].boss} 与 ${regions[stage.partner].boss}</p>`:''}
    ${!s.detour && s.phase==='roam' && s.station.lit<3?'<p>点亮三座邮站可获得史诗或传说遗物。</p>':''}
    ${s.phase==='clear' && sail?`<p>左侧高台 · 黑帆前往${regions[sail.value].name}，潮位更高，起点可拿史诗补给。</p>`:''}
    ${race && !s.found.includes(race.site)?`<p class="daily-effect">萤火专递 · ${expressRoutes[stage.sites[race.site].value].title}　${s.express?'穿过金环可恢复冲刺和一次空中跳跃，队友可以接力。':'在高台的萤火旗接单，限时穿环可得史诗或传说遗物。'}</p>`:''}
    ${s.airmail.length?`<p>空中邮路 · 已收 ${s.airmail.length} / 3 只邮包${s.airmail.length<3?'，可乘反向滑索补收。':'，奖励已送达。'}</p>`:''}
    ${s.vaultSeen||s.charts||s.letters?`<p>星图 ${Math.min(s.charts,3)} / 3　·　海底回信 ${s.letters} 封${s.vaultSeen&&s.lights!==15?'　·　藏星舱内的四盏灯彼此相连。':''}</p>`:''}`
  if(notes.innerHTML!==details) notes.innerHTML=details

  // 队友也能拾取遗物。只换背包内容，保留地图和面板滚动位置。
  const pack=layer.querySelector<HTMLElement>('.pack')!
  const bag=s.depth+JSON.stringify(s.bag)
  if(pack.dataset.bag!==bag) {
    pack.dataset.bag=bag
    const items=s.loot.filter(item=>s.bag[item]).reverse()
    pack.innerHTML=`<div class="section-title"><h3>携带遗物　${items.length} 种</h3>${items.length?'<small>最近获得的在前</small>':''}</div>${items.length?
      '<div class="entries">'+items.map(i=>relicRow(i,s)).join('')+'</div>':
      '<p>打开补给箱或完成委托以获得遗物。</p>'}`
    itemImages(pack)
  }

  const w=el.clientWidth,h=el.clientHeight
  if(el.width!==w || el.height!==h) {el.width=w;el.height=h}
  const c=el.getContext('2d')!
  const sx=(w-24)/stage.width
  const sy=(h-48)/530
  const mapX=(x:number)=>12+x*sx
  const mapY=(y:number)=>24+y*sy
  c.clearRect(0,0,w,h)
  for(const p of stage.ground) if(p.kind!=='cave') rect(c,p.kind==='ground'?'#b3c9ce':'#638693',mapX(p.x),mapY(p.y),p.w*sx,p.kind==='ground'?3:2)
  const track=stage.track
  for(let x=track[0].x;x<track[1].x;x+=1/sx) rect(c,'#74caff',mapX(x),mapY(trackHeight(track,x)-37),2,2)
  // 邮包贴着滑索上方。小地图中滑索可能穿过高台和萤火旗，让邮包往上挪一格。
  for(const [i,x] of stage.parcels.entries()) {
    if(s.airmail.includes(i)) continue
    const u=mapX(x),rail=mapY(trackHeight(track,x)-37)
    let v=rail-5
    for(const o of stage.sites) {
      if(Math.abs(mapX(o.x)-u)<12) v=Math.min(v,mapY(o.y)-(o.kind==='express'?21:15))
    }
    v=Math.max(27,v)
    rect(c,'#74caff',u,v,1,rail-v)
    mapSign(c,'parcel',u,v)
  }
  for(const [i,o] of stage.sites.entries()) {
    if(s.found.includes(i)) continue
    // 读过的倒影碑不再占一个星盘标记，留下从左至右三座可以旋转的星盘。
    if(o.kind==='lens' && !o.value && s.readNote) continue
    if(o.kind==='lamp' && s.vaultSeen) rect(c,s.lights & 1<<o.value?mint:'#8f6e65',mapX(o.x)-2,mapY(o.y)-3,5,5)
    mapSign(c,o.kind==='chest' && o.value===2?'fine':o.kind,mapX(o.x),mapY(o.y)-5)
  }
  if(race && !s.found.includes(race.site)) {
    const flag=stage.sites[race.site]
    const x=mapX(flag.x),y=mapY(flag.y)
    rect(c,cream,x-1,y-15,2,16)
    rect(c,gold,x,y-15,9,6)
    if(s.express) for(const [i,mark] of race.rings.entries()) {
      if(i<s.express.next) continue
      glint(c,i===s.express.next?gold:mint,mapX(mark.x),mapY(mark.y)-5,i===s.express.next?7:4)
    }
  }

  // 目标在地图上沿，信使在下沿。编号按横坐标排布，为右侧队友留出位置。
  const self=s.players.find(p=>p.id===id)
  const watch=self && living(self)?self:s.players.find(living)??s.players[0]
  const targets:{aim:Point,name:string,slot?:number,alternative?:boolean}[]=s.phase==='boss'?
    s.foes.filter(e=>e.boss && e.hp>0).map(aim=>({aim,name:regions[aim.kind].boss})):[routeTarget(s,watch)]
  if(id===undefined && s.players.length===2 && s.phase!=='boss' && s.players.every(living)) {
    const other=routeTarget(s,s.players[1])
    if(other.aim!==targets[0].aim) {
      targets[0].slot=1
      targets.push({...other,slot:2})
    }
  }
  // 尚未接单时可以挑邮站。保留原目标的金圈和分屏编号，其余任务沿用邮站颜色。
  const choosing=s.phase==='roam' && s.station.active<0 && !s.express
  if(choosing) {
    for(const [i,site] of stage.sites.entries()) {
      if(site.kind!=='station' || s.found.includes(i)) continue
      const name=site.value===0?'守护10秒':jobs[site.value]
      const target=targets.find(t=>t.aim===site)
      if(target) target.name=name
      else targets.push({aim:site,name,alternative:true})
    }
  }
  if(trial && (s.pausedTrial || hunt) && (s.phase==='clear' || choosing)) {
    const name=s.pausedTrial?'黑潮 '+(2-s.pausedTrial)+'/2':'黑潮精英'
    targets.push({aim:trial,name,alternative:true})
    glint(c,'#ea9cff',mapX(trial.x),mapY(trial.y)-5,5)
  }
  if(s.phase==='clear' && sail) {
    targets.push({aim:sail,name:'黑帆',alternative:true})
    glint(c,'#ea9cff',mapX(sail.x),mapY(sail.y)-5,5)
  }
  for(const mark of s.station.marks) glint(c,gold,mapX(mark.x),mapY(mark.y)-5,5)
  // 三座邮站和黑潮同屏时，窄屏也要放得下四个标签。
  const half=Math.min(36,Math.floor(((w-3)/targets.length-3)/2))
  let next=3
  for(const [i,{aim,name,slot,alternative}] of targets.sort((a,b)=>a.aim.x-b.aim.x).entries()) {
    const x=mapX(aim.x),y=mapY(aim.y)-5
    const u=clamp(x,next+half,w-half-3-(targets.length-i-1)*(half*2+3))
    next=u+half+3
    const color=alternative?'#ea9cff':gold
    line(c,color,u,21,x,y-9)
    if(!alternative) ring(c,gold,x,y,9,0,Math.PI*2,2)
    rect(c,alternative?'#31243f':'#4b3521',u-half,3,half*2,18)
    label(c,slot?slot+'P '+name:name,u,12,color,slot && half<35?10:12)
  }
  next=3
  for(const [i,p] of [...s.players].sort((a,b)=>a.x-b.x).entries()) {
    const x=mapX(p.x),y=mapY(p.y)-5
    const color=!p.online?'#85939f':!p.hp?'#ff8884':heroes[p.hero].light
    if(p.mark && p.online) {
      const u=mapX(p.mark.x),v=mapY(p.mark.y)
      rect(c,cream,u,v-19,2,19)
      rect(c,color,u+2,v-19,12,8)
    }
    const u=clamp(x,next+26,w-29-(s.players.length-i-1)*55)
    next=u+29
    line(c,color,u,h-24,x,y+5)
    rect(c,'#193344',u-26,h-22,52,19)
    rect(c,color,u-26,h-24,52,2)
    label(c,(p.id+1)+'P'+(!p.online?' 离线':!p.hp?' 待救':p===self?' 我':''),u,h-12,color)
    glint(c,cream,x,y,5)
    if(!p.hp) {
      rect(c,color,x-5,y-1,11,3)
      rect(c,color,x-1,y-5,3,11)
    } else rect(c,color,x-2,y-2,5,5)
  }
}

export function pause(s:Run,roomCode?:string) {
  const region=regions[s.stage.region]
  if(s.drill) return panel('演练暂停','pause',`<div class="stack">
    <h3>${region.boss} · ${difficulties[s.difficulty].name}</h3>
    ${button('continue','继续演练','primary','play')}${button('retry','再练一次','','port')}
    ${button('inventory','演练提示','','book')}${button('settings','游戏设置','','gear')}
    ${button('drillBack','返回守卫图鉴','','back')}</div>`,'small pause-sheet')
  const task=roomCode?'房间码 '+roomCode+' · 联机战斗仍在继续':objective(s)
  panel(roomCode?'游戏菜单':'航程暂停','pause',`<div class="stack">
    <div class="voyage"><h3>${region.name} · 第 ${s.depth} 段 · ${duration(s.t)}</h3>
      <div>${task}</div>
      <small>${modes[s.mode]}${s.rule?' · '+dispatches[s.rule][0]:''} · 种子 ${escape(s.seed)}</small></div>
    ${button('continue','继续航程','primary','play')}${roomCode?button('saveExit','保存并离开','','back'):''}
    ${button('inventory','地图与背包','','book')}${button('settings','游戏设置','','gear')}
    ${button('help','操作指南','','mail')}${roomCode?button('copy','复制邀请链接','','copy'):''}
    ${roomCode?button('abandon','放弃席位','danger'):button('saveExit','保存并返回标题','','back')}</div>`,roomCode?'small pause-sheet online':'small pause-sheet')
}

export function result(s:Run,network:boolean,host:boolean,id:number) {
  const won=s.phase==='won'
  const [name,text]=endings[ending(s)]
  if(s.drill) {
    const self=s.players[0]
    const k=s.stage.region
    return panel(won?'演练成功':'演练结束',won?'star':'port',`<div class="stack">
      <h3>${regions[k].boss} · ${difficulties[s.difficulty].name}</h3>
      <p>${self.name} · ${self.alt?sidearms[self.hero].name:heroes[self.hero].skills[0]}</p>
      <div class="records">
        <div>本次用时<strong>${(s.t/60).toFixed(2)} 秒</strong></div>
        <div>造成伤害<strong>${Math.round(self.damage)}</strong></div>
        <div>最快击败<strong>${drillRecord(k,s.difficulty,self.hero,!!self.alt)}</strong></div>
      </div>
      <p>${signatures[k]} · ${guardNotes[k]}</p>
      <div class="foot-actions">${button('drillBack','返回守卫图鉴','','back')}${button('retry','再练一次','primary','play')}</div>
      </div>`,'medium','drillBack')
  }
  const self=s.players.find(p=>p.id===id)
  panel(won?name:'航程中断',won?'mail':'port',`<div class="stack end">
    ${!self?'<p>这是队友的航程。你未参加这一轮，图鉴和战绩不变。</p>':
      won?`${storyArt(ending(s)+1)}<p>${text}</p><p class="epilogue">${farewells[self.hero]}</p>`:`<p>${regions[s.stage.region].name}的潮水淹没了邮路。豆灯把信收进防水袋，等着下一次出发。</p>`}
    <div class="records">${[['航程',s.depth+' 段'],['用时',duration(s.t)],['击败',s.kills],['守卫',s.bosses],['秘密',s.secrets],['遗物',Object.values(s.bag).reduce((a,b)=>a+b,0)]].map(([k,v])=>`<div>${k}<strong>${v}</strong></div>`).join('')}</div>
    ${s.players.map(p=>`<p>${escape(p.name)} · ${p.alt?sidearms[p.hero].name:heroes[p.hero].skills[0]}　伤害 ${Math.round(p.damage)}　击败 ${p.kills}　救援 ${p.rescues}</p>`).join('')}
    <p>种子 ${escape(s.seed)}${s.rule?' · '+dispatches[s.rule][0]:''}${network&&!host?' · 等待房主返回准备室':''}</p>
    <div class="foot-actions">${button(network?'leave':'home',network?'退出房间':'返回标题','','back')}
    ${network?(host?button('again','返回准备室','primary','online'):''):button('retry','重新出发','primary','play')}</div>
    </div>`,'medium','resultBack')
}
