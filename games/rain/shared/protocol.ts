import { makeStage } from './world.ts'
import type { Run, Seat, Voyage } from './state.ts'

export type Crew = Seat & { online: boolean, ready: boolean }
export type Lobby = Voyage & { code: string, host: number, round: number, crew: Crew[], underway: boolean }
export type ClientPacket =
  | { type: 'create', hero: number, alt?: boolean, config: Voyage }
  | { type: 'join', code: string, hero: number, alt?: boolean }
  | { type: 'resume', code: string }
  | { type: 'input', mask: number, seq: number, held?: number }
  | { type: 'ready', ready: boolean }
  | { type: 'hero', hero: number, alt?: boolean }
  | { type: 'start' | 'lobby' | 'leave' | 'saveExit' }
  | { type: 'ping', stamp: number }

export type Frame = Omit<Run, 'stage'>
export type Delta = Pick<Frame, 't' | 'time' | 'uid' | 'rng' | 'waiting' | 'players' | 'foes' | 'bullets' | 'fx' | 'dangers' | 'drops' | 'offer'> & { station?: Frame['station'] }
export type ServerPacket =
  | { type: 'welcome', code: string, id: number }
  | { type: 'left', code:string, saved:boolean }
  | { type: 'lobby', lobby: Lobby }
  | { type: 'state', frame: Frame, ack: number[] }
  | { type: 'delta', frame: Delta, ack: number[] }
  | { type: 'error', message: string, fatal: boolean }
  | { type: 'pong', stamp: number }

export const roomAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function snapshot(run: Run):Frame {
  const { stage: _, ...frame } = run
  return frame
}

export function restoreFrame(f:Frame,previous?:Run):Run {
  const {seed,mode,depth,detour,black}=f
  const stage=previous && previous.seed===seed && previous.mode===mode && previous.depth===depth &&
    previous.detour===detour && previous.black===black ? previous.stage:makeStage(seed,mode,depth,detour,black)
  return {...f,stage}
}
