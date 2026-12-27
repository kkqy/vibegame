package rich

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

type action struct {
	Type   string `json:"type"`
	Index  int    `json:"index"`
	Target int    `json:"target"`
}

// 下标和目标都可以为零。未选目标时，交易数量为零，道具则视为无目标。
func (a *action) UnmarshalJSON(data []byte) error {
	var fields struct {
		Type          string
		Index, Target *int
	}
	if err := json.Unmarshal(data, &fields); err != nil {
		return err
	}
	*a = action{Type: fields.Type, Index: -1}
	if fields.Index != nil {
		a.Index = *fields.Index
	}
	if fields.Target != nil {
		a.Target = *fields.Target
	} else if a.Type == "card" {
		a.Target = -1
	}
	return nil
}

func (g *game) trapSites(minSteps int) []int {
	var sites []int
	steps := map[int]int{}
	for _, path := range g.paths(6, false, true) {
		for n, i := range path {
			if g.Traps[i] != "" {
				continue
			}
			if prev, seen := steps[i]; !seen {
				sites = append(sites, i)
				steps[i] = n + 1
			} else {
				steps[i] = min(prev, n+1)
			}
		}
	}
	// 岔路汇合时，按到达同一格的最少步数判断距离。
	sites = slices.DeleteFunc(sites, func(i int) bool { return steps[i] < minSteps })
	slices.SortStableFunc(sites, func(a, b int) int { return steps[a] - steps[b] })
	return sites
}

func (g *game) targets(key string) []int {
	var options []int
	switch catalog.Cards[key].Target {
	case "step":
		return []int{1, 2, 3, 4, 5, 6}
	case "tile":
		return g.trapSites(1)
	case "rival":
		for i, p := range g.Players {
			if i != g.Turn && !p.Out {
				options = append(options, i)
			}
		}
	case "home":
		for i, l := range g.Lots {
			if l.Owner == g.Turn && l.Level < 4 {
				options = append(options, i)
			}
		}
	case "enemy":
		for i, l := range g.Lots {
			if l.Owner >= 0 && l.Owner != g.Turn && l.Level > 1 {
				options = append(options, i)
			}
		}
	}
	return options
}

func (g *game) playCard(index, target int) bool {
	p := g.current()
	if g.Used || index < 0 || index >= len(p.Hand) {
		return false
	}
	key := p.Hand[index]
	card := catalog.Cards[key]
	if card.Target != "" && !slices.Contains(g.targets(key), target) {
		return false
	}
	g.Used = true
	p.Report.Played++
	if !slices.Contains(p.Report.CardTypes, key) {
		p.Report.CardTypes = append(p.Report.CardTypes, key)
	}
	p.Hand = slices.Delete(p.Hand, index, index+1)
	g.note("card", "%s 使用了%s", p.Name, card.Name)
	g.Events[0].Played = &played{key, target}
	switch key {
	case "steer":
		g.move([]int{target}, false)
	case "boost":
		g.move([]int{g.die(), g.die()}, false)
	case "back":
		g.move([]int{g.die()}, true)
	case "build":
		g.Lots[target].Level++
		g.note("home", "%s 免费升级了%s", p.Name, g.board[target].Name)
	case "break":
		g.Lots[target].Level--
		g.note("trap", "%s 被降为 %d 级", g.board[target].Name, g.Lots[target].Level)
	case "shield":
		p.Shields++
	case "mine", "stop":
		g.Traps[target] = key
		g.note("card", "%s 放置了%s", g.board[target].Name, card.Name)
	case "swap":
		q := &g.Players[target]
		p.Pos, q.Pos = q.Pos, p.Pos
		if p.Pos == q.Pos {
			g.Events[0].Text += "，与" + q.Name + "同格，位置不变"
		} else {
			g.Events[0].Text += "，移至" + g.board[p.Pos].Name + "，" + q.Name + "移至" + g.board[q.Pos].Name
		}
	case "magnet":
		before := p.Cash
		var details []string
		for i := range g.Players {
			q := &g.Players[i]
			if q != p && !q.Out && q.Cash > 0 {
				amount := min(150, q.Cash)
				q.Cash -= amount
				p.Cash += amount
				details = append(details, fmt.Sprintf("%s %d", q.Name, amount))
			}
		}
		g.Events[0].Text += fmt.Sprintf("，收到 %d 金币", p.Cash-before)
		if len(details) > 0 {
			g.Events[0].Text += "（" + strings.Join(details, "、") + "）"
		}
	}
	return true
}

func (g *game) gift(index int) gift {
	p := g.current()
	v := catalog.Encounters[g.Map].Gifts[index]
	zone := g.board[p.Pos].Zone
	size := min(len(v.Cards), 6-len(p.Hand))
	shares := min(catalog.ShareLimit-p.shareCount(), v.Shares)
	v.Coins += (len(v.Cards)-size)*160 + (v.Shares-shares)*g.price(zone)
	v.Cards = v.Cards[:size]
	v.Shares = shares
	return v
}
func (g *game) visit(i int) {
	p, v := g.current(), g.gift(i)
	zone := g.board[p.Pos].Zone
	p.Report.Visits++
	p.Cash += v.Coins
	p.Shares[zone] += v.Shares
	p.Shields += v.Shields
	p.Hand = append(p.Hand, v.Cards...)
	kind := "card"
	var rewards []string
	for _, k := range v.Cards {
		rewards = append(rewards, catalog.Cards[k].Name)
	}
	if v.Coins > 0 {
		rewards = append(rewards, fmt.Sprintf("%d 金币", v.Coins))
		kind = "coin"
	}
	if v.Shields > 0 {
		rewards = append(rewards, fmt.Sprintf("免租护盾 × %d", v.Shields))
	}
	if v.Shares > 0 {
		rewards = append(rewards, fmt.Sprintf("%s %d 股", catalog.Streets[g.Map][zone], v.Shares))
	}
	g.note(kind, "%s 选择了%s，获得 %s", p.Name, v.Name, strings.Join(rewards, " · "))
	if n := len(v.Cards); n > 0 {
		public := append([]string{fmt.Sprintf("%d 张卡片", n)}, rewards[n:]...)
		g.Events[0].PublicText = p.Name + " 获得 " + strings.Join(public, " · ")
	}
}

// 每次只接受当前阶段允许的指令，成功才推进操作序号。
func (g *game) act(a action) bool {
	p, i := g.current(), a.Index
	switch g.Phase {
	case "roll":
		switch a.Type {
		case "roll":
			g.move([]int{g.die()}, false)
		case "trade":
			n := a.Target
			if g.Traded || i < 0 || i >= len(g.Market) || n == 0 || n < -p.Shares[i] || n > catalog.ShareLimit-p.shareCount() || n*g.price(i) > p.Cash {
				return false
			}
			g.trade(i, n)
			g.Traded = true
		case "sell":
			if i < 0 || i >= len(g.Lots) || g.Lots[i].Owner != g.Turn {
				return false
			}
			g.sell(i)
		case "card":
			if !g.playCard(i, a.Target) {
				return false
			}
		default:
			return false
		}
	case "fork":
		t := g.board[p.Pos]
		names := t.Exits
		if g.Reverse {
			names = t.Entries
		}
		if a.Type != "fork" || i < 0 || i >= len(names) {
			return false
		}
		p.Report.Forks++
		g.Path = g.segment(p.Pos, g.Remaining, g.Reverse, i, false)
		g.Dice = []int{}
		g.Phase = "move"
		g.note("route", "%s 选择了%s", p.Name, names[i])
	case "move":
		if a.Type != "settle" {
			return false
		}
		g.settle()
	case "land":
		if a.Type == "buy" {
			l := &g.Lots[p.Pos]
			p.Cash -= g.cost(p.Pos)
			l.Owner = g.Turn
			l.Level++
			if l.Level == 1 {
				g.note("buy", "%s 买下%s", p.Name, g.board[p.Pos].Name)
			} else {
				g.note("home", "%s 升级了%s", p.Name, g.board[p.Pos].Name)
			}
		} else if a.Type == "pass" {
			g.note("normal", "%s 放弃投资", p.Name)
		} else {
			return false
		}
		g.Phase = "next"
	case "visit":
		if a.Type != "visit" || i < 0 || i > 1 {
			return false
		}
		g.visit(i)
		g.Phase = "next"
	case "shop":
		if a.Type == "shop" {
			if i < 0 || i >= len(g.Sale) || p.Cash < catalog.Cards[g.Sale[i]].Price {
				return false
			}
			card := catalog.Cards[g.Sale[i]]
			p.Cash -= card.Price
			p.Hand = append(p.Hand, g.Sale[i])
			g.note("card", "%s 买了%s，支付 %d，剩余 %d 金币", p.Name, card.Name, card.Price, p.Cash)
			g.Events[0].PublicText = p.Name + " 买了 1 张卡片"
		} else if a.Type == "pass" {
			g.note("normal", "%s 离开道具店", p.Name)
		} else {
			return false
		}
		g.Phase = "next"
	case "next":
		if a.Type != "next" {
			return false
		}
		g.next()
	default:
		return false
	}
	g.Seq++
	return true
}
