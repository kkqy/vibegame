// 用最小工作副本验证同时新增两款游戏，无需复制现有游戏或改动工作区的注册文件。
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

await mkdir('.tmp', { recursive: true })
const cwd = await mkdtemp(resolve('.tmp/template-'))
async function run(...args) {
  const child = spawn(process.execPath, args, { cwd, stdio: 'inherit' })
  const [code] = await once(child, 'exit')
  assert.equal(code, 0, args.join(' '))
}

try {
  for (const path of [
    'go.mod', 'go.sum', 'package.json', 'tsconfig.json', 'cmd/vibegame/main.go',
    'internal', 'web', 'scripts', 'templates', 'tests/browser.mjs',
  ]) {
    await cp(path, cwd + '/' + path, { recursive: true })
  }
  await symlink(resolve('node_modules'), cwd + '/node_modules', 'junction')
  await mkdir(cwd + '/games')
  await Promise.all([
    run('scripts/new-game.mjs', 'sun', '太阳', '8091'),
    run('scripts/new-game.mjs', 'moon', '月亮', '8092'),
  ])
  const ids = ['sun', 'moon']
  await Promise.all(ids.map(id => run('scripts/run.mjs', 'build', id)))
  for (const id of ids) {
    const cards = JSON.parse(await readFile(cwd + '/.tmp/games/' + id + '/dist/games.json', 'utf8'))
    assert.deepEqual(cards.map(card => card.id), [id])
  }
  await run('tests/browser.mjs')

  // 模拟另一款游戏处在编辑中，独立开发仍需能检查、编译并联机。
  await writeFile(cwd + '/games/moon/game.json', '{')
  await writeFile(cwd + '/games/moon/client/main.ts', 'const')
  await writeFile(cwd + '/games/moon/server/module.go', 'package')
  await run('scripts/run.mjs', 'check', 'sun')
  await run('tests/browser.mjs', 'sun')
  console.log('通过并行接入、独立构建和单游戏联调')
} finally {
  await rm(cwd, { recursive: true, force: true })
}
