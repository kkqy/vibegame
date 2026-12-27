import { player, returnToLobby, socketURL, saveKey, canReconnect } from '#platform/session'
import type { ClientPacket, Lobby, ServerPacket } from '../shared/protocol.ts'
import { rescueTarget } from '../shared/run.ts'
import { B, clamp, cursorMask, type Run } from '../shared/state.ts'
import { predictionSteps, smoothFrame, type PendingInput, type MotionHistory } from './smoothing.ts'
import { restoreFrame } from '../shared/protocol.ts'

const key=saveKey('seat')
type Hello=Extract<ClientPacket,{type:'create'|'join'|'resume'}>

export function ticket() {
  const code=sessionStorage.getItem(key)
  return code?{code}:null
}

export class Connection {
  socket?: WebSocket
  lobby?: Lobby
  private selection?: {hero:number,alt:boolean}
  private cursor?: {index:number,seq:number}
  private rescueVisible=false
  run?: Run
  history?: MotionHistory
  arrived=0
  id=-1
  latency=0
  predictionLatency=0
  status=''
  timeout=0
  heartbeat=0
  mask=-1
  held=0
  seq=0
  refreshSeq=0
  pending:PendingInput[]=[]
  attempt=0
  lastSeen=0
  change: (type:'state'|'lobby'|'status'|'error'|'exit'|'left',message?:string)=>void
  constructor(change:Connection['change']) {
    this.change=change
  }
  select(hero:number,alt:boolean) {
    this.selection={hero,alt}
    this.send({type:'hero',hero,alt})
    this.showSelection()
  }
  // 本人换人后可以马上查看武器，期间队友的准备消息和上一轮换人的回包仍可能先到。
  private showSelection() {
    const pick=this.selection
    if(!pick) return
    const lobby=this.lobby!
    const self=lobby.crew.find(p=>p.id===this.id)!
    if(lobby.underway || self.hero===pick.hero && !!self.alt===pick.alt) {
      this.selection=undefined
    } else Object.assign(self,pick,{ready:self.id===lobby.host})
  }
  open(hello:Hello) {
    clearTimeout(this.timeout)
    clearInterval(this.heartbeat)
    this.status=hello.type==='resume'?'正在重连':'正在连接'
    this.change('status')
    const ws=new WebSocket(socketURL())
    this.socket=ws
    this.lastSeen=performance.now()
    let playing=false
    const dropped=async (code:number)=>{
      if(this.socket!==ws) return
      clearInterval(this.heartbeat)
      if (code===4003) return returnToLobby()
      if (code===4001) {
        this.close()
        this.change('exit','本席位已在另一个窗口恢复')
        return
      }
      if(playing) {
        // 重连期间继续采样松键，不把同一次按住当成重新按下。
        if(this.mask>=0) this.held=this.mask
        this.status='正在重连'
      }
      if (!await canReconnect() || this.socket!==ws) return
      this.socket=undefined
      const previous=ticket()
      if (hello.type==='resume' || (previous && this.id>=0)) {
        const resume:Hello=hello.type==='resume'?hello:{type:'resume',...previous!}
        // 本次连接已进入航程才立即重试。没收到游戏帧就断开时，沿用退避间隔。
        if(playing) return this.open(resume)
        this.status='连接中断，正在重连'
        this.change('status')
        this.timeout=window.setTimeout(()=>this.open(resume),Math.min(6000,600*2**this.attempt++))
      } else {
        this.close()
        this.change('exit','无法连接房间服务')
      }
    }
    this.heartbeat=window.setInterval(()=>{
      const now=performance.now()
      if (now-this.lastSeen>9300) {
        dropped(0)
        ws.close()
      } else this.send({type:'ping',stamp:Math.round(now)})
    },2500)
    ws.onclose=event=>dropped(event.code)
    ws.onopen=()=>ws.send(JSON.stringify(hello))
    ws.onmessage=event=>{
      if (this.socket!==ws) return
      const packet:ServerPacket=JSON.parse(event.data)
      this.lastSeen=performance.now()
      switch (packet.type) {
        case 'welcome': {
          this.status=''
          this.selection=undefined
          this.cursor=undefined
          this.id=packet.id
          this.attempt=0
          // 重连后可能先按键再收到首包，清掉旧连接的插值记录。
          this.history=undefined
          this.mask=-1
          this.seq=this.refreshSeq=0
          this.pending=[]
          this.send({type:'ping',stamp:Math.round(this.lastSeen)})
          if (new URLSearchParams(location.search).has('room')) history.replaceState(null,'',location.pathname)
          sessionStorage.setItem(key,packet.code)
          player.matches=[packet.code,...player.matches.filter(code=>code!==packet.code)]
          if(hello.type==='resume' && this.run) this.change('status')
          break
        }
        case 'left':
          if(!packet.saved) player.matches=player.matches.filter(code=>code!==packet.code)
          this.close()
          this.change('left')
          break
        case 'lobby':
          this.lobby=packet.lobby
          this.showSelection()
          if (!packet.lobby.underway) {
            playing=false
            this.run=undefined
          }
          this.change('lobby')
          break
        case 'delta':
        case 'state': {
          const prev=this.history?this.run:undefined
          // 每次连接首包必定完整。增量只覆盖上一份权威战局，不写入移动预演。
          this.run=packet.type==='state'?restoreFrame(packet.frame,prev):{...prev!,...packet.frame}
          playing=this.run.phase!=='won' && this.run.phase!=='lost'
          if(packet.ack[this.id]) this.held=0
          // 队友可能先花了贝币，精选失败时卡片不变。按输入回执恢复选择。
          if(packet.ack[this.id]>=this.refreshSeq) this.refreshSeq=0
          if(this.cursor && (packet.ack[this.id]>=this.cursor.seq || this.run.offer?.player!==this.id)) this.cursor=undefined
          if(!this.history || !prev || prev.stage!==this.run.stage || prev.phase!==this.run.phase || this.run.waiting || this.run.offer?.player===this.id) {
            this.arrived=this.lastSeen
            this.predictionLatency=this.latency
            this.history={previous:prev,delay:0}
            this.pending=[]
          } else if(prev.t!==this.run.t) {
            // 队友归队时会补发同一帧，只有时间推进时才滚动插值记录。
            const expected=this.arrived+(this.run.t-prev.t)/.06
            const drift=this.lastSeen-expected
            this.arrived=expected+drift*.125
            // 延迟突变时每次同步最多调整一帧预演，避免匀速跑动时倒滑。
            this.predictionLatency+=clamp(this.latency-this.predictionLatency,-1000/60,1000/60)
            // 同伴与地面敌人按近期收包偏差多留最多 20 毫秒，本机预演沿用原时钟。
            const delay=this.history.delay
            this.history={previous:prev,older:this.history.previous,delay:Math.min(20,delay+(Math.abs(drift)-delay)*.125)}
          }
          if(this.pending.length) this.pending=this.pending.filter(command=>command.seq>packet.ack[this.id])
          this.change('state')
          break
        }
        case 'error':
          if (packet.fatal) {
            this.close()
            this.change('exit',packet.message)
          } else this.change('error',packet.message)
          break
        case 'pong':
          this.latency=Math.max(0,Math.round(performance.now()-packet.stamp))
          if(!this.history?.previous) this.predictionLatency=this.latency
          break
      }
    }
  }
  display(now:number) {
    const view=this.status || this.mask<0?this.run!:
      smoothFrame(this.run!,this.history,now-this.arrived,this.predictionLatency,this.id,this.mask,this.pending,this.held)
    // 记住玩家按键时看到的施救目标。下一次绘制前，服务器可能已发来获救的快照。
    const self=view.players.find(p=>p.id===this.id)
    this.rescueVisible=!!(self?.hp && !self.ride && rescueTarget(view,self))
    return view
  }
  get offerCursor() {
    return this.cursor?.index??this.run!.offer!.cursor
  }
  get offerWait() {
    // 归队确认只认领席位，重抽结果要等新连接的第一份战局。
    if(this.status || !this.history) return '正在重连…'
    return this.refreshSeq?'正在刷新…':''
  }
  send(packet:ClientPacket) {
    if (this.socket?.readyState===WebSocket.OPEN) this.socket.send(JSON.stringify(packet))
  }
  input(mask:number,now?:number) {
    // 菜单和失焦时只松键，不再预演进入菜单前的操作。
    if(now===undefined) this.pending=[]
    if(this.status || this.mask<0) this.held&=mask
    if(!this.status && this.mask!==mask) {
      const seq=++this.seq
      // 光标先跟着按键走，不等上一次移动的回包。奖励仍以服务器结果为准。
      if(mask & cursorMask) this.cursor={index:(mask & cursorMask)/B.cursor-1,seq}
      if(mask & (B.reroll|B.refine)) this.refreshSeq=seq
      const held=seq===1?this.held:0
      const action=this.rescueVisible && (mask&B.use) ? mask|B.rescueOnly : mask
      this.send({type:'input',mask:action,seq,held:held||undefined})
      if(now!==undefined && this.history && this.run && this.run.offer?.player!==this.id) {
        const tick=this.run.t+predictionSteps(now-this.arrived,this.predictionLatency)
        this.pending.push({seq,tick,before:this.mask<0?held:this.mask,mask})
      }
      this.mask=mask
    }
  }
  close() {
    clearInterval(this.heartbeat)
    clearTimeout(this.timeout)
    sessionStorage.removeItem(key)
    const old=this.socket
    this.socket=undefined
    old?.close()
    this.status=''
    this.id=-1
    this.rescueVisible=false
    this.held=0
    this.latency=this.predictionLatency=this.attempt=0
    this.lobby=undefined
    this.history=this.run=undefined
    this.pending=[]
  }
}
