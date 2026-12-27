import { frameReader, type Request, type Response } from '../shared/protocol.ts'
import { socketURL, returnToLobby, canReconnect } from '#platform/session'

export function network(receive: (msg: Response) => void, online: (ok: boolean, replaced: boolean) => void, inGame: () => boolean) {
  let socket: WebSocket | undefined, reconnect: number
  function connect() {
    window.clearTimeout(reconnect)
    const resuming = !!socket
    if (socket) {
      socket.onclose = socket.onmessage = socket.onopen = null
      socket.close()
    }
    socket = new WebSocket(socketURL())
    let opened = false
    socket.onopen = () => {
      opened = true
      // 首次打开页面已有账号进度，断线期间队友可能过关或结束整局。
      if (resuming) send({ op: 'stats' })
      online(true, false)
    }
    const read = frameReader()
    socket.onmessage = e => receive(read(JSON.parse(e.data)))
    socket.onclose = async event => {
      if (event.code === 4003) return returnToLobby()
      const replaced = event.code === 4001
      online(false, replaced)
      if (!replaced && await canReconnect()) {
        // 对局中先立即尝试一次，尽量赶在爆风前归队。连接失败再按原间隔重试。
        if (opened && inGame()) connect()
        else reconnect = window.setTimeout(connect, 1700)
      }
    }
  }
  function send(r: Request) {
    if (socket?.readyState !== WebSocket.OPEN) return false
    socket.send(JSON.stringify(r))
    return true
  }
  return { connect, send }
}
