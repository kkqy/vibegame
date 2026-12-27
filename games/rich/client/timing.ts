export type Playback = { at: number; elapsed: number; speed: number }

// elapsed 记录上次变速前已经播完的时长，单位是原速毫秒。
export function elapsedAt(clock: Playback, now: number) {
  return clock.elapsed + (now - clock.at) * clock.speed
}

export function playback(at: number, speed: number, previous?: Playback): Playback {
  return { at, speed, elapsed: previous ? elapsedAt(previous, at) : 0 }
}
