type Player = {
  id: number
  name: string
  profile?: unknown
}

// 页面由 Go 填入当前玩家和本游戏的个人数据。游戏自行声明 profile 的结构。
export const player: Player = JSON.parse(document.getElementById('player')!.textContent!)
const game = location.pathname.split('/')[1]
export const saveKey = (name: string) => 'vibe.' + player.id + '.' + game + '.' + name

export function returnToLobby() {
  location.assign('/')
}

export function socketURL() {
  const url = new URL('/ws/' + game, location.href)
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
  return url
}

// 掉线时若会话已结束或浏览器已换账号，回大厅重新确认身份。断网时保留重连流程。
export async function canReconnect() {
  try {
    const response = await fetch('/api/me')
    if (response.ok && (await response.json())?.id !== player.id) {
      location.replace('/')
      return false
    }
  } catch {}
  return true
}

addEventListener('storage', event => {
  if (event.key === 'vibe.account' && event.newValue !== String(player.id)) location.replace('/')
})
addEventListener('pageshow', event => {
  if (event.persisted) location.reload()
})
