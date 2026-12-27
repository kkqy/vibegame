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
	var targets []int
	for _, p := range g.Players {
		if p.HP > 0 {
			targets = append(targets, p.at(g.Now))
		}
	}
	if len(targets) == 0 {
		return
	}
	for _, e := range g.Enemies {
		if e.Frozen > g.Now || e.Until > g.Now || e.Move > g.Now {
			continue
		}
		e.Cell = e.To
		target := nearest(e.Cell, targets)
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
		e.walk(g.Now, dest, max(8, pace[e.Kind]-g.Floor/4-3*bonus(g.Modifier == "rush")))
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
		var cells []int
		for _, p := range g.Players {
			if p.HP > 0 {
				cells = append(cells, p.at(g.Now))
			}
		}
		g.warn(cells, 40)
		g.NextSky = g.Now + max(80, 240-5*g.Floor)
	}
}
func (g *game) finishStep() {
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
			compare := func(a, b *player) int { return cmp.Or(b.HP-a.HP, (b.Score-b.BaseScore)-(a.Score-a.BaseScore)) }
			slices.SortFunc(alive, compare)
			if compare(alive[0], alive[1]) != 0 {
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
				g.choose(p, 0)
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
