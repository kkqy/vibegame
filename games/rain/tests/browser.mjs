import assert from 'node:assert/strict'

const tide = (p, name) => p.locator('[data-action="' + name + '"]').first().click()

// 冷却变化会替换整条状态栏，在页面里同步查找并测量，避免读到已移除元素的零尺寸。
function separated([bar, selector]) {
  const box = document.querySelector(bar).getBoundingClientRect()
  return [...document.querySelectorAll(selector)].every(el => {
    const b = el.getBoundingClientRect()
    return b.bottom <= box.top || b.top >= box.bottom || b.right <= box.left || b.left >= box.right
  })
}

export async function play({ a, b, home, switchAccount, join, restart, otherDevice }) {
  const player = JSON.parse(await a.locator('#player').textContent())
  assert.equal(player.profile, undefined)
  // 聚焦工具栏按空格只切换声音。静音时调整音效，音乐也要等主动恢复后再播放。
  const quiet = a.locator('#quick [data-action="mute"]')
  await quiet.focus()
  await a.keyboard.press('Space')
  assert.equal(await quiet.getAttribute('aria-label'), '开启声音')
  await tide(a, 'settings')
  await a.locator('#sound').press('Home')
  assert.equal(await a.locator('#sound').inputValue(), '0')
  await tide(a, 'back')
  assert.equal(await quiet.getAttribute('aria-label'), '开启声音')
  await tide(a, 'settings')
  await a.getByRole('button', { name: '恢复声音' }).click()
  assert.equal(await a.locator('#layer [data-action="mute"]').getAttribute('aria-label'), '静音')
  await a.keyboard.press('Escape')
  // 持续按住确认键不能连续翻过序章。
  await tide(a, 'single')
  await a.keyboard.down('Enter')
  await a.keyboard.down('Enter')
  await a.keyboard.up('Enter')
  assert.equal(await a.locator('[data-action="turn:1"]').count(), 1)
  await a.keyboard.press('Escape')
  // 第一按应从已选项起步，不能直接选中右上角的关闭按钮。
  await a.keyboard.press('ArrowRight')
  assert.equal(await a.locator(':focus').getAttribute('data-action'), 'pick:1')
  await tide(a, 'armory')
  await a.keyboard.press('ArrowRight')
  assert.equal(await a.locator(':focus').getAttribute('data-action'), 'equip:1')
  await a.keyboard.press('Escape')
  await a.keyboard.press('Escape')
  await tide(a, 'duo')
  const size = a.viewportSize()
  await a.setViewportSize({ width: 568, height: 320 })
  await tide(a, 'help')
  await a.keyboard.press('ArrowDown')
  assert.ok(await a.locator('.guide').evaluate(el => el.scrollTop > 0 && el.scrollTop < el.clientHeight),
    '方向键翻阅操作指南不能跳过中间的按键表')
  await a.keyboard.press('Escape')
  assert.ok(await a.locator('.setup').evaluate(sheet =>
    sheet.scrollHeight <= sheet.clientHeight && sheet.scrollWidth <= sheet.clientWidth), '小屏横向选人时要能直接看到航线和出发按钮')
  await a.fill('#seed', '特派·2026-12-22')
  assert.match(await a.locator('.stats').innerText(), /移速 197\.5/)
  await a.setViewportSize({ width: 480, height: 320 })
  await a.fill('#seed', '特派·2026-12-21')
  assert.ok(await a.locator('.setup').evaluate(el => el.scrollHeight <= el.clientHeight),
    '小横屏也能直接看到双人出发按钮')
  await tide(a, 'heroSheet')
  await a.locator('.skill-list').waitFor()
  assert.match(await a.locator('.cooldowns').innerText(), /战技冷却 2 秒/)
  assert.ok(await a.locator('.hero-sheet').evaluate(el => el.scrollHeight <= el.clientHeight),
    '横屏时技能详情和返回按钮要能一起看清')
  await a.keyboard.press('Escape')
  await tide(a, 'freeSeed')
  await a.setViewportSize({ width: 568, height: 320 })
  await tide(a, 'mode:endless')
  await tide(a, 'launch')
  await a.locator('.vitals').nth(1).waitFor()
  assert.ok(await a.evaluate(separated, ['.chapter', '.health, .status, .task']), '开场文字不能压住体力或地图按钮')
  assert.deepEqual(await a.locator('.skillbar > b').allTextContents(), ['1P', '2P'])
  await a.setViewportSize({ width: 320, height: 568 })
  assert.ok(await a.locator('.ability b').evaluateAll(keys => keys.length === 8 && keys.every(key => {
    const rect = key.getBoundingClientRect()
    return rect.left >= 0 && rect.right <= innerWidth && key.getClientRects().length === 1
  })), '同屏双人键位应在画面内完整显示，不折行')
  await a.keyboard.press('Escape')
  await a.setViewportSize({ width: 568, height: 320 })
  const region = (await a.locator('.voyage h3').innerText()).split(' · ')[0]
  const visible = await a.locator('[data-action="saveExit"]').evaluate(button =>
    button.getBoundingClientRect().bottom <= button.closest('.sheet').getBoundingClientRect().bottom)
  assert.ok(visible, '横屏时保存入口被暂停菜单裁掉')
  await tide(a, 'settings')
  await tide(a, 'keys')
  await tide(a, 'bind:0:8')
  await a.keyboard.press('z')
  assert.ok(await a.locator('[data-action="bind:0:8"]').evaluate(key => {
    const bounds = key.getBoundingClientRect()
    const sheet = key.closest('.sheet').getBoundingClientRect()
    return key === document.activeElement && key.innerText === 'Z' && bounds.top >= sheet.top && bounds.bottom <= sheet.bottom
  }), '改键后保留当前行的位置和焦点')
  await tide(a, 'resetKeys')
  await a.keyboard.press('Escape')
  await a.keyboard.press('Escape')
  await tide(a, 'saveExit')
  await a.setViewportSize(size)
  const resume = a.locator('[data-action="resume"] small')
  assert.equal(await resume.innerText(), '双人 · ' + region)
  await home(a)
  await switchAccount('甜橙水手')
  await a.locator('.home').waitFor()
  assert.equal(await a.locator('[data-action="resume"]').count(), 0)
  await switchAccount('蓝莓船长')
  assert.equal(await resume.innerText(), '双人 · ' + region)
  await tide(a, 'resume')
  await a.locator('.vitals').nth(1).waitFor()
  await a.keyboard.press('Escape')
  await tide(a, 'saveExit')

  // 单人和同屏分别存档，换设备后也能读到图鉴。
  await tide(a, 'single')
  await tide(a, 'mode:endless')
  await a.fill('#seed', '新帆')
  await tide(a, 'launch')
  await a.locator('.vitals').nth(1).waitFor({ state: 'detached' })
  await a.locator('.vitals').waitFor()
  await a.keyboard.press('Escape')
  await tide(a, 'saveExit')
  const fresh = await otherDevice()
  await tide(fresh, 'archive')
  await tide(fresh, 'archive:3')
  await fresh.locator('.entry.region h3').filter({ hasText: region }).waitFor()
  await fresh.keyboard.press('ArrowLeft')
  await fresh.locator('.active[data-action="archive:2"]').waitFor()
  await fresh.keyboard.press('ArrowDown')
  assert.ok(await fresh.locator('.rack').evaluate(el => el.scrollTop > 0), '方向键需要能翻阅没有按钮的图鉴内容')
  await fresh.keyboard.press('ArrowUp')
  assert.equal(await fresh.locator('.rack').evaluate(el => el.scrollTop), 0)
  await fresh.keyboard.press('Escape')
  await tide(fresh, 'resume')
  await fresh.locator('[data-action="resume:0"]').filter({ hasText: /无尽.*种子 新帆/s }).waitFor()
  await fresh.locator('[data-action="resume:1"]').filter({ hasText: /双人.*无尽/s }).waitFor()
  await tide(fresh, 'resume:0')
  await fresh.locator('.vitals').waitFor()
  await fresh.keyboard.press('Escape')
  await fresh.locator('.voyage').getByText(/种子 新帆/).waitFor()
  await tide(fresh, 'saveExit')
  await tide(fresh, 'resume')
  await tide(fresh, 'resume:1')
  await fresh.locator('.vitals').nth(1).waitFor()
  await fresh.keyboard.press('Escape')
  assert.equal((await fresh.locator('.voyage h3').innerText()).split(' · ')[0], region)
  // 触屏由 1P 使用。2P 仍能看到自己的技能冷却，转屏后也不与触键重叠。
  await tide(fresh, 'settings')
  await tide(fresh, 'toggle:touch')
  await fresh.keyboard.press('Escape')
  await tide(fresh, 'continue')
  await fresh.keyboard.press('Period')
  await fresh.locator('.partner .cooling').getByText('战技').waitFor()
  for (const [width, height] of [[320, 568], [440, 320], [480, 320], [568, 320]]) {
    await fresh.setViewportSize({ width, height })
    const clear = await fresh.evaluate(separated, ['.partner', '.pad, .notices'])
    assert.ok(clear, '2P 技能栏与触键或消息重叠')
    assert.ok(await fresh.evaluate(separated, ['.notices', '.pad, .health, .status']), '消息不能挡住触键或体力栏')
    if (width > height) {
      const below = await fresh.evaluate(() =>
        document.querySelector('.partner').getBoundingClientRect().top >= document.querySelector('.pad-8').getBoundingClientRect().top)
      assert.ok(below, '小横屏的 2P 技能栏要留在触键之间，给设施旁的提示让出空间')
    }
  }
  // 1P 在挑选时，2P 的方向键和交互不能代选。
  await fresh.keyboard.press('ShiftLeft')
  await fresh.getByRole('button', { name: '开箱', exact: true }).waitFor()
  await fresh.keyboard.press('e')
  await fresh.locator('.offer p').filter({ hasText: /1P.*选择/ }).waitFor()
  await fresh.keyboard.press('ArrowRight')
  await fresh.keyboard.press('Enter')
  await fresh.keyboard.press('d')
  await fresh.locator('.chosen[data-action="choose:1"]').waitFor()
  await fresh.setViewportSize({ width: 480, height: 320 })
  await fresh.keyboard.press('d')
  const third = fresh.locator('.chosen[data-action="choose:2"]')
  await third.waitFor()
  assert.ok(await third.evaluate(el => {
    const sheet = el.closest('.offer').getBoundingClientRect()
    const card = el.getBoundingClientRect()
    return card.top >= sheet.top && card.bottom <= sheet.bottom
  }), '小横屏应能看见选中的第三张遗物')
  // 没有 Esc 键时也能查看背包，回来仍选中原来那一件。
  await fresh.locator('.offer [data-action="pause"]').click()
  await fresh.locator('.pause-sheet [data-action="inventory"]').click()
  await fresh.locator('.inventory [data-action="back"]').click()
  await tide(fresh, 'continue')
  await third.waitFor()
  // 1P 确认后、选项消失前，2P 同帧按键不能触发战斗或设施。
  await fresh.evaluate(() => {
    for (const code of ['KeyE', 'Slash']) {
      for (const type of ['keydown', 'keyup']) document.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }))
    }
  })
  await fresh.locator('.offer').waitFor({ state: 'detached' })
  const partnerUlt = fresh.locator('.partner .cooling').getByText('绝技')
  assert.equal(await partnerUlt.count(), 0, '选卡时按的绝技不应在收起卡片时施放')
  await fresh.keyboard.press('Slash')
  await partnerUlt.waitFor()
  await fresh.setViewportSize({ width: 568, height: 320 })
  await fresh.keyboard.press('Escape')
  await tide(fresh, 'saveExit')
  await tide(fresh, 'archive')
  await tide(fresh, 'archive:6')
  await fresh.keyboard.press('ArrowDown')
  assert.equal(await fresh.locator(':focus').getAttribute('data-action'), 'drill:0')
  await fresh.keyboard.press('Enter')
  await tide(fresh, 'launch')
  await fresh.locator('.bosshp').waitFor()
  for (const [width, height] of [[440, 320], [568, 320], [640, 360], [390, 844]]) {
    await fresh.setViewportSize({ width, height })
    const clear = await fresh.evaluate(separated, ['.bosshp', '.health, .status'])
    assert.ok(clear, '守卫血条与信使体力或地点重叠')
    if (width > height) {
      const top = await fresh.evaluate(() =>
        document.querySelector('.bosshp').getBoundingClientRect().bottom <= document.querySelector('.status').getBoundingClientRect().bottom)
      assert.ok(top, '矮横屏演练时守卫血条要留在顶栏，露出蓄力动作')
    }
  }
  await fresh.context().close()

  await a.reload()
  await tide(a, 'online')
  await tide(a, 'create')
  // 此航线首段的委托是开箱，便于核对地图打开时队友推进的进度。
  await a.fill('#seed', '海星16')
  const [hostSocket] = await Promise.all([a.waitForEvent('websocket'), tide(a, 'launch')])
  const code = await a.locator('.room-code strong').innerText()
  await join('/rain/?room=' + code)
  // 直接打开邀请和把链接粘进五位输入框，都要带着同一个房间码选人。
  const roomCode = b.locator('#code')
  assert.equal(await roomCode.inputValue(), code)
  await roomCode.fill(code.slice(0, 2))
  await tide(b, 'launch')
  assert.match(await b.locator('#toast').innerText(), /5 位房间码/)
  await roomCode.evaluate(el => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', location.href)
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  })
  assert.equal(await roomCode.inputValue(), code)
  // 邀请链接和房主编号都不授予查看资格，只能看到当前账号仍有席位的航程。
  const voyages = () => b.evaluate(uid => fetch('/api/rain/voyages?uid=' + uid).then(r => r.json()), player.id)
  assert.deepEqual(await voyages(), [])
  await tide(b, 'pick:0')
  await tide(b, 'launch')
  await b.locator('.ready-room').waitFor()
  assert.equal(await b.locator('#toast').innerText(), '')
  await tide(b, 'armory')
  await tide(b, 'equip:1')
  await a.locator('.member').nth(1).getByText('归巢飞轮').waitFor()
  for (const [width, height] of [[568, 320], [480, 320], [320, 568]]) {
    await a.setViewportSize({ width, height })
    assert.ok(await a.locator('.ready-room').evaluate(sheet =>
      sheet.scrollWidth <= sheet.clientWidth && sheet.scrollHeight <= sheet.clientHeight),
      '小屏进入准备室时应能看到队友、换人和开始按钮')
  }
  // 在需要滚动的窄窗口里，队友准备时也应保留房主当前的阅读位置和选择。
  await a.setViewportSize({ width: 320, height: 320 })
  await a.keyboard.press('ArrowRight')
  const scroll = await a.locator('.sheet').evaluate(el => {
    el.scrollTop = 80
    return el.scrollTop
  })
  assert.ok(scroll > 0)
  await tide(b, 'switchHero:0')
  await tide(b, 'ready')
  await a.getByText('已准备').waitFor()
  assert.equal(await a.locator('.member').nth(1).locator('small').innerText(), '归巢飞轮')
  assert.equal(await a.locator(':focus').getAttribute('data-action'), 'switchHero:1')
  assert.equal(await a.locator('.sheet').evaluate(el => el.scrollTop), scroll)
  await a.setViewportSize(size)
  // 按住武器箱期间队友换人，松手仍应打开武器箱。
  const toolbox = await a.locator('[data-action="armory"]').boundingBox()
  await a.mouse.move(toolbox.x + toolbox.width / 2, toolbox.y + toolbox.height / 2)
  await a.mouse.down()
  await tide(b, 'switchHero:3')
  await a.locator('.member').nth(1).getByText('弧光电针').waitFor()
  await a.mouse.up()
  await a.locator('.armory').waitFor()
  await a.keyboard.press('Escape')
  await b.locator('.member').nth(1).getByText('准备中').waitFor()
  await tide(b, 'ready')
  await a.getByText('已准备').waitFor()
  await tide(a, 'start')
  await a.locator('.health').waitFor()
  await b.locator('.health').waitFor()
  const [entry] = await voyages()
  assert.equal(entry.code, code)
  assert.equal(entry.seat, 1)
  assert.equal(entry.played, true)
  assert.ok(entry.crew.every(p => !('userId' in p)))
  assert.ok(!('players' in entry.run))
  await b.keyboard.press('q')
  await a.locator('.notices').getByText(/甜橙水手 · 在此集合/).waitFor()
  await a.setViewportSize({ width: 568, height: 320 })
  await a.keyboard.press('Tab')
  await a.locator('.map-quest').getByText(/拆箱达人.*开箱 0 \/ 3/).waitFor()
  await a.locator('.map-quest').getByText(/30 贝币.*稀有/).waitFor()
  await a.locator('.map-shops').getByText(/全队 \d+ 贝币/).waitFor()
  await a.locator('.map-shops').getByText('远洋望镜 · 26 贝币').waitFor()
  const map = await a.locator('#map').elementHandle()
  await a.locator('.inventory').evaluate(sheet => { sheet.scrollTop = 35 })
  // 2P 出生后向右冲刺一次落在免费补给箱旁，验证本人触屏提示跟随联机交互。
  await b.locator('.pad-7').tap()
  const phone = b.viewportSize()
  await b.setViewportSize({ width: 568, height: 320 })
  const touch = await b.context().newCDPSession(b)
  const point = (button, id) => button.evaluate((el, id) => {
    const rect = el.getBoundingClientRect()
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, id }
  }, id)
  const tapWhileFiring = async button => {
    const touchPoints = [await point(button, 2)]
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints })
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [await point(b.locator('.pad-4'), 1)] })
  await tapWhileFiring(b.getByRole('button', { name: '开箱', exact: true }))
  await b.locator('.offer #countdown').waitFor()
  assert.equal(await b.locator('.picks kbd').count(), 0)
  assert.ok(await b.locator('#countdown').evaluate(clock =>
    clock.getBoundingClientRect().bottom <= clock.closest('.offer').getBoundingClientRect().bottom),
  '小横屏的联机选项应能看到第三张卡和确认倒计时')
  // 两次右移发生在下一次绘制前，光标也应到第三张，再右移回第一张。
  await b.evaluate(() => {
    for (const event of ['keydown', 'keyup', 'keydown', 'keyup']) {
      document.dispatchEvent(new KeyboardEvent(event, { code: 'KeyD', bubbles: true }))
    }
  })
  await b.locator('.chosen[data-action="choose:2"]').waitFor()
  await b.keyboard.press('d')
  await b.locator('.chosen[data-action="choose:0"]').waitFor()
  await tapWhileFiring(b.locator('[data-action="choose:0"]'))
  await b.locator('.offer').waitFor({ state: 'detached', timeout: 3000 })
  // 一直按着普攻时，选完后应继续射击，开箱的交互键不应被重放。
  await hostSocket.waitForEvent('framereceived', ({ payload }) => {
    const packet = JSON.parse(payload)
    return packet.type === 'delta' && packet.frame.players[1].input === 16
  })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await b.setViewportSize(phone)
  await b.locator('.pad-8:not(.available)').waitFor()
  await a.locator('.map-quest').getByText(/拆箱达人.*1 \/ 3/).waitFor()
  await a.locator('.pack .entry').first().waitFor()
  assert.ok(await map.evaluate(el => el.isConnected), '联机拾取不应重建地图')
  assert.equal(await a.locator('.inventory').evaluate(sheet => sheet.scrollTop), 35)
  await a.keyboard.press('ArrowDown')
  assert.ok(await a.locator('.inventory').evaluate(sheet => sheet.scrollTop > 35), '方向键应能翻到背包')
  await tide(a, 'jump:map')
  assert.equal(await a.locator('.inventory').evaluate(sheet => sheet.scrollTop), 0)
  await tide(a, 'jump:pack')
  assert.ok(await a.locator('.pack .entry').first().evaluate(el => el.getBoundingClientRect().top < innerHeight))
  await a.keyboard.press('Tab')
  await a.setViewportSize(size)

  // 模拟双指操作。左手从向右滑到下落再折回，右手始终按住普攻。
  const [left, right, down, fire] = await Promise.all([0, 1, 2, 4].map(i => point(b.locator('.pad-' + i), i === 4 ? 2 : 1)))
  for (const [type, key, expected] of [['touchStart', right, '▶'], ['touchMove', down, '下落'], ['touchMove', left, '◀']]) {
    await touch.send('Input.dispatchTouchEvent', { type, touchPoints: [key, fire] })
    await b.locator('.pad.pressed').filter({ hasText: expected }).waitFor()
    assert.deepEqual(await b.locator('.pad.pressed').allTextContents(), [expected, '普攻'])
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await b.locator('.pad.pressed').first().waitFor({ state: 'detached' })
  await touch.detach()
  // 房主持续按住跳跃跨过重启。恢复时应带上原按键，不能再消耗一次空中跳。
  await a.keyboard.down('w')
  await hostSocket.waitForEvent('framereceived', ({ payload }) => {
    const packet = JSON.parse(payload)
    return (packet.type === 'state' || packet.type === 'delta') && packet.frame.players[0].input === 4
  })
  const resumed = []
  let firstFrame
  const record = socket => {
    socket.on('framesent', ({ payload }) => {
      const packet = JSON.parse(payload)
      if (packet.type === 'input') resumed.push(packet)
    })
    socket.on('framereceived', ({ payload }) => {
      const packet = JSON.parse(payload)
      if (packet.frame) firstFrame ??= packet.type
    })
  }
  a.on('websocket', record)
  await restart()
  await b.reload()
  await b.locator('.health').waitFor()
  // 手机纵屏收起房间码，校验重连的房间与实际显示的玩家。
  await b.locator('.task').getByText(new RegExp(code)).waitFor({ state: 'attached' })
  await b.locator('.vitals').getByText(/甜橙水手/).waitFor()
  // 房主自动重连时仍显示旧画面，从已刷新的队友端确认房主也已上线。
  await b.locator('.allies').getByText(/1P .* HP/).waitFor()
  await a.locator('.allies').getByText(/2P .* HP/).waitFor()
  a.off('websocket', record)
  await a.keyboard.up('w')
  assert.equal(firstFrame, 'state', '重连后的首包应是完整战局')
  assert.deepEqual(resumed[0], { type: 'input', seq: 1, mask: 4, held: 4 })
  assert.doesNotMatch(await a.locator('#toast').textContent(), /正在重连/)
  for (const p of [b, a]) {
    await tide(p, 'pause')
    await p.locator('.voyage').getByText('房间码 ' + code, { exact: false }).waitFor()
    await p.locator('[data-action="copy"]').waitFor()
    await tide(p, 'saveExit')
    await p.locator('.home').waitFor()
    await p.reload()
    await tide(p, 'online')
    const slot = p.locator('[data-action="reconnect:' + code + '"]')
    await slot.filter({ hasText: p === b ? /2P 铃.*蓝莓船长/s : /1P .*甜橙水手/s }).waitFor()
    await p.keyboard.press('Escape')
  }
  await home(a)
  await restart()
  // 全员离线后重启，房主换设备，双方都从账号的联机列表恢复。
  const captain = await otherDevice()
  await b.reload()
  for (const p of [captain, b]) {
    await tide(p, 'online')
    await tide(p, 'reconnect:' + code)
    await p.locator('.vitals').getByText(p === b ? /甜橙水手/ : /蓝莓船长/).waitFor()
  }
  await captain.locator('.allies').getByText(/2P .* HP/).waitFor()
  await captain.keyboard.press('Tab')
  await captain.locator('.map-quest').getByText(/拆箱达人.*1 \/ 3/).waitFor()
  await captain.locator('.pack .entry').first().waitFor()
  await captain.keyboard.press('Tab')
  for (const p of [b, captain]) {
    await tide(p, 'pause')
    await tide(p, 'abandon')
    await tide(p, 'leave')
    await p.locator('.home').waitFor()
    if (p === b) assert.deepEqual(await voyages(), [])
    await p.reload()
    await tide(p, 'online')
    assert.equal(await p.locator('[data-action^="reconnect:"]').count(), 0)
    await p.keyboard.press('Escape')
    await home(p)
  }
  await captain.context().close()
  console.log('通过余潮信使单人、同屏和图鉴跨设备存档、联机协作、重启重连、保存离开与放弃席位')
}
