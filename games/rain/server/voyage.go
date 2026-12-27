package rain

import (
	"cmp"
	"fmt"
	"math"
	"slices"
	"strings"
	"time"
)

func newPlayer(v seat) *player {
	hp := catalog.Heroes[v.Hero].HP
	start := point{80, 372}
	return &player{seat: v, unit: unit{point: start, HP: hp, Max: hp, Face: 1}, Online: true, Jumps: 1, Through: -1, Inv: 60, Spawn: start}
}

func newRun(config voyage, seats []seat) *run {
	s := &run{voyage: config, RNG: rng{hashSeed(config.Seed)}, UID: 1, Depth: 1, stage: makeStage(config.Seed, config.Mode, 1, 0, false),
		Bag: map[string]int{}, Gold: 20, Level: 1, Visited: []int{}, Diary: []int{}, Replies: []int{}, Bestiary: []int{}, Loot: []string{},
		Stats: stats{Mastery: []int{}, Combos: []string{}}}
	if date, ok := strings.CutPrefix(config.Seed, "特派·"); ok {
		if d, err := time.Parse(time.DateOnly, date); err == nil {
			s.Rule = 1 + int((d.Unix()/86400%7+7)%7)
		}
	}
	for _, v := range seats {
		s.Players = append(s.Players, newPlayer(v))
	}
	s.enter()
	return s
}

func (s *run) enter() {
	m := s.stage
	s.Time, s.Quest, s.Progress, s.Charge, s.Trial = 0, 0, 0, 0, 0
	s.PausedTrial = 0
	s.Solved, s.VaultSeen, s.Relay, s.ReadNote = false, false, false, false
	s.Express, s.Offer = nil, nil
	s.Lights = 0
	if m.Vault != nil {
		s.Lights = m.Vault.Lights
	}
	s.Airmail, s.Found, s.Alerted, s.Lens = []int{}, []int{}, []int{}, []int{0, 0, 0}
	s.Station = station{Active: -1, Target: -1, Marks: []point{}}
	s.Foes, s.Drops, s.Dangers, s.Bullets = []*enemy{}, []pickup{}, []*danger{}, []*bullet{}
	s.FX, s.Notices = []effect{}, []notice{}
	s.Phase, s.NextSpawn = "roam", 213
	if s.T > 0 {
		s.Growth += s.Bag["seed"] * 15
		s.Gold += s.Bag["map"] * 35
	}
	s.Visited = appendUnique(s.Visited, m.Region)
	for i, p := range s.Players {
		p.point = point{54 + float64(i*33), m.Entrance}
		p.Spawn = p.point
		p.Max = catalog.Heroes[p.Hero].HP + float64(6*(s.Level-1)+22*s.Bag["heart"]+s.Growth)
		if p.HP == 0 {
			p.HP = p.Max * .5
		}
		p.HP = min(p.Max, p.HP+math.Ceil(p.Max*.25))
		p.VX, p.VY, p.Dash, p.Ride, p.Slow, p.Aurora, p.Active, p.Revive = 0, 0, 0, 0, 0, 0, 0, 0
		p.Volley, p.Floor, p.JumpBuffer, p.Boost, p.Ping, p.Skill, p.CD = 0, 0, 0, 0, 0, 0, 0
		p.Mark, p.Inv, p.Through = nil, 115, -1
	}
	if s.Rule != 0 && s.T == 0 {
		d := catalog.Dispatches[s.Rule]
		s.notify("特派 · "+d[0]+"　"+d[1], "#81ffe3", 445)
	}
	if s.Tide != "" {
		t := catalog.Tides[s.Tide]
		s.notify(t[0]+" · "+t[1], "#ffe09b", 330)
	}
	if m.Partner >= 0 {
		s.notify("双守卫 · "+catalog.Regions[m.Partner].Boss+"正赶往灯塔", "#ffc0aa", 460)
	}
	if s.Black {
		s.notify("黑帆航线 · 起点补给箱内有史诗或传说遗物", "#edbbff", 400)
	}
	weather := catalog.Weather[m.Weather]
	s.notify(weather[0]+" · "+weather[1], "#b7f4ff", 230)
}

func (s *run) focusSite(p *player) int {
	for i, o := range s.stage.Sites {
		if o.Kind == "spring" || o.Kind == "sail" && s.Phase != "clear" || o.Kind == "station" && s.Phase == "clear" || slices.Contains(s.Found, i) {
			continue
		}
		dx := 34.0
		if o.Kind == "lamp" {
			dx = 22
		}
		if p.near(o.point, dx, 29) {
			return i
		}
	}
	return -1
}

func (s *run) siteCost(o site) int {
	factor := 1.0
	if s.Tide == "map" {
		factor = .5
	}
	switch o.Kind {
	case "chest":
		base := s.cost([]int{0, 18, 31}[o.Value])
		return int(math.Ceil(float64(base) * factor * (1 - min(.72, float64(s.Bag["key"])*.12))))
	case "shop":
		base := s.cost([]int{16, 26, 40, 65}[catalog.Relics[o.Item].Grade])
		return int(math.Ceil(float64(base) * factor))
	}
	return 0
}

func (s *run) sail(detour int, black bool) {
	// 先按当前站位收完飞向队员的战后掉落，再切换地图。
	s.pickups(true)
	if detour == 0 && s.Mode == "story" && s.Depth == 5 {
		s.Phase = "won"
		return
	}
	if detour == 0 {
		s.Depth++
	}
	s.Detour, s.Black = detour, black
	s.stage = makeStage(s.Seed, s.Mode, s.Depth, detour, black)
	s.enter()
}
func melody(notes []int, sep string) string {
	var labels []string
	for _, i := range notes {
		labels = append(labels, catalog.Sounds[i])
	}
	return strings.Join(labels, sep)
}
func (s *run) beginFight(o site) {
	m := s.stage
	s.Phase = "boss"
	s.Express = nil
	s.Foes, s.Bullets, s.Dangers = []*enemy{}, []*bullet{}, []*danger{}
	// 敲钟会清场。战后可在原处接着挑战，已经结算的精英不再生成。
	if s.Trial > 0 {
		s.PausedTrial = s.Trial
		s.Found = slices.DeleteFunc(s.Found, func(i int) bool { return m.Sites[i].Kind == "trial" })
	}
	s.Trial = 0
	for i, p := range s.Players {
		p.point = point{o.X - 103 + float64(i*26), o.Y}
		p.Ride, p.VX, p.VY, p.Dash = 0, 0, 0, 0
		p.Spawn = p.point
		p.Mark, p.Ping, p.Inv = nil, 0, 78
	}
	boss := s.spawn(m.Region, o.X+126, o.Y-65, true, false)
	if m.Partner >= 0 {
		ally := s.spawn(m.Partner, o.X-191, o.Y-138, true, false)
		ally.CD = 160
		// 从第二场双守卫战起，副守卫抢先蓄力，仍保留完整的招式预警。
		if s.Depth >= 15 {
			ally.CD = 48
		}
		for _, e := range []*enemy{boss, ally} {
			e.Max = math.Ceil(e.Max * .68)
			e.HP = e.Max
		}
		s.notify("双守卫 · "+catalog.Regions[m.Region].Boss+"与"+catalog.Regions[m.Partner].Boss, "#ff9384", 148)
	} else {
		s.notify("守卫现身 · "+catalog.Regions[m.Region].Boss, "#ff9384", 148)
	}
}

// 队友确实能开启下一项选择或推进航程时，才按超时规则确认离线信使的选择。
func (s *run) resolveOffer() bool {
	if s.Offer == nil {
		return true
	}
	if s.player(s.Offer.Player).Online {
		return false
	}
	s.Offer.TTL = 0
	s.choose(0)
	return true
}

func (s *run) interact(p *player, index int) {
	m := s.stage
	o := m.Sites[index]
	value := o.Value
	if limit := s.relicLimit(o.Item); o.Kind == "shop" && limit > 0 && s.Bag[o.Item] >= limit {
		s.hint(catalog.Relics[o.Item].Name + "已达上限")
		return
	}
	price := s.siteCost(o)
	if s.Gold < price {
		s.notify(fmt.Sprintf("还差 %d 枚贝币", price-s.Gold), "#ffab8b", 185)
		return
	}
	switch o.Kind {
	case "express":
		if s.Express != nil {
			return
		}
		s.Express = &express{Until: s.T + catalog.ExpressRoutes[value].Seconds*60}
		s.notify("萤火专递 · 依次穿过金环，冲刺立即可用。队友可接力。", "#fff191", 280)
		s.effect("ring", o.point, "#fff191", "", 36, 0)
		return
	case "tram":
		p.Ride, p.Face = float64(value), float64(value)
		p.point = o.point
		p.VY, p.Dash, p.Coyote, p.JumpBuffer = 0, 0, 0, 0
		p.Floor, p.Through, p.Jumps = -1, -1, s.jumps()
		s.notify("经过金色邮包时按交互收取 · 跳跃可中途离开", "#aafff4", 176)
		return
	case "lamp":
		s.VaultSeen = true
		s.Lights ^= catalog.Wiring[value]
		color := "#e38779"
		if s.Lights&(1<<value) != 0 {
			color = "#8bffdf"
		}
		s.effect("ring", o.point, color, "", 22, 0)
		if s.Lights != 15 {
			s.hint("四灯全亮即可取图 · 每盏灯会带动左右相邻的灯")
			return
		}
		for i, o := range m.Sites {
			if o.Kind == "lamp" {
				s.Found = append(s.Found, i)
			}
		}
		s.Charts++
		s.Secrets++
		s.collect(s.reward(2))
		texts := []string{"第一张星图 · 海底还有一条邮路。", "第二张星图 · 把航线画在海底回信上。", "三张星图已集齐 · 带上海底回信，去找灯塔。", "灯阵复明 · 收到了灯塔的谢礼"}
		s.notify(texts[min(3, s.Charts-1)], "#93ffe2", 475)
		return
	case "sail":
		if s.resolveOffer() {
			s.sail(0, true)
		}
		return
	case "station":
		s.beginJob(index)
		return
	case "gate":
		switch {
		case s.Phase == "clear":
			if s.resolveOffer() {
				s.sail(0, false)
			}
		case s.Phase != "roam":
			return
		case s.Station.Active >= 0:
			s.hint("先完成邮站任务")
		case s.Station.Lit < s.stationGoal():
			s.hint(fmt.Sprintf("还需点亮 %d 座邮站", s.stationGoal()-s.Station.Lit))
		case s.resolveOffer():
			s.beginFight(o)
		}
		return
	case "relay":
		if !s.Relay {
			s.hint("引路灯未亮 · 先到达东边的渡口")
			return
		}
		for i, dest := range m.Sites {
			if i != index && dest.Kind == "relay" {
				p.point = dest.point
				p.VX, p.VY, p.Inv = 0, 0, 65
				s.effect("ring", p.point, "#78ecd8", "", 63, 0)
				break
			}
		}
		return
	case "secret":
		if !s.Solved {
			s.hint("出发地的谱子藏着暗门的旋律。")
		} else if s.Phase != "clear" {
			s.hint("门在共鸣。先击败守卫。")
		} else if s.resolveOffer() {
			s.sail(m.Hidden, false)
		}
		return
	case "note":
		s.ReadNote = true
		s.notify("潮音谱 · "+melody(m.Puzzle, " → ")+"　依次敲响沿途音钟", "#ede1ae", 600)
		return
	case "bell":
		if s.Solved {
			s.hint("暗潮之门已打开")
			return
		}
		s.effect("ring", o.point, "#80ffe5", catalog.Sounds[value], 39, 0)
		if value == m.Puzzle[s.Progress] {
			s.Progress++
			s.Solved = s.Progress == len(m.Puzzle)
			if s.Solved {
				s.notify("潮音和鸣 · 渡口以东出现了一扇门", "#a3ffdf", 379)
				s.Secrets++
			} else {
				s.hint(fmt.Sprintf("音钟共鸣 · %d / %d", s.Progress, len(m.Puzzle)))
			}
		} else {
			s.Progress = 0
			s.notify("走音了 · 从头演奏「"+melody(m.Puzzle, " → ")+"」", "#ffca96", 185)
		}
		return
	case "lens":
		if value == 0 {
			s.ReadNote = true
			s.notify("海面是一面镜子。把「"+melody(m.Puzzle[:3], "、")+"」的顺序倒过来。", "#baffed", 550)
			return
		}
		if s.Solved {
			return
		}
		s.Lens[value-1] = (s.Lens[value-1] + 1) % 3
		s.Solved = s.Lens[0] == m.Puzzle[2] && s.Lens[1] == m.Puzzle[1] && s.Lens[2] == m.Puzzle[0]
		s.effect("ring", o.point, "#a1fcee", catalog.Sounds[s.Lens[value-1]], 33, 0)
		if s.Solved {
			s.hint("回信匣已打开")
		} else {
			s.hint("星盘 · " + melody(s.Lens, "   "))
		}
		return
	case "altar":
		if !s.Solved {
			s.hint("起点的碑上倒映着三个字。")
			return
		}
		s.Letters++
		s.Secrets++
		s.collect("letter")
		s.notify(catalog.Regions[m.Region].Log, "#b0ffff", 580)
	case "diary":
		if !s.resolveOffer() {
			return
		}
		s.Diary = appendUnique(s.Diary, m.Region)
		replies := catalog.Replies[m.Region]
		s.Offer = &offer{Player: p.ID, Letter: new(m.Region), Items: []string{replies[0].Item, replies[1].Item}, TTL: 1800}
	case "well":
		if !slices.ContainsFunc(s.Players, func(q *player) bool {
			return q.HP > 0 && (q.HP < q.Max || s.Tide == "vial" && q.Shield < 80)
		}) {
			s.hint("暂时无需恢复，泉水留着稍后用")
			return
		}
		for _, ally := range s.Players {
			s.restore(ally, ally.Max*.45, true)
		}
	case "trial":
		s.Trial = cmp.Or(s.PausedTrial, 2)
		s.PausedTrial = 0
		for range s.Trial {
			s.spawnNear(p, true)
		}
	case "cache":
		s.Secrets++
		s.collect(o.Item)
	case "shop":
		s.collect(o.Item)
	case "shrine":
		if p.HP <= p.Max*.25 {
			s.hint("生命不足，无法献祭")
			return
		}
		p.HP -= math.Floor(p.Max * .25)
		s.collect(s.reward(1))
	case "chest":
		if !s.resolveOffer() {
			return
		}
		floor := max(0, value-1)
		if s.Black && value == 0 {
			floor = 2
		}
		s.offer(p.ID, floor, s.Bag["coin"])
		if m.Contract == 1 {
			s.Quest++
		}
		s.Stats.Chests++
		if s.Bag["stamp"] > 0 && s.Bag["key"] > 0 {
			s.Gold += 5
		}
		if s.Bag["wrap"] > 0 {
			for _, q := range s.Players {
				s.restore(q, float64(10*s.Bag["wrap"]), true)
				if s.Bag["cross"] > 0 {
					q.shield(15, 60)
				}
			}
		}
	}
	s.Gold -= price
	s.Found = append(s.Found, index)
}
