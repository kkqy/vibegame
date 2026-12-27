package bman

import (
	"cmp"
	"slices"
	"strconv"
)

const bombFuse = 66
const terrainFuse = 23

func (g *game) canEnter(c int) bool {
	return walkable(g.Grid[c]) && !slices.ContainsFunc(g.Bombs, func(b bomb) bool { return b.Cell == c })
}
func (g *game) capacity(p *player) bool {
	n := 0
	for _, b := range g.Bombs {
		if b.Owner == p.ID {
			n++
		}
	}
	return n < p.Capacity
}

// 刚走出路口时补按转向，前方两格都拐不进去才从脚下转。保留提前绕石柱和进门的走法。
func (g *game) turnHere(p *player, dir int) bool {
	if p.Cell == p.To || dir%2 == p.Face%2 || (g.Now-p.Start)*3 > p.Until-p.Start || slices.Contains(g.Gates, p.To) {
		return false
	}
	side := offsets[dir]
	block := p.To + side
	// 下一格的岔口只是暂时停了炸弹，仍按原来的方向排队。
	if walkable(g.Grid[block]) || g.canDrive(p, block) || !g.canDrive(p, p.Cell+side) {
		return false
	}
	ahead := p.To + offsets[p.Face]
	return !g.canDrive(p, ahead) || !g.canDrive(p, ahead+side)
}

// 返回是否已接收方向输入。即使动作受冷却等限制，方向仍然生效。
func (g *game) input(p *player, dir int, action string) bool {
	if p.Gone || p.HP == 0 || g.Phase != "play" && g.Phase != "count" {
		return false
	}
	// 倒计时和重连只保留按住的方向。开战前或落地前松手，不额外走一步。
	if g.Phase == "play" && dir != p.Dir && dir != -1 && action != "hold" {
		p.Queued = dir
		if action == "" && g.turnHere(p, dir) {
			p.stand(p.Cell)
		}
	}
	p.Dir = dir
	if g.Phase != "play" {
		return true
	}
	cell := p.at(g.Now)
	switch action {
	case "ride":
		g.ride(p, cell)
	case "bomb":
		if !g.capacity(p) || !g.canEnter(cell) {
			break
		}
		p.Planted++
		charged, boosted := p.Planted%3 == 0 && p.has("spark"), p.Boost > 0
		if boosted {
			p.Boost--
		}
		fuse := bombFuse
		if g.Modifier == "dusk" {
			fuse = 47
		}
		// 直接放进余火的炸弹下一帧就炸。只有放好后被新爆风引燃，才算连锁。
		if slices.ContainsFunc(g.Fires, func(f fire) bool {
			return f.End > g.Now+1 && slices.Contains(f.Cells, cell)
		}) {
			fuse = 1
		}
		g.Bombs = append(g.Bombs, bomb{Cell: cell, Owner: p.ID, Time: g.Now + fuse, Power: p.Fire + 2*bonus(charged), Charged: charged, Boosted: boosted})
		g.forecastDirty = true
		label := ""
		if g.Grid[cell] == "s" {
			label = "星纹扩散"
		}
		g.emitAction(p, "plant", cell, label)
	case "dash":
		if g.Now >= p.Dash {
			g.dash(p, cell, dir)
		}
	}
	return true
}

func (g *game) movePlayers() {
	for _, p := range g.Players {
		if p.HP == 0 || p.Until > g.Now {
			continue
		}
		if gate := slices.Index(g.Gates, p.To); gate >= 0 && p.To != p.Cell {
			exit := g.Gates[1-gate]
			if g.canEnter(exit) {
				g.emitAction(p, "dash", p.To, "")
				p.stand(exit)
				p.DashFX = g.Now + 7
				g.emitAction(p, "dash", exit, "")
			}
		}
		p.Cell = p.To
		dir := p.Queued
		if dir == -1 {
			dir = p.Dir
		}
		p.Queued = -1
		if dir == -1 {
			continue
		}
		dest := p.Cell + offsets[dir]
		// 提前按住转向时，沿原路绕过路口前的石柱、断崖或河岸。
		if p.Until == g.Now && dir == p.Dir && dir%2 != p.Face%2 &&
			(blocksBlast(g.Grid[dest]) || g.Grid[dest] == "~" && !g.canDrive(p, dest)) {
			ahead := p.Cell + offsets[p.Face]
			if g.canDrive(p, ahead) && g.canDrive(p, ahead+offsets[dir]) {
				dir, dest = p.Face, ahead
			}
		}
		p.Face = dir
		if g.canDrive(p, dest) {
			p.walk(g.Now, dest, g.driveTime(p, dest))
		}
	}
}

func (g *game) blastCells(b bomb) []int {
	cells := []int{b.Cell}
	p := g.player(b.Owner)
	for _, d := range offsets {
		through := p.has("pierce")
		for i := 1; i <= b.Power; i++ {
			c := b.Cell + d*i
			tile := g.Grid[c]
			if blocksBlast(tile) {
				break
			}
			cells = append(cells, c)
			if tile == "!" || tile == "~" || tile == "g" || tile == "+" && !through {
				break
			}
			if tile == "+" {
				through = false
			}
		}
	}
	if g.Grid[b.Cell] == "s" || p.has("bloom") {
		for _, d := range []int{-width - 1, -width + 1, width - 1, width + 1} {
			if !blocksBlast(g.Grid[b.Cell+d]) {
				cells = append(cells, b.Cell+d)
			}
		}
	}
	return cells
}

func (g *game) reveal(cells []int, p *player) {
	for _, c := range cells {
		tile := g.Grid[c]
		switch tile {
		case "+", "!":
			g.emit("box", c, "")
			if g.Tutorial != "" {
				g.Grid[c] = "."
				continue
			}
			if p != nil {
				p.Score += 10
			}
		case "v":
			// 喷口和火药箱共用下方的二次爆炸预警。
		case "g":
			g.Grid[c] = "."
			g.emit("box", c, "")
			continue
		default:
			continue
		}
		g.Grid[c] = "."
		if tile == "!" || tile == "v" {
			trigger := g.Now + terrainFuse
			// 封圈提前 90 帧预警。源格先封锁或同帧封锁时，不再预告或安排二次爆炸。
			if slices.ContainsFunc(g.Warnings, func(w warning) bool {
				return w.Kind == "seal" && w.Time <= trigger && slices.Contains(w.Cells, c)
			}) {
				continue
			}
			if tile == "v" {
				g.emit("box", c, "")
			}
			owner := -1
			if p != nil {
				owner = p.ID
			}
			zone := g.blastCells(bomb{Cell: c, Power: 2 + bonus(tile == "!")})
			g.Warnings = append(g.Warnings, warning{zone, trigger, "barrel", owner})
			g.emit("warn", c, "")
			continue
		}
		chance := .38
		kinds := []string{"heart", "star", "star", "flame", "boots", "bomb", "star", "shield", "star"}
		greed, rich := p.has("greed"), g.Modifier == "rich"
		switch {
		case g.Mode == "pvp":
			chance = .55
			kinds = []string{"bomb", "flame", "boots", "flame", "bomb", "shield"}
		case greed && rich:
			chance = 1
		case greed || rich:
			chance = .73
		}
		if g.random() <= chance {
			g.Drops = append(g.Drops, drop{c, pick(g, kinds)})
		}
	}
}

func (g *game) burning(c int) bool {
	return slices.ContainsFunc(g.Fires, func(f fire) bool { return slices.Contains(f.Cells, c) })
}

func (g *game) explode() []fire {
	for _, w := range g.Warnings {
		if w.Time > g.Now {
			continue
		}
		if w.Kind == "seal" {
			for _, c := range w.Cells {
				g.Grid[c] = "#"
			}
			g.Bombs = slices.DeleteFunc(g.Bombs, func(b bomb) bool { return slices.Contains(w.Cells, b.Cell) })
			g.Drops = slices.DeleteFunc(g.Drops, func(d drop) bool { return slices.Contains(w.Cells, d.Cell) })
			g.Vehicles = slices.DeleteFunc(g.Vehicles, func(d drop) bool { return slices.Contains(w.Cells, d.Cell) })
			for _, p := range g.Players {
				if p.HP == 0 {
					continue
				}
				c := p.at(g.Now)
				if slices.Contains(w.Cells, c) {
					p.HP, p.DownCause = 0, "seal"
					p.stand(c)
					g.emit("defeat", c, "")
				} else if slices.Contains(w.Cells, p.Cell) || slices.Contains(w.Cells, p.To) {
					p.stand(c)
				}
			}
		} else {
			g.Fires = append(g.Fires, fire{Cells: w.Cells, Owner: w.Owner, Start: g.Now, End: g.Now + 11,
				Damage: 1 + bonus(w.Kind == "barrel"), Kind: w.Kind})
			if w.Kind == "fire" || w.Kind == "barrel" {
				g.reveal(w.Cells, g.player(w.Owner))
			}
		}
		g.emit("blast", w.Cells[0], "")
	}
	g.Warnings = slices.DeleteFunc(g.Warnings, func(w warning) bool { return w.Time <= g.Now })
	g.Fires = slices.DeleteFunc(g.Fires, func(f fire) bool { return f.End <= g.Now })
	start := len(g.Fires)
	// 先移除再扩散，让连锁引爆在同一帧内结算。
	for {
		i := slices.IndexFunc(g.Bombs, func(b bomb) bool { return g.Now >= b.Time || g.burning(b.Cell) })
		if i < 0 {
			break
		}
		b := g.Bombs[i]
		g.Bombs = slices.Delete(g.Bombs, i, i+1)
		p, cells := g.player(b.Owner), g.blastCells(b)
		g.reveal(cells, p)
		damage := 1 + bonus(b.Charged) + bonus(b.Boosted)
		e := g.emit("blast", b.Cell, "")
		kind := ""
		if b.Time > g.Now {
			e.Type, kind = "chain", "chain"
			if p.has("pulse") {
				e.ScoreOwner, e.Points = p.ID, 50
				p.Score += e.Points
				damage *= 2
			}
		} else if slices.ContainsFunc(g.Fires, func(f fire) bool {
			return f.Start < g.Now && slices.Contains(f.Cells, b.Cell)
		}) {
			// 在已有余火里放下即炸，不能按联动炸弹计算线圈奖励。
			kind = "instant"
		}
		g.Fires = append(g.Fires, fire{Cells: cells, Owner: b.Owner, Start: g.Now, End: g.Now + 13, Damage: damage, Kind: kind})
		if p.has("echo") {
			g.Warnings = append(g.Warnings, warning{cells, g.Now + 27, "echo", p.ID})
		}
	}
	return g.Fires[start:]
}

// 刚结算过的火焰已引爆所在格的炸弹。剩余炸弹只在下一次爆炸或封圈时改变，
// 按时间跳到这些节点，复用同帧连锁和拆箱顺序。火药箱和回音也会在副本中排队。
func (g *game) forecast() {
	if len(g.Bombs) == 0 {
		return
	}
	future := game{Grid: g.Grid, Bombs: slices.Clone(g.Bombs), Warnings: slices.Clone(g.Warnings)}
	for _, p := range g.Players {
		future.Players = append(future.Players, new(*p))
	}
	for i := range g.Bombs {
		g.Bombs[i].Trigger, g.Bombs[i].Cells, g.Bombs[i].Secondary = 0, nil, nil
	}
	for len(future.Bombs) > 0 {
		future.Now = future.Bombs[0].Time
		for _, b := range future.Bombs {
			future.Now = min(future.Now, b.Time)
		}
		for _, w := range future.Warnings {
			future.Now = min(future.Now, w.Time)
		}
		for _, f := range future.explode() {
			i := slices.IndexFunc(g.Bombs, func(b bomb) bool { return b.Cell == f.Cells[0] })
			b := &g.Bombs[i]
			b.Cells = f.Cells
			// 只补上本次爆风点燃的机关会扫到的额外格子。按副本拆箱后的实际范围预告。
			for _, w := range future.Warnings {
				if w.Kind != "barrel" || w.Time != f.Start+terrainFuse || w.Owner != b.Owner || !slices.Contains(f.Cells, w.Cells[0]) {
					continue
				}
				for _, c := range w.Cells {
					if !slices.Contains(f.Cells, c) && !slices.Contains(b.Secondary, c) {
						b.Secondary = append(b.Secondary, c)
					}
				}
			}
			if f.Start < b.Time {
				b.Trigger = f.Start
			}
		}
	}
}

// 击败特效全场可见，加分只标在实际得分的队员名下。
func (g *game) defeat(cell int, winner *player, points int) {
	e := g.emit("defeat", cell, "")
	if winner != nil {
		winner.Score += points
		e.ScoreOwner = winner.ID
		e.Points = points
	}
}

func (g *game) hurtEnemy(e *enemy, f fire, cell int) {
	p := g.player(f.Owner)
	e.HP -= f.Damage
	e.Inv = g.Now + 15
	// 合作时只结算最强爆风的伤害，覆盖命中格的队友爆风也能触发霜花。
	freeze := p.has("frost")
	if !freeze && e.HP > 0 && !g.Solo && g.Mode != "pvp" {
		freeze = slices.ContainsFunc(g.Fires, func(other fire) bool {
			return other.Owner != -1 && other.Owner != f.Owner && slices.Contains(other.Cells, cell) && g.player(other.Owner).has("frost")
		})
	}
	if e.HP > 0 && freeze {
		// 没走完的路段也要停住。后面的怪已往这里走时，停在原定落点给它让路。
		dest := cell
		if cell != e.To && slices.ContainsFunc(g.Enemies, func(other *enemy) bool {
			return other.HP > 0 && other.To == cell
		}) {
			dest = e.To
		}
		e.stand(dest)
		e.Frozen = g.Now + 60
		if e.Kind == "boss" {
			e.Frozen = g.Now + 15
		}
	}
	if e.HP > 0 {
		g.emit("hit", cell, "−"+strconv.Itoa(f.Damage))
		return
	}
	score := 100
	if e.Kind == "boss" {
		score = 800
	}
	if p != nil {
		p.Kills++
		if p.HP > 0 && p.HP < p.MaxHP && p.has("feast") && p.Kills%5 == 0 {
			p.HP++
			g.emit("revive", p.at(g.Now), "生命 +1")
		}
		p.Stars += 1 + bonus(p.has("greed"))
	}
	g.defeat(cell, p, score)
	if g.random() < .25 && !slices.ContainsFunc(g.Drops, func(d drop) bool { return d.Cell == cell }) {
		g.Drops = append(g.Drops, drop{cell, pick(g, []string{"heart", "star", "shield"})})
	}
}

var loot = map[string]string{"heart": "爱心", "flame": "火力", "bomb": "弹仓", "boots": "疾风", "star": "星屑", "shield": "护盾"}

// 竞技中只有同一帧能捡起同一件物品的玩家才抽签。已经骑车的人只能主动换乘。
func (g *game) pickupWinner(first *player, cell int, vehicle bool) *player {
	if g.Mode != "pvp" {
		return first
	}
	var tied []*player
	for _, p := range g.Players {
		if p.HP > 0 && p.at(g.Now) == cell && (!vehicle || p.Vehicle == "") {
			tied = append(tied, p)
		}
	}
	if len(tied) < 2 {
		return first
	}
	return pick(g, tied)
}

// 合作时先找能用上道具的队员，脚下优先于磁铁。都满了仍由最近的人得分。
func (g *game) pickDrop(d drop) (*player, bool) {
	upgrade := func(value *int, limit int) bool {
		if *value >= limit {
			return false
		}
		*value++
		return true
	}
	var closest *player
	for radius := range 3 {
		for _, p := range g.Players {
			if p.HP == 0 || distance(p.at(g.Now), d.Cell) != radius || radius > 0 && !p.has("magnet") {
				continue
			}
			p = g.pickupWinner(p, d.Cell, false)
			if closest == nil {
				closest = p
			}
			var gained bool
			switch d.Kind {
			case "heart":
				gained = upgrade(&p.HP, p.MaxHP)
			case "star":
				p.Stars += 1 + bonus(p.has("greed"))
				gained = true
			case "flame":
				gained = upgrade(&p.Fire, 7)
			case "boots":
				gained = upgrade(&p.Speed, 3)
			case "bomb":
				gained = upgrade(&p.Capacity, 5)
			case "shield":
				if g.Phase == "draft" && p.nextShield() == 3 {
					break
				}
				gained = upgrade(&p.Shield, 3-2*bonus(g.Mode == "pvp"))
			}
			if gained || g.Solo || g.Mode == "pvp" {
				return p, gained
			}
		}
	}
	// 满值时仍可踩上去得分，磁铁则把爱心和护盾留给还需要的队员。
	if closest != nil && closest.at(g.Now) != d.Cell {
		for _, p := range g.Players {
			if p.HP > 0 && (d.Kind == "heart" && p.HP < p.MaxHP || d.Kind == "shield" && p.Shield < 3) {
				return nil, false
			}
		}
	}
	return closest, false
}

func (g *game) collect() {
	for _, p := range g.Players {
		if p.HP > 0 && p.Vehicle == "" {
			g.ride(p, p.at(g.Now))
		}
	}
	g.collectDrops()
}

func (g *game) collectDrops() {
	// 过关后不会再等到余火熄灭，只补发触手可及的有效道具，不另计拾取分。
	cleared := g.Phase == "draft"
	for i := len(g.Drops) - 1; i >= 0; i-- {
		d := g.Drops[i]
		if !cleared && g.burning(d.Cell) {
			continue
		}
		p, gained := g.pickDrop(d)
		if p == nil || cleared && !gained {
			continue
		}
		g.Drops = slices.Delete(g.Drops, i, i+1)
		if cleared {
			continue
		}
		p.Score += 25
		label := loot[d.Kind]
		if !gained {
			label += "已满 +25"
		}
		g.emitAction(p, "pickup", d.Cell, label)
	}
}

func (g *game) resolveDamage() {
	unlit := func(l lamp) bool { return !l.Lit }
	for i, l := range g.Lamps {
		if l.Lit || !slices.ContainsFunc(g.Fires, func(f fire) bool { return f.Owner != -1 && slices.Contains(f.Cells, l.Cell) }) {
			continue
		}
		g.Lamps[i].Lit = true
		label := "灯芯点燃"
		if !slices.ContainsFunc(g.Lamps, unlit) {
			label = "护盾消散"
		}
		g.emit("revive", l.Cell, label)
	}
	for _, e := range g.Enemies {
		if e.Inv > g.Now || e.Kind == "boss" && slices.ContainsFunc(g.Lamps, unlit) {
			continue
		}
		c := e.at(g.Now)
		var hit fire
		for _, f := range g.Fires {
			if f.Owner != -1 && slices.Contains(f.Cells, c) && f.Damage > hit.Damage {
				hit = f
			}
		}
		if hit.Damage > 0 {
			g.hurtEnemy(e, hit, c)
		}
	}
	g.Enemies = slices.DeleteFunc(g.Enemies, func(e *enemy) bool { return e.HP <= 0 })
	g.collect()
	for _, p := range g.Players {
		if p.HP == 0 {
			continue
		}
		c := p.at(g.Now)
		if g.Now < p.Inv {
			continue
		}
		idx := slices.IndexFunc(g.Fires, func(f fire) bool {
			return slices.Contains(f.Cells, c) && (f.Owner == -1 || f.Owner == p.ID || g.Mode == "pvp")
		})
		// 两边同一帧走过半格时会迎面换位。冲刺和传送已重置步行路段。
		contact := -1
		if idx < 0 {
			prev := p.at(g.Now - 1)
			contact = slices.IndexFunc(g.Enemies, func(e *enemy) bool {
				if g.Now < e.Frozen {
					return false
				}
				dest := e.at(g.Now)
				return dest == c || dest == prev && e.at(g.Now-1) == c
			})
			if contact < 0 {
				continue
			}
		}
		if idx >= 0 && g.Fires[idx].Owner == p.ID && p.has("charm") && p.CharmAt <= g.Now {
			p.CharmAt = g.Now + 12*ticks
			p.Inv = g.Now + 18
			g.emitAction(p, "pickup", c, "猫爪护身")
			continue
		}
		p.Inv = g.Now + 65
		if p.Shield > 0 {
			p.Shield--
			g.emit("guard", c, "抵挡").Player = p.ID
			continue
		}
		p.HP--
		if p.HP == 0 && p.has("revive") {
			i := slices.Index(p.Cards, "revive")
			p.Cards = slices.Delete(p.Cards, i, i+1)
			p.HP = 3
			g.emit("revive", c, "九命重生")
		} else if p.HP == 0 {
			p.stand(c)
			if contact >= 0 {
				p.DownCause = g.Enemies[contact].Kind
			} else {
				p.DownCause = cmp.Or(g.Fires[idx].Kind, "bomb")
			}
			if !g.Solo && g.Mode != "pvp" {
				p.resetInput()
				if p.RegroupAt == 0 {
					p.RegroupAt = g.Now + 8*ticks
				}
			}
			var killer *player
			if idx >= 0 && g.Fires[idx].Owner != p.ID {
				killer = g.player(g.Fires[idx].Owner)
				if killer != nil {
					p.Killer = killer.ID
					killer.Kills++
				}
			}
			g.defeat(c, killer, 500)
		} else {
			g.emit("hurt", c, "−1").Player = p.ID
		}
	}
}
