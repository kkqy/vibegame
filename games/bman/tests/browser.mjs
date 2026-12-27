import assert from 'node:assert/strict'
import { frameReader } from '../shared/protocol.ts'

const cat = (p, name) => p.locator('[data-do="' + name + '"]').first().click()

async function watchGame(page) {
  const socket = await page.waitForEvent('websocket')
  const read = frameReader()
  let msg
  socket.on('framereceived', ({ payload }) => {
    msg = read(JSON.parse(payload))
  })
  const snapshot = async match => {
    await socket.waitForEvent('framereceived', () => msg.type === 'game' && match(msg.state))
    return msg.state
  }
  return { socket, snapshot }
}

export async function play({ a, b, home, enter, join, restart, otherDevice }) {
  const player = JSON.parse(await a.locator('#player').textContent())
  assert.deepEqual(player.profile, { cleared: 0, endless: 0, wins: 0, games: 0, best: 0 })
  const ranking = await a.request.get('/api/bman/ranking?mode=story')
  assert.deepEqual(await ranking.json(), [])
  await cat(a, 'sound')
  const desktop = a.viewportSize()
  await cat(a, 'endless')
  // 矮屏上先检查能否直接开局，点击会自动滚动并掩盖按钮被截掉的问题。
  await a.setViewportSize({ width: 360, height: 280 })
  assert.ok(await a.locator('[data-do=startSolo]').evaluate(btn =>
    btn.getBoundingClientRect().bottom <= btn.closest('.content').getBoundingClientRect().bottom))
  await cat(a, 'close')
  await cat(a, 'story')
  // 小屏上用键盘展开章节故事时，不能触发快捷开局。
  await a.setViewportSize({ width: 320, height: 480 })
  await a.locator('.chapter-note summary').press('Enter')
  await a.locator('.chapter-note[open] .tale').waitFor()
  await a.keyboard.press('Tab')
  assert.equal(await a.evaluate(() => document.activeElement.dataset.do), 'chapter:0')
  await a.setViewportSize(desktop)
  await cat(a, 'startSolo')
  await a.locator('#board').waitFor()
  const ride = a.locator('.ride-info strong')
  await ride.filter({ hasText: '步行中' }).waitFor()
  await a.keyboard.down('ArrowRight')
  await ride.filter({ hasText: '疾风摩托' }).waitFor()
  await a.keyboard.up('ArrowRight')
  assert.equal(await a.locator('#skill').textContent(), '飞驰')
  const [{ socket: solo, snapshot: single }] = await Promise.all([watchGame(a), a.reload()])
  await a.locator('#board').waitFor()
  await ride.filter({ hasText: '疾风摩托' }).waitFor()
  await cat(a, 'resume')
  // 在暂停回执到达之前恢复并按住左键，回执不能清掉新按键，否则松键不再上报。
  await a.evaluate(() => {
    for (const code of ['Escape', 'Escape', 'ArrowLeft']) document.dispatchEvent(new KeyboardEvent('keydown', { code }))
  })
  const held = await single(g => g.players[0].dir === 3)
  await a.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowLeft' })))
  const released = await single(g => g.players[0].dir === -1)
  assert.ok(released.players[0].ack > held.players[0].ack)
  assert.ok(released.players[0].ackTick >= held.now)
  await cat(a, 'pause')
  await cat(a, 'save')
  await a.locator('[data-do=matches]').waitFor()
  // 用现有账号练习，过关与重试都不能占用正式存档。
  await cat(a, 'guide')
  await cat(a, 'tutorial')
  await a.locator('#lesson').waitFor()
  await cat(a, 'pause')
  assert.equal(await a.locator('#dialog [data-do=save]').count(), 0)
  await cat(a, 'resume')
  const walk = async (key, dest) => {
    await a.keyboard.down(key)
    await single(g => g.tutorial && g.players[0].cell === dest && g.players[0].to === dest)
    await a.keyboard.up(key)
  }
  await walk('ArrowDown', 46)
  await walk('ArrowRight', 48)
  await a.keyboard.press('Space')
  await walk('ArrowUp', 18)
  await walk('ArrowRight', 20)
  await a.locator('#get-bike.done').waitFor()
  await a.keyboard.down('ArrowLeft')
  await a.keyboard.press('Shift')
  await a.keyboard.up('ArrowLeft')
  await a.locator('[data-do=firstStage]').waitFor()
  // 没有闪避时会碰到怪物。重试仍在同一座岛，按住方向闪避就能穿过去。
  await cat(a, 'dodge')
  await a.locator('#lesson').filter({ hasText: '按住向右，同时按闪避' }).waitFor()
  assert.equal(await a.locator('#plant').count(), 0)
  await a.keyboard.down('ArrowRight')
  await a.locator('#result .panel').filter({ hasText: '没能避开果冻怪' }).waitFor()
  await a.keyboard.up('ArrowRight')
  await cat(a, 'dodge')
  await a.locator('#lesson').filter({ hasText: '按住向右，同时按闪避' }).waitFor()
  await a.keyboard.down('ArrowRight')
  await a.keyboard.press('Shift')
  await a.locator('#reach-star.done').waitFor({ state: 'attached' })
  await a.keyboard.up('ArrowRight')
  await cat(a, 'driving')
  await a.locator('#lesson').filter({ hasText: '钻头车' }).waitFor()
  await walk('ArrowRight', 17)
  await a.keyboard.press('Shift')
  await a.locator('#break-box.done').waitFor()
  await walk('ArrowDown', 33)
  await a.keyboard.press('e')
  await a.locator('#get-skiff.done').waitFor()
  await a.keyboard.press('e')
  await a.locator('#get-skiff:not(.done)').waitFor()
  await a.setViewportSize({ width: 568, height: 320 })
  // 同时按住方向和换乘，按下就应换上艇并继续向下，松开不能再换一次。
  await a.keyboard.down('ArrowDown')
  await a.locator('#swap:enabled').hover()
  await a.mouse.down()
  await single(g => g.players[0].vehicle === 'skiff' && g.players[0].cell === 48)
  await a.mouse.up()
  await a.keyboard.up('ArrowDown')
  await a.setViewportSize(desktop)
  await a.keyboard.down('ArrowRight')
  await a.locator('#skill.suggested').waitFor({ state: 'attached' })
  await a.keyboard.press('Shift')
  await a.keyboard.up('ArrowRight')
  await a.locator('[data-do=firstStage]').waitFor()
  await cat(a, 'driving')
  await a.locator('#lesson').filter({ hasText: '钻头车' }).waitFor()
  await cat(a, 'pause')
  await cat(a, 'home')
  await a.locator('[data-do=matches]').waitFor()
  await cat(a, 'guide')
  await cat(a, 'guideTab:1')
  // 同一轮事件里连点两下并提前按方向，首帧之后只进一局，不补发放弹。
  const entries = []
  const opening = ({ payload }) => entries.push(JSON.parse(payload).op)
  solo.on('framesent', opening)
  await a.evaluate(() => {
    const btn = document.querySelector('[data-do=lights]')
    btn.click()
    btn.click()
    for (const code of ['ArrowRight', 'Space']) document.dispatchEvent(new KeyboardEvent('keydown', { code }))
  })
  await single(g => g.tutorial === 'lights' && g.players[0].cell === 33)
  solo.off('framesent', opening)
  assert.deepEqual(entries, ['lights', 'input'])
  await a.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowRight' })))
  await a.keyboard.press('Space')
  await walk('ArrowLeft', 31)
  await walk('ArrowUp', 16)
  await a.locator('#two-lamps.done').waitFor({ state: 'attached' })
  await a.locator('#result .panel').filter({ hasText: '双灯齐亮' }).waitFor()
  await cat(a, 'home')
  await a.locator('[data-do=matches]').waitFor()
  // 再存一份相同关卡的进度，跨设备时应按最近保存顺序显示，且各自保留出战伙伴和载具。
  await cat(a, 'story')
  await cat(a, 'cat:1')
  // 手柄长按确认跨进对局，不能误放弹。十字键交接后拔掉手柄必须停下。
  const inputs = []
  const collect = ({ payload }) => {
    const msg = JSON.parse(payload)
    if (msg.op === 'input') inputs.push([msg.dir, msg.action])
  }
  solo.on('framesent', collect)
  await a.evaluate(() => {
    const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: i === 0 }))
    const pad = { mapping: 'standard', axes: [0, 0], buttons }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [null, pad], configurable: true })
    document.querySelector('[data-do=startSolo]').focus()
    window.dispatchEvent(new Event('gamepadconnected'))
  })
  await a.locator('#board').waitFor()
  await a.evaluate(async () => {
    const { buttons } = navigator.getGamepads()[1]
    for (const held of [[0], [12], [12, 14], [12]]) {
      buttons.forEach((b, i) => { b.pressed = held.includes(i) })
      await new Promise(requestAnimationFrame)
    }
    delete navigator.getGamepads
    await new Promise(requestAnimationFrame)
    // 新方向先按下，旧键和同方向的另一颗键松开时，移动仍只发一次。
    for (const key of ['ArrowDown', 'ArrowRight', '-ArrowDown', 'KeyD', '-ArrowRight', '-KeyD']) {
      if (key.startsWith('-')) window.dispatchEvent(new KeyboardEvent('keyup', { code: key.slice(1) }))
      else document.dispatchEvent(new KeyboardEvent('keydown', { code: key }))
    }
  })
  const draftBase = await single(g => g.players[0].ack >= 7 && g.players[0].dir === -1)
  solo.off('framesent', collect)
  assert.deepEqual(inputs, [0, 3, 0, -1, 2, 1, -1].map(dir => [dir, undefined]))
  await cat(a, 'pause')
  await cat(a, 'save')
  await a.locator('[data-do=matches]').waitFor()
  await home(a)
  await restart()
  const device = await otherDevice()
  const saved = JSON.parse(await device.locator('#player').textContent()).matches
  assert.equal(saved.length, 2)
  await cat(device, 'matches')
  const rows = device.locator('.save-row')
  await rows.first().waitFor()
  assert.deepEqual(await rows.evaluateAll(list => list.map(row => row.dataset.do)), saved.map(code => 'rejoin:' + code))
  assert.match(await rows.first().innerText(), /雪团/)
  assert.equal(await rows.last().getByRole('img', { name: '疾风摩托' }).count(), 1)
  await cat(device, 'rejoin:' + saved[0])
  await device.locator('.ride-info strong').filter({ hasText: '步行中' }).waitFor()
  await cat(device, 'quit')
  await cat(device, 'leave')
  await cat(device, 'matches')
  await cat(device, 'rejoin:' + saved[1])
  await device.locator('.ride-info strong').filter({ hasText: '疾风摩托' }).waitFor()
  await cat(device, 'quit')
  await device.evaluate(() => {
    const send = WebSocket.prototype.send
    WebSocket.prototype.send = function (data) {
      window.draftSocket = this
      WebSocket.prototype.send = send
      send.call(this, data)
    }
  })
  await cat(device, 'leave')
  await device.locator('[data-do=story]').waitFor()
  // 在已经离开房间的设备上重放第三关结算，手动控制刷新回执的到达时机。
  await device.evaluate(g => {
    const ws = window.draftSocket
    const receive = msg => ws.onmessage({ data: JSON.stringify(msg) })
    window.picks = []
    ws.send = data => {
      const msg = JSON.parse(data)
      if (msg.op === 'choose') window.picks.push(msg.index)
      if (msg.op === 'solo') window.retry = msg
    }
    const p = g.players[0]
    Object.assign(g, { phase: 'draft', floor: 3, cleared: 3, until: g.now + 750 })
    Object.assign(p, { stars: 10, options: ['echo', 'fire', 'charge'] })
    receive({ type: 'room', room: { playing: true, solo: true, host: p.id, paused: false, seats: [] } })
    receive({ type: 'game', state: g })
    window.nextOffer = () => {
      Object.assign(p, { stars: 7, skipped: [p.options], options: ['feast', 'pulse', 'spark'] })
      receive({ type: 'game', state: g })
    }
    window.lose = () => {
      p.hp = 0
      receive({ type: 'game', state: { ...g, phase: 'over', floor: 4, chapter: 1 } })
    }
  }, draftBase)
  await device.locator('.chapter-story[open] summary').click()
  const refresh = device.locator('[data-do="choose:-1"]')
  await refresh.click()
  await device.keyboard.press('1')
  await device.locator('.relic:disabled').first().waitFor()
  const spot = await refresh.boundingBox()
  await device.evaluate(() => window.nextOffer())
  await device.locator('[data-do="choose:-2"]:enabled').waitFor()
  assert.equal(await device.locator('.chapter-story').evaluate(el => el.open), false)
  await device.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2)
  assert.deepEqual(await device.evaluate(() => window.picks), [-1])
  await cat(device, 'choose:-2')
  assert.deepEqual(await device.evaluate(() => window.picks), [-1, -2])
  // 换设备续玩后选择再战，保留存档中的雪团及当前章节。
  await device.evaluate(() => window.lose())
  await cat(device, 'again:1')
  assert.deepEqual(await device.evaluate(() => window.retry), { op: 'solo', mode: 'story', floor: 4, cat: 1 })
  await device.context().close()

  await enter()
  await cat(a, 'lobby')
  // 大厅的筛选顺序与建房选项不同，选择闯关后不应默认建成竞技房。
  await cat(a, 'filter:1')
  await cat(a, 'create')
  assert.equal(await a.locator('#create .active').textContent(), '闯关冒险')
  await cat(a, 'close')
  await cat(a, 'filter:0')
  await cat(a, 'create')
  await a.fill('#create [name=password]', '1234')
  await a.click('#create [type=submit]')
  const number = await a.locator('.room-head b').innerText()
  await join('/bman/?room=' + number)
  await b.fill('#join [name=password]', '1234')
  await cat(a, 'arenas')
  await cat(a, 'arena:2')
  await b.locator('.join-info').filter({ hasText: '潮汐遗迹' }).waitFor()
  // 邀请页实时显示空位。房主更改模式、移除陪练后还能用原来的密码加入。
  for (let i = 0; i < 3; i++) await cat(a, 'bot:-1')
  await b.locator('#join [type=submit]:disabled').filter({ hasText: '房间已满' }).waitFor()
  assert.equal(await b.locator('#join [name=password]').isVisible(), false)
  await cat(a, 'botLevel:0')
  await b.locator('.join-info').filter({ hasText: '入门陪练 ×3' }).waitFor()
  await cat(a, 'roomMode:1')
  await b.locator('.join-info').filter({ hasText: '闯关冒险' }).waitFor()
  await cat(a, 'roomMode:0')
  await b.locator('.join-info').filter({ hasText: '随机开场' }).waitFor()
  assert.equal(await b.inputValue('#join [name=password]'), '1234')
  await b.click('#join [type=submit]')
  const portrait = b.viewportSize()
  await b.setViewportSize({ width: 568, height: 320 })
  // 伙伴换猫时房主正在按快捷消息。更新座位不能把还没松开的按钮换掉。
  await a.locator('[data-do=say]').hover()
  await a.mouse.down()
  await b.locator('[data-do="cat:2"]').press('Enter')
  await b.locator('[data-do="cat:2"].active').waitFor()
  await a.locator('[data-do="cat:2"]:disabled').waitFor()
  await a.mouse.up()
  await a.locator('.quick').waitFor()
  await cat(a, 'close')
  // 小屏按钮不能被挤到屏幕外，键盘也应停在原控件。
  assert.equal(await b.evaluate(() => document.activeElement.dataset.do), 'cat:2')
  const ready = b.locator('[data-do=ready]')
  const box = await ready.boundingBox()
  assert.ok(box.y > 0 && box.y + box.height <= 320)
  await ready.press('Enter')
  await ready.filter({ hasText: '取消准备' }).waitFor()
  assert.equal(await b.evaluate(() => document.activeElement.dataset.do), 'ready')
  // 切回竞技后恢复标准强度。房主调整强度时队友看得见，准备和键盘焦点保持不变。
  await cat(a, 'bot:-1')
  await a.locator('[data-do="botLevel:1"].active').waitFor()
  await a.setViewportSize({ width: 568, height: 320 })
  await cat(a, 'botLevel:2')
  await b.locator('.room-play p').filter({ hasText: '高手陪练' }).waitFor()
  assert.equal(await b.locator('.bot-level').count(), 0)
  // 小屏选图后保留强度和对手的准备状态，不能让对手修改首图。
  await cat(a, 'arenas')
  assert.ok(await a.locator('#dialog .content').evaluate(c => c.scrollHeight <= c.clientHeight))
  await cat(a, 'arena:4')
  await b.locator('.arena-open').filter({ hasText: '月影浮城' }).waitFor()
  assert.equal(await b.locator('[data-do=arenas]').count(), 0)
  assert.equal(await a.locator('.bot-level .active').textContent(), '高手')
  assert.equal(await b.evaluate(() => document.activeElement.dataset.do), 'ready')
  assert.ok(await a.locator('.waiting .content').evaluate(c => c.scrollHeight <= c.clientHeight))
  await cat(a, 'bot:2')
  await b.locator('.room-play p').filter({ hasText: '全员就绪' }).waitFor()
  await a.setViewportSize(desktop)
  await b.setViewportSize(portrait)
  await cat(a, 'start')
  await a.locator('#board').waitFor()
  await b.locator('#board').waitFor()
  // 双人从对角出发，各自的金框和拾车方向应相反。
  await a.locator('.start-here.north.west').waitFor()
  await b.locator('.start-here.south.east').waitFor()
  assert.ok(await b.locator('.stage-title').getByText('月影浮城').isVisible())
  const dir = (await a.locator('.countdown small').textContent())[1]
  assert.ok(dir === '右' || dir === '下')
  assert.equal((await b.locator('.countdown small').textContent())[1], dir === '右' ? '左' : '上')
  for (const p of [a, b]) {
    await cat(p, 'pause')
    await cat(p, 'save')
    await p.locator('[data-do=matches]').waitFor()
    if (p === a) await b.locator('#away').filter({ hasText: '1人离线' }).waitFor()
    await home(p)
  }
  await restart()
  await enter()
  await b.goto('/bman/')
  for (const p of [a, b]) {
    assert.deepEqual(JSON.parse(await p.locator('#player').textContent()).matches, [number])
    await cat(p, 'matches')
    await p.locator('.save-row').filter({ hasText: '第1回合 · 月影浮城' }).waitFor()
    await cat(p, 'rejoin:' + number)
    await p.locator('#board').waitFor()
    if (p === a) await p.locator('#dialog').getByText('等待队友归队').waitFor()
  }
  await a.locator('#away').filter({ hasText: '人离线' }).waitFor({ state: 'hidden' })
  await a.locator('#veil').waitFor({ state: 'hidden' })
  const [{ snapshot }] = await Promise.all([watchGame(b), b.reload()])
  await b.locator('#board').waitFor()
  for (const [width, height] of [[440, 280], [539, 280], [568, 320]]) {
    await b.setViewportSize({ width, height })
    const area = await b.locator('#board').boundingBox()
    for (const selector of ['.battle-top', '.dpad', '#player-info', '#plant', '#skill']) {
      const control = await b.locator(selector).boundingBox()
      assert.ok(control.x + control.width <= area.x || control.x >= area.x + area.width, selector)
    }
    const status = await b.locator('#player-info').boundingBox()
    assert.ok(status.y + status.height <= (await b.locator('#plant').boundingBox()).y)
  }
  await b.locator('[data-do=pause]').tap()
  const save = await b.locator('#dialog [data-do=save]').boundingBox()
  assert.ok(save.y >= 0 && save.y + save.height <= 320)
  await b.locator('#dialog [data-do=guide]').press('Enter')
  await b.locator('[data-do="guideTab:3"]').press('Enter')
  await b.keyboard.press('End')
  await b.waitForFunction(() => {
    const guide = document.querySelector('.guide')
    return guide.scrollTop > 0 && guide.scrollHeight - guide.scrollTop - guide.clientHeight < 1
  })
  assert.ok((await b.locator('.guide .tabs').boundingBox()).y > 0)
  await b.keyboard.press('Escape')
  await b.locator('[data-do=resume]').first().tap()
  await b.setViewportSize({ width: 320, height: 320 })
  const initial = await snapshot(g => g.phase === 'play')
  assert.equal(initial.chapter, 3)
  assert.deepEqual(initial.players.map(p => p.name), ['蓝莓船长', '甜橙水手'])
  assert.ok(initial.players.every(v => v.vehicle === ''))
  assert.deepEqual(new Set(initial.vehicles.map(item => item.kind)), new Set(['bike', 'skiff', 'drill']))
  await b.locator('[data-pad=bomb]').tap()
  await b.locator('.dpad .d3').tap()
  const moved = await snapshot(g => g.bombs.length === 1 && g.players[1].cell !== g.bombs[0].cell)
  assert.ok(moved.players[1].ack > initial.players[1].ack)
  assert.equal(moved.players[0].ack, initial.players[0].ack)
  await b.locator('#plant[data-stock="1"]').waitFor()
  await b.locator('[data-pad=bomb]').tap()
  const { bombs } = await snapshot(g => g.bombs.length === 2)
  assert.equal(bombs[1].trigger, bombs[0].time)
  assert.ok(bombs[1].cells.some(cell => !bombs[0].cells.includes(cell)))
  await b.locator('#plant.cooling').waitFor()
  // 浏览器将放弹键滚入视野时，另一侧的方向盘和棋盘也应留在屏幕内。
  await b.locator('#plant').evaluate(el => el.scrollIntoView({ block: 'center', inline: 'center' }))
  for (const selector of ['.dpad', '#board', '#plant', '#skill']) {
    const box = await b.locator(selector).boundingBox()
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 320 && box.y + box.height <= 320, selector)
  }
  // 手指沿左上对角线轻微晃动时应保持向左，明确上滑再转向。
  const pad = await b.locator('.dpad').boundingBox()
  const finger = await b.context().newCDPSession(b)
  const move = (type, x, y) => finger.send('Input.dispatchTouchEvent', {
    type, touchPoints: [{ x: pad.x + pad.width * x, y: pad.y + pad.height * y }],
  })
  await move('touchStart', .18, .5)
  await move('touchMove', .22, .21)
  // 浏览器会将连续的触摸移动合并到下一次画面刷新。
  await b.evaluate(() => new Promise(requestAnimationFrame))
  assert.equal(await b.locator('.dpad .d3.pressed').count(), 1)
  await move('touchMove', .45, .17)
  await b.locator('.dpad .d0.pressed').waitFor({ timeout: 1500 })
  // 用另一触点暂时转向，抬起后应恢复仍按着的上键。
  await b.mouse.move(pad.x + pad.width * .18, pad.y + pad.height * .5)
  await b.mouse.down()
  assert.equal(await b.locator('.dpad .d3.pressed').count(), 1)
  await b.mouse.up()
  assert.equal(await b.locator('.dpad .d0.pressed').count(), 1)
  await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await finger.detach()
  assert.equal(await b.locator('.dpad .pressed').count(), 0)
  await b.setViewportSize(portrait)
  // 切换网络时改按上键，另一个玩家应看到新方向，不能重放离线期间的放弹。
  const refreshed = a.waitForEvent('websocket').then(ws =>
    ws.waitForEvent('framereceived', e => JSON.parse(e.payload).type === 'stats'))
  await a.evaluate(() => {
    const send = WebSocket.prototype.send
    WebSocket.prototype.send = function (data) {
      send.call(this, data)
      if (JSON.parse(data).op !== 'input') return
      WebSocket.prototype.send = send
      this.addEventListener('close', () => {
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowLeft' }))
        for (const code of ['ArrowUp', 'Space']) document.dispatchEvent(new KeyboardEvent('keydown', { code }))
      })
      this.close()
    }
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft' }))
  })
  const resumed = await snapshot(g => g.players[0].dir === 0)
  assert.equal(resumed.players[0].planted, 0)
  // 此账号没有完成过正式对局。即使战局仍在继续，重连也要补发可能在断线期间更新的账号成绩。
  assert.deepEqual(JSON.parse((await refreshed).payload).stats, player.profile)
  await a.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowUp' })))
  await snapshot(g => g.players[0].dir === -1)
  await a.keyboard.press('Space')
  await snapshot(g => g.bombs.some(bomb => bomb.owner === player.id))
  await cat(a, 'pause')
  await cat(a, 'quit')
  await cat(a, 'leave')
  await b.locator('#result [data-do=leave]').click()
  for (const p of [a, b]) {
    await cat(p, 'home')
    await cat(p, 'account')
    // 放弃席位的玩家不结算，留在场上的玩家只看到自己的成绩。
    if (p === a) await p.locator('.records').filter({ hasText: '真人对战' }).waitFor()
    else {
      await p.locator('.record').filter({ hasText: '竞技对战 · 橘饼' }).waitFor()
      assert.equal(await p.locator('.record').count(), 1)
    }
    await cat(p, 'close')
    await home(p)
  }
  // 方向盘按着时，另一根手指标记载具只产生指针事件，不会产生普通点击。
  const [coop] = await Promise.all([watchGame(a), enter()])
  await cat(a, 'lobby')
  await cat(a, 'filter:1')
  await cat(a, 'create')
  await a.click('#create [type=submit]')
  // 全队尚未通关时，房主也不能从第二章起步。
  await cat(a, 'chapters')
  assert.equal(await a.locator('.arena-picker .arena-card:disabled').count(), 3)
  await cat(a, 'startChapter:0')
  const code = await a.locator('.room-head b').innerText()
  await b.goto('/bman/')
  await cat(b, 'lobby')
  await cat(b, 'code')
  // 在手机房号框直接粘贴邀请链接，不能被六位上限截成网址开头。
  const codeField = b.locator('#join [name=code]')
  await codeField.fill('12')
  await codeField.evaluate((input, code) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', location.origin + '/bman/?room=' + code)
    input.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  }, code)
  assert.equal(await codeField.inputValue(), code)
  await b.click('#join [type=submit]')
  await b.locator('.arena-open').filter({ hasText: '第1关' }).waitFor()
  assert.equal(await b.locator('[data-do=chapters]').count(), 0)
  await b.setViewportSize({ width: 320, height: 320 })
  assert.ok(await b.locator('[data-do=ready]').evaluate(btn => {
    const r = btn.getBoundingClientRect()
    return r.bottom <= innerHeight && btn.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
  }))
  await cat(b, 'ready')
  await b.setViewportSize(portrait)
  await cat(a, 'start')
  const game = await coop.snapshot(g => g.phase === 'play')
  await b.locator('.countdown').waitFor({ state: 'detached' })
  const touch = await b.context().newCDPSession(b)
  const turn = await b.locator('.dpad .d3').boundingBox()
  const field = await b.locator('#board').boundingBox()
  const target = game.vehicles[0].cell
  const left = { id: 1, x: turn.x + turn.width / 2, y: turn.y + turn.height / 2 }
  const point = { id: 2, x: field.x + (target % 15 + .5) * field.width / 15,
    y: field.y + (Math.floor(target / 15) + .5) * field.height / 13 }
  const received = coop.socket.waitForEvent('framereceived', e => JSON.parse(e.payload).type === 'signal')
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [left] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [left, point] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [point] })
  const flag = JSON.parse((await received).payload)
  assert.equal(flag.cell, target)
  assert.equal(flag.cat, game.players[1].cat)
  assert.equal(await b.locator('.dpad .d3.pressed').count(), 1)
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await touch.detach()
  for (const p of [a, b]) {
    await cat(p, 'pause')
    await cat(p, 'quit')
    await cat(p, 'leave')
    await cat(p, 'home')
    await home(p)
  }
  console.log('通过爆弹喵队四座练习岛、闪避重试、星纹台点灯、载具换乘与跨设备恢复、密码房重启续玩、双人对战、触屏连锁放弹和双指合作标记')
}
