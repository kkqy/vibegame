type Player = {
  id: number
  name: string
  profile?: unknown
  saves: Record<string, unknown>
  matches: string[]
}

// 页面由 Go 填入当前玩家和本游戏的个人数据。游戏自行声明 profile 的结构。
export const player: Player = JSON.parse(document.getElementById('player')!.textContent!)
const game = location.pathname.split('/')[1]
export const saveKey = (name: string) => 'vibe.' + player.id + '.' + game + '.' + name

// 读取独立副本，正在推进的游戏不会修改上一次保存的内容。
export function readSave<T>(slot: string): T | null {
  return structuredClone(player.saves[slot] ?? null) as T | null
}

// 同一槽位按顺序写入。上传期间游戏继续推进时，只需再写最新的一帧。
const pending = new Map<string, string>()
const uploads = new Map<string, Promise<void>>()
const retry = document.createElement('button')
retry.type = 'button'
retry.textContent = '进度尚未同步，点此重试'
retry.style.cssText = 'all:initial;position:fixed;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:99999;padding:10px 18px;border-radius:16px;background:#301e26;color:#fff;font:600 15px system-ui;white-space:nowrap;cursor:pointer'
retry.onclick = () => {
  for (const slot of pending.keys()) upload(slot)
}

async function send(slot: string) {
  while (pending.has(slot)) {
    const body = pending.get(slot)!
    const response = await fetch('/api/' + game + '/saves/' + slot, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Player-ID': String(player.id) },
      body, keepalive: new Blob([body]).size <= 65536,
    })
    if (response.status === 401 || response.status === 409) {
      location.replace('/')
      return
    }
    if (!response.ok) throw new Error('未能同步游戏进度')
    if (pending.get(slot) === body) pending.delete(slot)
  }
  if (!pending.size) retry.remove()
}

function upload(slot: string) {
  if (uploads.has(slot)) return
  uploads.set(slot, send(slot).catch(() => {
    document.body.append(retry)
  }).finally(() => uploads.delete(slot)))
}

export function writeSave(slot: string, value: unknown) {
  const body = JSON.stringify(value)
  player.saves[slot] = JSON.parse(body)
  pending.set(slot, body)
  upload(slot)
}

export async function returnToLobby() {
  for (const slot of pending.keys()) upload(slot)
  await Promise.all(uploads.values())
  if (!pending.size) location.assign('/')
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
