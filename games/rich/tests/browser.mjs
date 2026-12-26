import assert from 'node:assert/strict'

export async function play({ a, b, click, switchAccount, join }) {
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
  await click(a, '单人游戏')
  await click(a, '开始游戏')
  await a.locator('.board canvas').waitFor()
  await switchAccount('甜橙水手')
  await click(a, '单人游戏')
  await a.locator('.setup').waitFor()
  await switchAccount('蓝莓船长')
  await click(a, '单人游戏')
  await a.getByRole('button', { name: '继续游戏' }).waitFor()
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
  await click(a, '遥控骰子')
  await a.locator('.targetGrid button').first().click()
  await a.locator('.purchase .btn').click()
  await b.reload()
  await b.locator('.roll:enabled').waitFor()
  console.log('通过萌岛大亨邀请、文字、双向语音、闭麦、交易同步、买地和刷新续局')
}
