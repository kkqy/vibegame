import type { Seat, Game, Action } from './game.ts'
import type { Settings } from './world.ts'

export type Member = Seat & {
  online: boolean
  ready: boolean
  mic: boolean
  textLocked: boolean
  voiceLocked: boolean
}
export type PausedTurn = Pick<Seat, 'id' | 'name'> & Pick<Game, 'phase' | 'remaining'> & {
  pos: number
  level: number
}
export type RoomInfo = {
  id: string
  name: string
  locked: boolean
  host: number
  map: number
  rounds: number
  bots: number
  players: number
  playing: boolean
  round?: number
  names?: string[]
  progress?: PausedTurn
}
export type Message = { id: number; from: number; name: string; hero: number; text: string }
export type Room = RoomInfo & { members: Member[]; messages: Message[]; game?: Game; deadline: number; paused: boolean }
export type Request =
  | { op: 'create'; settings: Settings; name: string; password: string }
  | { op: 'configure'; map: number; rounds: number; name: string; password?: string }
  | { op: 'moderate'; id: number; channel: 'voice' | 'text'; locked: boolean }
  | { op: 'join'; id: string; password: string; hero: number }
  | { op: 'return'; id: string }
  | { op: 'leave' | 'ready' | 'start' | 'reset' | 'save' | 'resume' | 'finish' }
  | { op: 'hero'; hero: number }
  | { op: 'bots'; bots: number }
  | { op: 'say'; text: string }
  | { op: 'mic'; on: boolean }
  | { op: 'play'; seq: number; action: Action }
export type Packet =
  | { type: 'lobby'; rooms: RoomInfo[] }
  | { type: 'room'; room: Room | null }
  | { type: 'message'; message: Message }
  | { type: 'reply'; tag: number; error?: string }
