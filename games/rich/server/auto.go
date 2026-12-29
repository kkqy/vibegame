package rich

import (
	"math"
	"slices"
)

// 联机采用标准难度。托管时只读取当前角色的手牌和棋盘公开信息。
func (g *game) score(path []int, placingStop bool) int {
	p := g.current()
	end := path[len(path)-1]
	value := 0
	lap := !g.Reverse && slices.Contains(path, 0)
	if lap {
		value += 780
	}
	if g.Traps[end] == "mine" {
		value -= 400
	}
	// 地雷只在入口触发，房租按跃迁后的落点计算。
	if g.board[end].Kind == "portal" {
		end = 1
	}
	t, l := g.board[end], g.Lots[end]
	// 末轮落地才拿到的卡用不上。保留安全落点的分数，但低于岔路的 150 金币。
	if !placingStop && g.Round == g.Limit && (t.Kind == "gift" || t.Kind == "visit") {
		// 遥控骰先腾一格，过起点再抽卡。装不下的奖励能折现，仍按原价评估。
		free := 6 - len(p.Hand)
		if g.Phase == "roll" {
			free++
		}
		if lap {
			free--
			if p.Hero == 4 {
				free--
			}
			if g.Map == 3 {
				free--
			}
		}
		cardsOnly := free > 0
		if t.Kind == "visit" {
			for _, v := range catalog.Encounters[g.Map].Gifts {
				if v.Coins > 0 || v.Shares > 0 || len(v.Cards) > free {
					cardsOnly = false
				}
			}
		}
		if cardsOnly {
			return value + 100
		}
	}
	switch t.Kind {
	case "gold":
		reward := 500
		if p.Cash < 1200 {
			reward = 1100
		}
		if g.Map == 4 {
			reward *= 2
		}
		value += reward
	case "visit":
		value += 400
	case "gift":
		value += 210
	case "tax":
		value -= 250
	case "fork":
		value += 150
	case "land":
		if l.Owner != g.Turn && l.Owner != -1 {
			if p.Shields > 0 {
				return value - 120
			}
			return value - g.rent(end)
		}
		reserve := 250
		if g.Round == g.Limit {
			reserve = 0
		}
		if cost := g.cost(end); cost <= p.Cash-reserve && l.Level < 4 {
			// 末轮选路只在安全落点的基础上计入净增值，买地和加盖的折扣仍有收益。
			if g.Round == g.Limit && !placingStop {
				gain := t.Price
				if l.Level > 0 {
					gain = t.value(l.Level+1) - t.value(l.Level)
				}
				return value + 100 + gain - cost
			}
			value += t.Price * (1 + l.Level)
			// 待售地本身还没有租金，额外计入买下后能连收的邻居租金。
			if l.Level == 0 {
				for _, i := range g.rentRow(end) {
					value += g.baseRent(i)
				}
			}
		}
	}
	return value
}

type rollRisk struct {
	busts, total                            int
	guaranteedLap, forcedMine, touchesStart bool
}

// 出牌前逐点比较可避开的支出。只算已知收支，不预判掷骰、抽卡和随机事件。
func (g *game) rollRisk(from int, reverse bool, funds int) rollRisk {
	r := rollRisk{guaranteedLap: true, forcedMine: true, touchesStart: from == 0}
	for n := range 6 {
		best := math.MaxInt
		for _, path := range g.pathsFrom(from, n+1, reverse, false) {
			end := path[len(path)-1]
			cost := 0
			start := slices.Contains(path, 0)
			r.touchesStart = r.touchesStart || start
			lap := !reverse && start
			if lap {
				cost -= g.lapReward()
			} else {
				r.guaranteedLap = false
			}
			if g.Traps[end] == "mine" {
				cost += 400
			} else {
				r.forcedMine = false
			}
			if g.board[end].Kind == "portal" {
				end = 1
			}
			if g.board[end].Kind == "tax" {
				cost += 250
			}
			owner := g.Lots[end].Owner
			if owner >= 0 && owner != g.Turn && g.current().Shields == 0 && !(lap && g.Map == 2) {
				cost += g.rent(end)
			}
			best = min(best, cost)
		}
		if best > funds {
			r.busts++
		}
		r.total += best
	}
	return r
}

func (g *game) auto() action {
	p := g.current()
	switch g.Phase {
	case "fork":
		routes := g.paths(g.Remaining, g.Reverse, false)
		best := routes[0]
		for _, path := range routes[1:] {
			if g.score(path, false) > g.score(best, false) {
				best = path
			}
		}
		return action{Type: "fork", Index: slices.Index(g.board[p.Pos].exits(g.Reverse), best[0])}
	case "move":
		return action{Type: "settle"}
	case "next":
		return action{Type: "next"}
	case "land":
		if p.Cash-g.cost(p.Pos) >= 250 || g.Round == g.Limit {
			return action{Type: "buy"}
		}
		return action{Type: "pass"}
	case "visit":
		var values [2]int
		for i := range values {
			v := g.gift(i)
			value := v.Coins
			if p.Cash < 600 {
				value *= 2
			}
			value += v.Shares * g.price(g.board[p.Pos].Zone)
			if g.Round < g.Limit {
				value += v.Shields * 350
				for _, key := range v.Cards {
					value += catalog.Cards[key].Price
				}
			}
			values[i] = value
		}
		return action{Type: "visit", Index: slices.Index(values[:], max(values[0], values[1]))}
	case "shop":
		left := g.Limit - g.Round
		if left == 0 {
			return action{Type: "pass"}
		}
		for i, k := range g.Sale {
			if p.Cash <= catalog.Cards[k].Price+600 {
				continue
			}
			// 每回合最多用一张卡、交一次租。现有存量已够用到结束，就把钱留下。
			held := 0
			if k == "shield" {
				held = p.Shields
			}
			for _, card := range p.Hand {
				if card == k {
					held++
				}
			}
			// 地雷还要等对手进入布置范围，剩三轮以内就不再买。
			if held >= left || k == "mine" && left <= 3 {
				break
			}
			return action{Type: "shop", Index: i}
		}
		return action{Type: "pass"}
	}
	if p.Bot && !g.Traded {
		var edges [4]int
		for z, n := range p.Shares {
			edges[z] = g.baseline(z) - g.price(z)
			if n > 0 && (p.Cash < 500 || edges[z] < -24) {
				return action{"trade", z, -n}
			}
		}
		i := slices.Index(edges[:], slices.Max(edges[:]))
		reserve := 900
		if g.Round == g.Limit {
			reserve = 0
		}
		count := min(3, catalog.ShareLimit-p.shareCount(), (p.Cash-reserve)/g.price(i))
		if count > 0 && edges[i] >= 9 && p.Cash > 1500+count*g.price(i) {
			return action{"trade", i, count}
		}
	}
	if !g.Used {
		next := g.board[p.Pos].Next
		first := next[0]
		blocked := len(next) == 1 && g.Traps[first] != ""
		// 被拦在对手的房子前，必付租金高于本岛加盖一层的最高增值时先用盾。地雷先扣钱，盾挡不住。
		if blocked && p.Shields == 0 && (g.Traps[first] != "mine" || p.Cash >= 400) {
			index, owner := slices.Index(p.Hand, "shield"), g.Lots[first].Owner
			if index >= 0 && owner >= 0 && owner != g.Turn {
				maxUpgrade := 0
				for _, t := range g.board {
					maxUpgrade = max(maxUpgrade, t.value(2)-t.value(1))
				}
				if g.rent(first) > maxUpgrade {
					return action{Type: "card", Index: index}
				}
			}
		}
		for _, key := range []string{"build", "magnet", "break", "steer", "shield", "mine", "boost", "stop", "back", "swap"} {
			index := slices.Index(p.Hand, key)
			if index < 0 || key == "shield" && p.Shields > 0 {
				continue
			}
			// 唯一出口第一步就会被拦停，改变点数也走不远。保留卡片，仍可考虑换位或倒退。
			if blocked && (key == "steer" || key == "boost") {
				continue
			}
			if key == "mine" {
				// 自己先掷骰，只考虑离自己较远、对手三步内不必选路就会经过的格子。
				if p.Cash < 400 {
					continue
				}
				var rivalPaths []int
				for i, q := range g.Players {
					if q.Out || i == g.Turn || g.Round == g.Limit && i < g.Turn {
						continue
					}
					rivalPaths = append(rivalPaths, g.segment(q.Pos, 3, false, -1, false)...)
				}
				sites := slices.DeleteFunc(g.trapSites(5), func(c int) bool { return !slices.Contains(rivalPaths, c) })
				if len(sites) > 0 {
					return action{"card", index, pick(g, sites)}
				}
				continue
			}
			opts := g.targets(key)
			if key == "swap" {
				opts = slices.DeleteFunc(opts, func(i int) bool { return g.Players[i].Pos == p.Pos })
			}
			if key == "back" || key == "swap" {
				funds := p.Cash
				for z, count := range p.Shares {
					funds += count * g.price(z)
				}
				for i, l := range g.Lots {
					if l.Owner == g.Turn {
						funds += g.resale(i)
					}
				}
				normal := g.rollRisk(p.Pos, false, funds)
				useful := func(from int) bool {
					alt := g.rollRisk(from, key == "back", funds)
					if alt.busts != normal.busts {
						return alt.busts < normal.busts
					}
					// 倒退能经过起点时，下一轮有机会再领过圈奖励。否则同等支出下优先前进。
					if key == "back" && g.Round < g.Limit && !alt.touchesStart && alt.total == normal.total && !normal.forcedMine {
						return false
					}
					return (!normal.guaranteedLap || alt.guaranteedLap) &&
						(normal.forcedMine || !alt.forcedMine) && alt.total <= normal.total
				}
				if key == "back" && !useful(p.Pos) {
					continue
				}
				if key == "swap" {
					opts = slices.DeleteFunc(opts, func(i int) bool { return !useful(g.Players[i].Pos) })
				}
			}
			if key == "stop" {
				// 自己先掷骰，避开会交租、耗盾或付维修费的落点。
				opts = slices.DeleteFunc(opts, func(i int) bool { return g.score([]int{i}, true) < 0 })
			}
			if catalog.Cards[key].Target != "" && len(opts) == 0 {
				continue
			}
			target := -1
			if key == "steer" {
				if g.Round == 1 && g.random() < .4 {
					continue
				}
				best := math.Inf(-1)
				for _, step := range opts {
					value := math.MinInt
					for _, path := range g.paths(step, false, false) {
						value = max(value, g.score(path, false))
					}
					score := float64(value) + g.random()*180
					if score > best {
						best, target = score, step
					}
				}
			} else {
				n := int(g.random() * float64(len(opts)))
				if len(opts) > 0 {
					target = opts[n]
				}
			}
			return action{"card", index, target}
		}
	}
	return action{Type: "roll"}
}
