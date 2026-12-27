import assert from 'node:assert/strict'

export async function play({ a, b, click, switchAccount, join, restart, otherDevice }) {
  const player = JSON.parse(await a.locator('#player').textContent())
  assert.deepEqual(player.profile, { games: 0, wins: 0 })
  const history = await a.request.get('/api/rich/history')
  assert.deepEqual(await history.json(), [])

  for (const p of [a, b]) {
    await p.addInitScript(() => {
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.buffer?.sampleRate === 16000 && this.buffer.getChannelData(0).some(n => Math.abs(n) > 0.002)) {
          document.body.dataset.heard = 'yes'
        }
        start.apply(this, args)
      }
    })
  }
  await click(a, '设置')
  await click(a, '流畅')
  await click(a, '关闭')
  await click(a, '单人游戏')
  await click(a, '开始游戏')
  await a.locator('.board canvas').waitFor()
  await click(a, '看落点')
  const branch = a.locator('.targetGrid button').filter({ hasText: '贝壳桥' })
  assert.match(await branch.innerText(), /灯塔栈桥.*售价 600 · 租金 330/s)
  await branch.click()
  await a.locator('.banner').getByText(/到贝壳桥还有 5 步/).waitFor()
  await click(a, '遥控骰子')
  assert.match(await a.locator('.targetGrid .guided').innerText(), /贝壳桥/)
  await click(a, '在路线图上选择')
  assert.equal(await a.locator('.tileHint strong').innerText(), '贝壳桥')
  assert.match(await a.locator('.trip').innerText(), /灯塔栈桥/)
  await click(a, '用 5 点')
  await a.locator('.forkChoice .preferred').filter({ hasText: '灯塔栈桥' }).click()
  await a.locator('.purchase').getByText(/剩余 2,600 金币/).waitFor()
  await switchAccount('甜橙水手')
  await click(a, '单人游戏')
  await a.locator('.setup').waitFor()
  assert.equal(await a.locator('#solo-progress').count(), 0)
  await switchAccount('蓝莓船长')
  assert.equal(await a.locator('#solo-progress').innerText(), '继续第 1 回合')
  await click(a, '单人游戏')
  await a.locator('.resume').getByText(/等待购地/).waitFor()
  assert.deepEqual(await a.locator('.resume .stat b').allTextContents(), ['3,200', '0 处', '3,200'])
  await click(a, '继续游戏')
  await a.locator('.purchase').getByText(/贝壳桥/).waitFor()

  // 单人局保留 WebGL。双人联调时，两个软件模拟的 WebGL 棋盘会抢占 CPU，导致回合超时。
  // 让两端用游戏自带的渲染器完成整场对局，包括手机刷新和跨标签退出。
  for (const p of [a, b]) {
    await p.addInitScript(() => {
      if (location.pathname !== '/rich/') return
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return kind === 'webgl2' ? null : getContext.call(this, kind, ...args)
      }
    })
  }
  await a.reload()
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
  await join(invite)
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
  await click(a, '看落点')
  await a.locator('.targetGrid button').first().click()
  await a.locator('.banner').getByText(/到花见路还有 1 步/).waitFor()
  await click(a, '遥控骰子')
  await a.locator('.targetGrid .guided').click()
  await a.locator('.purchase .btn').click()
  await b.reload()
  await b.locator('.roll:enabled').waitFor()
  await click(b, '看落点')
  const rent = b.locator('.targetGrid button').first()
  assert.match(await rent.innerText(), /花见路.*(?:租金 −|护盾免租 )330/s)
  await click(b, '关闭')
  await click(b, '遥控骰子')
  await b.locator('.targetGrid button').filter({ hasText: '花见巷' }).tap()
  await b.locator('.forkChoice .preferred').filter({ hasText: '参道' }).tap()
  await b.locator('.purchase').getByText(/总资产 \+/).waitFor()
  assert.match(await b.locator('.purchase').innerText(), /花见巷.*租金 220/s)
  // 房主暂停时，另一端正等着购地。暂停后先后退出，不能让电脑替人做决定。
  await click(a, '离开对局')
  await click(a, '保存并离开')
  await b.getByText('对局已暂停').waitFor()
  await click(b, '保存并离开')
  for (const p of [a, b]) {
    await p.locator('.roomLine').getByText('返回对局').waitFor()
    await p.goto('/')
  }
  await restart()

  const c = await otherDevice()
  assert.deepEqual(JSON.parse(await c.locator('#player').textContent()).matches, [invite.slice(-6)])
  await click(c, '单人游戏')
  await click(c, '继续游戏')
  await c.locator('.purchase').getByText(/贝壳桥/).waitFor()
  await click(c, '离开对局')
  await click(c, '确认离开')
  await b.goto('/rich/')
  for (const p of [c, b]) {
    await click(p, '联机游戏')
    await p.locator('.roomLine').filter({ hasText: '蓝莓船长、甜橙水手' }).click()
    await p.getByText('对局已暂停').waitFor()
  }
  await c.getByText(/大家都已到席/).waitFor()
  await click(c, '继续游戏')
  await b.locator('.purchase').getByText(/花见巷/).waitFor()
  assert.match(await b.locator('.purchase').innerText(), /租金 220/)
  await c.locator('.board canvas').waitFor()
  assert.equal(await c.locator('.purchase').count(), 0)

  // 放弃席位后不能再返回，最后一人放弃后删除这局存档。
  for (const p of [c, b]) {
    await click(p, '离开对局')
    await click(p, '放弃席位')
    await click(p, '确认放弃')
    await p.locator('.lobbyPanel').waitFor()
    await p.reload()
    assert.deepEqual(JSON.parse(await p.locator('#player').textContent()).matches, [])
  }
  await c.context().close()
  console.log('通过萌岛大亨邀请、语音、交易同步、买地、触屏选路、跨设备单人续玩、联机暂停与重启读档')
}
