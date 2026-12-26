import assert from 'node:assert/strict'

const tide = (p, name) => p.locator('[data-action="' + name + '"]').first().click()

export async function play({ a, b, home, switchAccount, join, restart }) {
  const player = JSON.parse(await a.locator('#player').textContent())
  assert.equal(player.profile, undefined)
  await tide(a, 'duo')
  await tide(a, 'mode:endless')
  await tide(a, 'launch')
  await a.locator('.vitals').nth(1).waitFor()
  await a.keyboard.press('Escape')
  await tide(a, 'saveExit')
  await a.locator('[data-action="resume"]').waitFor()
  await home(a)
  await switchAccount('甜橙水手')
  await a.locator('.home').waitFor()
  assert.equal(await a.locator('[data-action="resume"]').count(), 0)
  await switchAccount('蓝莓船长')
  await a.locator('[data-action="resume"]').waitFor()

  await tide(a, 'online')
  await tide(a, 'create')
  await tide(a, 'launch')
  const code = await a.locator('.room-code strong').innerText()
  await join('/rain/?room=' + code)
  await tide(b, 'pick:3')
  await tide(b, 'launch')
  await tide(b, 'ready')
  await a.getByText('已准备').waitFor()
  await tide(a, 'start')
  await a.locator('.health').waitFor()
  await b.locator('.health').waitFor()
  await b.keyboard.press('q')
  await a.locator('.notices').getByText(/甜橙水手 · 在此集合/).waitFor()
  await restart()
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
}
