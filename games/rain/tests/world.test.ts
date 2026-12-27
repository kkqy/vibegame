import test from 'node:test'
import assert from 'node:assert/strict'
import { gravity, jumpSpeed, landing } from '../shared/motion.ts'
import { heroes } from '../shared/catalog.ts'
import { expressRoutes, makeStage, wiring } from '../shared/world.ts'

test('最慢信使不装备遗物也能在两侧往返，每个交互点都有落脚处', () => {
  const speed = Math.min(...heroes.map(h => h.speed))
  // 按实际物理帧推进，在最高点接第二跳。预留八帧横向起步时间。
  const range = new Map<number, number>()
  let vy = -jumpSpeed
  let rise = 0
  let second = false
  for (let frame = 0; frame < 130; frame++) {
    vy += gravity / 60
    if (vy >= 0 && !second) { second = true; vy = -jumpSpeed + gravity / 60 }
    const previous = Math.floor(rise)
    rise -= vy / 60
    if (vy > 0) {
      for (let y = Math.floor(rise); y <= previous; y++) range.set(y, (frame - 8) * speed / 60)
    }
  }
  const themes = new Set<number>()
  const layouts = new Set<number>()
  const races = new Set<number>()
  for (let i = 0; i < 800; i++) {
    const map = makeStage('渡轮-' + i, i % 2 ? 'story' : 'endless', 1 + i % 5, i % 7 ? 0 : 9 + i % 2, i%7!==0 && i%5!==4 && i%3===1)
    const base = map.ground.filter(p => p.kind === 'ground')
    for (let j = 1; j < base.length; j++) {
      const a = base[j-1], b = base[j]
      assert.ok((range.get(Math.abs(a.y - b.y)) ?? 0) >= b.x - a.x - a.w, '断桥 ' + i)
    }
    const reachable = new Set(base)
    for (const p of map.ground) {
      if (p.kind === 'cave' || reachable.has(p)) continue
      const from = [...reachable].some(q =>
        Math.max(0, p.x - q.x - q.w, q.x - p.x - p.w) <= (range.get(q.y - p.y) ?? -1))
      if (from) reachable.add(p)
    }
    for (const site of map.sites) {
      const tile = map.ground[landing(map, site, site.y)]
      assert.ok(tile && (reachable.has(tile) || (tile.kind === 'cave' &&
        base.some(q => Math.abs(q.y - tile.y) < 80 && q.x < site.x && q.x + q.w > site.x))), '不可达 ' + i + site.kind)
    }
    assert.equal(map.sites.filter(o => o.kind === 'bell').length, map.region >= 9 ? 0 : 3)
    if(map.contract===5) {
      const trials=map.sites.filter(o=>o.kind==='trial')
      assert.equal(trials.length,1,'猎潮行动需要一处黑潮挑战')
      const [trial]=trials
      assert.ok(map.sites.every(o=>o===trial || Math.abs(o.x-trial.x)>68 || Math.abs(o.y-trial.y)>58),'挑战点不能与其他设施共用交互范围')
    }
    const lamps=map.sites.filter(o=>o.kind==='lamp')
    assert.equal(lamps.length,map.region>=9?0:4)
    if(map.vault) {
      const lights=map.vault.lights
      const solutions:number[]=[]
      for(let mask=0;mask<16;mask++) {
        let state=lights
        for (const o of lamps) if (mask & 1<<o.value) state^=wiring[o.value]
        if (state===15) solutions.push(mask)
      }
      assert.equal(solutions.length,1)
      const steps=solutions[0].toString(2).split('1').length-1
      assert.ok(steps===2 || steps===3)
    }
    assert.equal(!!map.express,map.region<9)
    if(map.express) {
      const post=map.sites[map.express.site]
      races.add(post.value)
      assert.equal(post.kind,'express')
      assert.ok(map.track.every(o=>Math.abs(post.x-o.x)>65))
      assert.equal(map.express.rings.length,expressRoutes[post.value].path.length)
      for(const ring of map.express.rings) {
        assert.ok(reachable.has(map.ground[landing(map,ring,ring.y)]))
      }
    }
    const [first,last]=map.track
    assert.equal(map.sites.filter(o=>o.kind==='tram').length,2)
    assert.ok(map.parcels[0]>first.x+56 && map.parcels[2]<last.x-56)
    assert.ok(map.parcels.every((x,i)=>!i||x-map.parcels[i-1]>112))
    const jobs=map.sites.filter(o=>o.kind==='station').map(o=>o.value).sort()
    assert.deepEqual(jobs,map.region>=9?[]:[0,1,2])
    assert.equal(map.patrols.length,base.length-2)
    themes.add(map.region)
    layouts.add(map.layout)
  }
  assert.equal(themes.size, 11)
  assert.equal(layouts.size, 5)
  assert.equal(races.size,expressRoutes.length)
})

test('服务器和客户端可独立复现同种子地图，支线不会改变下一段主路', () => {
  const map = makeStage('晨风', 'story', 2)
  makeStage('晨风', 'story', 1, 9)
  assert.deepEqual(makeStage('晨风', 'story', 2), map)
  assert.notDeepEqual(makeStage('晨风', 'story', 3).ground, map.ground)
})
