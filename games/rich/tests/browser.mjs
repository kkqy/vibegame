import assert from 'node:assert/strict'
import { act, createGame } from '../shared/game.ts'

// 镜头会随屏幕和棋盘尺寸变化。在目标附近用悬停提示确定落点，实际操作仍由鼠标或触屏完成。
async function boardPoint(page, name, u, v) {
  const previous = await page.evaluateHandle(() => ({ frames: 0 }))
  const point = await page.waitForFunction(([name, u, v, previous]) => {
    const canvas = document.querySelector('.board canvas')
    const cx = Math.round(innerWidth * u), cy = Math.round(innerHeight * v)
    function hits(x, y) {
      if (document.elementFromPoint(x, y) !== canvas) return false
      canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, pointerType: 'mouse' }))
      return canvas.title.split(' · ')[0] === name
    }
    const inside = (x, y) => hits(x, y) && hits(x - 3, y) && hits(x + 3, y) && hits(x, y - 3) && hits(x, y + 3)
    for (let r = 0; r <= 48; r += 8) {
      for (let dx = -r; dx <= r; dx += 8) for (let dy = -r; dy <= r; dy += 8) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
        const x = cx + dx, y = cy + dy
        if (!inside(x, y)) continue
        // 旋屏时购地面板先出现，棋盘随后才切到房屋特写。跨帧确认同一位置还能命中。
        previous.frames = previous.x === x && previous.y === y ? previous.frames + 1 : 1
        previous.x = x
        previous.y = y
        return previous.frames >= 3 && { x, y }
      }
    }
    previous.frames = 0
  }, [name, u, v, previous])
  const position = await point.jsonValue()
  await previous.dispose()
  await point.dispose()
  return position
}

export async function play({ a, b, click, switchAccount, join, restart, otherDevice }) {
  const history = await a.request.get('/api/rich/history')
  assert.deepEqual(await history.json(), { games: 0, wins: 0, recent: [] })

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
  // 静音期间也能预先调好各项音量，调整其中一项不能让其他声音突然响起。
  await click(a, '静音')
  await click(a, '设置')
  const effect = a.getByRole('slider', { name: /游戏音效/ })
  await effect.press('ArrowLeft')
  await a.getByRole('dialog').getByRole('button', { name: '恢复声音' }).click()
  await effect.press('ArrowRight')
  await click(a, '流畅')
  await click(a, '关闭')
  const originalSize = a.viewportSize()
  await a.setViewportSize({ width: 480, height: 320 })
  await click(a, '单人游戏')
  await click(a, '星环港湾')
  assert.ok(await a.locator('dialog.setup').evaluate(d => d.scrollHeight <= d.clientHeight), '横屏开局要能直接选地图和难度')
  await click(a, '海岛挑战')
  assert.ok(await a.locator('dialog.album').evaluate(d => d.scrollHeight <= d.clientHeight), '横屏时三项挑战和选岛按钮应同时可见')
  await a.setViewportSize({ width: 440, height: 280 })
  await click(a, '上一座岛')
  assert.ok(await a.locator('dialog.album').evaluate(d => d.scrollHeight <= d.clientHeight), '长目标不能把选岛按钮顶出小屏幕')
  await click(a, '选择蘑菇森林')
  await a.setViewportSize({ width: 480, height: 320 })
  // 开局前就应按本人所选角色和岛屿一起算价。
  await click(a, '樱花小町')
  await a.setViewportSize({ width: 320, height: 480 })
  await a.locator('.heroes button').nth(1).click()
  assert.ok(await a.locator('dialog.setup').evaluate(d =>
    d.scrollHeight <= d.clientHeight &&
    d.querySelector('.demoLine').getBoundingClientRect().bottom <= d.querySelector('.rule').getBoundingClientRect().top,
  ), '小屏选角时台词不应挡住地图说明')
  await a.setViewportSize({ width: 568, height: 320 })
  await click(a, '查看路线')
  // 每种用途用独立图标，缩放后也不把文字挤回格子里。无障碍名称仍可用于选格。
  assert.ok(await a.locator('.streetPlan').evaluate(el => {
    const cells = [...el.querySelectorAll('button[data-site]')]
    return cells.every(b => b.getAttribute('aria-label') && b.querySelector('b img') && !b.innerText.trim()) &&
      new Set(cells.map(b => b.querySelector('img').src)).size === 9
  }))
  await click(a, '花见路，第 2 格')
  assert.equal(await a.locator('.tileHint p').innerText(), '桃桃折后价 432 金币 · 可连 2 栋')
  // 重按同一目的地，不能把刚选的支路换回第一条。
  await click(a, '月泉湾，第 15 格')
  await click(a, '换路线 1/2')
  await click(a, '月泉湾，第 15 格')
  assert.match(await a.locator('.trip').innerText(), /红桥小巷/)
  await a.setViewportSize({ width: 540, height: 320 })
  const mapTop = await a.locator('.streetPlan').evaluate(el => el.getBoundingClientRect().top)
  await click(a, '起点，第 1 格')
  const lap = a.locator('.trip')
  assert.match(await lap.innerText(), /绕岛一圈 28 步.*沿途 12 块地皮 · 1 个宝藏格.*参道/s)
  await click(a, '最长')
  assert.match(await lap.innerText(), /绕岛一圈 72 步.*沿途 28 块地皮 · 5 个宝藏格.*枫溪路/s)
  await click(a, '上一条路线')
  assert.match(await lap.innerText(), /换路线 9\/10/)
  await click(a, '最短')
  assert.match(await lap.innerText(), /绕岛一圈 28 步.*参道/s)
  assert.match(await a.locator('.tileHint p').innerText(), /顺行 \+600 · 最多抽 1 张卡/)
  assert.ok(await a.locator('dialog.atlas').evaluate(d => d.scrollHeight <= d.clientHeight))
  assert.equal(await a.locator('.streetPlan').evaluate(el => el.getBoundingClientRect().top), mapTop)
  await a.locator('dialog.atlas .close').click()
  await a.locator('.heroes button').first().click()
  await click(a, '椰风海岸')
  await a.setViewportSize(originalSize)
  await click(a, '开始游戏')
  await a.locator('.board canvas').waitFor()
  // 四档在同一位置切换，窄屏也不能把回合数挤到玩家栏。
  await a.setViewportSize({ width: 375, height: 812 })
  const speed = a.getByRole('button', { name: '切换速度' })
  const position = await speed.boundingBox()
  for (const label of ['2×', '3×', '电脑2×', '1×']) {
    await speed.click()
    assert.equal(await speed.textContent(), label)
    assert.deepEqual(await speed.boundingBox(), position)
  }
  assert.ok(await a.locator('.mapName').evaluate(el =>
    el.getBoundingClientRect().bottom < document.querySelector('.score').getBoundingClientRect().top,
  ))
  await a.setViewportSize({ width: 320, height: 480 })
  assert.ok(await a.getByRole('button', { name: '返回全景' }).isVisible(), '小屏默认跟随时也应保留全景按钮')
  await a.setViewportSize({ width: 1366, height: 800 })
  await a.getByRole('button', { name: '查看路线图，当前在起点' }).click()
  await a.setViewportSize(originalSize)
  assert.equal(await a.locator('.trip').count(), 0)
  await click(a, '起点，第 1 格')
  await click(a, '最长')
  await click(a, '沿路引导')
  await a.locator('.banner').getByText(/到起点还有 62 步/).waitFor()
  await a.locator('.mapName').click()
  assert.equal(await a.getByRole('button', { name: '最长' }).getAttribute('aria-pressed'), 'true')
  await click(a, '最短')
  await click(a, '沿路引导')
  await a.locator('.banner').getByText(/到起点还有 36 步/).waitFor()
  await click(a, '看落点')
  const branch = a.locator('.targetGrid button').filter({ hasText: '贝壳道' })
  assert.match(await branch.innerText(), /灯塔栈桥.*售价 600 · 租金 330/s)
  await branch.click()
  await a.locator('.banner').getByText(/到贝壳道还有 5 步/).waitFor()
  await a.setViewportSize({ width: 440, height: 280 })
  await click(a, '遥控骰子')
  assert.match(await a.locator('.targetGrid .guided').innerText(), /贝壳道/)
  assert.ok(await a.locator('.targetGrid .guided').evaluate(el => {
    const row = el.getBoundingClientRect()
    const list = el.parentElement.getBoundingClientRect()
    return row.top >= list.top && row.bottom <= list.bottom
  }), '打开遥控骰子时可直接点选已标记的支路')
  // 翻到最后一个点数时，仍能直接关窗或切回路线图。
  await a.locator('.targetGrid button').last().scrollIntoViewIfNeeded()
  assert.ok(await a.locator('.rollPlan').evaluate(d => d.scrollTop === 0 && d.scrollHeight <= d.clientHeight))
  await click(a, '在路线图上选择')
  // 窄横屏曾把整张地图压成一个点。每个可选格中心都要能点中它自己。
  await a.setViewportSize({ width: 440, height: 280 })
  assert.ok(await a.locator('.streetPlan button:enabled').evaluateAll(cells => cells.length > 1 && cells.every(el => {
    const r = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
  })))
  // 放大时选中格必须在视野内，收回全岛后仍沿用同一条支路。
  await click(a, '放大地图')
  const focused = a.locator('.streetPlan [aria-pressed=true]')
  assert.equal(await focused.getAttribute('data-site'), '62')
  assert.ok(await focused.evaluate(el => {
    const r = el.getBoundingClientRect()
    return r.width >= 44 && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
  }))
  await click(a, '查看全岛')
  assert.equal(await focused.getAttribute('data-site'), '62')
  await a.setViewportSize({ width: 540, height: 320 })
  assert.ok(await a.locator('dialog.atlas').evaluate(d => d.scrollHeight <= d.clientHeight), '遥控骰子选点和确认应在同一屏')
  await a.setViewportSize(originalSize)
  assert.equal(await a.locator('.tileHint strong').innerText(), '贝壳道')
  assert.match(await a.locator('.trip').innerText(), /灯塔栈桥/)
  await click(a, '用 5 点')
  await a.locator('.forkChoice').waitFor()
  assert.deepEqual(await a.locator('.forkChoice .row button').evaluateAll(buttons =>
    buttons.map(b => [b.title, !!b.querySelector('.shortcut')]),
  ), [['沿路回起点最短 34 步', false], ['沿路回起点最短 32 步', true]])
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
  await a.locator('.purchase').getByText(/贝壳道/).waitFor()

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
  // 从首页试走几步再退出，正式存档仍停在原来的购地选择。
  await a.setViewportSize({ width: 320, height: 568 })
  await a.emulateMedia({ reducedMotion: 'reduce' })
  await click(a, '上手练习')
  const names = a.locator('.practice .personName')
  await names.last().waitFor()
  assert.ok(await names.evaluateAll(items => items.every(el => el.clientWidth >= el.scrollWidth && el.clientHeight > 1)))
  await click(a, '前进 5 步')
  assert.equal(await a.locator('.toss').evaluate(el => getComputedStyle(el).opacity), '1')
  await a.locator('.practice .forkChoice button').first().click()
  // 小横屏从棋盘点房屋，切到四级租金后仍能直接关闭预览。
  await a.setViewportSize({ width: 440, height: 280 })
  await a.getByRole('button', { name: '看房' }).waitFor()
  await a.locator('.practice .board canvas').click({ position: await boardPoint(a, '贝壳湾', 0.45, 0.55) })
  const cottage = a.getByRole('dialog', { name: '贝壳湾' })
  // 小屋绘制完成后，草坪底座不能被画布底边截断。
  await a.waitForFunction(() => {
    const c = document.querySelector('.practice .showHouse')
    return c?.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[3]
  })
  assert.ok(await cottage.locator('.showHouse').evaluate(c =>
    !c.getContext('2d').getImageData(0, c.height - 1, c.width, 1).data.some(Boolean),
  ))
  const cottageImage = await cottage.locator('.showHouse').evaluate(c => c.toDataURL())
  await cottage.locator('.rents button').last().click()
  // 减少动态效果时，静止的小屋仍要在切换等级后重新绘制。
  await a.waitForFunction(before => document.querySelector('.practice .showHouse').toDataURL() !== before, cottageImage)
  assert.ok(await cottage.evaluate(d => d.scrollTop === 0 && d.scrollHeight <= d.clientHeight))
  await click(a, '关闭')
  await a.setViewportSize({ width: 320, height: 568 })
  await click(a, '购买 600')
  await a.locator('.practice .amount').filter({ hasText: '2,600' }).waitFor()
  await click(a, '重新练习')
  await a.getByRole('button', { name: '前进 5 步' }).waitFor()
  assert.deepEqual(await a.locator('.practice .cash').allTextContents(), ['3,200', '3,200'])
  // 练习 B 路有一栋自己的房。买下一栋连排后，收费和升级都按两栋之和。
  await click(a, '前进 5 步')
  await a.locator('.practice .forkChoice button').last().click()
  const lesson = a.locator('.practiceCard')
  await lesson.getByText(/两栋连排.*收 550 金币/).waitFor()
  await click(a, '看房')
  assert.match(await a.locator('.rentStreet').innerText(), /2 栋连排.*收 550.*330.*220/s)
  await click(a, '关闭')
  await click(a, '购买 600')
  await click(a, '桃桃出发')
  await lesson.getByText(/两栋共收 550 金币/).waitFor()
  await click(a, '下回合')
  await click(a, '免费升级')
  await lesson.getByText(/整排租金从 550 涨到 820/).waitFor()
  await click(a, '退出练习')
  await a.emulateMedia({ reducedMotion: 'no-preference' })
  await a.setViewportSize(originalSize)
  await click(a, '单人游戏')
  await a.locator('.resume').getByText(/等待购地/).waitFor()
  await click(a, '关闭')
  await click(a, '联机游戏')
  // 宽屏下返回游戏首页和退出到平台大厅的按钮应分居两侧。
  await click(a, '返回')
  await click(a, '联机游戏')
  await a.setViewportSize({ width: 480, height: 320 })
  await click(a, '创建房间')
  await a.locator('.mapGrid button').nth(1).click()
  await a.getByLabel('房间名').fill('周末小岛000000')
  assert.ok(await a.locator('dialog.setup').evaluate(d => d.scrollHeight <= d.clientHeight), '横屏建房不必滚动找密码和确认按钮')
  await a.getByLabel('房间密码').fill('5577')
  await a.setViewportSize({ width: 568, height: 320 })
  await a.locator('dialog .btn').click()
  await a.locator('.waiting .btn:disabled').filter({ hasText: '请邀请好友或添加电脑' }).waitFor()
  await a.locator('.copy').click()
  const invite = await a.getByLabel('邀请链接').inputValue()
  assert.match(invite, /\/rich\/\?room=\d{6}$/)
  assert.ok(await a.locator('.invite').evaluate(d => d.scrollHeight <= d.clientHeight))
  // 此浏览器只授予了麦克风权限。复制受限时，仍可手动复制已选中的完整链接。
  await click(a, '复制链接')
  await a.getByText('请手动复制上方链接').waitFor()
  assert.ok(await a.getByLabel('邀请链接').evaluate(d => d.selectionStart === 0 && d.selectionEnd === d.value.length))
  await click(a, '关闭')
  await b.goto('/rich/')
  await b.getByRole('button', { name: '设置', exact: true }).waitFor()
  const fits = await b.locator('.top button').evaluateAll(buttons =>
    buttons.every(button => button.getBoundingClientRect().right <= innerWidth))
  assert.ok(fits, '手机顶部的设置按钮超出屏幕')
  await join(invite)
  // 完整房号不能匹配到名字里恰好含有同一串数字的其他房间。
  const search = b.locator('.search input')
  await search.fill('000000')
  await b.locator('.empty').filter({ hasText: '找不到 #000000' }).waitFor()
  await search.fill(invite)
  assert.equal(await search.inputValue(), invite.slice(-6))
  await search.fill('#' + invite.slice(-6))
  assert.equal(await b.locator('.roomLine span:not(.preview)').innerText(), '1/4')
  await b.locator('.roomLine').click()
  // 受邀者还没确认时，房主可公开房间再设置新密码。旧输入不应阻止加入或被重复使用。
  await b.getByPlaceholder('房间密码').fill('1111')
  await click(b, '加入房间')
  await b.getByText('房间密码错误').waitFor()
  await click(a, '房间设置')
  await click(a, '取消密码')
  await click(a, '保存设置')
  await b.locator('.joinSummary').filter({ hasText: '房间已公开' }).waitFor()
  assert.equal(await b.getByPlaceholder('房间密码').count(), 0)
  await click(a, '房间设置')
  await click(a, '设置密码')
  await a.getByLabel('新房间密码').fill('5577')
  assert.ok(await a.locator('dialog.setup').evaluate(d => d.scrollHeight <= d.clientHeight))
  await click(a, '保存设置')
  assert.equal(await b.getByPlaceholder('房间密码').inputValue(), '')
  assert.equal(await b.getByText('房间密码错误').count(), 0)
  await b.getByPlaceholder('房间密码').fill('5577')
  await click(b, '加入房间')
  await b.locator('.chat').waitFor()
  const waiting = a.locator('.waiting .btn:disabled').filter({ hasText: '等 1 位玩家准备' })
  await waiting.waitFor()
  await a.setViewportSize({ width: 440, height: 280 })
  assert.ok(await a.locator('.waiting').evaluate(panel => panel.getBoundingClientRect().bottom <= innerHeight),
    '窄横屏等候时，准备按钮和聊天输入不能落到屏外')
  await a.getByPlaceholder('发送消息…').fill('欢迎登岛！')
  await click(a, '发送')
  await b.getByText('欢迎登岛！').waitFor()
  // 翻阅旧消息时收到新消息，等玩家主动跳回末尾，不能替他滚走。
  const messages = a.locator('.messages')
  await b.getByPlaceholder('发送消息…').fill('这局先去买房，记得留点现金过桥。'.repeat(8))
  await click(b, '发送')
  await messages.getByText(/这局先去买房/).waitFor()
  assert.ok(await a.locator('.waiting').evaluate(d => d.getBoundingClientRect().bottom <= innerHeight))
  await messages.evaluate(d => {
    d.scrollTop = 0
  })
  await b.getByPlaceholder('发送消息…').fill('出发吧')
  await click(b, '发送')
  await a.getByRole('button', { name: '查看 1 条新消息' }).waitFor()
  assert.equal(await messages.evaluate(d => d.scrollTop), 0)
  await click(a, '查看 1 条新消息')
  assert.ok(await messages.evaluate(d => d.scrollTop > 0 && d.scrollHeight - d.scrollTop - d.clientHeight <= 1))

  // 只有玩家打开话筒后，对方才应收到带发送者编号的语音。
  await click(a, '开启麦克风')
  await b.waitForFunction(() => document.body.dataset.heard)
  await click(b, '开启麦克风')
  await a.waitForFunction(() => document.body.dataset.heard)
  await click(a, '管理 甜橙水手')
  // 草稿不能盖住禁言原因，解除后仍能继续编辑。
  const unfinished = b.getByPlaceholder('发送消息…')
  await unfinished.fill('我先去买地')
  await click(a, '禁止发送文字')
  await b.getByText('房主已禁止你发送文字').waitFor()
  await click(a, '关闭对方麦克风')
  await b.getByText('房主已将你禁言并闭麦').waitFor()
  await click(a, '解除禁言')
  await b.getByLabel('房主已闭麦').waitFor()
  assert.equal(await unfinished.inputValue(), '我先去买地')
  await unfinished.fill('')
  await click(a, '关闭')
  await click(a, '关闭麦克风')
  await a.setViewportSize(originalSize)
  const phone = b.viewportSize()
  await b.setViewportSize({ width: 320, height: 480 })
  assert.ok(await b.locator('.chat form').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight))
  await click(b, '准备')
  await a.locator('.waiting .btn:enabled').filter({ hasText: '开始游戏' }).waitFor()
  await click(b, '取消准备')
  await waiting.waitFor()
  await click(b, '准备')
  // 主动取消后仍显示「准备」，改动房间设置则应让玩家知道重新准备的原因。
  await a.locator('.waiting .btn:enabled').filter({ hasText: '开始游戏' }).waitFor()
  await click(a, '1 位')
  await b.getByRole('button', { name: '电脑人数已改 · 重新准备' }).waitFor()
  await click(a, '无')
  await b.locator('.roomMap').getByText(/0 位电脑/).waitFor()
  await click(b, '电脑人数已改 · 重新准备')
  await b.setViewportSize(phone)
  const draft = a.getByPlaceholder('发送消息…')
  await draft.fill('准备去买地')
  // 立即切回全景，不在跟随镜头拉远途中捏住格子。
  await b.emulateMedia({ reducedMotion: 'reduce' })
  await click(a, '开始游戏')
  await a.locator('.board canvas').waitFor()
  await b.locator('.board canvas').waitFor()
  await click(b, '返回全景')
  // 竖屏全景捏住月泉街旁的幸运卡放大两倍，同时向左上平移。
  // 这里在弹窗内容之外，松手后生成的点击不能把刚打开的详情关掉。
  const card = await boardPoint(b, '幸运卡', 0.78, 0.54)
  const touch = await b.context().newCDPSession(b)
  for (let i = 0; i <= 6; i++) {
    const x = card.x - i * 10, y = card.y - i * 27, radius = 24 + i * 4
    await touch.send('Input.dispatchTouchEvent', {
      type: i === 0 ? 'touchStart' : 'touchMove',
      touchPoints: [{ x: x - radius, y, id: 0 }, { x: x + radius, y, id: 1 }],
    })
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await touch.detach()
  assert.equal(await b.locator('dialog[open]').count(), 0)
  await b.touchscreen.tap(card.x - 60, card.y - 162)
  await b.getByRole('dialog', { name: '幸运卡' }).waitFor()
  // 樱花小町有多处幸运卡，查看路线要选中刚才点的那一格。
  await click(b, '看路线')
  assert.equal(await b.locator('.streetPlan [aria-pressed=true]').getAttribute('data-site'), '11')
  await click(b, '详情')
  assert.equal(await b.getByRole('button', { name: '看路线' }).count(), 0)
  await b.getByRole('dialog', { name: '幸运卡' }).getByRole('button', { name: '关闭' }).tap()
  await click(b, '关闭')
  // 等待时按自己的位置预览落点。对方交易或移动不会打断查看，此时也不能选点出发。
  await click(b, '遥控骰子')
  const preview = b.getByRole('dialog', { name: '遥控骰子' })
  assert.match(await preview.innerText(), /轮到你时，掷骰前可用 1 张卡/)
  const firstStop = preview.locator('.targetGrid > :first-child')
  assert.match(await firstStop.innerText(), /花见路.*售价/s)
  await firstStop.tap()
  assert.equal(await preview.locator('.targetGrid button, .aim').count(), 0)
  assert.equal(await preview.locator('.time').count(), 0)
  await a.setViewportSize({ width: 480, height: 320 })
  await click(a, '房间聊天')
  assert.equal(await draft.inputValue(), '准备去买地')
  await draft.fill('我在选地')
  await a.waitForFunction(() => {
    const d = document.querySelector('.roomTalk .messages')
    return d && d.scrollTop > 0 && d.scrollHeight - d.scrollTop - d.clientHeight <= 1
  })
  await click(a, '快捷消息')
  await a.setViewportSize({ width: 440, height: 280 })
  assert.ok(await a.locator('.roomTalk').evaluate(d =>
    d.scrollHeight <= d.clientHeight && d.querySelector('form input').clientWidth >= d.clientWidth / 2,
  ), '横屏打开快捷消息时，草稿仍需留有足够宽度')
  await click(a, '关闭')
  await a.setViewportSize({ width: 568, height: 320 })
  await click(a, '海岛股市')
  // 手机在等待时按下股市空白处，轮到自己时松手。浏览器可能把点击发给刚出现的买入按钮。
  await a.locator('.market').dispatchEvent('pointerdown')
  const buyOne = a.getByRole('button', { name: '买入 1 股', exact: true })
  await buyOne.dispatchEvent('click', { detail: 1 })
  assert.ok(await buyOne.isVisible(), '换回合前的按压不能替玩家买股票')
  // 横屏交易不用先滚动。点一次加号后，按实际成交价预览现金。
  assert.ok(await a.locator('.market').evaluate(d => d.scrollHeight <= d.clientHeight))
  assert.match(await a.locator('.market .panelTitle .time').innerText(), /^\d+ 秒$/)
  await click(a, '增加股数')
  await a.locator('.listings button[aria-pressed=true]').click()
  await a.setViewportSize({ width: 440, height: 280 })
  assert.ok(await a.locator('.market').evaluate(d => d.scrollHeight <= d.clientHeight && d.scrollWidth <= d.clientWidth),
    '窄横屏上的报价、分红和买卖按钮应能同时看见')
  assert.equal(await a.locator('#buyHint').innerText(), '买后现金 3,000')
  assert.equal(await a.locator('#buyPayout').innerText(), '预计分红 10')
  // 用交易后收到的房间快照模拟重连。只回放给当前页面，不向服务端提交额外动作。
  await a.evaluate(() => {
    const send = WebSocket.prototype.send
    WebSocket.prototype.send = function (data) {
      send.call(this, data)
      if (typeof data !== 'string' || JSON.parse(data).op !== 'play') return
      WebSocket.prototype.send = send
      this.addEventListener('message', function capture(e) {
        if (typeof e.data !== 'string' || JSON.parse(e.data).type !== 'room') return
        this.removeEventListener('message', capture)
        window.replayRoom = (nextRound) => {
          const packet = JSON.parse(e.data)
          const g = packet.room.game
          if (nextRound) {
            g.round++
            g.seq++
            g.traded = false
            g.players[g.turn].pos = 2
          }
          this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(packet) }))
        }
      })
    }
  })
  await click(a, '买入 2 股')
  await a.locator('.banner').getByText(/成交后现金 3,000/).waitFor()
  await b.locator('.banner').getByText(/买入花见 2 股/).waitFor()
  assert.equal(await b.locator('.roll').innerText(), '看落点')
  assert.ok(await preview.isVisible())
  await click(a, '海岛股市')
  assert.match(await a.locator('.market .rule').innerText(), /已交易.*买入花见 2 股/s)
  assert.match(await a.locator('.market').innerText(), /第 4 回合收盘 · 当前预计分红 10/)
  assert.equal(await a.locator('.market .order').count(), 0)
  await click(a, '关闭')
  await a.setViewportSize(originalSize)
  await click(a, '遥控骰子')
  await click(a, '在路线图上选择')
  await click(a, '花见路，第 2 格')
  await a.evaluate(() => window.replayRoom(false))
  assert.equal(await a.locator('.tileHint strong').innerText(), '花见路')
  // 跳过一轮后仍由本人掷骰，但原目标已超出六步。旧窗口应收起，棋盘仍能操作。
  await a.evaluate(() => window.replayRoom(true))
  await a.locator('.mapName').getByText(/第 2 /).waitFor()
  assert.equal(await a.locator('dialog[open]').count(), 0)
  await a.evaluate(() => {
    window.replayRoom(false)
    delete window.replayRoom
  })
  await a.locator('.mapName').getByText(/第 1 /).waitFor()
  await click(a, '看落点')
  await a.locator('.targetGrid button').first().click()
  await a.locator('.banner').getByText(/到花见路还有 1 步/).waitFor()
  await click(a, '遥控骰子')
  await a.locator('.targetGrid .guided').click()
  // 待购地时发出消息后断线，丢掉回执。重连应从房间恢复消息，仍可保存或亲自购地。
  await a.locator('.purchase').waitFor()
  await b.locator('.banner').getByText(/在考虑买下花见路/).waitFor()
  assert.match(await firstStop.innerText(), /花见路.*售价/s)
  await click(a, '房间聊天')
  assert.equal(await draft.inputValue(), '我在选地')
  await b.setViewportSize({ width: 440, height: 280 })
  await a.evaluate(() => {
    const send = WebSocket.prototype.send
    WebSocket.prototype.send = function (data) {
      send.call(this, data)
      if (typeof data !== 'string' || JSON.parse(data).op !== 'say') return
      WebSocket.prototype.send = send
      this.onmessage = null
      this.close()
    }
  })
  await click(a, '发送')
  const incoming = b.locator('button.peek').filter({ hasText: '我在选地' })
  assert.equal(await incoming.evaluate(el => getComputedStyle(el).opacity), '1')
  assert.ok(await incoming.evaluate(el =>
    el.getBoundingClientRect().right < document.querySelector('.comm').getBoundingClientRect().left,
  ), '横屏新消息预览不能被股市按钮盖住')
  await b.setViewportSize(phone)
  await a.locator('.chat').getByText('我在选地').waitFor()
  assert.equal(await draft.inputValue(), '')
  assert.equal(await b.getByLabel('房间聊天').locator('small').innerText(), '1')
  await b.emulateMedia({ reducedMotion: 'no-preference' })
  await click(a, '关闭')
  await click(a, '离开对局')
  assert.ok(await a.getByRole('button', { name: '保存并离开' }).isEnabled())
  await click(a, '关闭')
  // 手指还按在等待中的「看落点」时换了回合，松手不能误掷骰子。
  await preview.locator('.close').tap()
  const hold = await b.context().newCDPSession(b)
  const die = await b.locator('.roll').boundingBox()
  await hold.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: die.x + die.width / 2, y: die.y + die.height / 2, id: 0 }],
  })
  await a.locator('.purchase .btn').click()
  const roll = b.getByRole('button', { name: '掷骰子', exact: true })
  await roll.waitFor()
  await hold.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await hold.detach()
  await click(a, '看落点')
  const nextRoll = a.getByRole('dialog', { name: '我的落点' })
  assert.match(await nextRoll.locator('.targetGrid > :first-child').innerText(), /花见街/)
  assert.equal(await nextRoll.locator('.targetGrid button, .aim').count(), 0)
  assert.equal(await nextRoll.locator('.time').count(), 1)
  await click(a, '关闭')
  await b.reload()
  await roll.waitFor()
  assert.equal(await b.locator('.person:has(.selfTag) .personName').textContent(), '甜橙水手')
  await b.locator('.banner').getByText('掷骰前可用 1 张卡').waitFor()
  // 竖屏从设置查规则。向下读完一页，倒计时不能挡住切换页签的按钮。
  await click(b, '设置')
  await click(b, '玩法指南')
  const guide = b.locator('dialog.guide')
  assert.match(await guide.locator('.myTurn').innerText(), /轮到你/)
  assert.match(await guide.locator('.time').innerText(), /^\d+ 秒$/)
  await guide.getByText('房间聊天', { exact: true }).scrollIntoViewIfNeeded()
  await guide.getByRole('button', { name: '图例' }).tap()
  assert.ok(await guide.locator('.tileKey').evaluate(el =>
    new Set([...el.querySelectorAll('img')].map(img => img.src)).size === 12 && el.scrollWidth <= el.clientWidth,
  ))
  await guide.getByRole('button', { name: '卡片' }).tap()
  assert.ok(await guide.locator('.stack').evaluate(d => d.scrollTop === 0))
  await click(b, '关闭')
  await b.setViewportSize({ width: 440, height: 280 })
  assert.ok(await b.locator('.banner').evaluate(d =>
    d.clientHeight < innerHeight / 2 && d.scrollWidth <= d.clientWidth,
  ), '窄横屏的倒计时和看落点不能把回合提示挤成竖排')
  await click(b, '看落点')
  await b.setViewportSize(phone)
  const rent = b.locator('.targetGrid button').first()
  assert.match(await rent.innerText(), /花见路.*(?:租金 −|护盾免租 )330/s)
  assert.equal(await rent.getByRole('img', { name: '房主 蓝莓船长' }).count(), 1)
  await click(b, '关闭')
  await click(b, '遥控骰子')
  await b.locator('.targetGrid button').filter({ hasText: '花见道' }).tap()
  await b.locator('.forkChoice').waitFor()
  await b.setViewportSize({ width: 480, height: 280 })
  assert.ok(await b.locator('.forkChoice').evaluate(panel => {
    const text = document.createRange()
    text.selectNodeContents(panel.querySelector('h3 > span'))
    const lines = new Set([...text.getClientRects()].map(rect => rect.top))
    return lines.size <= 2 && panel.scrollWidth <= panel.clientWidth
  }), '窄横屏倒计时不能挤压步数或把路线按钮挤出面板')
  await b.setViewportSize(phone)
  await click(b, '海岛股市')
  assert.match(await b.locator('.market .rule').innerText(), /回棋盘选路/)
  await click(b, '关闭')
  // 伙伴暂停时，遥控骰子已经消耗。原标签页刷新并回到同一步，仍要指向本人选过的参道。
  await click(a, '离开对局')
  await click(a, '保存并离开')
  await b.getByText('对局已暂停').waitFor()
  await b.reload()
  await b.getByText('对局已暂停').waitFor()
  await a.locator('.roomLine').filter({ hasText: '甜橙水手在选路' }).click()
  await a.getByText(/大家都已到席/).waitFor()
  await click(a, '继续游戏')
  await b.locator('.forkChoice h3').getByText(/去花见道走 B/).waitFor()
  await b.locator('.forkChoice .preferred').filter({ hasText: '参道' }).tap()
  await b.locator('.purchase').getByText(/总资产 \+/).waitFor()
  assert.match(await b.locator('.purchase').innerText(), /花见道.*租金 275/s)
  // 房主暂停时，另一端正等着购地。暂停后先后退出，不能让电脑替人做决定。
  await click(a, '离开对局')
  await click(a, '保存并离开')
  await b.getByText('对局已暂停').waitFor()
  await b.setViewportSize({ width: 440, height: 280 })
  assert.ok(await b.locator('.waiting').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight))
  await click(b, '保存并离开')
  await b.setViewportSize(phone)
  for (const p of [a, b]) {
    await p.locator('.roomLine').getByText('返回对局').waitFor()
    await p.goto('/')
  }
  await restart()

  const c = await otherDevice()
  assert.deepEqual(JSON.parse(await c.locator('#player').textContent()).matches, [invite.slice(-6)])
  await click(c, '单人游戏')
  await click(c, '继续游戏')
  await c.locator('.purchase').getByText(/贝壳道/).waitFor()
  await click(c, '离开对局')
  await click(c, '确认离开')
  await b.goto('/rich/')
  for (const p of [c, b]) {
    await click(p, '联机游戏')
    const step = (p === b ? '你' : '甜橙水手') + '在考虑购地 · 花见道'
    const row = p.locator('.roomLine').filter({ hasText: step })
    assert.match(await row.innerText(), /蓝莓船长、甜橙水手/)
    assert.equal(await row.locator('span:not(.preview)').innerText(), '2 人')
    await row.click()
    await p.getByText('对局已暂停').waitFor()
    await p.locator('.roomMap').getByText(step).waitFor()
  }
  await c.getByText(/大家都已到席/).waitFor()
  await click(c, '继续游戏')
  await b.locator('.purchase').getByText(/花见道/).waitFor()
  assert.match(await b.locator('.purchase').innerText(), /租金 275/)
  await c.locator('.board canvas').waitFor()
  assert.equal(await c.locator('.purchase').count(), 0)

  // 等待时先定位对方准备买的房子。换人后留在原处，既能看到新租金，也能直接回到自己的回合。
  await c.locator('.mapName').click()
  await c.locator('.streetPlan').getByRole('button', { name: /花见道，/ }).click()
  await click(c, '详情')
  await click(c, '定位房屋')
  assert.equal(await c.locator('.locateBar .myTurn').count(), 0)
  await b.locator('.purchase .btn').click()
  await c.locator('.locateBar .myTurn').getByText('轮到你').waitFor()
  assert.match(await c.locator('.locateInfo').innerText(), /甜橙水手\s*租金 275/)
  await c.locator('.locateBar .myTurn').click()
  await c.locator('.roll:enabled').waitFor()
  await c.setViewportSize({ width: 480, height: 320 })
  // 持有两股时，确认卖出前就能看出全部卖掉会失去这次分红。
  await click(c, '海岛股市')
  await click(c, '增加股数')
  assert.ok(await c.locator('.market').evaluate(d => d.scrollHeight <= d.clientHeight && d.scrollWidth <= d.clientWidth))
  assert.equal(await c.locator('#sellPayout').innerText(), '预计分红 0')
  await click(c, '关闭')
  // 从对手的走势切回本人，房产清单和卖房试算都应跟随选中的玩家。
  await c.locator('.person').nth(1).click()
  // 从对手头像打开排行，仍应标出当前登录者。
  assert.match(await c.locator('.wealth .rank:has(.selfTag)').innerText(), /蓝莓船长/)
  await click(c, '资产走势')
  await click(c, '查看走势 蓝莓船长')
  await click(c, '房产清单')
  assert.match(await c.locator('.ledger h3').innerText(), /蓝莓船长/)
  await c.locator('.holding').filter({ hasText: '花见路' }).click()
  const house = c.locator('dialog:has(.property)')
  assert.ok(await house.evaluate(d => d.scrollHeight <= d.clientHeight))
  assert.match(await house.innerText(), /售后现金 2,880 · 总资产 −240/)
  await house.locator('.rents button').last().click()
  // 看完旧记录再等对方卖房。列表上方插入新消息时，底下正在读的内容留在原处。
  await b.setViewportSize({ width: 568, height: 320 })
  await click(b, '对局记录')
  const log = b.getByRole('dialog', { name: '对局记录' })
  assert.ok(await log.evaluate(async d => {
    await Promise.all(d.getAnimations().map(animation => animation.finished))
    d.scrollTop = d.scrollHeight
    return d.scrollTop > 0
  }))
  await click(c, '出售 1 级房 · +360')
  await c.locator('.banner').getByText(/卖房后现金 2,880/).waitFor()
  await b.locator('.banner').getByText(/出售花见路/).waitFor()
  await log.getByText(/出售花见路/).waitFor()
  const shifted = await log.evaluate(d => d.scrollHeight - d.scrollTop - d.clientHeight)
  assert.ok(shifted <= 1, '新增卖房记录后，正在阅读的位置偏移了 ' + shifted + ' 像素')
  await click(b, '关闭')
  // 只有本人用卡才会让原来的手牌选择失效。
  await click(b, '免租盾')
  await click(c, '免租盾')
  assert.match(await b.locator('.cardDetail .itemIntro b').innerText(), /下次掷骰没有可免的租金/)
  assert.equal(await b.getByRole('button', { name: '使用免租盾' }).count(), 0)
  assert.match(await c.locator('.cardDetail .itemIntro b').innerText(), /本次最多可免租 275/)
  await click(c, '使用免租盾')
  await b.locator('.banner').getByText(/使用了免租盾/).waitFor()
  assert.ok(await b.getByRole('dialog', { name: '免租盾' }).isVisible())
  await click(b, '关闭')
  await b.setViewportSize({ width: 390, height: 844 })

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

  // 星环港湾的长岔路。横屏放大后，A 不能被底部选项盖住，B 不能跑到地图名下面。
  const fork = createGame(7, 40, [
    { id: 0, hero: 1, name: '甜橙水手' },
    { id: -1, hero: 3, name: '橘猫船长在星环港湾' },
    { id: -2, hero: 2, name: '椰子水手' },
    { id: -3, hero: 4, name: '蓝莓船长' },
  ])
  fork.players[1].shields = 2
  fork.players[0].pos = 2
  fork.players[0].cash = 236
  fork.phase = 'fork'
  fork.flight = true
  fork.remaining = 12
  fork.traps[73] = 'mine'
  // 两处房产分别为 385 和 275。路过第一栋不收费，停在第二栋时合并成一笔。
  for (const i of [13, 14]) fork.lots[i] = { owner: 1, level: 1 }
  const owner = JSON.parse(await b.locator('#player').textContent())
  const saved = await b.request.put('/api/rich/saves/solo', {
    data: fork, headers: { 'X-Player-ID': String(owner.id) },
  })
  assert.ok(saved.ok())
  await b.emulateMedia({ reducedMotion: 'reduce' })
  await b.setViewportSize({ width: 568, height: 320 })
  await b.goto('/rich/?mode=single')
  await click(b, '继续游戏')
  await b.locator('.forkChoice').getByText(/前进还剩 12 步/).waitFor()
  assert.equal(await b.locator('.quip').isVisible(), false, '横屏选路时临时气泡不能盖住方向标记')
  assert.ok(await b.locator('.person').nth(3).evaluate(player => {
    const cash = player.querySelector('.cash').getBoundingClientRect()
    return player.contains(document.elementFromPoint(cash.left + cash.width / 2, cash.top + cash.height / 2))
  }), '横屏选路时第四位玩家的现金仍能点开资产')
  const forkBoard = b.locator('.board canvas')
  await forkBoard.hover({ position: { x: 260, y: 65 } })
  assert.equal(await forkBoard.getAttribute('title'), '星环桥 · 售价 540', '路标应指向被地雷拦停的那格，并显示本人的折后价')
  await b.mouse.move(320, 145)
  await b.mouse.wheel(0, -800)
  const sign = await boardPoint(b, '岔路口', 0.68, 0.59)
  await b.touchscreen.tap(sign.x, sign.y)
  await b.locator('.forkChoice').getByText(/前进还剩 3 步/).waitFor()
  // 目标传送门有出口地价，本次却只够走到月球桥，付不起连排租金。
  await b.setViewportSize({ width: 440, height: 280 })
  await b.locator('.mapName').tap()
  const atlas = b.locator('dialog.atlas')
  await atlas.getByRole('button', { name: /传送门/ }).tap()
  assert.match(await atlas.locator('.tileHint').innerText(), /跃迁至星环路.*售价 540/)
  assert.match(await atlas.locator('.routeHint').innerText(), /本次停在月球桥.*2 栋总租金 −660.*会破产/)
  assert.ok(await atlas.evaluate(d => d.scrollHeight <= d.clientHeight))
  const forkTop = await atlas.locator('.streetPlan').evaluate(el => el.getBoundingClientRect().top)
  const moon = atlas.getByRole('button', { name: /月球巷，/ })
  await moon.tap()
  assert.match(await atlas.locator('.routeHint').innerText(), /路过.*还要走 1 步/)
  // 在月球巷上沿往上滑 4 像素，松手后不能被浏览器补发的点击改回月球巷。
  const edge = await moon.boundingBox()
  const drag = await b.context().newCDPSession(b)
  for (const dy of [2, -2]) {
    await drag.send('Input.dispatchTouchEvent', {
      type: dy > 0 ? 'touchStart' : 'touchMove',
      touchPoints: [{ x: edge.x + edge.width / 2, y: edge.y + dy, id: 0 }],
    })
  }
  await drag.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await drag.detach()
  assert.match(await atlas.locator('.tileHint').innerText(), /2 栋总租金 −660.*会破产/)
  assert.equal(await atlas.locator('.streetPlan').evaluate(el => el.getBoundingClientRect().top), forkTop, '落点提示换行不移动棋盘')
  await atlas.getByRole('button', { name: '跟随镜头' }).tap()
  await atlas.waitFor({ state: 'hidden' })
  // 长昵称被截断、矮屏收起昵称时，免租次数仍要看得到。
  const shield = b.getByRole('img', { name: '免租盾 2 次' })
  assert.equal(await shield.innerText(), '2')
  await b.setViewportSize({ width: 320, height: 568 })
  assert.ok(await shield.isVisible())
  await b.goto('/')
  // 点出口也能选中传送门。引导应当只数到入口，出口的地雷不参与本次结算。
  fork.players[0].pos = 15
  fork.remaining = 1
  fork.traps[1] = 'mine'
  assert.ok((await b.request.put('/api/rich/saves/solo', {
    data: fork, headers: { 'X-Player-ID': String(owner.id) },
  })).ok())
  await b.goto('/rich/?mode=single')
  await click(b, '继续游戏')
  await b.locator('.mapName').tap()
  await atlas.getByRole('button', { name: /星环路，/ }).tap()
  assert.match(await atlas.locator('.trip').innerText(), /距目标 1 步.*银河大道/s)
  assert.match(await atlas.locator('.tileHint').innerText(), /跃迁至星环路.*售价 540/)
  assert.doesNotMatch(await atlas.locator('.tileHint').innerText(), /地雷/)
  await click(b, '沿路引导')
  await b.locator('.forkChoice .preferred').getByText('银河大道').waitFor()
  await b.goto('/')
  // 同一宝藏有两种走法。遥控骰可走长线的前六步，也可以手动改走两步的近路。
  const trip = createGame(7, 24, fork.players.slice(0, 2).map(({ id, hero, name }) => ({ id, hero, name })))
  trip.players[0].pos = 11
  assert.ok((await b.request.put('/api/rich/saves/solo', {
    data: trip, headers: { 'X-Player-ID': String(owner.id) },
  })).ok())
  await b.goto('/rich/?mode=single')
  await click(b, '继续游戏')
  await b.locator('.mapName').tap()
  await click(b, '起点，第 1 格')
  await click(b, '换路线 1/18')
  await click(b, '换路线 2/18')
  await click(b, '沿路引导')
  await click(b, '遥控骰子')
  await click(b, '在路线图上选择')
  await click(b, '宝藏，第 89 格')
  assert.match(await atlas.locator('.trip').innerText(), /距目标 6 步.*星港街 → 零号空间站/s)
  await click(b, '维修站，第 88 格')
  assert.match(await atlas.locator('.trip').innerText(), /距目标 1 步.*光速隧道/s)
  await click(b, '宝藏，第 89 格')
  await click(b, '换路线 2/2')
  await click(b, '用 2 点')
  await b.locator('.forkChoice .preferred').getByText('光速隧道').waitFor()
  await b.goto('/')
  // 小横屏的岛民邀请不能只露出插画，让后一个选项滑出屏幕。
  fork.players[0].pos = 92
  fork.phase = 'visit'
  fork.remaining = 0
  assert.ok((await b.request.put('/api/rich/saves/solo', {
    data: fork, headers: { 'X-Player-ID': String(owner.id) },
  })).ok())
  await b.setViewportSize({ width: 440, height: 280 })
  await b.goto('/rich/?mode=single')
  await click(b, '继续游戏')
  const gifts = b.locator('dialog.encounter')
  await gifts.waitFor()
  assert.match(await gifts.innerText(), /免租盾卡 1 张 · 护盾 \+1 次/)
  assert.ok(await gifts.evaluate(d => d.scrollHeight <= d.clientHeight && d.scrollWidth <= d.clientWidth))
  await gifts.getByText('开启护甲').tap()
  await gifts.waitFor({ state: 'hidden' })
  await b.goto('/')
  // 倒数第二回合只能再用一张卡。已有同名卡和已经生效的盾要分清，横屏可直接离店。
  const shop = createGame(6, 40, [
    { id: 0, hero: 2, name: '甜橙水手' },
    { id: -1, hero: 0, name: '飞飞' },
  ])
  shop.round = 39
  shop.phase = 'shop'
  shop.players[0].pos = 12
  shop.players[0].hand = ['swap', 'shield', 'swap']
  shop.sale = ['back', 'swap', 'shield']
  assert.ok((await b.request.put('/api/rich/saves/solo', {
    data: shop, headers: { 'X-Player-ID': String(owner.id) },
  })).ok())
  await b.setViewportSize({ width: 568, height: 280 })
  await b.goto('/rich/?mode=single')
  await click(b, '继续游戏')
  const store = b.locator('dialog.guideShop')
  assert.match(await store.innerText(), /最多还能用 1 张卡.*换位手套.*手上2张.*护盾还剩 1 次/s)
  assert.ok(await store.evaluate(el => el.scrollHeight <= el.clientHeight))
  await click(b, '离开商店')
  await store.waitFor({ state: 'hidden' })
  await b.setViewportSize({ width: 320, height: 568 })
  await b.goto('/')
  const ending = createGame(0, 12, [
    { id: 0, hero: 1, name: '甜橙水手' },
    { id: -1, hero: 3, name: '椰风海岛的橘猫船长小分队' },
    { id: -2, hero: 2, name: '椰风海岛的白熊船长小分队' },
    { id: -3, hero: 4, name: '椰风海岛的蓝莓船长小分队' },
  ])
  // 从清单定位对手的酒店时，长昵称不能把租金挤成省略号。
  const located = structuredClone(ending)
  located.players[0].pos = 2
  located.lots[1] = { owner: 1, level: 4 }
  for (const [offset, level] of [1, 2, 3, 1].entries()) located.lots[39 + offset] = { owner: 0, level }
  assert.ok((await b.request.put('/api/rich/saves/solo', {
    data: located, headers: { 'X-Player-ID': String(owner.id) },
  })).ok())
  await b.goto('/rich/?mode=single')
  await click(b, '继续游戏')
  // 在贝壳路放大并移到屏幕中央。转横屏后仍应是同一块地。
  await b.setViewportSize({ width: 390, height: 844 })
  await b.locator('.mapName').tap()
  await click(b, '重置全景')
  await atlas.waitFor({ state: 'hidden' })
  const shell = await boardPoint(b, '贝壳路', 0.8, 0.69)
  const pinch = await b.context().newCDPSession(b)
  for (const [x, y, gap] of [[shell.x, shell.y, 16], [(shell.x + 195) / 2, (shell.y + 448) / 2, 28], [195, 448, 43]]) {
    await pinch.send('Input.dispatchTouchEvent', {
      type: gap === 16 ? 'touchStart' : 'touchMove',
      touchPoints: [{ x: x - gap, y, id: 0 }, { x: x + gap, y, id: 1 }],
    })
  }
  await pinch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await pinch.detach()
  await b.setViewportSize({ width: 844, height: 390 })
  await b.locator('.board canvas').tap({ position: { x: 445, y: 195 } })
  await b.getByRole('dialog', { name: '贝壳路' }).getByRole('button', { name: '关闭' }).tap()
  await b.locator('.camera').tap()
  // 竖屏跟随后，前一格从角色身后露出来，右上方能点中幸运卡。
  await b.setViewportSize({ width: 390, height: 844 })
  await b.locator('.board canvas').tap({ position: await boardPoint(b, '幸运卡', 0.57, 0.63) })
  await b.getByRole('dialog', { name: '幸运卡' }).getByRole('button', { name: '关闭' }).tap()
  // 横屏跟随镜头放到最大，角色上方仍留着箭头的位置，右上方的连排地皮可以直接点。
  await b.setViewportSize({ width: 844, height: 390 })
  await b.mouse.move(445, 195)
  await b.mouse.wheel(0, -1200)
  await b.locator('.board canvas').tap({ position: await boardPoint(b, '贝壳里', 0.63, 0.32) })
  await b.getByRole('dialog', { name: '贝壳里' }).getByRole('button', { name: '关闭' }).tap()
  await b.locator('.camera').tap()
  await b.setViewportSize({ width: 320, height: 568 })
  // 预览更高等级不影响售价。卖掉中间一栋后，第一栋单收，最后两栋仍然一起收租。
  await b.locator('.person').first().tap()
  await click(b, '房产清单')
  const groups = b.locator('.holdingGroup')
  assert.equal(await b.locator('.holdingGroup > b').innerText(), '4 栋连排 · 停任一格收 2,680')
  await groups.locator('.holding').nth(1).tap()
  await b.locator('.rents button').last().tap()
  assert.match(await b.locator('.rentStreet').innerText(), /4 栋连排.*3,730.*330.*1,750.*1,320.*330/s)
  assert.match(await b.locator('.saleImpact').innerText(), /椰林道收 330，椰林苑、椰林坊共收 1,650/)
  await click(b, '出售 2 级房 · +672')
  await b.locator('.person').first().tap()
  await click(b, '房产清单')
  assert.equal(await groups.count(), 2)
  assert.equal(await b.locator('.holdingGroup > b').innerText(), '2 栋连排 · 停任一格收 1,650')
  await click(b, '关闭')
  await b.locator('.person').nth(1).tap()
  await click(b, '房产清单')
  await b.locator('.holding').tap()
  await click(b, '定位房屋')
  const price = b.locator('.locateInfo small')
  assert.match(await price.innerText(), /租金 1,250/)
  assert.ok(await price.evaluate(el => el.scrollWidth <= el.clientWidth))
  await b.goto('/')
  // 整排租金超过房客的全部财产。房客一枚金币也没付时，收租方不能欢呼到账。
  const debt = structuredClone(ending)
  debt.turn = 1
  debt.players[0].hand = ['steer', 'mine', 'magnet', 'swap', 'boost', 'shield']
  debt.players[1].cash = 0
  debt.lots[1] = { owner: 0, level: 1 }
  debt.lots[2] = { owner: 0, level: 1 }
  assert.ok(act(debt, { type: 'card', index: 0, target: 1 }))
  assert.ok((await b.request.put('/api/rich/saves/solo', {
    data: debt, headers: { 'X-Player-ID': String(owner.id) },
  })).ok())
  await b.goto('/rich/?mode=single')
  await click(b, '继续游戏')
  await b.locator('.quip').filter({ hasText: /贝壳路（2 栋连排） · 应收 605\s*实收租金 0/ }).waitFor()
  await b.setViewportSize({ width: 440, height: 280 })
  assert.ok(await b.locator('.hand .card').evaluateAll(cards => cards.length === 6 && cards.every(card => {
    const r = card.getBoundingClientRect()
    const label = card.querySelector('span:last-child').getBoundingClientRect()
    return label.top >= r.top && label.bottom <= r.bottom && r.width >= 34
  })), '满手牌横屏预览时，卡名应在对应的点按范围内')
  await b.setViewportSize({ width: 320, height: 568 })
  await b.goto('/')
  // 末次分红与结算同时到账。长昵称不能把排名右侧的总资产挤出屏幕。
  ending.round = ending.limit
  ending.turn = 3
  ending.phase = 'next'
  ending.players[0].shares[0] = 2
  // 再次经过起点不重复授星，本局第一次夺冠应单独计入。
  ending.players[0].report.laps = 1
  assert.ok((await b.request.put('/api/rich/saves/medals', {
    data: [[true, false, false]], headers: { 'X-Player-ID': String(owner.id) },
  })).ok())
  // 旧版没有路网版本号。即使棋盘格数相同也不再续玩，独立保存的星章仍应显示。
  const oldGame = { ...ending }
  delete oldGame.boardVersion
  assert.ok((await b.request.put('/api/rich/saves/solo', {
    data: oldGame, headers: { 'X-Player-ID': String(owner.id) },
  })).ok())
  await b.goto('/rich/')
  await click(b, '单人游戏')
  await b.locator('dialog.setup').waitFor()
  assert.equal(await b.locator('#solo-progress').count(), 0)
  assert.equal(await b.getByRole('button', { name: '继续游戏' }).count(), 0)
  assert.equal(await b.getByRole('button', { name: '椰风海岸' }).locator('.medalCount').innerText(), '★')
  const endSave = await b.request.put('/api/rich/saves/solo', {
    data: ending, headers: { 'X-Player-ID': String(owner.id) },
  })
  assert.ok(endSave.ok())
  await b.goto('/rich/?mode=single')
  await click(b, '继续游戏')
  const result = b.locator('dialog.result')
  await result.locator('.standings').waitFor()
  assert.ok(await result.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.match(await result.locator('h2').innerText(), /你排第 1 名 · 新获 1 枚星章/)
  // 窄横屏也要同时看清四人名次和本局操作。
  await b.setViewportSize({ width: 480, height: 320 })
  assert.ok(await result.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight))
  await click(b, '海岛挑战')
  assert.match(await result.locator('.challenges').innerText(), /本局达成 2 项.*再次达成.*在本岛获胜.*新收集/s)
  await result.getByRole('button', { name: '对局记录' }).tap()
  await result.locator('.log').getByText(/股票市值.*分红 \+10/).waitFor()
  // 四人长昵称不能把横屏走势图挤成窄条，最后一位也能直接点到。
  await click(b, '资产走势')
  assert.ok(await result.evaluate(d =>
    d.scrollWidth <= d.clientWidth && d.scrollHeight <= d.clientHeight &&
    d.querySelector('.curve svg').clientWidth >= d.clientWidth / 3,
  ))
  await click(b, '查看走势 椰风海岛的蓝莓船长小分队')
  assert.match(await result.locator('.report h3').innerText(), /椰风海岛的蓝莓船长小分队/)
  await b.goto('/')
  await b.setViewportSize({ width: 390, height: 844 })
  await b.emulateMedia({ reducedMotion: 'no-preference' })
  console.log('通过萌岛大亨邀请、语音、交易同步、买地、触屏选路、跨设备单人续玩、联机暂停与重启读档')
}
