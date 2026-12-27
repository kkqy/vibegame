package bman

import (
	"slices"
	"strconv"
)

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

// 返回是否已接收方向输入。即使动作受冷却等限制，方向仍然生效。
func (g *game) input(p *player, dir int, action string) bool {
	if p.Gone || p.HP == 0 || g.Phase != "play" && g.Phase != "count" {
		return false
	}
	if dir != p.Dir && dir != -1 {
		p.Queued = dir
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
		fuse := 66
		if g.Modifier == "dusk" {
			fuse = 47
		}
		g.Bombs = append(g.Bombs, bomb{Cell: cell, Owner: p.ID, Time: g.Now + fuse, Power: p.Fire + 2*bonus(charged), Charged: charged, Boosted: boosted})
		g.forecastDirty = true
		label := ""
		if g.Grid[cell] == "s" {
			label = "星纹扩散"
		}
		g.emit("plant", cell, label)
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
				g.emit("dash", p.To, "")
				p.stand(exit)
				p.DashFX = g.Now + 7
				g.emit("dash", exit, "")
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
			if p != nil {
				p.Score += 10
			}
			g.emit("box", c, "")
		case "v":
			g.emit("box", c, "喷口点燃")
		case "g":
			g.Grid[c] = "."
			g.emit("box", c, "")
			continue
		default:
			continue
		}
		g.Grid[c] = "."
		if tile == "!" || tile == "v" {
			owner := -1
			if p != nil {
				owner = p.ID
			}
			zone := g.blastCells(bomb{Cell: c, Power: 2 + bonus(tile == "!")})
			g.Warnings = append(g.Warnings, warning{zone, g.Now + 23, "barrel", owner})
			g.emit("warn", c, "")
			continue
		}
		chance := .38
		kinds := []string{"heart", "star", "star", "flame", "boots", "bomb", "star", "shield", "star"}
		if g.Mode == "pvp" {
			chance = .55
			kinds = []string{"bomb", "flame", "boots", "flame", "bomb", "shield"}
		} else if p.has("greed") || g.Modifier == "rich" {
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
					p.HP = 0
					p.stand(c)
					g.emit("defeat", c, "")
				} else if slices.Contains(w.Cells, p.Cell) || slices.Contains(w.Cells, p.To) {
					p.stand(c)
				}
			}
		} else {
			g.Fires = append(g.Fires, fire{w.Cells, w.Owner, g.Now, g.Now + 11, 1 + bonus(w.Kind == "barrel")})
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
		kind := "blast"
		if b.Time > g.Now {
			kind = "chain"
			if p.has("pulse") {
				p.Score += 50
				damage *= 2
			}
		}
		g.Fires = append(g.Fires, fire{cells, b.Owner, g.Now, g.Now + 13, damage})
		if p.has("echo") {
			g.Warnings = append(g.Warnings, warning{cells, g.Now + 27, "echo", p.ID})
		}
		g.emit(kind, b.Cell, "")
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
		g.Bombs[i].Trigger, g.Bombs[i].Cells = 0, nil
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
			if f.Start < b.Time {
				b.Trigger = f.Start
			}
		}
	}
}

func (g *game) hurtEnemy(e *enemy, f fire, cell int) {
	p := g.player(f.Owner)
	e.HP -= f.Damage
	e.Inv = g.Now + 15
	if p.has("frost") {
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
		if p.HP > 0 && p.has("feast") && p.Kills%5 == 0 {
			p.HP = min(p.MaxHP, p.HP+1)
			g.emit("revive", p.at(g.Now), "生命 +1")
		}
		p.Score += score
		p.Stars += 1 + bonus(p.has("greed"))
	}
	g.emit("defeat", cell, "+"+strconv.Itoa(score))
	if g.random() < .25 && !slices.ContainsFunc(g.Drops, func(d drop) bool { return d.Cell == cell }) {
		g.Drops = append(g.Drops, drop{cell, pick(g, []string{"heart", "star", "shield"})})
	}
}

var loot = map[string]string{"heart": "爱心", "flame": "火力", "bomb": "弹仓", "boots": "疾风", "star": "星屑", "shield": "护盾"}

func (g *game) collect(p *player, cell int) {
	if p.Vehicle == "" {
		g.ride(p, cell)
	}
	radius := 2 * bonus(p.has("magnet"))
	for i := len(g.Drops) - 1; i >= 0; i-- {
		d := g.Drops[i]
		if distance(cell, d.Cell) > radius || g.burning(d.Cell) {
			continue
		}
		g.Drops = slices.Delete(g.Drops, i, i+1)
		switch d.Kind {
		case "heart":
			p.HP = min(p.MaxHP, p.HP+1)
		case "star":
			p.Stars += 1 + bonus(p.has("greed"))
		case "flame":
			p.Fire = min(7, p.Fire+1)
		case "boots":
			p.Speed = min(3, p.Speed+1)
		case "bomb":
			p.Capacity = min(5, p.Capacity+1)
		case "shield":
			p.Shield = min(3-2*bonus(g.Mode == "pvp"), p.Shield+1)
		}
		p.Score += 25
		g.emit("pickup", d.Cell, loot[d.Kind])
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
	for _, p := range g.Players {
		if p.HP == 0 {
			continue
		}
		c := p.at(g.Now)
		g.collect(p, c)
		if g.Now < p.Inv {
			continue
		}
		idx := slices.IndexFunc(g.Fires, func(f fire) bool {
			return slices.Contains(f.Cells, c) && (f.Owner == -1 || f.Owner == p.ID || g.Mode == "pvp")
		})
		if idx < 0 && !slices.ContainsFunc(g.Enemies, func(e *enemy) bool { return e.at(g.Now) == c && g.Now >= e.Frozen }) {
			continue
		}
		if idx >= 0 && g.Fires[idx].Owner == p.ID && p.has("charm") && p.CharmAt <= g.Now {
			p.CharmAt = g.Now + 12*ticks
			p.Inv = g.Now + 18
			g.emit("pickup", c, "猫爪护身")
			continue
		}
		if p.Shield > 0 {
			p.Shield--
		} else {
			p.HP--
		}
		p.Inv = g.Now + 65
		if p.HP == 0 && p.has("revive") {
			i := slices.Index(p.Cards, "revive")
			p.Cards = slices.Delete(p.Cards, i, i+1)
			p.HP = 3
			g.emit("revive", c, "九命重生")
		} else if p.HP == 0 {
			p.stand(c)
			if idx >= 0 {
				if killer := g.player(g.Fires[idx].Owner); killer != nil && killer != p {
					killer.Kills++
					killer.Score += 500
				}
			}
			g.emit("defeat", c, "")
		} else {
			g.emit("hurt", c, "−1")
		}
	}
}
