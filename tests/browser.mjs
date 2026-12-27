// 使用本机 Chrome 和临时数据库，让两名玩家走完同一套大厅和联机流程。
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { chromium } from 'playwright-core'
import { developmentDB, project } from '../scripts/games.mjs'
import { buildWeb } from '../scripts/build.mjs'

const id = process.argv[2]
const target = project(id)
const data = mkdtempSync(resolve('.tmp/browser-'))
const dist = data + '/dist'
const problems = []
let server, browser, url, database, databaseURL
function start(port) {
  server = spawn(data + '/vibegame', [], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: port, DATABASE_URL: databaseURL, DIST_DIR: dist, COOKIE_SECURE: 'false' },
  })
  return new Promise((ready, reject) => {
    server.once('error', reject)
    server.once('exit', () => reject(new Error('游戏服务启动失败')))
    server.stderr.on('data', line => {
      const match = /localhost:(\d+)/.exec(String(line))
      if (match) ready('http://127.0.0.1:' + match[1])
      else console.error(String(line))
    })
  })
}
async function stop() {
  if (server?.exitCode === null && !server.killed) {
    server.kill('SIGTERM')
    const [code] = await once(server, 'exit')
    assert.equal(code, 0)
  }
}
async function open(width, height) {
  const ctx = await browser.newContext({
    baseURL: url, viewport: { width, height }, hasTouch: width < 800, isMobile: width < 800,
    permissions: ['microphone'],
  })
  const p = await ctx.newPage()
  p.setDefaultTimeout(15000)
  p.on('pageerror', error => problems.push(error.stack))
  p.on('crash', () => problems.push('页面崩溃 ' + p.url()))
  p.on('response', r => {
    if (r.status() >= 400 && !r.url().includes('/api/')) problems.push(r.status() + ' ' + r.url())
  })
  return p
}
async function shot(p, name) {
  if (process.env.SCREENSHOTS !== '1') return
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({ path: '.tmp/' + (id ? id + '-' : '') + name + '.png', animations: 'disabled', fullPage: true })
}
const click = (p, name) => p.getByRole('button', { name, exact: true }).first().click()
async function signIn(p, name, register = false) {
  if (register) await click(p, '注册')
  await p.fill('#nickname', name)
  await p.fill('#password', 'play-together')
  await p.click('#login .play')
  await p.locator('#login').waitFor({ state: 'detached' })
}
async function enter(p, game, name = '蓝莓船长', keyboard = false) {
  if (keyboard) {
    await p.keyboard.press('ArrowRight')
    await p.keyboard.press('Enter')
  } else {
    await p.click('nav a[href="/' + game.id + '/"]')
  }
  await p.waitForURL('**/' + game.id + '/')
  const identity = await p.locator('#player').textContent()
  assert.equal(JSON.parse(identity).name, name)
  assert.ok(!/token|expires/i.test(identity))
}
async function restart() {
  await stop()
  url = await start(new URL(url).port)
}
async function home(p) {
  await click(p, '返回游戏大厅')
  await p.locator('.library').waitFor()
}

try {
  await buildWeb({ ...target, dist })
  execFileSync('go', ['build', '-o', data + '/vibegame', ...target.goFiles], { stdio: 'inherit' })
  database = spawn('go', ['run', 'scripts/database.go'], {
    env: { ...process.env, DATABASE_URL: developmentDB }, stdio: ['pipe', 'pipe', 'inherit'],
  })
  const lines = createInterface({ input: database.stdout })
  databaseURL = (await lines[Symbol.asyncIterator]().next()).value
  assert.ok(databaseURL, '无法创建临时数据库')
  url = await start(0)
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/opt/google/chrome/chrome',
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--enable-unsafe-swiftshader'],
  })
  const a = await open(1366, 800)
  const b = await open(390, 844)
  await a.goto('/')
  await shot(a, 'login')
  await signIn(a, '蓝莓船长', true)
  await a.locator('.library').waitFor()
  await shot(a, 'lobby')
  await b.goto('/')
  await signIn(b, '甜橙水手', true)
  await b.locator('.library').waitFor()
  await shot(b, 'lobby-mobile')
  assert.deepEqual(await a.locator('nav h2').allTextContents(), target.games.map(game => game.name))
  assert.ok(!(await a.content()).includes('ZgotmplZ'), '大厅卡片出现无法渲染的样式或链接')

  for (const [index, game] of target.games.entries()) {
    await enter(a, game, '蓝莓船长', index === 0)
    const path = 'games/' + game.id + '/tests/browser.mjs'
    if (existsSync(path)) {
      const { play } = await import('../' + path)
      await play({
        a, b, click, home, restart, enter: () => enter(a, game),
        async otherDevice() {
          const device = await open(1366, 800)
          await device.goto('/')
          await signIn(device, '蓝莓船长')
          await enter(device, game)
          return device
        },
        async switchAccount(name) {
          await a.goto('/')
          await click(a, '退出登录')
          await signIn(a, name)
          await enter(a, game, name)
        },
        async join(invite) {
          await b.goto('/')
          await click(b, '退出登录')
          await b.locator('#signin').waitFor()
          await b.goto(invite)
          await b.locator('#destination').getByText(game.name, { exact: false }).waitFor()
          await signIn(b, '甜橙水手')
        },
      })
    }
    await a.goto('/')
    await a.locator('.library').waitFor()
  }
  console.log('通过统一登录、游戏切换和各游戏的单人及联机流程')

  const lobby = await b.context().newPage()
  await lobby.goto(url + '/')
  await click(lobby, '退出登录')
  await b.locator('#signin').waitFor()
  assert.equal(await b.evaluate(async () => (await fetch('/api/me')).json()), null)

  // 不利用页面间的存储事件，直接检查服务端是否关闭本次登录下的全部连接。
  await lobby.goto(url + '/')
  await signIn(lobby, '甜橙水手')
  const closed = await lobby.evaluate(async games => {
    const connections = games.map(game => new WebSocket('ws://' + location.host + '/ws/' + game))
    await Promise.all(connections.map(link => new Promise((ok, fail) => {
      link.onopen = ok
      link.onerror = fail
    })))
    const endings = connections.map(link => new Promise(resolve => {
      link.onclose = event => resolve(event.code)
      setTimeout(() => resolve(0), 6000)
    }))
    await fetch('/api/logout', { method: 'POST' })
    return Promise.all(endings)
  }, target.games.map(game => game.id))
  assert.deepEqual(closed, target.games.map(() => 4003))
  assert.equal((await a.request.get(url + '/api/me').then(r => r.json())).name, '蓝莓船长')
  assert.deepEqual(problems, [])
  console.log('通过跨标签退出、服务端关闭各游戏连接和资源加载检查')
} catch (e) {
  for (const p of browser?.contexts().flatMap(ctx => ctx.pages()) ?? []) {
    console.error(p.url(), (await p.locator('body').innerText({ timeout: 800 }).catch(() => '')).slice(0, 520))
  }
  console.error(problems)
  throw e
} finally {
  await browser?.close()
  await stop()
  if (database?.exitCode === null) {
    const done = once(database, 'exit')
    database.stdin.end()
    const [code] = await done
    assert.equal(code, 0, '临时数据库清理失败')
  }
  rmSync(data, { recursive: true, force: true })
}
