import { saveKey } from '../../session.ts'
import { maps } from '../shared/world.ts'
import type { Game } from '../shared/game.ts'
import { progress } from './challenge.ts'

const storeKey = saveKey('isle-medals')
export function medals(): boolean[][] {
  const won = JSON.parse(localStorage.getItem(storeKey) || '{}')
  return maps.map((_, map) => won[map] ?? [false, false, false])
}
export function recordMedals(g: Game) {
  const album = medals()
  album[g.map] = progress(g.map, g).map((goal, i) => goal.met || album[g.map][i])
  localStorage.setItem(storeKey, JSON.stringify(album))
}
