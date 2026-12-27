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

// 不含切片的战斗状态可以直接比较，选卡列表在广播时单独保存。
type playerState struct {
	Vehicle   string `json:"vehicle"`
	Fire      int    `json:"fire"`
	Capacity  int    `json:"capacity"`
	Speed     int    `json:"speed"`
	Shield    int    `json:"shield"`
	Boost     int    `json:"boost"`
	CharmAt   int    `json:"charmAt"`
	RegroupAt int    `json:"regroupAt"` // 0 未倒下，正数为可归队帧，-1 本关已归队
	DownCause string `json:"downCause,omitzero"`
	Killer    int    `json:"killer,omitzero"`
	Dash      int    `json:"dash"`
	DashFX    int    `json:"dashFx"`
	Score     int    `json:"score"`
	BaseScore int    `json:"baseScore"`
	Kills     int    `json:"kills"`
	Planted   int    `json:"planted"`
	Wins      int    `json:"wins"`
	Stars     int    `json:"stars"`
	AutoPick  int    `json:"autoPick,omitzero"`
	Gone      bool   `json:"gone"`
	Dir       int    `json:"dir"`
	Queued    int    `json:"queued"`
	Ack       int    `json:"ack"`
	AckTick   int    `json:"ackTick"`
}

type player struct {
	actor
	member
	playerState
	Cards   []string   `json:"cards"`
	Options []string   `json:"options"`
	Chosen  bool       `json:"chosen"`
	Skipped [][]string `json:"skipped,omitempty"`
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
	Cell      int   `json:"cell"`
	Owner     int   `json:"owner"`
	Time      int   `json:"time"`
	Power     int   `json:"-"`
	Charged   bool  `json:"charged,omitzero"`
	Boosted   bool  `json:"boosted,omitzero"`
	Trigger   int   `json:"trigger,omitzero"`
	Cells     []int `json:"cells,omitempty"`
	Secondary []int `json:"secondary,omitempty"`
}
type fire struct {
	Cells  []int  `json:"cells"`
	Owner  int    `json:"owner"`
	Start  int    `json:"start"`
	End    int    `json:"end"`
	Damage int    `json:"damage"`
	Kind   string `json:"kind,omitzero"` // 普通爆风留空，连爆、机关和余震在余火期间保留来源。
}
type warning struct {
	Cells []int  `json:"cells"`
	Time  int    `json:"time"`
	Kind  string `json:"kind"`
	Owner int    `json:"owner"`
}
type event struct {
	ID         int    `json:"id"`
	Type       string `json:"type"`
	Cell       int    `json:"cell"`
	Tick       int    `json:"tick"`
	Label      string `json:"label,omitempty"`
	Player     int    `json:"player,omitzero"`
	ScoreOwner int    `json:"scoreOwner,omitzero"`
	Points     int    `json:"points,omitzero"`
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
	Tutorial string                 `json:"tutorial,omitempty"`
	RNG      uint32                 `json:"rng"`
	Floor    int                    `json:"floor"`
	Cleared  int                    `json:"cleared"`
	Chapter  int                    `json:"chapter"`
	Modifier string                 `json:"modifier"`
	Phase    string                 `json:"phase"`
	Speed    int                    `json:"speed,omitzero"`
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
	Vehicles []drop                 `json:"vehicles"`
	Events   []event                `json:"events"`
	Serial   int                    `json:"serial"`

	forecastDirty bool
	spawnShift    int
	firstArena    int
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

func (g *game) emit(kind string, cell int, label string) *event {
	g.Serial++
	g.Events = append(g.Events, event{ID: g.Serial, Type: kind, Cell: cell, Tick: g.Now, Label: label})
	return &g.Events[len(g.Events)-1]
}

// 合作时标出实际操作者，避免把队友的动作听成自己的。竞技仍可听见对手的动作。
func (g *game) emitAction(p *player, kind string, cell int, label string) {
	e := g.emit(kind, cell, label)
	if !g.Solo && g.Mode != "pvp" {
		e.Player = p.ID
	}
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
func (p *player) resetInput() {
	p.Dir, p.Queued = -1, -1
	p.Ack, p.AckTick = 0, 0
}

func bonus(cond bool) int {
	if cond {
		return 1
	}
	return 0
}

func newGame(mode string, seats []*seat, seed uint32, start int, solo bool) *game {
	g := &game{Mode: mode, RNG: seed, Floor: start, Cleared: start - 1, Round: 1, Solo: solo}
	switch mode {
	case "tutorial":
		g.Mode, g.Tutorial = "story", "practice"
	case "driving", "dodge", "lights":
		g.Mode, g.Tutorial = "story", mode
	}
	hp := 4
	if mode == "pvp" {
		hp = 2
		// 竞技的开场选项是地图。随机只在开局抽一次，之后按同一顺序轮换。
		g.Floor, g.Cleared = 1, 0
		g.firstArena = start - 1
		if start == 0 {
			g.firstArena = int(g.random() * float64(len(arenas)))
		}
	}
	for _, s := range seats {
		g.Players = append(g.Players, &player{
			member: s.member, actor: actor{HP: hp, MaxHP: hp},
			playerState: playerState{
				Fire:     2 + bonus(g.Floor > 3) + bonus(s.Cat == 0),
				Capacity: 1 + bonus(g.Floor > 3) + bonus(s.Cat == 3),
				Speed:    bonus(s.Cat == 2), Shield: bonus(s.Cat == 1),
			},
			Cards: []string{},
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
	starts := corners
	if pvp {
		g.Chapter = (g.firstArena + g.Round - 1) % len(arenas)
		// 三个真人或两真人加一陪练时，各出生点面对的对手不对称。
		// 按开局时的真人席位轮换，放弃的空位也一起轮换。
		var humans []int
		for i, p := range g.Players {
			if !p.Bot {
				humans = append(humans, i)
			}
		}
		if n := len(humans); n == 3 || n == 2 && len(g.Players) == 3 {
			if g.Round == 1 {
				g.spawnShift = int(g.RNG>>8) % n
			}
			starts = slices.Clone(corners)
			for i, seat := range humans {
				spot := humans[(i+g.spawnShift+g.Round-1)%n]
				starts[seat] = corners[spot]
			}
		}
	}
	g.Modifier = "normal"
	if g.Mode == "endless" && g.Floor > 1 {
		g.Modifier = pick(g, []string{"rush", "rain", "rich", "armor", "dusk"})
		if g.Modifier == "rain" && g.Floor >= 10 {
			g.NextSky = g.Started + ticks*4
		}
	}
	g.Drops, g.Gates, g.Lamps = []drop{}, []int{}, []lamp{}
	g.Vehicles = []drop{}
	g.Warnings, g.Fires, g.Bombs, g.Enemies, g.Events = []warning{}, []fire{}, []bomb{}, []*enemy{}, []event{}
	active := 0
	for i, p := range g.Players {
		p.Vehicle = ""
		p.RegroupAt = 0
		p.DownCause, p.Killer = "", 0
		p.AutoPick = 0
		if p.Gone {
			continue
		}
		active++
		p.stand(starts[i])
		p.Face, p.Inv, p.Dash, p.DashFX, p.CharmAt = 2, g.Started+ticks, 0, 0, 0
		p.resetInput()
		p.Options, p.Chosen, p.Skipped = []string{}, false, nil
		if pvp {
			p.HP, p.BaseScore, p.Shield, p.Speed, p.Fire, p.Capacity = p.MaxHP, p.Score, 0, 0, 2, 2
		} else {
			p.HP = p.nextHP()
			p.Shield = p.nextShield()
		}
	}
	g.buildIsland()
	if g.Tutorial != "" {
		g.Phase, g.Started, g.Until = "play", 0, 0
		p := g.Players[0]
		p.Inv, p.Shield = 0, 0
		switch g.Tutorial {
		case "driving":
			// 只带载具技能，不能用炸弹跳过钻头车。
			g.Chapter, p.Face, p.Capacity = 1, 1, 0
		case "dodge":
			p.stand(2*width + 1)
			p.Face, p.Capacity, p.HP, p.MaxHP = 1, 0, 1, 1
			g.spawn("slime", 2*width+4, 1)
		case "lights":
			g.Chapter = 3
			p.stand(2*width + 1)
			p.Face, p.Capacity, p.HP, p.MaxHP = 1, 1, 1, 1
			g.spawn("boss", 2*width+5, 1)
		}
		return
	}
	if pvp {
		// 各出生点面朝直行三格的首车，不按方向闪避也能沿取车路线起步。
		for _, p := range g.Players {
			for dir, d := range offsets {
				if slices.ContainsFunc(g.Vehicles, func(v drop) bool { return v.Cell == p.Cell+3*d }) {
					p.Face = dir
					break
				}
			}
		}
		return
	}
	boss := g.Floor%3 == 0
	if boss {
		g.spawn("boss", (height/2)*width+width/2, 3+g.Chapter+(active-1)*2+g.Floor/12)
	}
	count := min(13, 3+int(float64(g.Floor)*.55)+active-1) - 2*bonus(boss)
	var available []int
	for c, v := range g.Grid {
		if !walkable(v) || slices.Contains(g.Gates, c) || slices.ContainsFunc(g.Lamps, func(l lamp) bool { return l.Cell == c }) ||
			slices.ContainsFunc(g.Vehicles, func(item drop) bool { return item.Cell == c }) {
			continue
		}
		if boss && distance(c, g.Enemies[0].Cell) <= 1 {
			continue
		}
		if !slices.ContainsFunc(g.Players, func(p *player) bool { return !p.Gone && distance(p.Cell, c) < 5 }) {
			available = append(available, c)
		}
	}
	types := []string{"slime", "bat", "beetle", "wisp", "ghost"}
	for n := range min(count, len(available)) {
		i := int(g.random() * float64(len(available)))
		cell := available[i]
		available = slices.Delete(available, i, i+1)
		kind := pick(g, types[:min(5, 1+g.Floor/2)])
		armor := bonus(g.Modifier == "armor") + ((g.Floor-1)/12+n%2)/2
		g.spawn(kind, cell, 1+bonus(kind == "beetle")+armor)
	}
}

func (g *game) spawn(kind string, cell, hp int) {
	g.Serial++
	attack := g.Started + ticks*(3+int(g.random()*3))
	if kind == "boss" && g.furnaceMeteors() {
		attack = g.Started + 2*ticks
	}
	g.Enemies = append(g.Enemies, &enemy{actor: actor{Cell: cell, To: cell, Face: 2, HP: hp, MaxHP: hp}, ID: g.Serial, Kind: kind,
		Attack: attack, Move: g.Started + int(g.random()*32)})
}

var relics = [][]string{
	{"fire", "pack", "sprint", "milk", "rest", "charge", "guard"},
	{"bubble", "pierce", "frost", "blur", "magnet", "greed", "pulse", "bloom", "feast"},
	{"charm", "echo", "spark", "revive"},
}

func (p *player) nextHP() int {
	if p.HP == 0 {
		return min(2, p.MaxHP)
	}
	return p.HP
}

func (p *player) nextShield() int {
	return min(3, p.Shield+bonus(p.has("bubble")))
}

func (p *player) offered(key string) bool {
	return slices.Contains(p.Options, key) || slices.ContainsFunc(p.Skipped, func(cards []string) bool {
		return slices.Contains(cards, key)
	})
}

func (g *game) pool(p *player) []string {
	// 以下遗物此时都只能为下一关补一层盾。已有选项优先，避免花星屑换回同样的收益。
	shield := p.nextShield()
	var oneShield []string
	if shield >= 2 {
		oneShield = append(oneShield, "guard")
	}
	if p.HP == p.MaxHP {
		oneShield = append(oneShield, "rest")
	}
	if g.Mode == "story" && g.Floor == 11 && !p.has("bubble") {
		oneShield = append(oneShield, "bubble")
	}
	keep := ""
	if shield < 3 && len(oneShield) > 0 {
		keep = oneShield[0]
		if i := slices.IndexFunc(oneShield, p.offered); i >= 0 {
			keep = oneShield[i]
		}
	}
	var available []string
	for _, tier := range relics {
		for _, k := range tier {
			if k != keep && slices.Contains(oneShield, k) {
				continue
			}
			// 闯关第二关的怪物只有一血。
			if k == "charge" && g.Mode == "story" && g.Floor == 1 {
				continue
			}
			if k == "fire" && p.Fire >= 7 || k == "pack" && p.Capacity >= 5 || k == "sprint" && p.Speed >= 3 || k == "milk" && p.MaxHP >= 8 || p.has(k) {
				continue
			}
			available = append(available, k)
		}
	}
	return available
}

// 已保存的候选可能还含有现在不会抽到的遗物，刷新前直接检查有没有新选项。
func (g *game) hasAlternatives(p *player) bool {
	return len(p.Skipped) < 2 && slices.ContainsFunc(g.pool(p), func(k string) bool { return !p.offered(k) })
}

func (g *game) roll(p *player) {
	pool := g.pool(p)
	options := make([]string, 0, 3)
	for range min(3, len(pool)) {
		var choices []string
		for _, k := range pool {
			if !p.offered(k) {
				choices = append(choices, k)
			}
		}
		// 无尽后期新遗物不够三件时，先从第一组补齐，尽量不重复刚刚换掉的牌。
		if len(choices) == 0 && len(p.Skipped) == 2 {
			for _, k := range pool {
				if !slices.Contains(p.Options, k) {
					choices = append(choices, k)
				}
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
	// 第二次刷新给低血队员留一项补给。先找没出现过的，补给都见过时才放回午睡。
	if len(p.Skipped) == 2 && p.needsSupply() && !slices.ContainsFunc(options, func(k string) bool { return p.supply(k) > 0 }) {
		key := "rest"
		for _, k := range pool {
			if !p.offered(k) && p.supply(k) > 0 {
				key = k
				break
			}
		}
		options[len(options)-1] = key
	}
	p.Options = options
	p.AutoPick = g.timeoutPick(p)
}

func (p *player) needsSupply() bool {
	return p.nextHP()+p.nextShield() <= 3 && !p.has("revive")
}

func (p *player) supply(key string) int {
	switch key {
	case "milk":
		// 倒下后本来就会恢复两点生命，牛奶只提高上限。
		return min(p.MaxHP+1, p.HP+2) - p.nextHP()
	case "rest":
		return p.MaxHP - p.nextHP() + 1
	case "guard":
		return 3 - p.nextShield()
	case "bubble":
		return 1
	case "revive":
		return 3
	}
	return 0
}

// 低血队员超时才优先补给。同收益保留先出现的一件，不改变手选次序。
func (g *game) timeoutPick(p *player) int {
	if g.Solo || !p.needsSupply() {
		return 0
	}
	index, best := 0, 0
	for i, key := range p.Options {
		if gain := p.supply(key); gain > best {
			best, index = gain, i
		}
	}
	return index
}

func (g *game) choose(p *player, index int) bool {
	if g.Phase != "draft" || p.Chosen || p.Gone {
		return false
	}
	// -1 和 -2 分别对应两次刷新，每次只接受玩家眼前这一组的价格。
	roll := len(p.Skipped) + 1
	if index == -roll && p.Stars >= 3*roll && g.hasAlternatives(p) {
		p.Stars -= 3 * roll
		p.Skipped = append(p.Skipped, p.Options)
		g.roll(p)
		return true
	}
	if index < 0 || index >= len(p.Options) {
		return false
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
	return true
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
