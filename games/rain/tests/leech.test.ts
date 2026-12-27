import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hit } from '../shared/combat.ts'
import { spawn } from '../shared/foes.ts'
import { collect } from '../shared/rewards.ts'
import { newRun } from '../shared/run.ts'

test('无尽第 15 段起虹吸花限制暴击回血，减伤后仍按本击伤害回复', () => {
  for (const [mode, depth, heal] of [['story', 5, 2.6], ['endless', 14, 2.6], ['endless', 15, 1.95]] as const) {
    const s = newRun({mode, seed:'回廊4', difficulty:0}, [{id:0, hero:0, name:'澈'}])
    s.depth = depth
    s.stage.weather = 0
    s.bag = {glass:14, leech:1, vial:1}
    collect(s, 'leech')
    const notice=s.notices.at(-1)!.text
    assert.match(notice, /伤害的 4% 转为生命/)
    assert.equal(notice.includes('基础威力的 1.5 倍'), depth===15)
    const p = s.players[0]
    p.hp = 50
    const e = spawn(s, 13, p.x, p.y)
    hit(s, p, e, 25, true)
    assert.equal(p.damage, 50)
    assert.ok(Math.abs(p.hp - 50 - heal) < 1e-9)
    e.wind = 20
    hit(s, p, e, 25)
    assert.equal(p.damage, 65)
    assert.ok(Math.abs(p.hp - 50 - heal - .78) < 1e-9)
  }
})
