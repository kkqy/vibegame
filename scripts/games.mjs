import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

export const developmentDB = process.env.DATABASE_URL || 'postgres://vibegame:vibegame@127.0.0.1:55432/vibegame?sslmode=disable'

// 只读取本次选择的清单。其他游戏的文件可以处在尚未写完的状态。
export function project(id) {
  const ids = readdirSync('games').filter(name => existsSync('games/' + name + '/game.json'))
  if (id && !ids.includes(id)) throw new Error('找不到游戏 ' + id + '，可选 ' + ids.join('、'))
  const games = (id ? [id] : ids).map(name => {
    const config = JSON.parse(readFileSync('games/' + name + '/game.json', 'utf8'))
    return { ...config, id: name }
  }).sort((a, b) => a.order - b.order)

  mkdirSync('.tmp', { recursive: true })
  process.env.TMPDIR = resolve('.tmp')
  return {
    games,
    dist: id ? '.tmp/games/' + id + '/dist' : 'dist',
    goFiles: id ? ['cmd/vibegame/main.go', 'cmd/vibegame/game_' + id + '.go'] : ['./cmd/vibegame'],
  }
}
