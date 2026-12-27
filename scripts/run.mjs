import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, globSync } from 'node:fs'
import { developmentDB, project } from './games.mjs'
import { buildWeb } from './build.mjs'

const [task, id] = process.argv.slice(2)
const target = project(id)

function run(command, args, env = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', env: { ...process.env, ...env } })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

switch (task) {
  case 'catalog':
    for (const game of target.games) {
      const file = 'games/' + game.id + '/catalog.mjs'
      if (existsSync(file)) await import('../' + file)
    }
    break
  case 'check':
    run(process.execPath, ['node_modules/typescript/bin/tsc', '-p', id ? 'games/' + id : '.'])
    break
  case 'test':
  case 'test:web': {
    const files = target.games.flatMap(game => globSync('games/' + game.id + '/tests/*.test.ts'))
    if (files.length) run(process.execPath, ['--test', ...files])
    if (task === 'test') run('go', ['test', id ? './games/' + id + '/...' : './...'])
    break
  }
  case 'build':
    await buildWeb(target)
    break
  case 'dev': {
    await buildWeb(target)
    const env = { HOST: process.env.HOST || '127.0.0.1', DIST_DIR: target.dist, DATABASE_URL: developmentDB }
    if (id) {
      env.PORT = process.env.PORT || target.games[0].devPort
      env.DATABASE_URL = execFileSync('go', ['run', 'scripts/database.go', id + '_' + env.PORT], {
        env: { ...process.env, ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
      }).trim()
      // 浏览器按主机共享 Cookie，同一游戏的多个工作树也可用不同端口分别登录。
      env.COOKIE_NAME = 'vibe-' + id + '-' + env.PORT
    }
    run('go', ['run', ...target.goFiles], env)
    break
  }
  default:
    throw new Error('未知任务 ' + task)
}
