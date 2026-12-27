import { type Foe, type Relic, type Loot, type Mutator, type Mode, type Vehicle, relics, storyLength } from './content.ts'

export const W = 15, H = 13, TICK = 30
export const TERRAIN_FUSE = 23
export const offsets = [-W, 1, W, -1] as const
export const corners = [W + 1, W * (H - 1) - 2, 2 * W - 2, W * (H - 2) + 1]
export const floorX = (cell: number) => cell % W
export const floorY = (cell: number) => Math.floor(cell / W)
export const distance = (a: number, b: number) => Math.abs(floorX(a) - floorX(b)) + Math.abs(floorY(a) - floorY(b))
export type Phase = 'count' | 'play' | 'draft' | 'round' | 'over'
export type Actor = {
  cell: number, to: number, start: number, until: number, face: number,
  hp: number, maxHp: number, inv: number,
}
export type Member = { id: number, name: string, cat: number, bot?: boolean }
export type Player = Actor & Member & {
  vehicle: Vehicle | '',
  fire: number, capacity: number, speed: number, shield: number, boost: number, charmAt: number, dash: number, dashFx: number,
  score: number, baseScore: number, kills: number, planted: number, wins: number, stars: number, gone: boolean,
  dir: number, queued: number, ack: number, ackTick: number,
  regroupAt: number, // 合作倒下后可归队的游戏帧。0 表示未倒下，-1 表示本关已经归队过。
  downCause?: Foe | 'seal' | 'bomb' | Blast, killer?: number,
  cards: Relic[], options: Relic[], chosen: boolean, skipped?: Relic[][], autoPick?: number,
}
export type Enemy = Actor & { id: number, kind: Foe, frozen: number, attack: number, move: number, sequence: number }
export type Bomb = {
  cell: number, owner: number, time: number, charged?: boolean, boosted?: boolean,
  trigger?: number, cells?: number[], secondary?: number[],
}
type Blast = 'fire' | 'barrel' | 'echo' | 'chain' | 'instant'
export type Fire = { cells: number[], owner: number, start: number, end: number, damage: number, kind?: Blast }
export type Warning = { cells: number[], time: number, kind: 'seal' | 'fire' | 'echo' | 'barrel', owner: number }
export type Effect = 'plant' | 'blast' | 'box' | 'dash' | 'ride' | 'guard' | 'hurt' | 'hit' | 'defeat' | 'pickup' | 'warn' | 'revive' | 'clear' | 'chain'
export type Event = {
  id: number, type: Effect, cell: number, tick: number, label?: string, player?: number,
  scoreOwner?: number, points?: number,
}
export type Game = {
  tutorial?: 'practice' | 'ride' | 'done' | 'hit' | 'driving' | 'dodge' | 'lights',
  speed?: 4,
  mode: Mode, rng: number, floor: number, cleared: number, chapter: number, modifier: Mutator,
  phase: Phase, now: number, until: number, started: number, elapsed: number, winner: number,
  round: number, draws: number, ring: number, nextRing: number, nextSky: number, solo: boolean,
  grid: string[], gates: number[], lamps: { cell: number, lit: boolean }[],
  vehicles: { cell: number, kind: Vehicle }[],
  players: Player[], enemies: Enemy[], bombs: Bomb[], fires: Fire[],
  warnings: Warning[], drops: { cell: number, kind: Loot }[], events: Event[], serial: number,
}
// 先结算所选遗物，再复活倒下的队员并补上潮汐铃铛的护盾。
export function nextStats(p: Player, key?: Relic) {
  let { hp, maxHp, shield } = p
  if (key === 'milk') {
    maxHp++
    hp = Math.min(maxHp, hp + 2)
  } else if (key === 'rest') {
    hp = maxHp
    shield++
  } else if (key === 'guard') shield = 3
  if (!hp) hp = Math.min(2, maxHp)
  if (key === 'bubble' || p.cards.includes('bubble')) shield++
  return { hp, maxHp, shield: Math.min(3, shield) }
}
export function remainingRolls(g: Pick<Game, 'mode' | 'floor'>, p: Player) {
  const rolls = p.skipped?.length ?? 0
  if (rolls === 2) return 0
  const seen = p.options.concat(...(p.skipped ?? []))
  const natural = nextStats(p)
  const last = g.mode === 'story' && g.floor === storyLength - 1
  // 相同收益不算新选项。最终战前的铃铛只有一次补盾机会。
  const oneShield = (key: Relic) => key === 'guard' && natural.shield >= 2 ||
    key === 'rest' && natural.hp === natural.maxHp || key === 'bubble' && last && !p.cards.includes(key)
  let skipShield = natural.shield === 3 || seen.some(oneShield)
  const fresh = (Object.keys(relics) as Relic[]).filter(key => {
    if (seen.includes(key)) return false
    if (oneShield(key)) {
      if (skipShield) return false
      skipShield = true
    }
    if (key === 'fire') return p.fire < 7
    if (key === 'pack') return p.capacity < 5
    if (key === 'sprint') return p.speed < 3
    if (key === 'milk') return p.maxHp < 8
    if (key === 'charge') return g.mode !== 'story' || g.floor !== 1
    return !p.cards.includes(key)
  })
  // 一次最多抽走三种新收益，余量不足时不预告第二次刷新。
  return Math.min(2 - rolls, Math.ceil(fresh.length / 3))
}
