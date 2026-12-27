import type { Mode } from './content.ts'
import type { Enemy, Game, Member, Player } from './world.ts'

export type Stats = { cleared: number, endless: number, wins: number, games: number, best: number }
export type Profile = { id: number, name: string, stats: Stats }
export type Ranking = Stats & { name: string }
export type Result = Pick<Game, 'mode' | 'solo' | 'floor' | 'cleared' | 'winner'> &
  Pick<Player, 'cat' | 'score' | 'kills' | 'wins'> & { seconds: number, ended: number }
export type Seat = Member & { ready: boolean, online: boolean }
export type Listing = {
  code: string, title: string, mode: Mode, locked: boolean, count: number, playing: boolean,
  bots?: number, botLevel?: -1 | 0 | 1, arena?: number,
}
export type Match = Listing & Pick<Game, 'solo' | 'floor' | 'round' | 'chapter' | 'phase' | 'elapsed'> &
  Pick<Player, 'cat' | 'hp' | 'score' | 'vehicle' | 'chosen'>
export type Room = Listing & {
  host: number, seats: Seat[], solo: boolean, paused: boolean, waitingForPlayer?: boolean
  startChapter?: number, maxChapter?: number
}
export const messages = ['准备好了！', '再等一位队友', '一起冲呀！', '干得漂亮！', '再来一局吧', '稍等一下']
export type Action = 'bomb' | 'dash' | 'ride' | 'hold'
export type Lesson = 'tutorial' | 'driving' | 'dodge' | 'lights'
export type Request =
  | { op: Lesson, cat: number }
  | { op: 'create', title: string, password: string, mode: Mode, cat: number }
  | { op: 'solo', mode: Exclude<Mode, 'pvp'>, cat: number, floor: number }
  | { op: 'join', code: string, password: string, cat: number }
  | { op: 'rejoin', code: string }
  | { op: 'mode', mode: Mode }
  | { op: 'speed', index: 1 | 4 }
  | { op: 'bot' | 'botLevel' | 'arena' | 'startChapter' | 'cat' | 'say' | 'choose' | 'signal', index: number }
  | { op: 'start' | 'save' | 'continue' | 'regroup' | 'ready' | 'pause' | 'leave' | 'back' | 'list' | 'matches' | 'stats' }
  | { op: 'input', seq: number, dir: number, action?: Action }
export type Response =
  | { type: 'saved' }
  | { type: 'signal', cat: number, cell: number, until: number }
  | { type: 'matches', matches: Match[] }
  | { type: 'room', room: Room | null }
  | { type: 'game', state: Game }
  | { type: 'list', rooms: Listing[] }
  | { type: 'info' | 'error', message: string }
  | { type: 'stats', stats: Stats }

type PlayerDelta = Partial<Player> & { id?: never }
type Frame = {
  type: 'frame'
  state: Partial<Omit<Game, 'players' | 'enemies'>> & { players?: (Player | PlayerDelta | null)[], enemies?: (Enemy | null)[] }
  keepEvents?: number
}

// 每条连接从完整战场开始。未变的角色沿用同一位置的对象，上一帧仍可供移动插值。
export function frameReader() {
  let state: Game
  return (msg: Response | Frame): Response => {
    if (msg.type === 'game') state = msg.state
    if (msg.type !== 'frame') return msg
    const { players, enemies, ...fields } = msg.state
    const next = { ...state, ...fields }
    if (players) next.players = players.map((p, i) => {
      if (!p) return state.players[i]
      // 带编号的是完整玩家，不能继承上一位的陪练标记。
      return p.id === undefined ? { ...state.players[i], ...p } : p
    })
    if (enemies) next.enemies = enemies.map((e, i) => e ?? state.enemies[i])
    if (msg.keepEvents) next.events = state.events.slice(-msg.keepEvents).concat(fields.events!)
    state = next
    return { type: 'game', state }
  }
}
