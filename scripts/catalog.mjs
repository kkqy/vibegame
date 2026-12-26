// 为 Go 导出浏览器本地玩法使用的同一套地图和数值，随代码提交以便单独构建后端。
import { writeFile } from 'node:fs/promises'
import { boards, cards, deck, heroes, maps, rounds } from '../web/rich/shared/world.ts'
import { encounters, shareLimit } from '../web/rich/shared/encounters.ts'

const rich = {
  boards: boards.map(board => board.map(({ name, kind, price, zone, next, back, entries, exits }) =>
    ({ name, kind, price, zone, next, back, entries, exits }))),
  cards: Object.fromEntries(deck.map(key => {
    const { name, price, target } = cards[key]
    return [key, { name, price, target }]
  })),
  streets: maps.map(map => map.streets),
  heroes: heroes.map(hero => hero.name),
  encounters: encounters.map(({ name, gifts }) => ({ name, gifts })),
  shareLimit, deck, rounds,
}
await writeFile('internal/rich/catalog.json', JSON.stringify(rich).replaceAll('},{', '},\n{') + '\n')

import {
  heroes as couriers, sidearms, difficulties, regions, weather, contracts, dispatches,
} from '../web/rain/game/catalog.ts'
import { relics, combos, tides, pools, gems } from '../web/rain/game/relics.ts'
import { expressRoutes, sounds, wiring, siteNames } from '../web/rain/game/world.ts'
import { mail } from '../web/rain/game/mail.ts'
import { signatures } from '../web/rain/game/foes.ts'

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
  weather, dispatches, combos, tides, pools, gems, expressRoutes, sounds, wiring, siteNames, signatures,
}
await writeFile('internal/rain/catalog.json', JSON.stringify(rain, null, 2) + '\n')
