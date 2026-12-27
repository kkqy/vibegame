import type { Mode } from './content.ts'
import type { Game, Member } from './world.ts'

export type Stats = { cleared: number, endless: number, wins: number, games: number, best: number }
export type Profile = { id: number, name: string, stats: Stats }
export type Ranking = Stats & { name: string }
export type Seat = Member & { ready: boolean, online: boolean }
export type Listing = { code: string, title: string, mode: Mode, locked: boolean, count: number, playing: boolean }
export type Match = Listing & { solo: boolean, floor: number, round: number }
export type Room = Listing & { host: number, seats: Seat[], solo: boolean, paused: boolean }
export const messages = ['准备好了！', '再等一位队友', '一起冲呀！', '干得漂亮！', '再来一局吧', '稍等一下']
export type Action = 'bomb' | 'dash' | 'ride'
export type Request =
  | { op: 'create', title: string, password: string, mode: Mode, cat: number }
  | { op: 'solo', mode: Exclude<Mode, 'pvp'>, cat: number, floor: number }
  | { op: 'join', code: string, password: string, cat: number }
  | { op: 'rejoin', code: string }
  | { op: 'mode', mode: Mode }
  | { op: 'bot' | 'cat' | 'say' | 'choose', index: number }
  | { op: 'start' | 'save' | 'continue' | 'ready' | 'pause' | 'leave' | 'back' | 'list' }
  | { op: 'input', seq: number, dir: number, action?: Action }
export type Response =
  | { type: 'saved' }
  | { type: 'matches', matches: Match[] }
  | { type: 'room', room: Room | null }
  | { type: 'game', state: Game }
  | { type: 'list', rooms: Listing[] }
  | { type: 'info' | 'error', message: string }
  | { type: 'stats', stats: Stats }
