// 为 Go 导出浏览器本地玩法使用的同一套地图和数值，随代码提交以便单独构建后端。
import { writeFile } from 'node:fs/promises'
import { boards, boardVersion, cards, deck, heroes, maps, rounds } from './shared/world.ts'
import { encounters, shareLimit } from './shared/encounters.ts'

const rich = {
  boardVersion,
  boards: boards.map(board => board.map(({ name, kind, price, zone, row, next, back, entries, exits }) =>
    ({ name, kind, price, zone, row, next, back, entries, exits }))),
  cards: Object.fromEntries(deck.map(key => {
    const { name, price, target } = cards[key]
    return [key, { name, price, target }]
  })),
  streets: maps.map(map => map.streets),
  heroes: heroes.map(hero => hero.name),
  encounters: encounters.map(({ name, gifts }) => ({ name, gifts })),
  shareLimit, deck, rounds,
}
await writeFile(new URL('./server/catalog.json', import.meta.url), JSON.stringify(rich).replaceAll('},{', '},\n{') + '\n')
