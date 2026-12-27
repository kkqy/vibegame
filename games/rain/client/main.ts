import { returnToLobby } from '#platform/session'
import { armory, practiceFrame } from './armory.ts'
import { dispatchId, heroes, sidearms } from '../shared/catalog.ts'
import { roomAlphabet } from '../shared/protocol.ts'
import { choose } from '../shared/rewards.ts'
import { newDrill,newRun,step } from '../shared/run.ts'
import { B,cursorMask,type Run } from '../shared/state.ts'
import { cue,mix,playScene,refreshAudio,track,unlockAudio } from './audio.ts'
import { dashWait } from './guidance.ts'
import { drawHud,drawOffer } from './hud.ts'
import { clearInput,padCommand,press,readInput,release,showTouch,touchControls,usingPad } from './input.ts'
import { archive,drawMap,intro,inventory,menuChoice,pause,result } from './logbook.ts'
import { Connection,ticket } from './network.ts'
import { book, defaults,logRun,save,saved,saveSettings,settings,voyages } from './profile.ts'
import { drawRun } from './render.ts'
import { animatePreview,button,chooseVoyage,controls,daily,heroSheet,heroStats,lobby,online,panel,preferences,setup,setupRule,type Setup } from './screens.ts'
import { field,home,hud,layer,quick,scene,toast,toolbar,windFrame } from './ui.ts'

type Page = 'home'|'setup'|'online'|'connecting'|'lobby'|'play'|'settings'|'help'|'keys'|'archive'|'pause'|'inventory'|'end'|'replace'|'heroSheet'|'daily'|'armory'|'prologue'|'voyages'|'abandon'
let page:Page='home'
const stack:Page[]=[]
const choiceMenus:Page[]=['pause','inventory','settings','keys','help']
let options:Setup={kind:'single',guardian:0,mode:'story',difficulty:1,seed:'',crew:[0,1],alts:[false,false],slot:0,code:''}
let run:Run|null=null
let tab=0,part=0
let onlineGame=false
let rebinding:number[]|null=null
let lastTime=performance.now(),pending=0,impulse=0
let offerState:'ready'|'waiting'|null=null
let endedRound=0
let lastSave=0,lastHud=0,lastCooling=0
let clearJoinError:(()=>void)|undefined
const room=new Connection((type,message)=>{
  if(type==='left') exit()
  else if(type==='exit') {
    onlineGame=false
    run=null
    open('online',true)
    clearJoinError=toast(message!)
  } else if(type==='error') toast(message!)
  else if(type==='status') {
    if(!run) {
      clearJoinError?.()
      clearJoinError=undefined
      open('connecting',true)
    } else toast(room.status)
  } else if(type==='lobby' && !room.lobby!.underway) {
    run=null
    if(page==='lobby') refreshPanel((document.activeElement as HTMLElement).dataset.action)
    else if(page!=='armory') open('lobby',true)
  } else if(type==='lobby' && page==='end') {
    toast('')
    view()
  } else if(type==='state') {
    const next=room.run!
    // 断线期间房主可能已经开始甚至结束下一轮，重连时收不到中间的准备室画面。
    const enter=!run || page==='connecting' || page==='lobby' ||
      (page==='end' && endedRound!==room.lobby!.round)
    run=next
    onlineGame=true
    if(enter) {
      lastSave=0
      open('play',true)
    }
    // 结算与回准备室可能在同一画面内先后到达。收到本人参赛的战局就记账，不等下一次绘制。
    if(page!=='end' && next.players.some(p=>p.id===room.id)) recordProgress(next)
    if(page==='inventory') drawMap(run,room.id)
    if(choiceMenus.includes(page)) menuChoice(run,room.id)
  }
})

function view() {
  const playing=!!run && (!onlineGame || run.players.some(p=>p.id===room.id))
  field.hidden=hud.hidden=!playing
  hud.inert=page!=='play'
  scene.hidden=playing
  quick.hidden=page!=='home'
  showTouch(page==='play' && !(run?.offer && (!onlineGame || run.offer.player===room.id)))
  if(rebinding) toast('')
  rebinding=null
  if(!playing) track('home')
  switch(page) {
    case 'home':home(voyages());break
    case 'voyages':chooseVoyage(voyages());break
    case 'setup':setup(options);break
    case 'daily':daily(options);break
    case 'heroSheet':heroSheet(options);break
    case 'armory':{
      const self=room.lobby?.crew.find(p=>p.id===room.id)
      const rule=room.lobby?dispatchId(room.lobby.seed):setupRule(options)
      armory(self?.hero??options.crew[options.slot],self?!!self.alt:options.alts[options.slot],!!self && room.id!==room.lobby?.host,rule)
      break
    }
    case 'online':online();break
    case 'lobby':lobby(room.lobby!,room.id);break
    case 'connecting':panel(room.status,'online','<div class="stack"><p>正在寻找你的队伍…</p>'+button('cancel','取消')+'</div>','small','cancel');break
    case 'settings':preferences();break
    case 'archive':archive(tab);break
    case 'prologue':intro(part,stack.at(-1)==='archive');break
    case 'help':case 'keys':controls(page==='keys');break
    case 'pause':case 'inventory':
      if(page==='pause') pause(run!,room.lobby?.code)
      else inventory(run!,onlineGame?room.id:undefined)
      break
    case 'play':layer.innerHTML='';offerState=null;break
    case 'end':result(run!,onlineGame,room.id===room.lobby?.host,onlineGame?room.id:0);break
    case 'abandon':panel('放弃席位','online','<div class="stack"><p>放弃后无法恢复原来的信使和进度。想下次继续，请选“保存并离开”。</p>'+button('saveExit','保存并离开','primary','back')+button('leave','确认放弃席位','danger')+'</div>','small');break
    case 'replace':panel('开始新航程','mail','<div class="stack"><p>新航程会覆盖此账号未完成的'+(options.kind==='single'?'单人':'双人')+'航程。</p>'+button('replace','开始新航程','primary','play')+button('back','返回')+'</div>','small');break
  }
  if(onlineGame && run && choiceMenus.includes(page)) menuChoice(run,room.id)
}

function open(target:Page,root=false) {
  if(root) stack.length=0
  else stack.push(page)
  page=target
  clearInput()
  impulse=0
  pending=0
  if (target!=='play') room.input(0)
  view()
}

function back() {
  if(page==='home') return
  if(page==='play') {open('pause');return}
  if(page==='end' && run?.drill) {act('drillBack');return}
  if(page==='end'||page==='lobby') {exit();return}
  if(page==='connecting') {room.close();open('online',true);return}
  page=stack.pop()??'home'
  clearInput()
  view()
}

function exit(leave=true) {
  if (room.lobby) return room.send({type:leave?'leave':'saveExit'})
  run=null
  onlineGame=false
  offerState=null
  open('home',true)
}

function begin(local?:Run) {
  const seed=options.seed.trim()||Array.from({length:8},()=>roomAlphabet[Math.floor(Math.random()*roomAlphabet.length)]).join('')
  const seats=options.crew.slice(0,options.kind==='duo'?2:1).map((hero,id)=>({id,hero,alt:options.alts[id],name:heroes[hero].name}))
  run=local??(options.kind==='drill'?newDrill(options.guardian,options.difficulty,seats[0]):
    newRun({seed,difficulty:options.difficulty,mode:options.mode},seats))
  onlineGame=false
  lastSave=run.t
  save(run)
  logRun(run)
  open('play',true)
}

function startLocal() {
  if(options.mode==='story' && !book.seenIntro) {
    part=0
    open('prologue')
  } else begin()
}

function beginNetwork() {
  saveSettings()
  if(options.kind==='join') {
    if(options.code.length!==5) {clearJoinError=toast('请输入 5 位房间码');return}
    room.open({type:'join',hero:options.crew[0],alt:options.alts[0],code:options.code})
  } else room.open({type:'create',hero:options.crew[0],alt:options.alts[0],
    config:{mode:options.mode,difficulty:options.difficulty,seed:options.seed}})
}

function pick(n:number) {
  // 按下重抽后，先等新卡画出来。即使结果已经到了，旧画面上的连按也不再生效。
  if (offerState!=='ready' || !run?.offer || n===B.reroll && !run.offer.rolls) return
  if(n & (B.reroll|B.refine)) offerState='waiting'
  if (!onlineGame) return choose(run,n)
  if(n & cursorMask) {
    if(!impulse) room.input(n)
  } else impulse|=n
}

function updateFocus(action:string) {
  const item=Array.from(layer.querySelectorAll<HTMLButtonElement>('button')).find(el=>el.dataset.action===action)
  if(item) item.focus({preventScroll:true})
}

function act(command:string) {
  const [action,val,index]=command.split(':')
  const n=Number(val)
  switch(action) {
    case 'jump': {
      const sheet=layer.querySelector<HTMLElement>('.inventory')!
      sheet.scrollTop=val==='pack'?sheet.querySelector<HTMLElement>('.pack')!.offsetTop-sheet.querySelector('header')!.offsetHeight:0
      return
    }
    case 'back':back();return
    case 'home':case 'resultBack':case 'leave':exit();return
    case 'cancel':room.close();open('online',true);return
    case 'continue':open('play',true);return
    case 'resume':{
      const slots=voyages()
      if(slots.length>1 && !val) {open('voyages');return}
      const s=slots[n||0]
      options={...options,kind:s.players.length===1?'single':'duo',crew:[s.players[0].hero,s.players[1]?.hero??1],
        alts:[!!s.players[0].alt,!!s.players[1]?.alt],mode:s.mode,difficulty:s.difficulty,seed:s.seed}
      begin(s)
      return
    }
    case 'abandon':open('abandon');return
    case 'saveExit':
      if(!onlineGame) save(run!)
      logRun(run!)
      exit(false)
      return
    case 'retry':begin();return
    case 'takeDay':options.seed='特派·'+val;back();return
    case 'freeSeed':options.seed='';break
    case 'armory':case 'daily':case 'heroSheet':case 'settings':case 'online':case 'help':case 'keys':case 'pause':case 'inventory':open(action);return
    case 'archive':
      tab=n||0
      if (page!=='archive') {open('archive');return}
      break
    case 'drillBack':
      exit()
      tab=6
      open('archive')
      return
    case 'single':case 'duo':case 'create':case 'join':case 'drill':
      if(action==='drill') options.guardian=n
      options.slot=0
      options.kind=action
      open('setup')
      return
    case 'slot':options.slot=n;break
    case 'mode':options.mode=val==='endless'?'endless':'story';break
    case 'diff':options.difficulty=n;break
    case 'pick':
      if(n!==options.crew[options.slot]) options.alts[options.slot]=false
      options.crew[options.slot]=n
      break
    case 'equip':{
      if(room.lobby) {
        const self=room.lobby.crew.find(p=>p.id===room.id)!
        if(!!n!==!!self.alt)room.select(self.hero,!!n)
      } else options.alts[options.slot]=!!n
      back()
      updateFocus('armory')
      return
    }
    case 'launch':
      if(options.kind==='drill') begin()
      else if(options.kind==='create'||options.kind==='join') beginNetwork()
      else if(saved(options.kind)) open('replace')
      else startLocal()
      return
    case 'replace':startLocal();return
    case 'prologue':part=0;open('prologue');return
    case 'turn':part=n;view();return
    case 'depart':
      book.seenIntro=true
      begin()
      return
    case 'reconnect':room.open({type:'resume',code:val});return
    case 'mute': {
      mix.muted=!mix.muted
      saveSettings()
      refreshAudio()
      if(page==='settings') break
      const keyboard=quick.querySelector(':focus-visible')
      toolbar()
      if(keyboard) quick.querySelector<HTMLButtonElement>('[data-action=mute]')!.focus()
      return
    }
    case 'fullscreen':
      if(document.fullscreenElement) void document.exitFullscreen()
      else if(document.fullscreenEnabled) void document.documentElement.requestFullscreen()
      else toast('当前浏览器不支持全屏')
      return
    case 'toggle':{
      const id=val as 'shake'|'hints'|'numbers'|'auto'|'reduced'|'touch'
      settings[id]=!settings[id]
      saveSettings()
      break
    }
    case 'resetKeys':settings.keys=structuredClone(defaults);saveSettings();break
    case 'bind':
      rebinding=[n,Number(index)]
      toast('请按下新键，Esc 取消')
      return
    case 'switchHero':
      if(n===room.lobby!.crew.find(p=>p.id===room.id)!.hero) return
      room.select(n,false)
      break
    case 'copy': {
      const code=room.lobby!.code
      const url=location.origin+location.pathname+'?room='+code
      if (navigator.clipboard) void navigator.clipboard.writeText(url).then(()=>toast('邀请链接已复制'),()=>toast('房间码 '+code))
      else toast('房间码 '+code)
      return
    }
    case 'ready':room.send({type:'ready',ready:!room.lobby!.crew.find(p=>p.id===room.id)!.ready});return
    case 'start':room.send({type:'start'});return
    case 'again':room.send({type:'lobby'});return
    case 'choose':pick([B.one,B.two,B.three][n]);return
    case 'reroll':pick(B.reroll);return
    case 'refine':pick(B.refine);return
    default:return
  }
  refreshPanel(command)
}

// 队友准备或换人也会刷新准备室，保留本人的选项焦点和滚动位置。
function refreshPanel(command?:string) {
  const scroll=layer.querySelector('.sheet')?.scrollTop??0
  view()
  if(command) updateFocus(command)
  const sheet=layer.querySelector('.sheet')
  if(sheet) sheet.scrollTop=scroll
}

function highlight(el:HTMLElement) {
  if(!el.classList.contains('main-choice')||el.classList.contains('selected'))return
  layer.querySelector('.selected')?.classList.remove('selected')
  el.classList.add('selected')
  cue('menu')
}

function navigate(key:string) {
  const els=Array.from(layer.querySelectorAll<HTMLElement>('button:not(:disabled),input')).filter(el=>el.getBoundingClientRect().width)
  if(!els.length)return
  let focus=page==='home'?layer.querySelector<HTMLElement>('.selected'):document.activeElement as HTMLElement
  // 选人、换武器时从已选项开始移动，保留直接确认启程的快捷操作。
  if(key.startsWith('Arrow') && !layer.contains(focus)) {
    focus=layer.querySelector<HTMLElement>('.roster [aria-pressed=true],.armory [aria-pressed=true]')
  }
  const index=els.indexOf(focus!)
  if(key==='Enter'||key==='Space') {
    if(index>=0) els[index].click()
    else if(page==='setup') act('launch')
    else if(page==='lobby') act(room.id===room.lobby?.host?'start':'ready')
    else if(page==='end') layer.querySelector<HTMLButtonElement>('.primary')?.click()
    else (layer.querySelector<HTMLButtonElement>('.primary,.stack button')??els[0]).click()
    return
  }
  const dx=key==='ArrowRight'?1:key==='ArrowLeft'?-1:0
  const dy=key==='ArrowDown'?1:key==='ArrowUp'?-1:0
  // 键盘在输入框里由浏览器处理，手柄则按左右调音量，上下切换项目。
  if(dx && focus instanceof HTMLInputElement && focus.type==='range') {
    focus.valueAsNumber+=dx*5
    focus.dispatchEvent(new Event('input',{bubbles:true}))
    return
  }
  if(page==='archive') {
    const chapters=layer.querySelectorAll<HTMLButtonElement>('.chapters button')
    layer.classList.add('navigating')
    if(dx && !focus?.matches('.guard')) {
      chapters[(tab+dx+chapters.length)%chapters.length].click()
      return
    }
    // 守卫可以逐个选中，其余页按阅读区的高度翻页，保留前一段末尾。
    const firstGuard=layer.querySelector<HTMLButtonElement>('.guard')
    if(firstGuard && dy>0 && !focus?.matches('.guard')) {
      firstGuard.focus()
      return
    }
    if(dy && !firstGuard) {
      const rack=layer.querySelector<HTMLElement>('.rack')!
      rack.scrollTop+=dy*rack.clientHeight*.65
      const replay=rack.querySelector<HTMLButtonElement>('button.story-record')
      if(replay) {
        const box=rack.getBoundingClientRect(),entry=replay.querySelector('h3')!.getBoundingClientRect()
        const shown=entry.top>=box.top && entry.bottom<=box.bottom
        const active=shown?replay:chapters[tab]
        active.focus({preventScroll:true})
      }
      return
    }
  }
  let candidate=els[index<0?Math.min(1,els.length-1):(index+(dx||dy)+els.length)%els.length]
  if(index<0 && page==='settings') candidate=layer.querySelector<HTMLInputElement>('#music')!
  // 左右切换信使和已解锁武器，避免从第一项按左跳到关闭按钮。
  const row=dx && focus?.closest('.roster,.armory')
  if(row) {
    const choices=els.filter(el=>row.contains(el))
    candidate=choices[(choices.indexOf(focus!)+dx+choices.length)%choices.length]
  } else if(index>=0 && page!=='home' && !(dy && (page==='online'||page==='voyages'))) {
    // 航程可以在固定的创建、加入按钮后方滚动。上下键按列表顺序，避免跳过屏外的房间。
    const box=focus!.getBoundingClientRect()
    let best=Infinity
    for(const el of els) {
      const b=el.getBoundingClientRect()
      const x=b.x+b.width/2-(box.x+box.width/2)
      const y=b.y+b.height/2-(box.y+box.height/2)
      const delta=x*dx+y*dy
      if(delta<=1)continue
      const score=delta+Math.abs(dx?y:x)*2.2
      if(score<best){best=score;candidate=el}
    }
  }
  highlight(candidate)
  layer.classList.add('navigating')
  candidate.focus()
}

function keyDown(code:string,repeat=false) {
  if(repeat && (code==='Enter'||code==='Space'))return
  if(rebinding) {
    if (code==='Escape') {rebinding=null;toast('已取消修改');return}
    if (['Tab','Backspace','Digit0','Digit1','Digit2','Digit3','KeyR'].includes(code)) {toast('该键用于菜单操作，请选其他键');return}
    const [row,i]=rebinding
    const old=settings.keys[row][i]
    for(const list of settings.keys) {
      const used=list.indexOf(code)
      if(used>=0)list[used]=old
    }
    settings.keys[row][i]=code
    saveSettings()
    refreshPanel('bind:'+row+':'+i)
    toast('按键已更新')
    return
  }
  if(page==='play') {
    if(repeat)return
    if(code==='Escape') {open('pause');return}
    if(code==='Tab') {open('inventory');return}
    if(offerState) {
      // 本人刚确认的这一帧里卡片仍在屏幕上，另一人的按键不能变成购买或启航。
      if(!run?.offer || onlineGame && run.offer.player!==room.id) return
      if(['Digit1','Digit2','Digit3'].includes(code)) pick([B.one,B.two,B.three][Number(code.at(-1))-1])
      else if (code==='KeyR') pick(B.reroll)
      else if (code==='Digit0') layer.querySelector<HTMLButtonElement>('[data-action="refine"]')?.click()
      else if(code==='ArrowLeft'||code==='ArrowRight') {
        const count=run.offer.items.length
        const cursor=onlineGame?room.offerCursor:run.offer.cursor
        const direction=code==='ArrowLeft'?-1:1
        pick(B.cursor*(1+(cursor+direction+count)%count))
      }
      else if(code==='Enter'||code==='Space') pick(B.confirm)
      return
    }
    press(code)
    return
  }
  if (code==='Escape'||code==='Backspace'||code==='Tab' && page==='inventory') {if(!repeat)back();return}
  if((page==='help'||page==='inventory' && !run?.drill) && (code==='ArrowDown'||code==='ArrowUp')) {
    const sheet=layer.querySelector<HTMLElement>('.sheet')!
    sheet.scrollTop+=sheet.clientHeight*(code==='ArrowDown'?.6:-.6)
    return
  }
  if (code.startsWith('Arrow')||code==='Enter'||code==='Space') navigate(code)
}

document.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey)return
  unlockAudio()
  if (e.target instanceof HTMLInputElement && !rebinding) {
    if(e.code==='Escape') e.target.blur()
    else if(e.code==='Enter' && !e.repeat && page==='setup') act('launch')
    return
  }
  if (e.code==='Tab'&&!['play','inventory'].includes(page)) return
  if ((e.code==='Enter'||e.code==='Space') && document.activeElement?.closest('#quick'))return
  if (!e.code.startsWith('F') || e.code==='KeyF') e.preventDefault()
  // 同屏时方向键和回车通常在 2P 手里，不要替 1P 选走奖励。手柄已按席位分开。
  let code=e.code
  if(page==='play' && offerState && run?.offer) {
    const slot=onlineGame?0:run.offer.player
    if(!onlineGame && run.players.length===2 && settings.keys[1-slot].includes(code)) return
    if(!e.repeat) usingPad[slot]=false
    // 先按本人的改键解释，避免交换方向键后两键都向左。手柄不受键盘设置影响。
    const keys=settings.keys[slot]
    if(code===keys[0]) code='ArrowLeft'
    else if(code===keys[1]) code='ArrowRight'
    else if(code===keys[8]||code===keys[4]) code='Enter'
  }
  keyDown(code,e.repeat)
})
document.addEventListener('keyup',e=>release(e.code))
document.addEventListener('pointerdown',()=>{
  layer.classList.remove('navigating')
  unlockAudio()
})
document.addEventListener('pointerover',e=>{
  const el=(e.target as Element).closest<HTMLElement>('.main-choice')
  if(el)highlight(el)
})
// 按住方向键时，另一根手指轻点卡片不会产生 click。滑出原按钮则取消。
layer.addEventListener('pointerup',e=>{
  if(e.pointerType!=='touch' || e.isPrimary) return
  const button=(e.target as Element).closest<HTMLButtonElement>('.offer button[data-action]')
  if(button?.contains(document.elementFromPoint(e.clientX,e.clientY))) button.click()
})
document.addEventListener('focusin',e=>highlight(e.target as HTMLElement))
document.addEventListener('click',e=>{
  const target=(e.target as Element).closest<HTMLButtonElement>('button[data-action]')
  if(!target||target.disabled) return
  cue('select')
  if(target.dataset.action==='portal') return returnToLobby()
  act(target.dataset.action!)
})
// 房间码输入框最多五个字符，粘贴完整邀请时先取出房间码。
document.addEventListener('paste',e=>{
  const el=e.target
  if(!(el instanceof HTMLInputElement)||el.id!=='code') return
  const link=e.clipboardData?.getData('text/plain').trim()
  const prefix=location.origin+location.pathname+'?room='
  if(!link?.startsWith(prefix)) return
  const code=link.slice(prefix.length).toUpperCase()
  if(code.length!==5||![...code].every(c=>roomAlphabet.includes(c))) return
  e.preventDefault()
  el.value=code
  el.dispatchEvent(new Event('input',{bubbles:true}))
})
document.addEventListener('input',e=>{
  const el=e.target as HTMLInputElement
  if(el.id==='code') options.code=el.value=el.value.toUpperCase().replace(/[^A-Z0-9]/g,'')
  if(el.id==='seed') {
    const previous=setupRule(options)
    options.seed=el.value
    if(setupRule(options)!==previous) layer.querySelector('.hero-values')!.innerHTML=heroStats(options)
  }
  if(el.id==='music'||el.id==='sound') {
    mix[el.id]=Number(el.value)
    el.parentElement!.querySelector('output')!.textContent=el.value+'%'
    saveSettings()
    refreshAudio()
  }
})
document.addEventListener('fullscreenchange',toolbar)
window.addEventListener('resize',()=>{
  if(page==='inventory') drawMap(run!,onlineGame?room.id:undefined)
})
function inactive() {
  clearInput()
  room.input(0)
  if(run && page!=='end' && !onlineGame) {
    save(run)
    if(page==='play')open('pause')
  }
}
window.addEventListener('blur',inactive)
window.addEventListener('pagehide',inactive)
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)inactive()
  refreshAudio()
})

function recordProgress(s:Run) {
  const unlocks=s.stats.mastery.filter(hero=>!book.mastery.includes(hero))
  if(unlocks.length) toast('新武器 · '+unlocks.map(i=>sidearms[i].name).join('、'))
  const finished=s.phase==='won'||s.phase==='lost'
  if(!finished && s.t-lastSave<300 && !unlocks.length) return
  lastSave=s.t
  if(!onlineGame) save(s)
  logRun(s,finished,finished && onlineGame?room.lobby!.code+'-'+room.lobby!.round:undefined)
}

function playFrame(s:Run,elapsed:number,now:number) {
  const self=onlineGame?room.id:0
  const me=s.players.find(p=>p.id===self)
  // 保留席位但整轮未上船，只能查看队友的结算，不继承队友的战绩和解锁。
  if(!me) {
    if(page!=='end') {
      endedRound=room.lobby!.round
      open('end',true)
    }
    return windFrame(now,settings.reduced)
  }
  const active=page==='play'
  const ownsOffer=()=>!!s.offer && (!onlineGame || s.offer.player===self)
  if(onlineGame) {
    const input=active && !ownsOffer()?readInput(false)[0]:0
    room.input(input|impulse,active?now:undefined)
    impulse=0
  } else if(active && !ownsOffer()) {
    pending+=Math.min(elapsed,150)
    while(pending>=1000/60 && !s.offer) {
      step(s,readInput(s.players.length===2))
      pending-=1000/60
    }
  }
  if(!onlineGame && page!=='end') recordProgress(s)
  const finished=s.phase==='won'||s.phase==='lost'
  if(finished && page!=='end') {
    endedRound=room.lobby?.round??0
    open('end',true)
  }
  if(active && !finished) {
    const choice=ownsOffer()
    if(choice!==!!offerState) {
      clearInput(true)
      showTouch(!choice)
      if(!choice) layer.innerHTML=''
    }
    if(choice) {
      const wait=onlineGame?room.offerWait:''
      offerState=wait?'waiting':'ready'
      drawOffer(s,onlineGame,wait,onlineGame?room.offerCursor:s.offer!.cursor)
    } else offerState=null
  }
  if(active || onlineGame || now-lastHud>1000) {
    const view=onlineGame?room.display(now):s
    const watching=drawRun(view,!onlineGame,self)
    // 与触键共用当前画面。每人三位分别记录战技、绝技和冲刺，冷却开始或结束时立即切换按键。
    let cooling=0
    for(const p of view.players) {
      if(onlineGame && p.id!==self) continue
      cooling=(cooling<<3)|(p.skill?1:0)|(p.ult?2:0)|(dashWait(p)?4:0)
    }
    if(now-lastHud>80 || s.time<4 || cooling!==lastCooling) {
      drawHud(view,!onlineGame,self,onlineGame?(room.status || room.lobby?.code+' · '+room.latency+' ms'):'',watching)
      lastCooling=cooling
      lastHud=now
    }
  }
  playScene(s,me.x)
}

function frame(now:number) {
  const pad=padCommand(page!=='play'?'menu':offerState?'choice':'play',
    !onlineGame && run?.players.length===2 ? run.offer?.player : undefined)
  if(pad && (page!=='play'||offerState||pad==='Tab'||pad==='Escape')) {
    unlockAudio()
    if(offerState && page==='play' && pad==='Tab')pick(B.reroll)
    else keyDown(pad)
  }
  if(run) playFrame(run,now-lastTime,now)
  else {
    windFrame(now,settings.reduced)
    if(page==='armory') practiceFrame(now)
    if(page==='setup'||page==='heroSheet') animatePreview(now)
  }
  lastTime=now
  requestAnimationFrame(frame)
}

touchControls()
saveSettings()
const joinCode=new URLSearchParams(location.search).get('room')
const lastTicket=ticket()
if(lastTicket && (!joinCode || joinCode.toUpperCase()===lastTicket.code)) room.open({type:'resume',...lastTicket})
else if(joinCode) {
  options.kind='join'
  options.code=joinCode.toUpperCase().slice(0,5)
  open('setup',true)
} else view()
requestAnimationFrame(frame)
