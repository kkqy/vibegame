import { player, returnToLobby, socketURL, saveKey, canReconnect } from '#platform/session'
import type { ClientPacket, Lobby, ServerPacket } from '../shared/protocol.ts'
import type { Run } from '../shared/state.ts'
import { smoothFrame } from './smoothing.ts'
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
  run?: Run
  previous?: Run
  arrived=0
  id=-1
  latency=0
  status=''
  timeout=0
  heartbeat=0
  mask=-1
  attempt=0
  lastSeen=0
  change: (type:'state'|'lobby'|'status'|'error'|'exit'|'left',message?:string)=>void
  constructor(change:Connection['change']) {
    this.change=change
  }
  open(hello:Hello) {
    clearTimeout(this.timeout)
    clearInterval(this.heartbeat)
    this.status=hello.type==='resume'?'正在重连':'正在连接'
    this.change('status')
    const ws=new WebSocket(socketURL())
    this.socket=ws
    this.lastSeen=performance.now()
    const dropped=async (code:number)=>{
      if(this.socket!==ws) return
      clearInterval(this.heartbeat)
      if (code===4003) return returnToLobby()
      if (code===4001) {
        this.close()
        this.change('exit','本席位已在另一个窗口恢复')
        return
      }
      if (!await canReconnect() || this.socket!==ws) return
      this.socket=undefined
      const previous=ticket()
      if (hello.type==='resume' || (previous && this.id>=0)) {
        this.status='连接中断，正在重连'
        this.change('status')
        this.timeout=window.setTimeout(()=>this.open(hello.type==='resume'?hello:{type:'resume',...previous!}),
          Math.min(6000,600*2**this.attempt++))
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
          this.id=packet.id
          this.attempt=0
          this.mask=-1
          if (new URLSearchParams(location.search).has('room')) history.replaceState(null,'',location.pathname)
          sessionStorage.setItem(key,packet.code)
          player.matches=[packet.code,...player.matches.filter(code=>code!==packet.code)]
          break
        }
        case 'left':
          if(!packet.saved) player.matches=player.matches.filter(code=>code!==packet.code)
          this.close()
          this.change('left')
          break
        case 'lobby':
          this.lobby=packet.lobby
          if (!packet.lobby.underway) this.run=undefined
          this.change('lobby')
          break
        case 'state': {
          this.previous=this.run
          this.arrived=performance.now()
          this.run=restoreFrame(packet.frame,this.previous)
          this.change('state')
          break
        }
        case 'error':
          if (packet.fatal) {
            this.close()
            this.change('exit',packet.message)
          } else this.change('error',packet.message)
          break
        case 'pong':this.latency=Math.max(0,Math.round(performance.now()-packet.stamp));break
      }
    }
  }
  display(now:number) {
    if(this.status || this.mask<0) return this.run!
    return smoothFrame(this.run!,this.previous,now-this.arrived,this.latency,this.id,this.mask)
  }
  send(packet:ClientPacket) {
    if (this.socket?.readyState===WebSocket.OPEN) this.socket.send(JSON.stringify(packet))
  }
  input(mask:number) {
    if(!this.status && this.mask!==mask) {
      this.send({type:'input',mask})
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
    this.latency=this.attempt=0
    this.lobby=undefined
    this.previous=this.run=undefined
  }
}
