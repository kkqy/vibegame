package bman

import (
	"cmp"
	"slices"
)

func (g *game) warn(cells []int, delay int) {
	if len(cells) == 0 {
		return
	}
	g.Warnings = append(g.Warnings, warning{cells, g.Now + delay, "fire", -1})
	g.forecastDirty = true
	g.emit("warn", cells[0], "")
}
func (g *game) cast(e *enemy, target int) {
	pattern, delay := -1, 52
	if e.Kind == "boss" {
		pattern, delay = g.Chapter, 43
		if pattern == 3 {
			pattern = e.Sequence % 3
		}
	}
	cells := []int{target}
	switch pattern {
	case 0:
		for _, d := range offsets {
			if !blocksBlast(g.Grid[target+d]) {
				cells = append(cells, target+d)
			}
		}
	case 1:
		for c, v := range g.Grid {
			if blocksBlast(v) || c == target {
				continue
			}
			if e.Sequence%2 == 1 && target%width == c%width || e.Sequence%2 == 0 && target/width == c/width {
				cells = append(cells, c)
			}
		}
	case 2:
		for range 8 {
			c := int(g.random() * width * height)
			if !blocksBlast(g.Grid[c]) && !slices.Contains(cells, c) {
				cells = append(cells, c)
			}
		}
		if g.furnaceMeteors() && len(cells) > 1 {
			g.aimFurnace(cells)
		}
	}
	g.warn(cells, delay)
	e.Sequence++
	e.Attack = g.Now + 195
	if e.Kind == "boss" {
		e.Attack = g.Now + 130
		if e.HP*2 <= e.MaxHP {
			e.Attack = g.Now + 88
		}
	}
}

func (g *game) furnaceMeteors() bool {
	return g.Mode == "story" && g.Floor == 9 || g.Mode == "endless" && g.Floor%len(islands) == 21
}

// 重甲炉心保留玩家脚下的落点，只借用一颗随机陨石点燃附近的机关。
func (g *game) aimFurnace(cells []int) {
	best := -1
	for c, tile := range g.Grid {
		if (tile != "!" && tile != "v") || distance(c, cells[0]) > 4 {
			continue
		}
		if slices.Contains(cells, c) {
			return
		}
		if best < 0 || distance(c, cells[0]) < distance(best, cells[0]) {
			best = c
		}
	}
	if best >= 0 {
		cells[len(cells)-1] = best
	}
}

func (g *game) chase(from, dest int, choices []int) int {
	seen := [width * height]bool{}
	seen[dest] = true
	queue := []int{dest}
	for i := 0; i < len(queue); i++ {
		c := queue[i]
		if slices.Contains(choices, c) {
			return c
		}
		for _, d := range offsets {
			next := c + d
			if next != from && !seen[next] && g.canEnter(next) {
				seen[next] = true
				queue = append(queue, next)
			}
		}
	}
	return pick(g, choices)
}

func nearest(start int, targets []int) int {
	best := targets[0]
	for _, c := range targets[1:] {
		if distance(start, c) <= distance(start, best) {
			best = c
		}
	}
	return best
}

var pace = map[string]int{"slime": 21, "bat": 13, "beetle": 22, "wisp": 19, "ghost": 15, "boss": 18}

func (g *game) monsters() {
	if g.Tutorial == "dodge" || g.Tutorial == "lights" {
		// 练习岛的怪物原地等待，碰撞和护盾仍按正式战斗结算。
		return
	}
	var targets []int
	for _, p := range g.Players {
		if p.HP > 0 {
			targets = append(targets, p.at(g.Now))
		}
	}
	if len(targets) == 0 {
		return
	}
	rush := bonus(g.Modifier == "rush")
	for _, e := range g.Enemies {
		if e.Frozen > g.Now || e.Until > g.Now || e.Move > g.Now {
			continue
		}
		e.Cell = e.To
		target := nearest(e.Cell, targets)
		if e.Kind == "boss" && len(targets) > 1 {
			// 首领从中央出发时四角等距，同格队员只算一个落点。
			var tied []int
			for _, c := range targets {
				if distance(e.Cell, c) == distance(e.Cell, target) && !slices.Contains(tied, c) {
					tied = append(tied, c)
				}
			}
			if len(tied) > 1 {
				target = pick(g, tied)
			}
		}
		if (e.Kind == "boss" || e.Kind == "wisp") && e.Attack <= g.Now {
			g.cast(e, target)
			e.Move = g.Now + 15
			continue
		}
		var choices []int
		for _, d := range offsets {
			c := e.Cell + d
			if g.canEnter(c) && !slices.ContainsFunc(g.Enemies, func(v *enemy) bool { return v.To == c }) {
				choices = append(choices, c)
			}
		}
		if len(choices) == 0 {
			e.Move = g.Now + 8
			continue
		}
		pursuit := .5
		switch e.Kind {
		case "ghost":
			pursuit = .96
		case "boss":
			pursuit = .8
		case "slime":
			pursuit = .26
		}
		dest := e.Cell + offsets[e.Face]
		if !slices.Contains(choices, dest) || g.random() >= .65 {
			dest = pick(g, choices)
		}
		if g.random() < pursuit {
			dest = g.chase(e.Cell, target, choices)
		}
		e.walk(g.Now, dest, max(8-rush, pace[e.Kind]-g.Floor/4-3*rush))
	}
}

func edge(c int) int { x, y := c%width, c/width; return min(x, y, width-1-x, height-1-y) }
func (g *game) hazards() {
	if g.Mode == "pvp" && g.Now >= g.NextRing && g.Ring < 5 {
		g.Ring++
		var cells []int
		for i := range g.Grid {
			if edge(i) == g.Ring && !blocksBlast(g.Grid[i]) {
				cells = append(cells, i)
			}
		}
		g.Warnings = append(g.Warnings, warning{cells, g.Now + 90, "seal", -1})
		g.forecastDirty = true
		g.emit("warn", cells[0], "边缘即将封锁")
		g.NextRing = g.Now + 210
	}
	if g.Mode == "endless" && g.Now >= g.NextSky && (g.Modifier == "rain" || g.Floor >= 10) {
		cross := g.Floor >= 10 && g.Modifier == "rain"
		var cells []int
		for _, p := range g.Players {
			if p.HP == 0 {
				continue
			}
			c := p.at(g.Now)
			if !cross || !slices.Contains(cells, c) {
				cells = append(cells, c)
			}
			if cross {
				// 队员的中心即使落在另一个十字里，也要展开自己的四个方向。
				for _, d := range offsets {
					if next := c + d; walkable(g.Grid[next]) && !slices.Contains(cells, next) {
						cells = append(cells, next)
					}
				}
			}
		}
		g.warn(cells, 40+8*bonus(cross))
		g.NextSky = g.Now + max(80, 240-5*g.Floor)
	}
}

// 决胜时先比剩余生命，再比本回合得分。
func roundOrder(a, b *player) int {
	return cmp.Or(b.HP-a.HP, (b.Score-b.BaseScore)-(a.Score-a.BaseScore))
}

func (g *game) finishStep() {
	if g.Tutorial != "" {
		p := g.Players[0]
		switch {
		case g.Tutorial == "dodge" && (p.HP == 0 || g.Grid[p.Cell] == "s"):
			g.Phase = "over"
		case g.Tutorial == "lights" && (p.HP == 0 || g.Lamps[0].Lit && g.Lamps[1].Lit && len(g.Fires) == 0):
			g.Phase = "over"
		case p.HP < p.MaxHP:
			g.Tutorial, g.Phase = "hit", "over"
		case g.Tutorial == "driving" && p.Vehicle == "skiff" && g.Grid[p.Cell] == "s":
			g.Phase = "over"
		case g.Tutorial == "ride" && len(g.Fires) == 0 && !slices.Contains(g.Grid[:], "+"):
			g.Tutorial, g.Phase = "done", "over"
		}
		return
	}
	var alive []*player
	active := 0
	for _, p := range g.Players {
		if p.HP > 0 {
			alive = append(alive, p)
		}
		if !p.Gone {
			active++
		}
	}
	if g.Mode == "pvp" {
		var winner *player
		if len(alive) == 1 {
			winner = alive[0]
		}
		if len(alive) > 1 {
			if g.Ring < 5 || g.Now < g.NextRing {
				return
			}
			slices.SortFunc(alive, roundOrder)
			if roundOrder(alive[0], alive[1]) != 0 {
				winner = alive[0]
			}
		}
		if winner != nil {
			g.Winner = winner.ID
			g.Draws = 0
			winner.Wins++
		} else {
			g.Winner = -1
			g.Draws++
		}
		g.Phase = "round"
		if winner != nil && winner.Wins == 2 || g.Draws >= 3 || active <= 1 {
			g.Phase = "over"
		}
		g.Until = g.Now + ticks*3
		return
	}
	if len(alive) == 0 {
		g.Phase = "over"
		return
	}
	if len(g.Enemies) > 0 {
		return
	}
	g.Cleared, g.Phase, g.Until = g.Floor, "draft", g.Now+ticks*25
	if g.Mode == "story" && g.Floor == 12 {
		g.Phase = "over"
	} else {
		// 先补足归队后坚持到过关的生命，再结算掉落，最后按实际属性挑选遗物。
		for _, p := range alive {
			if p.RegroupAt == -1 && p.HP == 1 {
				p.HP = 2
			}
		}
		g.collectDrops()
		// 多人闯关先算上捡到的护盾和铃铛的开场护盾，再给仍只有一颗心的队员补给。
		if g.Mode == "story" && active > 1 {
			for _, p := range alive {
				if p.HP == 1 && p.nextShield() == 0 {
					p.HP = 2
				}
			}
		}
	}
	g.emit("clear", alive[0].To, "")
	for _, p := range g.Players {
		if p.Gone {
			continue
		}
		p.Stars += 1 + bonus(p.has("greed"))
		p.Score += 200 + max(0, 600-(g.Now-g.Started)/5)
		g.roll(p)
	}
}

func (g *game) step() {
	if g.Phase == "over" {
		return
	}
	g.Now++
	g.Events = slices.DeleteFunc(g.Events, func(e event) bool { return g.Now-e.Tick >= 32 })
	switch g.Phase {
	case "draft":
		if !g.Solo && g.Now >= g.Until {
			for _, p := range g.Players {
				g.choose(p, p.AutoPick)
			}
		}
		return
	case "round":
		if g.Now >= g.Until {
			g.Round++
			g.startFloor()
		}
		return
	case "count":
		if g.Now < g.Until {
			return
		}
		g.Phase = "play"
	}
	g.Elapsed++
	g.movePlayers()
	g.monsters()
	g.hazards()
	g.explode()
	if g.forecastDirty {
		g.forecast()
		g.forecastDirty = false
	}
	g.resolveDamage()
	g.finishStep()
}
