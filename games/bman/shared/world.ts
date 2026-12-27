import { type Foe, type Relic, type Loot, type Mutator, type Mode, type Vehicle, relics } from './content.ts'

export const W = 15, H = 13, TICK = 30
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
  cards: Relic[], options: Relic[], chosen: boolean, rerolled: boolean,
}
export type Enemy = Actor & { id: number, kind: Foe, frozen: number, attack: number, move: number, sequence: number }
export type Bomb = {
  cell: number, owner: number, time: number, charged?: boolean, boosted?: boolean,
  trigger?: number, cells?: number[],
}
export type Fire = { cells: number[], owner: number, start: number, end: number, damage: number }
export type Warning = { cells: number[], time: number, kind: 'seal' | 'fire' | 'echo' | 'barrel', owner: number }
export type Effect = 'plant' | 'blast' | 'box' | 'dash' | 'ride' | 'hurt' | 'hit' | 'defeat' | 'pickup' | 'warn' | 'revive' | 'clear' | 'chain'
export type Event = { id: number, type: Effect, cell: number, tick: number, label?: string }
export type Game = {
  mode: Mode, rng: number, floor: number, cleared: number, chapter: number, modifier: Mutator,
  phase: Phase, now: number, until: number, started: number, elapsed: number, winner: number,
  round: number, draws: number, ring: number, nextRing: number, nextSky: number, solo: boolean,
  grid: string[], gates: number[], lamps: { cell: number, lit: boolean }[],
  vehicles: { cell: number, kind: Vehicle }[],
  players: Player[], enemies: Enemy[], bombs: Bomb[], fires: Fire[],
  warnings: Warning[], drops: { cell: number, kind: Loot }[], events: Event[], serial: number,
}
function availableRelics(p: Player) {
  return (Object.keys(relics) as Relic[]).filter(key => {
    if (key === 'fire') return p.fire < 7
    if (key === 'pack') return p.capacity < 5
    if (key === 'sprint') return p.speed < 3
    if (key === 'milk') return p.maxHp < 8
    if (key === 'rest' || key === 'charge' || key === 'guard') return true
    return !p.cards.includes(key)
  })
}
export function hasAlternatives(p: Player) {
  return availableRelics(p).length > 3
}
