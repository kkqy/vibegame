import type { Mode } from './catalog.ts'
import type { Bag, Relic, Tide } from './relics.ts'
import type { Point, Stage } from './world.ts'

export const rescueWindow=30*60
export const B = {
  left: 1, right: 2, jump: 4, down: 8, fire: 16, skill: 32, ult: 64, dash: 128, use: 256,
  one: 512, two: 1024, three: 2048, reroll: 4096, cancel: 8192, ping: 16384, refine: 32768,
  cursor: 65536, confirm: 262144, rescueOnly: 524288
}
// 第 17、18 位合起来表示光标位置。0 不动，1～3 对应各张卡。
export const cursorMask=B.cursor*3
// 短按也算一次操作。换向时仍按住的方向优先，松开的旧方向不能抵消转身。
export function mergeInput(held:number,taps:number) {
  if(held & (B.left|B.right)) taps&=~(B.left|B.right)
  return held|taps
}
export type Seat = { id: number, name: string, hero: number, alt?: boolean }
export type Voyage = { mode: Mode, seed: string, difficulty: number }
export type Unit = Point & { id: number, vx: number, vy: number, hp: number, max: number, face: number }
export type Player = Seat & Unit & {
  online: boolean, ride:number, input: number, jumps: number, jumpBuffer: number, floor: number, coyote: number,
  through: number, inv: number, dash: number, cd: number, skill: number, ult: number, aurora: number, shot: number,
  volley: number, hits: number, haste: number, shield: number, active: number, slow: number,
  revive: number, shots: number, spawn: Point, boost: number, ping: number, mark?:Point & {title:string}, dead: number,
  damage: number, kills: number, rescues: number, anim: number
}
export type Enemy = Unit & {
  kind: number, elite: number, boss: boolean, age: number, cd: number, wind: number, move: number,
  tx: number, ty: number, slow: number, burn: number, burnBy?: number, stun: number, hit: number, credit: number,
  size: number, action: number, phase: number, cycle: number
}
export type Bullet = Point & {
  id: number, vx: number, vy: number, damage: number, ttl: number, size: number, owner: number,
  style: 'shot' | 'shell' | 'arc' | 'arrow' | 'toxin' | 'wave' | 'bomb' | 'orb' | 'enemy' | 'ice' | 'spear' | 'feather' | 'disc' | 'hook' | 'bolt',
  pierce: number, hits: number[], color: string, seek: number
}
export type Danger = Point & {
  id: number, shape: 'pillar' | 'tide' | 'fire' | 'pulse' | 'missile' | 'shock' | 'turret' | 'beacon',
  time: number, life: number, radius: number, damage: number, owner: number
}
export type Pickup = Point & { id: number, type: 'gold' | 'hp' | 'gem', value: number, age: number }
export type Effect = Point & {
  id: number, target?: number, type: 'hit' | 'crit' | 'blast' | 'dash' | 'heal' | 'spark' | 'down' | 'jump' | 'coin' | 'ring' | 'line' | 'slash' | 'loot' | 'ping' | 'text' | 'revive',
  ttl: number, color: string, label: string, dx: number, dy: number
}
export type Offer = { tide?:boolean, letter?:number, player: number, items: Relic[], floor: number, rolls: number, ttl: number, cursor: number }
export type Run = Voyage & {
  t: number, time: number, rule:number, tide?:Tide, drill?:boolean, rng: {seed: number}, uid: number, depth: number, detour: number, black: boolean,
  stage: Stage, players: Player[], foes: Enemy[], bullets: Bullet[], dangers: Danger[], drops: Pickup[],
  fx: Effect[], bag: Bag, gold: number, xp: number, level: number, growth: number, kills: number,
  express?:{next:number,until:number}, airmail: number[], charts: number, lights: number, vaultSeen: boolean, progress: number, quest: number, solved: boolean, lens: number[], found: number[], letters: number,
  phase: 'roam' | 'boss' | 'clear' | 'lost' | 'won', offer: Offer | null, refinedDepth?: number, nextSpawn: number,
  notices: { text: string, until: number, color: string }[], trial: number, pausedTrial?: number,
  visited: number[], diary: number[], replies:number[], bestiary: number[], loot: Relic[], secrets: number, bosses: number,
  station: { active: number, lit: number, signal: number, marks: Point[], target: number },
  relay: boolean, readNote: boolean, waiting: number, alerted: number[], charge: number, stats: { races?:number, mastery:number[], chests: number, sails: number, elite: number, combos: string[] }
}

export const ending=(s:Run)=>s.letters ? s.charts>=3?2:1 : 0

export function passingParcel(s:Run,p:Player) {
  return s.stage.parcels.findIndex((x,i)=>Math.abs(x-p.x)<=56 && !s.airmail.includes(i))
}

export function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}
export function near(a: Point, b: Point, dx = 33, dy = 30) {
  return Math.abs(a.x - b.x) <= dx && Math.abs(a.y - b.y) <= dy
}
export function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n))
}
export function notice(s: Run, text: string, color = '#ffe2a4', duration = 185) {
  s.notices = s.notices.filter(n => n.text !== text).slice(-2)
  s.notices.push({ text, until: s.t + duration, color })
}
export function effect(s: Run, type: Effect['type'], at: Point, color: string, label = '', dx = 0, dy = 0) {
  s.fx.push({ id: s.uid++, type, x: at.x, y: at.y, color, label, dx, dy, ttl: label ? 42 : 19 })
}
export function shield(p:Player,amount:number,cap=60) {
  if(p.hp && p.shield<cap) p.shield=Math.min(cap,p.shield+amount)
}
export function living(p: Player) {
  return p.hp > 0 && p.online
}
export function dangerLevel(s: Run) {
  return (s.depth - 1) * 0.62 + s.t / (s.rule===6?5400:10800) + (s.detour ? 0.36 : s.black ? 0.5 : 0)
}
export function cost(s: Run, base: number) {
  return Math.floor(base * (1 + 0.22 * (s.depth - 1)))
}
export const threshold = (s: Run) => 32 + s.level * 14
