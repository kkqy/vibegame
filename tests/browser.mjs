// 使用本机 Chrome 和临时数据库，让两名玩家走完同一套大厅和联机流程。
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'

mkdirSync('.tmp', { recursive: true })
process.env.TMPDIR = resolve('.tmp')
const data = mkdtempSync(resolve('.tmp/browser-'))
const problems = []
let server, browser, url
function start(port) {
  server = spawn(data + '/vibegame', [], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: port, DATA_DIR: data, COOKIE_SECURE: 'false' },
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
  await p.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer?.sampleRate === 16000 && this.buffer.getChannelData(0).some(n => Math.abs(n) > 0.002)) {
        document.body.dataset.heard = 'yes'
      }
      start.apply(this, args)
    }
  })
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
  await p.screenshot({ path: '.tmp/' + name + '.png', animations: 'disabled', fullPage: true })
}
const click = (p, name) => p.getByRole('button', { name, exact: true }).first().click()
const cat = (p, name) => p.locator('[data-do="' + name + '"]').first().click()
const tide = (p, name) => p.locator('[data-action="' + name + '"]').first().click()
async function signIn(p, name, register = false) {
  if (register) await click(p, '注册')
  await p.fill('#nickname', name)
  await p.fill('#password', 'play-together')
  await p.click('#login .play')
  await p.locator('#login').waitFor({ state: 'detached' })
}
async function enter(p, name) {
  await p.click('a.' + name)
  await p.waitForURL('**/' + name + '/')
  const identity = await p.locator('#player').textContent()
  assert.equal(JSON.parse(identity).name, '蓝莓船长')
  assert.ok(!/token|expires/i.test(identity))
}
async function home(p) {
  await click(p, '返回游戏大厅')
  await p.locator('.library').waitFor()
}

try {
  execFileSync('go', ['build', '-o', data + '/vibegame', './cmd/vibegame'], { stdio: 'inherit' })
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
  await a.keyboard.press('ArrowRight')
  await a.keyboard.press('Enter')
  await tide(a, 'duo')
  await tide(a, 'mode:endless')
  await tide(a, 'launch')
  await a.locator('.vitals').nth(1).waitFor()
  await a.keyboard.press('Escape')
  await tide(a, 'saveExit')
  await a.locator('[data-action="resume"]').waitFor()
  await home(a)
  await enter(a, 'bman')
  await cat(a, 'sound')
  await cat(a, 'story')
  await cat(a, 'startSolo')
  await a.locator('#board').waitFor()
  await a.reload()
  await a.locator('#board').waitFor()
  await cat(a, 'resume')
  await cat(a, 'pause')
  await cat(a, 'quit')
  await cat(a, 'leave')
  await home(a)
  await enter(a, 'rich')
  await click(a, '单人游戏')
  await click(a, '开始游戏')
  await a.locator('.board canvas').waitFor()
  await a.goto('/')
  await click(a, '退出登录')
  await signIn(a, '甜橙水手', true)
  await a.click('a.rain')
  await a.locator('.home').waitFor()
  assert.equal(await a.locator('[data-action="resume"]').count(), 0)
  await home(a)
  await a.click('a.rich')
  await click(a, '单人游戏')
  await a.locator('.setup').waitFor()
  await a.goto('/')
  await click(a, '退出登录')
  await signIn(a, '蓝莓船长')
  await enter(a, 'rich')
  await click(a, '单人游戏')
  await a.getByRole('button', { name: '继续游戏' }).waitFor()
  await a.goto('/')
  await enter(a, 'rain')
  await a.locator('[data-action="resume"]').waitFor()
  console.log('通过统一登录、三款游戏切换、单人暂停、本地双人和按账号隔离存档')

  await tide(a, 'online')
  await tide(a, 'create')
  await tide(a, 'launch')
  const code = await a.locator('.room-code strong').innerText()
  await b.goto('/rain/?room=' + code)
  await b.locator('#destination').getByText(/余潮信使/).waitFor()
  await signIn(b, '甜橙水手')
  await tide(b, 'pick:3')
  await tide(b, 'launch')
  await tide(b, 'ready')
  await a.getByText('已准备').waitFor()
  await tide(a, 'start')
  await a.locator('.health').waitFor()
  await b.locator('.health').waitFor()
  await b.keyboard.press('q')
  await a.locator('.notices').getByText(/甜橙水手 · 在此集合/).waitFor()
  await stop()
  url = await start(new URL(url).port)
  await b.reload()
  await b.locator('.health').waitFor()
  // 手机纵屏收起房间码，校验重连的房间与实际显示的玩家。
  await b.locator('.task').getByText(new RegExp(code)).waitFor({ state: 'attached' })
  await b.locator('.vitals').getByText(/甜橙水手/).waitFor()
  await a.locator('.allies').getByText(/2P .* HP/).waitFor()
  for (const p of [b, a]) {
    await tide(p, 'pause')
    await tide(p, 'leave')
    await home(p)
  }
  console.log('通过余潮信使邀请登录、准备、队友标记和服务器重启恢复')

  await enter(a, 'bman')
  await cat(a, 'lobby')
  await cat(a, 'create')
  await a.fill('#create [name=password]', '1234')
  await a.click('#create [type=submit]')
  const number = await a.locator('.room-head b').innerText()
  await b.goto('/bman/?room=' + number)
  await b.fill('#join [name=password]', '1234')
  await b.click('#join [type=submit]')
  await cat(b, 'ready')
  await cat(a, 'start')
  await a.locator('#board').waitFor()
  await b.locator('#board').waitFor()
  await b.reload()
  await b.locator('#board').waitFor()
  for (const p of [a, b]) {
    await cat(p, 'pause')
    await cat(p, 'quit')
    await cat(p, 'leave')
    await cat(p, 'home')
    await home(p)
  }
  console.log('通过爆弹喵队密码房、双人对战和刷新恢复')
  await shot(b, 'lobby-mobile')

  await enter(a, 'rich')
  await click(a, '联机游戏')
  await click(a, '创建房间')
  await a.locator('.mapGrid button').nth(1).click()
  await a.getByLabel('房间密码').fill('5577')
  await a.locator('dialog .btn').click()
  await a.locator('.copy').click()
  const invite = await a.getByLabel('邀请链接').inputValue()
  assert.match(invite, /\/rich\/\?room=\d{6}$/)
  await click(a, '关闭')
  await b.goto('/rich/')
  await b.getByRole('button', { name: '设置', exact: true }).waitFor()
  const fits = await b.locator('.top button').evaluateAll(buttons =>
    buttons.every(button => button.getBoundingClientRect().right <= innerWidth))
  assert.ok(fits, '手机顶部的设置按钮超出屏幕')
  await b.goto(invite)
  await b.locator('.roomLine').click()
  await b.getByPlaceholder('房间密码').fill('5577')
  await click(b, '加入房间')
  await b.locator('.chat').waitFor()
  await a.getByPlaceholder('发送消息…').fill('欢迎登岛！')
  await click(a, '发送')
  await b.getByText('欢迎登岛！').waitFor()

  // 只有玩家打开话筒后，对方才应收到带发送者编号的语音。
  await click(a, '开启麦克风')
  await b.waitForFunction(() => document.body.dataset.heard)
  await click(b, '开启麦克风')
  await a.waitForFunction(() => document.body.dataset.heard)
  await click(a, '管理 甜橙水手')
  await click(a, '关闭对方麦克风')
  await b.getByLabel('房主已闭麦').waitFor()
  await click(a, '关闭')
  await click(a, '关闭麦克风')
  await click(b, '准备')
  await click(a, '开始游戏')
  await a.locator('.board canvas').waitFor()
  await b.locator('.board canvas').waitFor()
  await click(a, '海岛股市')
  await click(a, '增加股数')
  await click(a, '买入 2 股')
  await b.locator('.banner').getByText(/买入花见 2 股/).waitFor()
  await click(a, '遥控骰子')
  await a.locator('.targetGrid button').first().click()
  await a.locator('.purchase .btn').click()
  await b.reload()
  await b.locator('.roll:enabled').waitFor()
  console.log('通过萌岛大亨邀请、文字、双向语音、闭麦、交易同步、买地和刷新续局')

  const lobby = await b.context().newPage()
  await lobby.goto(url + '/')
  await click(lobby, '退出登录')
  await b.locator('#signin').waitFor()
  assert.equal(await b.evaluate(async () => (await fetch('/api/me')).json()), null)

  // 不利用页面间的存储事件，直接检查服务端是否关闭本次登录下的三个连接。
  await lobby.goto(url + '/')
  await signIn(lobby, '甜橙水手')
  const closed = await lobby.evaluate(async () => {
    const connections = ['rain', 'bman', 'rich'].map(game => new WebSocket('ws://' + location.host + '/ws/' + game))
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
  })
  assert.deepEqual(closed, [4003, 4003, 4003])
  assert.equal((await a.request.get(url + '/api/me').then(r => r.json())).name, '蓝莓船长')
  assert.deepEqual(problems, [])
  console.log('通过跨标签退出、服务端关闭三条连接和资源加载检查')
} catch (e) {
  for (const p of browser?.contexts().flatMap(ctx => ctx.pages()) ?? []) {
    console.error(p.url(), (await p.locator('body').innerText({ timeout: 800 }).catch(() => '')).slice(0, 520))
  }
  console.error(problems)
  throw e
} finally {
  await browser?.close()
  await stop()
  rmSync(data, { recursive: true, force: true })
}
