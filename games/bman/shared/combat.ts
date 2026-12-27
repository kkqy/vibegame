import type { Game, Player, Warning } from './world.ts'

export function exchangeAt(g: Game, p: Player) {
  if (!p.hp || !p.vehicle || p.until > g.now || g.fires.some(f => f.cells.includes(p.to))) return
  return g.vehicles.find(v => v.cell === p.to && v.kind !== p.vehicle)
}

export function dangerous(mode: Game['mode'], id: number, owner: number) {
  return mode === 'pvp' || owner === id || owner === -1
}

// 每格只画一次，队友的安全爆风不能盖住危险区。
export function alerts(g: Pick<Game, 'mode' | 'now' | 'warnings' | 'bombs'>, id: number, preview: boolean) {
  type Alert = { time: number, danger: boolean, kind: Warning['kind'] | 'bomb' }
  const cells = new Map<number, Alert>()
  function add(area: number[], owner: number, time: number, kind: Alert['kind']) {
    const danger = dangerous(g.mode, id, owner)
    const alert = { time, danger, kind }
    for (const c of area) {
      const prev = cells.get(c)
      if (!prev || (danger !== prev.danger ? danger : time < prev.time)) cells.set(c, alert)
    }
  }
  for (const w of g.warnings) add(w.cells, w.owner, w.time, w.kind)
  if (preview) for (const b of g.bombs) {
    const time = b.trigger ?? b.time
    if (b.cells && time - g.now <= 33) add(b.cells, b.owner, time, 'bomb')
  }
  return cells
}
