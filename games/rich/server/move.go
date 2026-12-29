package rich

import (
	"slices"
	"strconv"
	"strings"
)

func (t tile) exits(reverse bool) []int {
	if reverse {
		return t.Back
	}
	return t.Next
}

// 一段移动在岔路、障碍或本次终点停下。
func (g *game) segment(from, steps int, reverse bool, choice int, ignoreTraps bool) []int {
	path := []int{}
	for len(path) < steps {
		exits := g.board[from].exits(reverse)
		if len(exits) > 1 && choice < 0 {
			break
		}
		from = exits[max(0, choice)]
		choice = -1
		path = append(path, from)
		if !ignoreTraps && g.Traps[from] != "" {
			break
		}
	}
	return path
}

func (g *game) paths(steps int, reverse, ignoreTraps bool) [][]int {
	return g.pathsFrom(g.current().Pos, steps, reverse, ignoreTraps)
}

func (g *game) pathsFrom(from, steps int, reverse, ignoreTraps bool) [][]int {
	var routes [][]int
	var explore func(int, []int)
	explore = func(from int, walked []int) {
		for choice := range g.board[from].exits(reverse) {
			segment := g.segment(from, steps-len(walked), reverse, choice, ignoreTraps)
			path := slices.Concat(walked, segment)
			end := path[len(path)-1]
			if len(path) == steps || !ignoreTraps && g.Traps[end] != "" {
				routes = append(routes, path)
			} else {
				explore(end, path)
			}
		}
	}
	explore(from, nil)
	return routes
}

func (g *game) move(dice []int, reverse bool) {
	p := g.current()
	g.Dice, g.Flight, g.Reverse = dice, len(dice) == 2, reverse
	g.Remaining = 0
	var values []string
	for _, n := range dice {
		g.Remaining += n
		values = append(values, strconv.Itoa(n))
	}
	g.Path = g.segment(p.Pos, g.Remaining, reverse, -1, false)
	g.Phase = "move"
	g.note("roll", "%s 掷出 %s 点", p.Name, strings.Join(values, " + "))
}

func (g *game) lapReward() int {
	reward := 600
	if g.current().Hero == 0 {
		reward += 300
	}
	if g.Map == 0 {
		reward += 200
	}
	return reward
}

func (g *game) settle() {
	p := g.current()
	if !g.Reverse && slices.Contains(g.Path, 0) {
		p.Report.Laps++
		reward := g.lapReward()
		p.Cash += reward
		suffix := ""
		if g.Map == 2 {
			p.Shields++
			suffix = "和护盾"
		}
		g.note("coin", "经过起点，领取 %d 金币%s", reward, suffix)
		if p.Hero == 4 {
			g.draw(2)
		} else {
			g.draw(1)
		}
	}
	if len(g.Path) > 0 {
		p.Pos = g.Path[len(g.Path)-1]
	}
	g.Remaining -= len(g.Path)
	if g.Remaining > 0 && (len(g.Path) == 0 || g.Traps[p.Pos] == "") {
		g.Phase = "fork"
		g.note("fork", "%s 正在选择路线，还剩 %d 步", p.Name, g.Remaining)
		return
	}
	g.Remaining, g.Phase = 0, "next"
	if trap := g.Traps[p.Pos]; trap != "" {
		delete(g.Traps, p.Pos)
		if trap == "mine" {
			g.note("trap", "%s 踩到地雷", p.Name)
			g.pay(400, -1)
			if p.Out {
				return
			}
		} else {
			g.note("trap", "%s 被路障拦停", p.Name)
		}
	}
	if g.board[p.Pos].Kind == "portal" {
		p.Pos = 1
		p.Report.Portals++
		g.note("card", "%s 跃迁至%s", p.Name, g.board[p.Pos].Name)
	}
	t, l := g.board[p.Pos], g.Lots[p.Pos]
	switch t.Kind {
	case "fork":
		p.Cash += 150
		g.note("coin", "%s 停在岔路口，领取 150 金币", p.Name)
	case "land":
		if l.Owner < 0 || l.Owner == g.Turn {
			switch {
			case l.Level == 4:
				g.note("normal", "已是满级酒店")
			case p.Cash >= g.cost(p.Pos):
				g.Phase = "land"
				g.note("normal", "%s 到达%s", p.Name, t.Name)
			default:
				g.note("normal", "金币不足，错过了%s", t.Name)
			}
		} else if p.Shields > 0 {
			p.Shields--
			p.Report.Shielded++
			g.note("shield", "%s · %s 用护盾免付租金 %d", g.rentPlace(p.Pos), p.Name, g.rent(p.Pos))
		} else {
			g.pay(g.rent(p.Pos), l.Owner)
		}
	case "shop":
		if len(p.Hand) >= 6 {
			g.draw(1)
			break
		}
		g.Sale = []string{}
		pool := slices.Clone(catalog.Deck)
		for range 3 {
			i := int(g.random() * float64(len(pool)))
			g.Sale = append(g.Sale, pool[i])
			pool = slices.Delete(pool, i, i+1)
		}
		g.note("normal", "%s 来到道具店", p.Name)
		g.Phase = "shop"
	case "gold":
		p.Report.Treasures++
		reward := pick(g, []int{350, 500, 800})
		if g.Map == 4 {
			reward *= 2
		}
		p.Cash += reward
		g.note("coin", "%s 挖到 %d 金币", p.Name, reward)
	case "gift":
		g.draw(1)
	case "visit":
		g.note("card", "%s 受邀参加%s", p.Name, catalog.Encounters[g.Map].Name)
		g.Phase = "visit"
	case "tax":
		g.note("normal", "修理旅行车")
		g.pay(250, -1)
	case "event":
		switch g.die() {
		case 1:
			p.Shields++
			g.note("shield", "海岛精灵送来免租盾")
		case 2:
			g.note("normal", "突遇暴雨，维修屋顶")
			g.pay(350, -1)
		case 3:
			p.Cash += 600
			g.note("coin", "赢得美食大赛，奖金 600")
		case 4:
			g.draw(2)
		case 5:
			sum := 200
			for _, v := range g.Lots {
				if v.Owner == g.Turn {
					sum += 100
				}
			}
			p.Cash += sum
			g.note("coin", "小店分红，收入 %d", sum)
		case 6:
			lots := g.targets("build")
			if len(lots) > 0 {
				i := pick(g, lots)
				g.Lots[i].Level++
				g.note("home", "工匠造访，%s免费升至 %d 级", g.board[i].Name, g.Lots[i].Level)
			} else {
				g.draw(1)
			}
		}
	}
}

func (g *game) wonByElimination() bool {
	active := 0
	for _, p := range g.Players {
		if !p.Out {
			active++
		}
	}
	return active <= 1
}

func (g *game) awaitingScore() bool {
	if g.Phase != "next" {
		return false
	}
	return g.wonByElimination() || g.Round == g.Limit &&
		!slices.ContainsFunc(g.Players[g.Turn+1:], func(p player) bool { return !p.Out })
}

func (g *game) next() {
	won := g.wonByElimination()
	for {
		g.Turn = (g.Turn + 1) % len(g.Players)
		if g.Turn == 0 {
			g.closingBell()
		}
		if g.Turn == 0 || won {
			for i := range g.Players {
				report := &g.Players[i].Report
				report.Values = append(report.Values, g.assets(i))
			}
		}
		if g.Turn == 0 && !won {
			g.Round++
		}
		if g.Round > g.Limit || won {
			g.Round = min(g.Limit, g.Round)
			g.Phase = "over"
			g.Turn = g.ranking()[0]
			g.note("win", "%s 赢得本局！", g.current().Name)
			return
		}
		if !g.current().Out {
			break
		}
	}
	g.Reverse, g.Flight, g.Used, g.Traded = false, false, false, false
	g.Phase = "roll"
	g.Dice, g.Path, g.Sale = []int{}, []int{}, []string{}
}
