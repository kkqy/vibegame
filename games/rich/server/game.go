// Package rich 负责萌岛大亨的联机回合和房间。
package rich

import (
	"cmp"
	_ "embed"
	"encoding/json"
	"fmt"
	"math"
	"math/rand/v2"
	"slices"
	"strings"
	"time"
)

type tile struct {
	Name, Kind     string
	Price, Zone    int
	Row            []int
	Next, Back     []int
	Entries, Exits []string
}
type gift struct {
	Name                   string
	Coins, Shields, Shares int
	Cards                  []string
}

//go:embed catalog.json
var catalogJSON []byte

var catalog struct {
	BoardVersion int
	Boards       [][]tile
	Cards        map[string]struct {
		Name, Target string
		Price        int
	}
	Heroes, Deck []string
	Streets      [][]string
	Encounters   []struct {
		Name  string
		Gifts [2]gift
	}
	ShareLimit int
	Rounds     []int
}

func init() {
	if err := json.Unmarshal(catalogJSON, &catalog); err != nil {
		panic(err)
	}
}

type seat struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
	Hero int    `json:"hero"`
}
type report struct {
	Collected int      `json:"collected"`
	Paid      int      `json:"paid"`
	Dividends int      `json:"dividends"`
	Played    int      `json:"played"`
	Forks     int      `json:"forks"`
	Values    []int    `json:"values"`
	Laps      int      `json:"laps"`
	Shielded  int      `json:"shielded"`
	Visits    int      `json:"visits"`
	Treasures int      `json:"treasures"`
	Portals   int      `json:"portals"`
	CardTypes []string `json:"cardTypes"`
}
type player struct {
	seat
	Cash    int      `json:"cash"`
	Pos     int      `json:"pos"`
	Hand    []string `json:"hand"`
	Shields int      `json:"shields"`
	Out     bool     `json:"out"`
	Bot     bool     `json:"bot"`
	Shares  [4]int   `json:"shares"`
	Report  report   `json:"report"`
}
type lot struct {
	Owner int `json:"owner"`
	Level int `json:"level"`
}
type played struct {
	Key    string `json:"key"`
	Target int    `json:"target"`
}
type event struct {
	Text       string  `json:"text"`
	PublicText string  `json:"publicText,omitempty"`
	Actor      int     `json:"actor"`
	Kind       string  `json:"kind"`
	Seq        int     `json:"seq"`
	Recipient  *int    `json:"recipient,omitzero"`
	Played     *played `json:"played,omitzero"`
}
type game struct {
	BoardVersion int            `json:"boardVersion"`
	Map          int            `json:"map"`
	Limit        int            `json:"limit"`
	Round        int            `json:"round"`
	Turn         int            `json:"turn"`
	Seq          int            `json:"seq"`
	Difficulty   int            `json:"difficulty"`
	Players      []player       `json:"players"`
	Lots         []lot          `json:"lots"`
	Traps        map[int]string `json:"traps"`
	Market       [4][]int       `json:"market"`
	Traded       bool           `json:"traded"`
	Remaining    int            `json:"remaining"`
	Reverse      bool           `json:"reverse"`
	Flight       bool           `json:"flight"`
	Phase        string         `json:"phase"`
	Used         bool           `json:"used"`
	Dice         []int          `json:"dice"`
	Path         []int          `json:"path"`
	Sale         []string       `json:"sale"`
	Events       []event        `json:"events"`

	board  []tile
	rng    rand.PCG
	random func() float64
}

func pick[T any](g *game, values []T) T {
	return values[int(g.random()*float64(len(values)))]
}
func (g *game) die() int { return 1 + int(g.random()*6) }

func newGame(island, rounds int, seats []seat, bots int, random func() float64) *game {
	board := catalog.Boards[island]
	g := &game{BoardVersion: catalog.BoardVersion, Map: island, Limit: rounds, Round: 1, Difficulty: 1, Market: [4][]int{{100}, {120}, {140}, {160}},
		Lots: make([]lot, len(board)), Traps: map[int]string{}, Phase: "roll", Dice: []int{}, Path: []int{}, Sale: []string{},
		Events: []event{{Text: "出发啦！点地块查看价格与租金", Kind: "start"}}, board: board, random: random}
	if random == nil {
		g.rng.Seed(rand.Uint64(), rand.Uint64())
		g.random = rand.New(&g.rng).Float64
	}
	for i := range g.Lots {
		g.Lots[i].Owner = -1
	}
	var available []int
	for i := range catalog.Heroes {
		if !slices.ContainsFunc(seats, func(s seat) bool { return s.Hero == i }) {
			available = append(available, i)
		}
	}
	for i := range bots {
		h := pick(g, available)
		j := slices.Index(available, h)
		available = slices.Delete(available, j, j+1)
		seats = append(seats, seat{-i - 1, catalog.Heroes[h], h})
	}
	for _, s := range seats {
		p := player{seat: s, Cash: 3200, Bot: s.ID < 0, Hand: []string{"steer", "shield"}}
		third := "build"
		if s.Hero != 3 {
			third = pick(g, []string{"build", "stop", "mine", "boost"})
		}
		p.Hand = append(p.Hand, third)
		switch s.Hero {
		case 2:
			p.Shields = 1
		case 4:
			p.Hand = append(p.Hand, pick(g, []string{"steer", "magnet", "build", "shield", "boost", "back"}))
		case 5:
			p.Cash = 3580
		}
		p.Report = report{Values: []int{p.Cash}, CardTypes: []string{}}
		g.Players = append(g.Players, p)
	}
	return g
}

func (g *game) current() *player { return &g.Players[g.Turn] }
func (g *game) note(kind, format string, args ...any) {
	e := event{Text: fmt.Sprintf(format, args...), Kind: kind, Actor: g.Turn, Seq: g.Seq + 1}
	g.Events = slices.Insert(g.Events[:min(44, len(g.Events))], 0, e)
}
func (g *game) moveDuration() time.Duration {
	delay := 90
	if len(g.Dice) > 0 {
		delay = 660
	}
	return time.Duration(delay+165*len(g.Path)) * time.Millisecond
}
func (g *game) cost(i int) int {
	p := g.current()
	price := float64(g.board[i].Price)
	if g.Lots[i].Level == 0 {
		if p.Hero == 1 {
			price *= .9
		}
		if g.Map == 1 {
			price *= .8
		}
	} else {
		price *= .6
		if p.Hero == 3 {
			price *= .6
		}
		if g.Map == 6 {
			price *= .75
		}
	}
	return int(math.Round(price))
}
func (t tile) value(level int) int {
	return int(math.Round(float64(t.Price) * (1 + float64(level-1)*.6)))
}
func (g *game) resale(i int) int {
	return int(math.Round(float64(g.board[i].value(g.Lots[i].Level)) * .6))
}
func (g *game) price(z int) int {
	h := g.Market[z]
	return h[len(h)-1]
}
func (p *player) shareCount() int { return p.Shares[0] + p.Shares[1] + p.Shares[2] + p.Shares[3] }
func (g *game) assets(s int) int {
	p := &g.Players[s]
	amount := p.Cash
	for z, n := range p.Shares {
		amount += n * g.price(z)
	}
	for i, l := range g.Lots {
		if l.Owner == s {
			amount += g.board[i].value(l.Level)
		}
	}
	return amount
}
func (g *game) development(z int) int {
	total := 0
	for i, l := range g.Lots {
		if g.board[i].Zone == z {
			total += l.Level
		}
	}
	return total
}
func (g *game) baseline(z int) int { return g.Market[z][0] + g.development(z)*9 }
func (g *game) closingBell() {
	for z, h := range g.Market {
		last := g.price(z)
		price := last + int(math.Round(float64(g.baseline(z)-last)*.24)) + pick(g, []int{-22, -12, -6, 4, 13, 21})
		g.Market[z] = append(h, max(40, price))
	}
	if g.Round%4 != 0 {
		return
	}
	var paid []string
	for i := range g.Players {
		p := &g.Players[i]
		sum := 0
		for z, n := range p.Shares {
			sum += n * (5 + g.development(z))
		}
		if sum == 0 {
			continue
		}
		p.Cash += sum
		p.Report.Dividends += sum
		paid = append(paid, fmt.Sprintf("%s +%d", p.Name, sum))
	}
	if len(paid) > 0 {
		g.note("dividend", "街区分红 · %s", strings.Join(paid, "  "))
	}
}
func (g *game) trade(z, count int) {
	p := g.current()
	amount := g.price(z) * count
	p.Shares[z] += count
	p.Cash -= amount
	verb := "买入"
	if count < 0 {
		verb = "卖出"
	}
	g.note("trade", "%s %s%s %d 股，%d 金币", p.Name, verb, catalog.Streets[g.Map][z], max(count, -count), max(amount, -amount))
}
func (g *game) ranking() []int {
	order := make([]int, len(g.Players))
	for i := range order {
		order[i] = i
	}
	slices.SortFunc(order, func(a, b int) int {
		p, q := g.Players[a], g.Players[b]
		if p.Out != q.Out {
			if p.Out {
				return 1
			}
			return -1
		}
		return cmp.Or(g.assets(b)-g.assets(a), q.Cash-p.Cash, a-b)
	})
	return order
}

// 待售地按当前玩家买入后试算。两侧遇到空地或别人的房屋就断开。
func (g *game) rentRow(i int) []int {
	row := g.board[i].Row
	if len(row) < 2 {
		return row
	}
	owner := g.Lots[i].Owner
	if owner < 0 {
		owner = g.Turn
	}
	start := slices.Index(row, i)
	end := start + 1
	for start > 0 && g.Lots[row[start-1]].Owner == owner {
		start--
	}
	for end < len(row) && g.Lots[row[end]].Owner == owner {
		end++
	}
	return row[start:end]
}
func (g *game) baseRent(i int) int {
	price := float64(g.board[i].Price) * [5]float64{0, .55, 1, 1.65, 2.5}[g.Lots[i].Level]
	if g.Map == 5 {
		price *= 1.3
	}
	return int(math.Round(price))
}
func (g *game) rent(i int) int {
	if g.Lots[i].Level == 0 {
		return 0
	}
	total := 0
	for _, j := range g.rentRow(i) {
		total += g.baseRent(j)
	}
	return total
}
func (g *game) rentPlace(i int) string {
	name := g.board[i].Name
	if count := len(g.rentRow(i)); count > 1 {
		return fmt.Sprintf("%s（%d 栋连排）", name, count)
	}
	return name
}
func (g *game) draw(n int) {
	p := g.current()
	var names []string
	if g.Map == 3 {
		n++
	}
	for range min(n, 6-len(p.Hand)) {
		key := pick(g, catalog.Deck)
		p.Hand = append(p.Hand, key)
		names = append(names, catalog.Cards[key].Name)
	}
	if len(names) > 0 {
		g.note("card", "%s 获得 %s", p.Name, strings.Join(names, "、"))
		g.Events[0].PublicText = fmt.Sprintf("%s 获得 %d 张卡片", p.Name, len(names))
	} else {
		p.Cash += 200
		g.note("coin", "背包已满，折换 200 金币")
	}
}

func (g *game) sell(i int) {
	p := g.current()
	cash := g.resale(i)
	p.Cash += cash
	g.Lots[i] = lot{Owner: -1}
	g.note("coin", "%s 出售%s，获得 %d", p.Name, g.board[i].Name, cash)
}
func (g *game) pay(sum, recipient int) {
	p := g.current()
	// 先按当前价变卖股票，再按回收价从低到高卖房。
	for z, n := range p.Shares {
		if p.Cash >= sum {
			break
		}
		if n > 0 {
			g.trade(z, -min(n, (sum-p.Cash+g.price(z)-1)/g.price(z)))
		}
	}
	if p.Cash < sum {
		var owned []int
		for i, l := range g.Lots {
			if l.Owner == g.Turn {
				owned = append(owned, i)
			}
		}
		slices.SortStableFunc(owned, func(a, b int) int { return g.resale(a) - g.resale(b) })
		for _, i := range owned {
			if p.Cash >= sum {
				break
			}
			g.sell(i)
		}
	}
	paid := min(p.Cash, sum)
	p.Cash -= paid
	if recipient >= 0 {
		to := &g.Players[recipient]
		to.Cash += paid
		p.Report.Paid += paid
		to.Report.Collected += paid
		g.note("pay", "%s · %s 向 %s 支付租金 %d", g.rentPlace(p.Pos), p.Name, to.Name, paid)
		if paid < sum {
			g.Events[0].Text += fmt.Sprintf("（应付 %d）", sum)
		}
		g.Events[0].Recipient = new(recipient)
	} else {
		g.note("pay", "%s 支出 %d", p.Name, paid)
	}
	if paid < sum {
		p.Out = true
		g.note("out", "%s 破产了", p.Name)
	}
}
