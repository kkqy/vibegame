import type { Stats } from './bman/shared/protocol.ts'

export type Player = {
  id: number
  name: string
  bman: Stats
  rich: { games: number, wins: number }
}

// 由 Go 在返回游戏页面时填入，三个游戏使用同一份登录信息。
export const player: Player = JSON.parse(document.getElementById('player')!.textContent!)
export const saveKey = (name: string) => 'vibe.' + player.id + '.' + name

export function returnToLobby() {
  location.assign('/')
}

export function socketURL(game: 'rain' | 'bman' | 'rich') {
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
