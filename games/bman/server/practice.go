package bman

import (
	"cmp"
	"math"
	"slices"
)

// 陪练使用和玩家一样的指令，先找能躲开爆风的路线再决定是否放弹。
func (g *game) decide(bot *player, risk map[int]int) {
	start := bot.To
	var rivals []int
	for _, p := range g.Players {
		if p != bot && p.HP > 0 {
			rivals = append(rivals, p.at(g.Now))
		}
	}
	if len(rivals) == 0 {
		return
	}
	target := nearest(start, rivals)
	type path struct{ cell, first, steps, duration int }
	paths := []path{{cell: start, first: -1}}
	var visited [width * height]bool
	visited[start] = true
	danger, threatened := risk[start]
	for i := 0; i < len(paths); i++ {
		s := paths[i]
		if s.steps >= 12 {
			continue
		}
		for dir, d := range offsets {
			c := s.cell + d
			if visited[c] || !g.canDrive(bot, c) {
				continue
			}
			duration := s.duration + g.driveTime(bot, c)
			if when, ok := risk[c]; ok && (!threatened || when < g.Now+duration) {
				continue
			}
			first := s.first
			if first < 0 {
				first = dir
			}
			paths = append(paths, path{c, first, s.steps + 1, duration})
			visited[c] = true
		}
	}
	if threatened {
		dir, action := -1, ""
		for _, s := range paths {
			if _, ok := risk[s.cell]; !ok {
				dir = s.first
				if danger-g.Now < 12 && g.random() < .17 {
					action = "dash"
				}
				break
			}
		}
		g.input(bot, dir, action)
		return
	}
	zone := g.blastCells(bomb{Owner: bot.ID, Power: bot.Fire, Cell: start})
	attack := slices.ContainsFunc(rivals, func(c int) bool { return slices.Contains(zone, c) }) && g.random() < .64
	dig := !visited[target] && slices.ContainsFunc(zone, func(c int) bool { return g.Grid[c] == "+" })
	if walkable(g.Grid[start]) && g.capacity(bot) && (attack || dig) {
		for _, s := range paths {
			if !slices.Contains(zone, s.cell) && s.duration < 51 {
				if g.random() < .87 {
					g.input(bot, s.first, "bomb")
					return
				}
				break
			}
		}
	}
	best, dir := math.Inf(-1), -1
	for _, s := range paths {
		c := s.cell
		priority := -float64(distance(target, c)) - float64(s.steps)*.28 + g.random()*.55
		if slices.ContainsFunc(g.Drops, func(d drop) bool { return d.Cell == c }) ||
			bot.Vehicle == "" && s.steps <= 5 && slices.ContainsFunc(g.Vehicles, func(v drop) bool { return v.Cell == c }) {
			priority += 7
		}
		if !visited[target] && slices.ContainsFunc(offsets, func(d int) bool { return g.Grid[c+d] == "+" }) {
			priority += 2.3
		}
		if edge(c) <= g.Ring+1 && g.NextRing-g.Now < 135 {
			priority -= 6
		}
		if s.first == -1 {
			priority -= 1.5
		}
		if priority > best {
			best, dir = priority, s.first
		}
	}
	g.input(bot, dir, "")
}
func (g *game) practice() {
	if g.Phase != "play" {
		return
	}
	var acting []*player
	for _, p := range g.Players {
		if p.Bot && p.HP > 0 && p.Until <= g.Now+1 {
			acting = append(acting, p)
		}
	}
	if len(acting) == 0 {
		return
	}
	risk := map[int]int{}
	mark := func(cells []int, at int) {
		for _, c := range cells {
			if when, ok := risk[c]; !ok || when > at {
				risk[c] = at
			}
		}
	}
	for _, f := range g.Fires {
		mark(f.Cells, g.Now)
	}
	for _, w := range g.Warnings {
		mark(w.Cells, w.Time)
	}
	for _, b := range g.Bombs {
		if at := cmp.Or(b.Trigger, b.Time); at-g.Now <= 29 {
			mark(b.Cells, at)
		}
	}
	for _, bot := range acting {
		g.decide(bot, risk)
	}
}
