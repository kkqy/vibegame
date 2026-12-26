import type { Request, Response } from '../shared/protocol.ts'
import { socketURL, returnToLobby, canReconnect } from '../../session.ts'

export function network(receive: (msg: Response) => void, online: (ok: boolean, replaced: boolean) => void) {
  let socket: WebSocket | undefined, reconnect: number
  function connect() {
    window.clearTimeout(reconnect)
    if (socket) {
      socket.onclose = socket.onmessage = socket.onopen = null
      socket.close()
    }
    socket = new WebSocket(socketURL('bman'))
    socket.onopen = () => online(true, false)
    socket.onmessage = e => receive(JSON.parse(e.data))
    socket.onclose = async event => {
      if (event.code === 4003) return returnToLobby()
      const replaced = event.code === 4001
      online(false, replaced)
      if (!replaced && await canReconnect()) {
        reconnect = window.setTimeout(connect, 1700)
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
