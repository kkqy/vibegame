// Package bman 负责爆弹喵队的闯关、无尽和竞技对局。
package bman

import (
	"slices"
)

const (
	width  = 15
	height = 13
	ticks  = 30
)

var offsets = []int{-width, 1, width, -1}
var corners = []int{width + 1, width*(height-1) - 2, 2*width - 2, width*(height-2) + 1}

type actor struct {
	Cell  int `json:"cell"`
	To    int `json:"to"`
	Start int `json:"start"`
	Until int `json:"until"`
	Face  int `json:"face"`
	HP    int `json:"hp"`
	MaxHP int `json:"maxHp"`
	Inv   int `json:"inv"`
}

type member struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
	Cat  int    `json:"cat"`
	Bot  bool   `json:"bot,omitzero"`
}

type player struct {
	actor
	member
	Fire      int      `json:"fire"`
	Capacity  int      `json:"capacity"`
	Speed     int      `json:"speed"`
	Shield    int      `json:"shield"`
	Boost     int      `json:"boost"`
	CharmAt   int      `json:"charmAt"`
	Dash      int      `json:"dash"`
	DashFX    int      `json:"dashFx"`
	Score     int      `json:"score"`
	BaseScore int      `json:"baseScore"`
	Kills     int      `json:"kills"`
	Planted   int      `json:"planted"`
	Wins      int      `json:"wins"`
	Stars     int      `json:"stars"`
	Gone      bool     `json:"gone"`
	Dir       int      `json:"dir"`
	Queued    int      `json:"queued"`
	Cards     []string `json:"cards"`
	Options   []string `json:"options"`
	Chosen    bool     `json:"chosen"`
	Rerolled  bool     `json:"rerolled"`
}

type enemy struct {
	actor
	ID       int    `json:"id"`
	Kind     string `json:"kind"`
	Frozen   int    `json:"frozen"`
	Attack   int    `json:"attack"`
	Move     int    `json:"move"`
	Sequence int    `json:"sequence"`
}
type bomb struct {
	Cell    int   `json:"cell"`
	Owner   int   `json:"owner"`
	Time    int   `json:"time"`
	Power   int   `json:"-"`
	Charged bool  `json:"charged,omitzero"`
	Boosted bool  `json:"boosted,omitzero"`
	Trigger int   `json:"trigger,omitzero"`
	Cells   []int `json:"cells,omitempty"`
}
type fire struct {
	Cells  []int `json:"cells"`
	Owner  int   `json:"owner"`
	Start  int   `json:"start"`
	End    int   `json:"end"`
	Damage int   `json:"damage"`
}
type warning struct {
	Cells []int  `json:"cells"`
	Time  int    `json:"time"`
	Kind  string `json:"kind"`
	Owner int    `json:"owner"`
}
type event struct {
	ID    int    `json:"id"`
	Type  string `json:"type"`
	Cell  int    `json:"cell"`
	Tick  int    `json:"tick"`
	Label string `json:"label,omitempty"`
}
type lamp struct {
	Cell int  `json:"cell"`
	Lit  bool `json:"lit"`
}
type drop struct {
	Cell int    `json:"cell"`
	Kind string `json:"kind"`
}
type game struct {
	Mode     string                 `json:"mode"`
	RNG      uint32                 `json:"rng"`
	Floor    int                    `json:"floor"`
	Cleared  int                    `json:"cleared"`
	Chapter  int                    `json:"chapter"`
	Modifier string                 `json:"modifier"`
	Phase    string                 `json:"phase"`
	Now      int                    `json:"now"`
	Until    int                    `json:"until"`
	Started  int                    `json:"started"`
	Elapsed  int                    `json:"elapsed"`
	Winner   int                    `json:"winner"`
	Round    int                    `json:"round"`
	Draws    int                    `json:"draws"`
	Ring     int                    `json:"ring"`
	NextRing int                    `json:"nextRing"`
	NextSky  int                    `json:"nextSky"`
	Solo     bool                   `json:"solo"`
	Grid     [width * height]string `json:"grid"`
	Gates    []int                  `json:"gates"`
	Lamps    []lamp                 `json:"lamps"`
	Players  []*player              `json:"players"`
	Enemies  []*enemy               `json:"enemies"`
	Bombs    []bomb                 `json:"bombs"`
	Fires    []fire                 `json:"fires"`
	Warnings []warning              `json:"warnings"`
	Drops    []drop                 `json:"drops"`
	Events   []event                `json:"events"`
	Serial   int                    `json:"serial"`

	forecastDirty bool
}

func distance(a, b int) int {
	dx, dy := a%width-b%width, a/width-b/width
	return max(dx, -dx) + max(dy, -dy)
}

func (g *game) random() float64 {
	g.RNG = g.RNG*1664525 + 1013904223
	return float64(g.RNG) / 4294967296
}
func pick[T any](g *game, values []T) T { return values[int(g.random()*float64(len(values)))] }

func (g *game) emit(kind string, cell int, label string) {
	g.Serial++
	g.Events = append(g.Events, event{g.Serial, kind, cell, g.Now, label})
}
func (g *game) player(id int) *player {
	for _, p := range g.Players {
		if p.ID == id {
			return p
		}
	}
	return nil
}
func (a *actor) at(now int) int {
	if now*2 >= a.Start+a.Until {
		return a.To
	}
	return a.Cell
}
func (a *actor) stand(cell int) { a.Cell, a.To, a.Start, a.Until = cell, cell, 0, 0 }
func (a *actor) walk(now, to, duration int) {
	a.Face = slices.Index(offsets, to-a.Cell)
	a.To, a.Start, a.Until = to, now, now+duration
}
func (p *player) has(card string) bool { return p != nil && slices.Contains(p.Cards, card) }
func bonus(cond bool) int {
	if cond {
		return 1
	}
	return 0
}

func newGame(mode string, seats []*seat, seed uint32, start int, solo bool) *game {
	g := &game{Mode: mode, RNG: seed, Floor: start, Cleared: start - 1, Round: 1, Solo: solo}
	hp := 4
	if mode == "pvp" {
		hp = 2
	}
	for _, s := range seats {
		g.Players = append(g.Players, &player{
			member: s.member, actor: actor{HP: hp, MaxHP: hp},
			Fire: 2 + bonus(start > 3) + bonus(s.Cat == 0), Capacity: 1 + bonus(start > 3) + bonus(s.Cat == 3),
			Speed: bonus(s.Cat == 2), Shield: bonus(s.Cat == 1), Cards: []string{},
		})
	}
	g.startFloor()
	return g
}

func (g *game) startFloor() {
	pvp := g.Mode == "pvp"
	g.Phase = "count"
	g.Started = g.Now + 90
	if g.Solo {
		g.Started = g.Now + 54
	}
	g.Until, g.Ring, g.NextRing, g.NextSky, g.Winner = g.Started, 0, g.Started+ticks*56, g.Started+ticks*8, -1
	g.Chapter = (g.Floor - 1) / 3 % 4
	if pvp {
		g.Chapter = (g.Round - 1) % 4
	}
	g.Modifier = "normal"
	if g.Mode == "endless" && g.Floor > 1 {
		g.Modifier = pick(g, []string{"rush", "rain", "rich", "armor", "dusk"})
	}
	g.Drops, g.Gates, g.Lamps = []drop{}, []int{}, []lamp{}
	g.Warnings, g.Fires, g.Bombs, g.Enemies, g.Events = []warning{}, []fire{}, []bomb{}, []*enemy{}, []event{}
	active := 0
	for i, p := range g.Players {
		if p.Gone {
			continue
		}
		active++
		p.stand(corners[i])
		p.Face, p.Inv, p.Dash, p.DashFX, p.CharmAt = 2, g.Started+ticks, 0, 0, 0
		p.Dir, p.Queued = -1, -1
		p.Options, p.Chosen, p.Rerolled = []string{}, false, false
		if pvp {
			p.HP, p.BaseScore, p.Shield, p.Speed, p.Fire, p.Capacity = p.MaxHP, p.Score, 0, 0, 2, 2
		} else {
			if p.HP == 0 {
				p.HP = min(2, p.MaxHP)
			}
			if p.has("bubble") {
				p.Shield = min(3, p.Shield+1)
			}
		}
	}
	density := min(.46, .29+float64(g.Floor)*.017)
	if pvp {
		density = .52
	}
	for c := range g.Grid {
		x, y := c%width, c/width
		switch {
		case x == 0 || y == 0 || x == width-1 || y == height-1, x%2 == 0 && y%2 == 0 && (pvp || g.random() > .16):
			g.Grid[c] = "#"
		case slices.ContainsFunc(corners, func(spawn int) bool { return distance(c, spawn) <= 3 }):
			g.Grid[c] = "."
		case g.random() < density:
			g.Grid[c] = "+"
		default:
			g.Grid[c] = "."
		}
	}
	if pvp {
		for c := range g.Grid {
			x, y := c%width, c/width
			g.Grid[c] = g.Grid[min(y, height-1-y)*width+min(x, width-1-x)]
		}
		return
	}
	if g.Chapter == 1 || g.Chapter == 3 {
		first := pick(g, []int{width*3 + 3, width*5 + 3, width*3 + 5})
		g.Gates = []int{first, len(g.Grid) - 1 - first}
		for _, c := range g.Gates {
			g.Grid[c-1], g.Grid[c], g.Grid[c+1] = ".", ".", "."
		}
	}
	if g.Chapter >= 2 {
		var crates []int
		for c, v := range g.Grid {
			if v == "+" {
				crates = append(crates, c)
			}
		}
		for range min(6, len(crates)) {
			i := int(g.random() * float64(len(crates)))
			g.Grid[crates[i]] = "!"
			crates = slices.Delete(crates, i, i+1)
		}
	}
	boss := g.Floor%3 == 0
	if boss && g.Chapter == 3 {
		first := 3*width + 5
		if slices.Contains(g.Gates, first) {
			first = 5*width + 3
		}
		for _, c := range []int{first, len(g.Grid) - 1 - first} {
			g.Lamps = append(g.Lamps, lamp{Cell: c})
			g.Grid[c-1], g.Grid[c], g.Grid[c+1] = ".", ".", "."
		}
	}
	count := min(13, 3+int(float64(g.Floor)*.55)+active-1) - 2*bonus(boss)
	var available []int
	for c, v := range g.Grid {
		if v == "." && !slices.ContainsFunc(g.Players, func(p *player) bool { return !p.Gone && distance(p.Cell, c) < 5 }) {
			available = append(available, c)
		}
	}
	if boss {
		center := (height/2)*width + width/2
		g.Grid[center] = "."
		for _, d := range offsets {
			g.Grid[center+d] = "."
		}
		g.spawn("boss", center, 3+g.Chapter+(active-1)*2+g.Floor/12)
	}
	types := []string{"slime", "bat", "beetle", "wisp", "ghost"}
	for n := range min(count, len(available)) {
		i := int(g.random() * float64(len(available)))
		cell := available[i]
		available = slices.Delete(available, i, i+1)
		if slices.ContainsFunc(g.Enemies, func(e *enemy) bool { return e.Cell == cell }) {
			continue
		}
		kind := pick(g, types[:min(5, 1+g.Floor/2)])
		armor := bonus(g.Modifier == "armor") + ((g.Floor-1)/12+n%2)/2
		g.spawn(kind, cell, 1+bonus(kind == "beetle")+armor)
	}
}

func (g *game) spawn(kind string, cell, hp int) {
	g.Serial++
	g.Enemies = append(g.Enemies, &enemy{actor: actor{Cell: cell, To: cell, Face: 2, HP: hp, MaxHP: hp}, ID: g.Serial, Kind: kind,
		Attack: g.Started + ticks*(3+int(g.random()*3)), Move: g.Started + int(g.random()*32)})
}

var relics = [][]string{
	{"fire", "pack", "sprint", "milk", "rest", "charge", "guard"},
	{"bubble", "pierce", "frost", "blur", "magnet", "greed", "pulse", "bloom", "feast"},
	{"charm", "echo", "spark", "revive"},
}

func (p *player) pool() []string {
	var available []string
	for _, tier := range relics {
		for _, k := range tier {
			if k == "fire" && p.Fire >= 7 || k == "pack" && p.Capacity >= 5 || k == "sprint" && p.Speed >= 3 || k == "milk" && p.MaxHP >= 8 || p.has(k) {
				continue
			}
			available = append(available, k)
		}
	}
	return available
}

func (g *game) roll(p *player) {
	pool := p.pool()
	options := make([]string, 0, 3)
	for range 3 {
		var choices []string
		for _, k := range pool {
			if !slices.Contains(p.Options, k) {
				choices = append(choices, k)
			}
		}
		if len(choices) == 0 {
			choices = pool
		}
		tiers := []int{0, 0, 0, 1, 1, 2}
		if g.Floor%3 == 0 && len(options) == 0 {
			tiers = []int{2}
		}
		tier := relics[pick(g, tiers)]
		var matching []string
		for _, k := range choices {
			if slices.Contains(tier, k) {
				matching = append(matching, k)
			}
		}
		if len(matching) > 0 {
			choices = matching
		}
		key := pick(g, choices)
		options = append(options, key)
		i := slices.Index(pool, key)
		pool = slices.Delete(pool, i, i+1)
	}
	p.Options = options
}

func (g *game) choose(p *player, index int) {
	if g.Phase != "draft" || p.Chosen || p.Gone {
		return
	}
	if index == -1 && !p.Rerolled && p.Stars >= 3 && len(p.pool()) > 3 {
		p.Stars -= 3
		p.Rerolled = true
		g.roll(p)
		return
	}
	if index < 0 || index >= len(p.Options) {
		return
	}
	card := p.Options[index]
	switch card {
	case "fire":
		p.Fire++
	case "pack":
		p.Capacity++
	case "sprint":
		p.Speed++
	case "milk":
		p.MaxHP++
		p.HP = min(p.MaxHP, p.HP+2)
	case "rest":
		p.HP = p.MaxHP
		p.Shield = min(3, p.Shield+1)
	case "charge":
		p.Boost += 5
	case "guard":
		p.Shield = 3
	default:
		p.Cards = append(p.Cards, card)
	}
	p.Chosen = true
	g.advanceDraft()
}
func (g *game) advanceDraft() {
	if g.Phase != "draft" {
		return
	}
	for _, p := range g.Players {
		if !p.Chosen && !p.Gone {
			return
		}
	}
	g.Floor++
	g.startFloor()
}
