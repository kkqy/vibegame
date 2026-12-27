import { readSave, writeSave } from '#platform/session'
import { maps } from '../shared/world.ts'
import type { Game } from '../shared/game.ts'
import { progress } from './challenge.ts'

export function medals(): boolean[][] {
  const won = readSave<boolean[][]>('medals') ?? []
  return maps.map((_, map) => won[map] ?? [false, false, false])
}
export function recordMedals(g: Game) {
  const album = medals()
  const collected: number[] = []
  for (const [i, goal] of progress(g.map, g).entries()) {
    if (!goal.met || album[g.map][i]) continue
    album[g.map][i] = true
    collected.push(i)
  }
  writeSave('medals', album)
  return collected
}
