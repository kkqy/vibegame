import { player, socketURL } from '#platform/session'
import { name } from '../game.json'
import './style.css'

document.title = name
document.querySelector('h1')!.textContent = name
document.querySelector('#greeting')!.textContent = player.name + '，和大家一起点亮星星吧！'
const button = document.querySelector('button')!
const status = document.querySelector('[role="status"]')!
const socket = new WebSocket(socketURL())
button.onclick = () => socket.send('star')
socket.onmessage = event => {
  button.disabled = false
  status.textContent = '大家点亮了 ' + JSON.parse(event.data) + ' 颗星星'
}
socket.onclose = () => {
  button.disabled = true
  status.textContent = '已断开连接，刷新页面重新加入'
}
