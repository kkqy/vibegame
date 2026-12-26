package rich

import (
	"math"
	"slices"
)

// 联机采用标准难度。托管时只读取当前角色的手牌和棋盘公开信息。
func (g *game) score(path []int) int {
	p := g.current()
	end := path[len(path)-1]
	t, l := g.board[end], g.Lots[end]
	value := 0
	if !g.Reverse && slices.Contains(path, 0) {
		value += 780
	}
	if g.Traps[end] == "mine" {
		value -= 400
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
		if g.cost(end) <= p.Cash-reserve && l.Level < 4 {
			value += t.Price * (1 + l.Level)
		}
	}
	return value
}

func (g *game) auto() action {
	p := g.current()
	switch g.Phase {
	case "fork":
		routes := g.paths(g.Remaining, g.Reverse, false)
		best := routes[0]
		for _, path := range routes[1:] {
			if g.score(path) > g.score(best) {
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
		for i, k := range g.Sale {
			if p.Cash > catalog.Cards[k].Price+600 {
				return action{Type: "shop", Index: i}
			}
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
		for _, key := range []string{"build", "magnet", "break", "steer", "shield", "mine", "boost", "stop", "back", "swap"} {
			index := slices.Index(p.Hand, key)
			if index < 0 || key == "shield" && p.Shields > 0 {
				continue
			}
			opts := g.targets(key)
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
						value = max(value, g.score(path))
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
