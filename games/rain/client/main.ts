import { returnToLobby } from '#platform/session'
import { armory, practiceFrame } from './armory.ts'
import { heroes, sidearms } from '../shared/catalog.ts'
import { roomAlphabet } from '../shared/protocol.ts'
import { choose } from '../shared/rewards.ts'
import { newDrill,newRun,step } from '../shared/run.ts'
import { B,type Run } from '../shared/state.ts'
import { cue,mix,playScene,refreshAudio,track,unlockAudio } from './audio.ts'
import { drawHud,drawOffer } from './hud.ts'
import { clearInput,padCommand,press,readInput,release,showTouch,touchControls } from './input.ts'
import { archive,drawMap,intro,inventory,pause,result } from './logbook.ts'
import { Connection,ticket } from './network.ts'
import { book, defaults,logRun,save,saved,saveSettings,settings,voyages } from './profile.ts'
import { drawRun } from './render.ts'
import { animatePreview,button,chooseVoyage,controls,daily,heroSheet,lobby,online,panel,preferences,setup,type Setup } from './screens.ts'
import { field,home,hud,layer,quick,scene,toast,toolbar,windFrame } from './ui.ts'

type Page = 'home'|'setup'|'online'|'connecting'|'lobby'|'play'|'settings'|'help'|'keys'|'archive'|'pause'|'inventory'|'end'|'replace'|'heroSheet'|'daily'|'armory'|'prologue'|'voyages'|'abandon'
let page:Page='home'
const stack:Page[]=[]
let options:Setup={kind:'single',guardian:0,mode:'story',difficulty:1,seed:'',crew:[0,1],alts:[false,false],slot:0,code:''}
let run:Run|null=null
let tab=0,part=0
let onlineGame=false
let rebinding:number[]|null=null
let lastTime=performance.now(),pending=0,impulse=0
let offered=false,finished=false
let lastSave=0,lastHud=0
const room=new Connection((type,message)=>{
  if(type==='left') exit()
  else if(type==='exit') {
    onlineGame=false
    run=null
    open('online',true)
    toast(message!)
  } else if(type==='error') toast(message!)
  else if(type==='status') {
    if(!run) open('connecting',true)
    else toast(room.status)
  } else if(type==='lobby' && !room.lobby!.underway) {
    run=null
    finished=false
    if(page!=='armory') open('lobby',true)
  } else if(type==='lobby' && page==='end') {
    view()
  } else if(type==='state') {
    const enter=!run || page==='connecting' || page==='lobby'
    run=room.run!
    onlineGame=true
    if(enter) {
      finished=false
      lastSave=0
      open('play',true)
    }
    if(page==='inventory') drawMap(run,room.id)
  }
})

function view() {
  const playing=!!run
  field.hidden=hud.hidden=!playing
  hud.inert=page!=='play'
  scene.hidden=playing
  quick.hidden=page!=='home'
  showTouch(page==='play' && !(run?.offer && (!onlineGame || run.offer.player===room.id)))
  rebinding=null
  if(!playing) track('home')
  switch(page) {
    case 'home':home(voyages());break
    case 'voyages':chooseVoyage(voyages());break
    case 'setup':setup(options);break
    case 'daily':daily(options);break
    case 'heroSheet':heroSheet(options.crew[options.slot],options.alts[options.slot]);break
    case 'armory':{
      const self=room.lobby?.crew.find(p=>p.id===room.id)
      armory(self?.hero??options.crew[options.slot],self?!!self.alt:options.alts[options.slot],!!self && room.id!==room.lobby?.host)
      break
    }
    case 'online':online();break
    case 'lobby':lobby(room.lobby!,room.id);break
    case 'connecting':panel(room.status,'online','<div class="stack"><p>正在寻找你的队伍…</p>'+button('cancel','取消')+'</div>','small','cancel');break
    case 'settings':preferences();break
    case 'archive':archive(tab);break
    case 'prologue':intro(part,stack.at(-1)==='archive');break
    case 'help':case 'keys':controls(page==='keys');break
    case 'pause':pause(run!,room.lobby?.code);break
    case 'inventory':inventory(run!,onlineGame?room.id:undefined);break
    case 'play':layer.innerHTML='';offered=false;break
    case 'end':result(run!,onlineGame,room.id===room.lobby?.host,onlineGame?room.id:0);break
    case 'abandon':panel('放弃席位','online','<div class="stack"><p>放弃后无法恢复原来的信使和进度。想下次继续，请选“保存并离开”。</p>'+button('saveExit','保存并离开','primary','back')+button('leave','确认放弃席位','danger')+'</div>','small');break
    case 'replace':panel('开始新航程','mail','<div class="stack"><p>新航程会覆盖此账号未完成的'+(options.kind==='single'?'单人':'双人')+'航程。</p>'+button('replace','开始新航程','primary','play')+button('back','返回')+'</div>','small');break
  }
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
  finished=false
  onlineGame=false
  offered=false
  open('home',true)
}

function begin(local?:Run) {
  const seed=options.seed.trim()||Array.from({length:8},()=>roomAlphabet[Math.floor(Math.random()*roomAlphabet.length)]).join('')
  const seats=options.crew.slice(0,options.kind==='duo'?2:1).map((hero,id)=>({id,hero,alt:options.alts[id],name:heroes[hero].name}))
  run=local??(options.kind==='drill'?newDrill(options.guardian,options.difficulty,seats[0]):
    newRun({seed,difficulty:options.difficulty,mode:options.mode},seats))
  finished=onlineGame=offered=false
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
    if(options.code.length!==5) {toast('请输入 5 位房间码');return}
    room.open({type:'join',hero:options.crew[0],alt:options.alts[0],code:options.code})
  } else room.open({type:'create',hero:options.crew[0],alt:options.alts[0],
    config:{mode:options.mode,difficulty:options.difficulty,seed:options.seed}})
}

function pick(n:number) {
  if (!run?.offer) return
  if (onlineGame) impulse|=n
  else choose(run,n)
}

function updateFocus(action:string) {
  const item=Array.from(layer.querySelectorAll<HTMLButtonElement>('button')).find(el=>el.dataset.action===action)
  if(item) item.focus({preventScroll:true})
}

function act(command:string) {
  const [action,val,index]=command.split(':')
  const n=Number(val)
  switch(action) {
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
        if(!!n!==!!self.alt)room.send({type:'hero',hero:self.hero,alt:!!n})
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
    case 'mute':
      mix.muted=!mix.muted
      saveSettings()
      refreshAudio()
      toolbar()
      return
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
    case 'switchHero':room.send({type:'hero',hero:n});return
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
    default:return
  }
  const scroll=layer.querySelector('.sheet')?.scrollTop??0
  view()
  updateFocus(command)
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
  const focus=page==='home'?layer.querySelector<HTMLElement>('.selected'):document.activeElement as HTMLElement
  const index=els.indexOf(focus!)
  if(key==='Enter'||key==='Space') {
    if(index>=0) els[index].click()
    else if(page==='setup') act('launch')
    else if(page==='lobby') act(room.id===room.lobby?.host?'start':'ready')
    else (layer.querySelector<HTMLButtonElement>('.primary,.stack button')??els[0]).click()
    return
  }
  const dx=key==='ArrowRight'?1:key==='ArrowLeft'?-1:0
  const dy=key==='ArrowDown'?1:key==='ArrowUp'?-1:0
  let candidate=els[index<0?Math.min(1,els.length-1):(index+(dx||dy)+els.length)%els.length]
  if(index>=0 && page!=='home') {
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
  candidate.focus()
}

function keyDown(code:string,repeat=false) {
  if(rebinding) {
    if (code==='Escape') {rebinding=null;toast('已取消修改');return}
    if (['Tab','Backspace','Digit1','Digit2','Digit3','KeyR'].includes(code)) {toast('该键用于菜单操作，请选其他键');return}
    const [row,i]=rebinding
    const old=settings.keys[row][i]
    for(const list of settings.keys) {
      const used=list.indexOf(code)
      if(used>=0)list[used]=old
    }
    settings.keys[row][i]=code
    saveSettings()
    view()
    updateFocus('bind:'+row+':'+i)
    toast('按键已更新')
    return
  }
  if(page==='play') {
    if(repeat)return
    if(code==='Escape') {open('pause');return}
    if(code==='Tab') {open('inventory');return}
    if(offered && run?.offer) {
      const keys=settings.keys[onlineGame?0:run.offer.player]
      if(['Digit1','Digit2','Digit3'].includes(code)) pick([B.one,B.two,B.three][Number(code.at(-1))-1])
      else if (code==='KeyR') pick(B.reroll)
      else if(code==='ArrowLeft'||code===keys[0]) pick(B.left)
      else if(code==='ArrowRight'||code===keys[1]) pick(B.right)
      else if(code==='Enter'||code==='Space'||code===keys[8]||code===keys[4]) pick(B.use)
      return
    }
    press(code)
    return
  }
  if (code==='Escape'||code==='Backspace'||code==='Tab' && page==='inventory') {if(!repeat)back();return}
  if (code.startsWith('Arrow')||code==='Enter'||code==='Space') navigate(code)
}

document.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey)return
  unlockAudio()
  if (e.target instanceof HTMLInputElement && !rebinding) {
    if(e.code==='Escape') e.target.blur()
    else if(e.code==='Enter' && page==='setup') act('launch')
    return
  }
  if (e.code==='Tab'&&!['play','inventory'].includes(page)) return
  if (e.code==='Enter' && document.activeElement?.closest('#quick'))return
  if (!e.code.startsWith('F') || e.code==='KeyF') e.preventDefault()
  keyDown(e.code,e.repeat)
})
document.addEventListener('keyup',e=>release(e.code))
document.addEventListener('pointerdown',unlockAudio)
document.addEventListener('pointerover',e=>{
  const el=(e.target as Element).closest<HTMLElement>('.main-choice')
  if(el)highlight(el)
})
document.addEventListener('focusin',e=>highlight(e.target as HTMLElement))
document.addEventListener('click',e=>{
  const target=(e.target as Element).closest<HTMLButtonElement>('button[data-action]')
  if(!target||target.disabled) return
  cue('select')
  if(target.dataset.action==='portal') return returnToLobby()
  act(target.dataset.action!)
})
document.addEventListener('input',e=>{
  const el=e.target as HTMLInputElement
  if(el.id==='code') options.code=el.value=el.value.toUpperCase().replace(/[^A-Z0-9]/g,'')
  if(el.id==='seed') options.seed=el.value
  if(el.id==='music'||el.id==='sound') {
    mix[el.id]=Number(el.value)
    mix.muted=false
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
  if(run && !finished && !onlineGame) {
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

function playFrame(s:Run,elapsed:number,now:number) {
  const self=onlineGame?room.id:0
  const me=s.players.find(p=>p.id===self)??s.players[0]
  const active=page==='play'
  const ownsOffer=()=>!!s.offer && (!onlineGame || s.offer.player===self)
  if(onlineGame) {
    const input=active && !ownsOffer()?readInput(false)[0]:0
    room.input(input|impulse)
    impulse=0
  } else if(active && !ownsOffer()) {
    pending+=Math.min(elapsed,150)
    while(pending>=1000/60 && !s.offer) {
      step(s,readInput(s.players.length===2))
      pending-=1000/60
    }
  }
  const unlocks=s.stats.mastery.filter(hero=>!book.mastery.includes(hero))
  if(unlocks.length) toast('新武器 · '+unlocks.map(i=>sidearms[i].name).join('、'))
  if(s.t-lastSave>=300 || unlocks.length) {
    lastSave=s.t
    if(!onlineGame) save(s)
    logRun(s)
  }
  if(!finished && (s.phase==='won'||s.phase==='lost')) {
    finished=true
    if(!onlineGame) save(s)
    logRun(s,true,onlineGame?room.lobby!.code+'-'+room.lobby!.round:undefined)
    open('end',true)
  }
  if(active && !finished) {
    const choice=ownsOffer()
    if(choice!==offered) {
      offered=choice
      clearInput()
      showTouch(!choice)
      if(!choice) layer.innerHTML=''
    }
    if(choice) drawOffer(s,onlineGame)
  }
  if(active || onlineGame || now-lastHud>1000) {
    drawRun(onlineGame?room.display(now):s,!onlineGame,self)
    if(now-lastHud>80 || s.time<4) {
      drawHud(s,!onlineGame,self,onlineGame?(room.status || room.lobby?.code+' · '+room.latency+' ms'):'')
      lastHud=now
    }
  }
  playScene(s,me.x)
}

function frame(now:number) {
  const pad=padCommand(!onlineGame && run?.players.length===2 ? run.offer?.player : undefined)
  if(pad && (page!=='play'||offered||pad==='Tab'||pad==='Escape')) {
    unlockAudio()
    if(offered && page==='play' && pad==='Tab')pick(B.reroll)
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
