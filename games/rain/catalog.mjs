// 为 Go 导出浏览器本地玩法使用的同一套地图和数值，随代码提交以便单独构建后端。
import { writeFile } from 'node:fs/promises'
import {
  heroes as couriers, sidearms, difficulties, regions, weather, contracts, dispatches,
} from './shared/catalog.ts'
import { relics, combos, tides, pools, rewardCaps, gems } from './shared/relics.ts'
import { expressRoutes, sounds, wiring, siteNames } from './shared/world.ts'
import { mail } from './shared/mail.ts'
import { signatures } from './shared/foes.ts'

const rain = {
  heroes: couriers.map(({ hp, speed, color, light, skills, attack, interval, cd, ult }) =>
    ({ hp, speed, color, light, skills, attack, interval, cd, ult })),
  sidearms: sidearms.map(({ attack, interval }) => ({ attack, interval })),
  difficulties: difficulties.map(({ power, life }) => ({ power, life })),
  regions: regions.map(({ name, boss, foes, log }) => ({ name, boss, foes, log })),
  contracts: contracts.map(([name, , goal]) => ({ name, goal })),
  relics: Object.fromEntries(Object.entries(relics).map(([id, [name, description, grade]]) =>
    [id, { name, description, grade }])),
  replies: mail.map(m => m.replies.map(([, item, text]) => ({ item, text }))),
  tideKeys: Object.keys(tides),
  weather, dispatches, combos, tides, pools, rewardCaps, gems, expressRoutes, sounds, wiring, siteNames, signatures,
}
await writeFile(new URL('./server/catalog.json', import.meta.url), JSON.stringify(rain, null, 2) + '\n')
