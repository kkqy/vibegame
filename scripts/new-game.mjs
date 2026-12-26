import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'

const [id, name, port] = process.argv.slice(2)
const devPort = Number(port)
if (!/^[a-z][a-z0-9]*$/.test(id ?? '') || !name || !Number.isInteger(devPort) || devPort < 1 || devPort > 65535) {
  console.error('请执行 npm run new:game -- 游戏标识 游戏名称 开发端口')
  console.error('例如 npm run new:game -- comet 星河 8091')
  process.exit(1)
}

const dir = 'games/' + id
await mkdir(dir)
await cp('templates/game', dir, { recursive: true })
const entry = `package main

import "github.com/kkqy/vibegame/games/${id}/server"

func init() { games["${id}"] = server.Open }
`
await writeFile('cmd/vibegame/game_' + id + '.go', entry, { flag: 'wx' })

const config = JSON.parse(await readFile(dir + '/game.json', 'utf8'))
config.name = name
config.devPort = devPort
await writeFile(dir + '/game.json', JSON.stringify(config, null, 2) + '\n')
console.log('已创建 ' + dir + '，运行 npm run dev -- ' + id + ' 开始开发。')
