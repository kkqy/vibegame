package bman

import (
	"cmp"
	"math"
	"slices"
)

// 陪练使用和玩家一样的指令，先找能躲开爆风的路线再决定是否放弹。
func (g *game) decide(bot *player, risk map[int]int, expert bool) {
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
	// 开局先走向出生点前的首车，避免等长的追击路线因搜索方向不同而错过载具。
	if bot.Vehicle == "" && g.Now-g.Started < ticks {
		for _, v := range g.Vehicles {
			if distance(start, v.Cell) <= 3 {
				target = v.Cell
				break
			}
		}
	}
	type path struct{ cell, first, steps, duration int }
	paths := []path{{cell: start, first: -1}}
	var visited [width * height]bool
	visited[start] = true
	danger, threatened := risk[start]
	quiet := len(g.Bombs) == 0 && len(risk) == 0
	for i := 0; i < len(paths); i++ {
		s := paths[i]
		if s.steps >= 12 {
			continue
		}
		// 追人时等长路线优先直行，最后才掉头，避免跟着对手来回折返。
		dirs := [4]int{0, 1, 2, 3}
		if quiet && s.steps == 0 && bot.Cell != start {
			dirs = [4]int{bot.Face, (bot.Face + 1) % 4, (bot.Face + 3) % 4, (bot.Face + 2) % 4}
		}
		for _, dir := range dirs {
			c := s.cell + offsets[dir]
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
	escape := func(zone []int, before int) int {
		for _, s := range paths {
			// 反击要拐出火线，高草和木箱可能被前一枚弹炸掉。
			if threatened && (s.cell%width == start%width || s.cell/width == start/width) {
				continue
			}
			if s.duration >= before || slices.Contains(zone, s.cell) ||
				slices.ContainsFunc(g.Bombs, func(b bomb) bool { return slices.Contains(b.Cells, s.cell) }) {
				continue
			}
			return s.first
		}
		return -1
	}
	final := g.Ring == 5 && len(g.Warnings) == 0
	if threatened {
		// 高手有超过 0.6 秒撤离时，才考虑借脚下的预警补弹。遇到更早的爆风或尚未预告的弹，先避险。
		if expert && danger-g.Now > 18 && len(g.Warnings) == 0 && g.canEnter(start) && g.capacity(bot) &&
			!slices.ContainsFunc(g.Bombs, func(b bomb) bool { return len(b.Cells) == 0 || cmp.Or(b.Trigger, b.Time) < danger }) {
			zone := g.blastCells(bomb{Owner: bot.ID, Power: bot.Fire, Cell: start})
			if slices.Contains(zone, target) {
				if dir := escape(zone, danger-g.Now); dir >= 0 && g.random() < .64 {
					g.input(bot, dir, "bomb")
					return
				}
			}
		}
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
		// 高手在引爆前 0.2 秒试算冲刺。前一格能走也可能即将起火，以落点为准。
		if expert && !final && dir == -1 && bot.Dash <= g.Now && danger-g.Now == 6 && bot.Inv <= danger {
			for d := range offsets {
				landing := g.dashTarget(bot, start, d)
				if _, hot := risk[landing]; hot || landing == start {
					continue
				}
				if g.random() < .75 {
					dir, action = d, "dash"
				}
				break
			}
		}
		// 末圈退无可退时，尝试在引爆前的最后三帧用闪避抵挡爆风。
		if final && dir == -1 && bot.Dash <= g.Now && danger > g.Now && danger-g.Now <= 3 && g.random() < .43 {
			action = "dash"
		}
		g.input(bot, dir, action)
		return
	}
	// 没有爆风威胁且对手还远时，高手会用钻头车开路。近身时留着冲刺避险。
	if expert && quiet && bot.Vehicle == "drill" && bot.Dash <= g.Now && distance(start, target) >= 6 {
		for dir, offset := range offsets {
			box := start + offset
			if g.Grid[box] == "+" && distance(box, target) < distance(start, target) {
				g.input(bot, dir, "dash")
				return
			}
		}
	}
	zone := g.blastCells(bomb{Owner: bot.ID, Power: bot.Fire, Cell: start})
	attack := slices.ContainsFunc(rivals, func(c int) bool { return slices.Contains(zone, c) }) && g.random() < .64
	// 同速追逐时，封住对手前方一两步的拐角，打破四格追逐和绕石柱的八格循环。
	if quiet && !attack && bot.Cell != start && distance(start, target) <= 4 &&
		start%width != target%width && start/width != target/width && g.random() < .18 {
		attack = slices.ContainsFunc(zone, func(c int) bool {
			if !walkable(g.Grid[c]) {
				return false
			}
			steps := distance(c, target)
			straight := c%width == target%width || c/width == target/width
			return steps == 1 || steps == 2 && straight && walkable(g.Grid[(c+target)/2])
		})
	}
	dig := !visited[target] && slices.ContainsFunc(zone, func(c int) bool { return g.Grid[c] == "+" })
	if g.canEnter(start) && g.capacity(bot) && (attack || dig) {
		// 封到最后三格时，未领先的陪练可以靠护盾或闪避争胜。摩托的无敌时间短于爆风。
		if final && attack && len(g.Bombs) == 0 && g.Now+bombFuse < g.NextRing {
			canBlock := bot.Shield > 0 || bot.Vehicle != "bike" && bot.Dash <= g.Now+bombFuse-3
			if canBlock && slices.ContainsFunc(g.Players, func(p *player) bool { return p != bot && roundOrder(p, bot) <= 0 }) {
				g.input(bot, -1, "bomb")
				return
			}
		}
		if dir := escape(zone, 51); dir >= 0 && g.random() < .87 {
			g.input(bot, dir, "bomb")
			return
		}
	}
	// 水上不能放弹。两艇相邻时先从身边上岸，避免一直互换水格。
	bank := target
	if quiet && g.Grid[start] == "~" && distance(start, target) == 1 {
		bank = start
	}
	best, dir := math.Inf(-1), -1
	for _, s := range paths {
		c := s.cell
		// 已找到通往对手的最短路时，不再因绕行扣分，避免隔墙来回折返。
		priority := g.random() * .55
		if c != target {
			priority -= float64(distance(target, c)) + float64(s.steps)*.28
		}
		if g.Grid[target] == "~" && walkable(g.Grid[c]) && distance(c, bank) == 1 {
			priority += 3
		}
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
func (g *game) practice(level int) {
	if g.Phase != "play" {
		return
	}
	// 普通陪练提前一帧接续方向，入门陪练每走一格多停两帧。
	ready := g.Now + 1
	if level == -1 {
		ready -= 2
	}
	var acting []*player
	for _, p := range g.Players {
		if p.Bot && p.HP > 0 && p.Until <= ready {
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
		g.decide(bot, risk, level == 1)
		if level == -1 {
			g.input(bot, -1, "") // 松开方向，只保留刚刚点按的一步。
		}
	}
}
