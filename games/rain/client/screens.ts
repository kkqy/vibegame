import { player } from '#platform/session'
import { difficulties, dispatches, dispatchId, heroes, modes, regions, sidearms } from '../shared/catalog.ts'
import { baseSpeed } from '../shared/motion.ts'
import { skillCooldown } from '../shared/weapons.ts'
import type { Lobby } from '../shared/protocol.ts'
import type { Run, Seat, Voyage } from '../shared/state.ts'
import { makeStage } from '../shared/world.ts'
import { mix } from './audio.ts'
import { signatures } from '../shared/foes.ts'
import { guardNotes } from './beasts.ts'
import { courier } from './heroes.ts'
import { icon, type Icon } from './icons.ts'
import { book, drillRecord, duration, keyLabels, keyName, settings } from './profile.ts'
import { escape, layer, tool } from './ui.ts'

export type Setup = Voyage & { kind:'single'|'duo'|'create'|'join'|'drill', guardian:number, crew:number[], alts:boolean[], slot:number, code:string }

export function button(action:string,text:string,style='',glyph?:Icon) {
  return `<button data-action="${action}" class="btn ${style}">${glyph?icon(glyph):''}${text}</button>`
}

export function panel(title:string,glyph:Icon,content:string,style='',back='back',extra='') {
  layer.innerHTML=`<div class="scrim"></div><section class="sheet ${style}">
    <header><h2>${icon(glyph)}${title}</h2>${extra}${tool(back,'close','返回')}</header>${content}</section>`
}

function faces() {
  for (const el of layer.querySelectorAll<HTMLCanvasElement>('canvas[data-face]')) {
    const c=el.getContext('2d')!
    courier(c,Number(el.dataset.face),16,34,0)
  }
}

export function animatePreview(t:number) {
  const el=layer.querySelector<HTMLCanvasElement>('.roster [aria-pressed=true] canvas')
  if (!el) return
  const c=el.getContext('2d')!
  c.clearRect(0,0,el.width,el.height)
  courier(c,Number(el.dataset.face),16,34,settings.reduced?0:t*.057)
}

function roster(hero:number,alt:number,action='pick') {
  return `<div class="roster">${heroes.map((h,i)=>`<button aria-label="${h.name} · ${h.role}" data-action="${action}:${i}"
     aria-pressed="${i===hero}" style="--hero:${h.color}"><canvas width="34" height="36" data-face="${i}"></canvas>
     <span>${h.name}</span>${alt===i?'<b>◆</b>':''}</button>`).join('')}</div>`
}

function armoryButton(index:number,alt=false) {
  const name=alt?sidearms[index].name:heroes[index].skills[0]
  return button('armory','武器箱<span> · '+name+'</span>','toolbox','port')
}

export function setupRule(s:Setup) {
  // 演练和待加入的房间不沿用上次出发时的特派。
  return s.kind==='drill'||s.kind==='join'?0:dispatchId(s.seed.trim())
}

export function heroStats(s:Setup) {
  const index=s.crew[s.slot], h=heroes[index], rule=setupRule(s)
  return `<div class="stats"><span>生命 <strong>${h.hp}</strong></span><span>移速 <strong>${baseSpeed(index,rule)}</strong></span></div>
    <p class="cooldowns"><span>战技冷却 ${skillCooldown(index,rule)/60} 秒</span> <span>绝技冷却 ${h.ult/60} 秒</span></p>`
}

export function heroSheet(s:Setup) {
  panel('信使档案','single',`<div class="picker">${preview(s)}
    ${button('back','返回选人','primary','back')}</div>`,'small hero-sheet')
}

function portrait(index:number) {
  return `<div class="avatar" style="background-position:${index%3*50}% ${index<3?0:100}%"></div>`
}

function preview(s:Setup) {
  const index=s.crew[s.slot], h=heroes[index], alt=s.alts[s.slot]
  return `<div class="preview" style="--hero:${h.color}">
    <div class="portrait">${portrait(index)}</div>
    <div class="bio"><h3>${h.name}<span>${h.role}</span></h3><p>${h.story}</p>
      <div class="hero-values">${heroStats(s)}</div>
      <button data-action="heroSheet" class="hero-more">${icon('book')} 技能详情</button></div>
    </div>
    <div class="skill-list">${h.skills.map((name,i)=>`<div><em>${['普攻','战技','绝技'][i]}</em><strong>${!i && alt?sidearms[index].name:name}</strong><span>${!i && alt?sidearms[index].tip:h.tips[i]}</span></div>`).join('')}</div>`
}

export function daily(s:Setup) {
  const date=new Date().toISOString().slice(0,10)
  const seed='特派·'+date
  const [name,desc]=dispatches[dispatchId(seed)]
  const record=book.dispatch[seed+s.mode+s.difficulty]
  panel('今日特派','star',`<div class="stack dispatch">
    <small>${date}　·　每天按世界时零点更换</small>
    <h3>${name}</h3><p>${desc}</p>
    <div class="letter-text">${modes[s.mode]}　·　${difficulties[s.difficulty].name}
    <br>个人最佳　${record?s.mode==='story'?duration(record):record+' 段':'暂无记录'}</div>
    <p>今天的地图和规则对所有队伍相同。可以反复游玩，保留最好成绩。</p>
    ${button('takeDay:'+date,'使用特派种子','primary','check')}
    ${button('back','返回选人','','back')}</div>`,'small')
}

export function setup(s:Setup) {
  const team=s.kind==='duo', network=s.kind==='create'||s.kind==='join', joining=s.kind==='join'
  const hero=s.crew[s.slot]
  const rule=setupRule(s)
  const date=s.seed.trim().slice(3)
  const drill=s.kind==='drill'
  const name={single:'单人启程',duo:'本地双人',create:'创建房间',join:'加入房间',drill:'守卫演练'}[s.kind]
  const slot=team? `<div class="seg compact">${s.crew.map((h,i)=>button('slot:'+i,`${i+1}P · ${heroes[h].name}`,s.slot===i?'active':'')).join('')}</div>`:'<h3>选择信使</h3>'
  const fields=network?`<div class="inline"><span>你的呼号</span><b>${escape(player.name)}</b></div>`:''
  const difficulty=`<div><h3>难度</h3><div class="seg">${difficulties.map((d,i)=>button('diff:'+i,d.name,s.difficulty===i?'active':'')).join('')}</div>
        <p>${difficulties[s.difficulty].hint}</p></div>`
  panel(name,team?'duo':network?'online':'single',
  `<div class="setup-grid">
    <div class="picker"><div class="section-title">${slot}<small>${team?(settings.touch?'1P 触屏　2P 键盘或手柄':'切换玩家，分别选人'):'6 名信使'}</small></div>
      ${roster(hero,team?s.crew[1-s.slot]:-1)}${preview(s)}
      ${drill?'<p>单人练习，使用初始装备。保留当前航程。</p>':''}</div>
    <div class="route">
      ${fields}
      ${drill?`<div class="drill-info"><h3>${regions[s.guardian].boss} · ${signatures[s.guardian]}</h3>
        <p>${guardNotes[s.guardian]}</p></div>${difficulty}
        <div><h3>最快击败 · ${drillRecord(s.guardian,s.difficulty,hero,s.alts[s.slot])}</h3></div>`:
      joining?`<label class="code-field"><span>房间码</span><input id="code" maxlength="5" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${escape(s.code)}" placeholder="ABCDE"></label><p>输入房主分享的五位房间码。</p>`:
      `<div><h3>航线</h3>
      <div class="seg modes">${button('mode:story','剧情模式',s.mode==='story'?'active':'','mail')}${button('mode:endless','无尽模式',s.mode==='endless'?'active':'','endless')}</div>
      <p>${s.mode==='story'?'穿过五片海域，为最后的灯塔送信。':'每五段选择新航线。第十段起迎战双守卫。'}</p></div>
      ${difficulty}
      <div class="inline seed-row">${rule?`<span>${date===new Date().toISOString().slice(0,10)?'今日特派':date}</span>`:'<label for="seed">地图种子</label>'}
        ${rule?`<strong>${dispatches[rule][0]}</strong>`:`<input id="seed" maxlength="24" value="${escape(s.seed)}" autocomplete="off" placeholder="留空随机">`}
        ${rule?button('freeSeed','自选'):button('daily','今日','today','star')}</div>`}
      <div class="foot-actions">${button('help','操作指南','','book')}${button('launch',drill?'开始演练':network?name:'开始航程','primary','play')}</div>
    </div>
  </div>`,'wide setup','back',armoryButton(hero,s.alts[s.slot]))
  faces()
  animatePreview(0)
}

type Progress=Pick<Run,'depth'|'phase'|'t'|'detour'|'black'>
type VoyageEntry=Voyage & {code:string,seat:number,played:boolean,crew:Seat[],run:Progress|null}

function voyageButton(s:Run|VoyageEntry,index:number) {
  const local='players' in s
  const run=local?s:s.run
  const action=local?'resume:'+index:'reconnect:'+s.code
  const badge=local?(s.players.length===1?'单人':'双人'):s.code
  const self=local?s.players[0]:s.crew.find(p=>p.id===s.seat)!
  const companions=local?'':s.crew.filter(p=>p!==self).map(p=>`<span>${escape(p.name)}</span>`).join('、')
  const names=local?s.players.map(p=>heroes[p.hero].name).join('、'):(self.id+1)+'P '+heroes[self.hero].name
  let place='准备室'
  let phase=''
  if(run) {
    const region=local?s.stage.region:makeStage(s.seed,s.mode,run.depth,run.detour,run.black).region
    phase={roam:'',boss:'守卫战',clear:'待启航',lost:'已中断',won:'已送达'}[run.phase]
    if(!local && !s.played && (run.phase==='won'||run.phase==='lost')) phase+=' · 你未参加'
    place=regions[region].name+' · 第 '+run.depth+' 段'
  }
  const note=[phase,companions && '队友 '+companions,'种子 '+escape(s.seed)].filter(Boolean).map(s=>'<span>'+s+'</span>').join('')
  return button(action,`
    <canvas width="34" height="36" data-face="${self.hero}"></canvas>
    <span>${place}</span><b>${escape(badge)}</b>
    <small>${names}　${s.mode==='story'?'剧情':'无尽'}·${difficulties[s.difficulty].name}</small>
    <small class="time">${run?duration(run.t):''}</small>
    <small class="crew-note">${note}</small>`,'voyage-slot')
}

export function chooseVoyage(voyages:Run[]) {
  panel('继续航程','play',`<div class="stack voyages">${voyages.map(voyageButton).join('')}</div>`,'voyage-list')
  faces()
}

export async function online() {
  panel('联机合作','online',`
    <div class="stack voyages">${player.matches.map(code=>button('reconnect:'+code,'重返房间 · '+escape(code),'','play')).join('')}</div>
    <p>最多 4 人同行，全员离线后航程暂停。</p>
    <div class="seg">${button('create','创建房间',player.matches.length?'':'primary','port')}${button('join','加入房间','','online')}</div>`,'voyage-list')
  // 先用随页面送来的房间码，等自己的航程摘要返回后再补充详情。
  const list=layer.querySelector<HTMLElement>('.voyages')!
  const entries:VoyageEntry[]|null=await fetch('/api/rain/voyages').then(r=>r.ok?r.json():null).catch(()=>null)
  if(!entries || !list.isConnected) return
  const focused=list.querySelector<HTMLElement>(':focus')?.dataset.action
  player.matches=entries.map(e=>e.code)
  layer.querySelector('[data-action="create"]')!.classList.toggle('primary',entries.length===0)
  list.innerHTML=entries.map(voyageButton).join('')
  faces()
  if(focused) list.querySelector<HTMLButtonElement>(`[data-action="${focused}"]`)?.focus()
}

export function lobby(info:Lobby,id:number) {
  const self=info.crew.find(p=>p.id===id)!
  const rule=dispatchId(info.seed)
  const host=info.host===id
  const crew=[0,1,2,3].map(i=>{
    const m=info.crew.find(m=>m.id===i)
    return m?`<div class="member">${portrait(m.hero)}
      <span>${escape(m.name)}${m.id===id?'（你）':''}</span>
      <small>${m.alt?sidearms[m.hero].name:heroes[m.hero].skills[0]}</small><em>${!m.online?'掉线':m.id===info.host?'房主':m.ready?'已准备':'准备中'}</em></div>`:'<div class="member empty">等待信使</div>'
  }).join('')
  // 队友换人时只更新席位，保留本人正按住的按钮。
  const key=[info.code,self.hero,!!self.alt,host,self.ready].join('-')
  const current=layer.querySelector<HTMLElement>('.lobby')
  if(current?.dataset.self===key) {
    current.querySelector('.crew')!.innerHTML=crew
    return
  }
  panel('出航准备','online',`<div class="lobby" data-self="${key}">
    <div class="lobby-info">
      <div class="room-code"><span>房间码</span><strong>${info.code}</strong>${tool('copy','copy','复制邀请链接')}</div>
      <div><p><span>${modes[info.mode]} · ${difficulties[info.difficulty].name}</span>　<span>种子 ${escape(info.seed)}</span></p>
        ${rule?`<p class="daily-effect">${dispatches[rule].join('　')}</p>`:''}</div>
    </div>
    <div class="crew">${crew}</div>
    ${roster(self.hero,-1,'switchHero')}
    <div class="foot-actions">${button('leave','退出房间','','back')}
      ${button(host?'start':'ready',host?'开始航程':self.ready?'取消准备':'准备就绪','primary',host?'play':'check')}</div>
    </div>`,'medium ready-room','leave',armoryButton(self.hero,self.alt))
  faces()
}

export function controls(edit:boolean) {
  const commands = ['左摇杆 ←','左摇杆 →','A','十字键 ↓','X / RT','Y','RB','B / LB','上键','LT']
  const rows=keyLabels.map((label,i)=> `<tr><td>${label}</td>${[0,1].map(k=>`<td>${edit?button('bind:'+k+':'+i,keyName(settings.keys[k][i]),'binding'):'<kbd>'+keyName(settings.keys[k][i])+'</kbd>'}</td>`).join('')}<td>${commands[i]}</td></tr>`)
  panel(edit?'修改按键':'操作指南','book',`<div class="instructions">
    <table><thead><tr><th>动作</th><th>1P</th><th>2P</th><th>手柄</th></tr></thead><tbody>${rows.join('')}</tbody></table>
    <div class="notes">${edit?'<p>选中要修改的按键，然后按下新键。按 Esc 取消。</p>'+button('resetKeys','恢复默认按键'):
    `<h3>追着潮水向东</h3><p>在红色邮站接任务。第一章点亮一座，之后每章点亮两座。敲响东边的大钟，击败守卫再启程。</p>
    <h3>战斗与探索</h3><p>按住普攻自动瞄准。空中可再跳一次，冲刺时短暂无敌。下落能穿过平台。</p>
    <p>高台上有双向滑索。经过金色邮包时按交互收件，收齐三只可得史诗或传说遗物。</p>
    <p>本地双人时，触屏按键控制 1P。一只手柄由 2P 使用，两只手柄按连接顺序分配。</p>
    <p>靠近队友按住交互施救。标记附近设施可以招呼队友，倒下时也能呼救。贝币、经验和遗物全队共享。</p>
    <p>按 <kbd>Tab</kbd> 查看地图和背包，按 <kbd>Esc</kbd> 打开菜单。单人可用空格跳跃。</p>`}
    ${button('back','返回','primary','back')}</div></div>`,'medium guide')
}

export function preferences() {
  const toggles: [keyof typeof settings,string][]=[
    ['auto','自动普攻'],['hints','操作提示'],['numbers','伤害数字'],['shake','屏幕震动'],['reduced','减少动态效果'],['touch','触屏按键']
  ]
  panel('游戏设置','gear',`<div class="settings">
    ${(['music','sound'] as const).map(k=>`<label>${k==='music'?'背景音乐':'游戏音效'}<input type="range" min="0" max="100" id="${k}" value="${mix[k]}"><output>${mix[k]}%</output></label>`).join('')}
    <div class="options">${toggles.map(([id,title])=>`<button aria-pressed="${settings[id]}" data-action="toggle:${id}">${title}<b>${settings[id]?'开':'关'}</b></button>`).join('')}</div>
    <div class="foot-actions">${button('keys','修改按键')}${button('help','操作指南','','book')}${button('back','完成','primary','check')}</div>
    </div>`,'medium','back',tool('mute',mix.muted?'mute':'sound',mix.muted?'恢复声音':'静音'))
}
