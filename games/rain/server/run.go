package rain

import (
	"fmt"
	"math"
	"slices"
)

func (s *run) waves(allies []*player) {
	if len(allies) == 0 || s.Phase == "clear" {
		return
	}
	m := s.stage
	if s.Phase == "roam" {
		level := s.dangerLevel()
		if s.Time >= s.NextSpawn {
			s.NextSpawn = s.Time + max(65, int(round(215-19*level-float64(s.Difficulty*16))))
			// 追击邮袋太久时给队伍时间清场。照常计时，恢复后不补刷。
			chaseBreak := s.Station.Target >= 0 && slices.ContainsFunc(s.Foes, func(e *enemy) bool {
				return e.ID == s.Station.Target && e.Age >= 30*60 && e.Age < 45*60
			})
			if !chaseBreak && len(s.Foes) < 15+len(allies)*5 {
				n := min(5, 1+int(level/2)+s.RNG.index(len(allies)))
				if s.Rule == 2 {
					p := allies[s.RNG.index(len(allies))]
					s.spawn(1, p.X+133, p.Y-95, false, false)
				}
				for range n {
					s.spawnNear(allies[s.RNG.index(len(allies))], false)
				}
			}
		}
		for _, o := range m.Hazard {
			if (s.Time+int(o.X))%185 == 0 && slices.ContainsFunc(allies, func(p *player) bool { return p.near(o, 177, 167) }) {
				s.danger("pillar", o, 59, 18, 14, 14, -1)
			}
		}
	}
	if s.Time%297 == 0 {
		for _, p := range allies {
			switch m.Weather {
			case 1:
				s.danger("fire", p.point, 58, 36, 18, 132, -1)
			case 4:
				s.danger("pillar", p.point, 54, 23, 17, 12, -1)
			case 5:
				s.restore(p, 8, true)
			}
		}
	}
}

func (s *run) mark(p *player) {
	at, title, color := p.point, "在此集合", catalog.Heroes[p.Hero].Light
	if p.HP == 0 {
		title, color = "请求救援", "#ff9790"
	} else {
		if s.Phase == "boss" {
			title = "集中攻击"
		} else if p.Ride == 0 {
			if i := s.focusSite(p); i >= 0 {
				o := s.stage.Sites[i]
				at, title = o.point, catalog.SiteNames[o.Kind]
			}
		}
		p.Mark = &marker{at, title}
	}
	p.Ping = 300
	s.notify(p.pingMessage(title), color, 210)
	s.effect("ping", at, color, "", 0, 0)
}

func (s *run) takeParcel(p *player) {
	for i, x := range s.stage.Parcels {
		if math.Abs(x-p.X) > 56 || slices.Contains(s.Airmail, i) {
			continue
		}
		s.Airmail = append(s.Airmail, i)
		s.Gold += s.cost(8)
		s.effect("coin", p.point, "#ffce6f", fmt.Sprintf("空中邮包 %d / 3", len(s.Airmail)), 0, 0)
		if len(s.Airmail) == 3 {
			s.collect(s.reward(2))
			s.notify("空中邮路完工 · 三封信都赶上了末班车", "#ffda83", 185)
		}
		return
	}
}

func (s *run) finished() bool { return s.Phase == "won" || s.Phase == "lost" }

func (s *run) reviveOrLose() {
	if s.Bag["star"] == 0 {
		s.Phase = "lost"
		return
	}
	s.Waiting = 0
	s.Bag["star"]--
	if s.Bag["star"] == 0 {
		delete(s.Bag, "star")
	}
	for _, p := range s.Players {
		if p.HP == 0 {
			s.revive(p, math.Ceil(p.Max*.6), 145)
		}
	}
	s.notify("归航星发出光芒 · 全队复苏", "#ffe294", 185)
}

// 先救身边的人。倒在同一处时接着救，避免队友归队把已有进度清掉。
func (s *run) rescueTarget(p *player) *player {
	var target *player
	best := math.Inf(1)
	for _, q := range s.Players {
		if q.HP != 0 || !q.Online || !p.near(q.point, 45, 39) {
			continue
		}
		d := p.distance(q.point)
		if target == nil || d < best || d == best && q.Revive > target.Revive {
			target, best = q, d
		}
	}
	return target
}

func (s *run) step(controls, edges [4]int) {
	if s.finished() || !slices.ContainsFunc(s.Players, func(p *player) bool { return p.Online }) {
		return
	}
	if !slices.ContainsFunc(s.Players, (*player).living) && slices.ContainsFunc(s.Players, func(p *player) bool { return p.HP > 0 }) {
		s.Waiting++
		if s.Waiting >= 30*60 {
			s.reviveOrLose()
		}
		return
	}
	s.Waiting = 0
	s.T++
	s.Time++
	s.Notices = slices.DeleteFunc(s.Notices, func(n notice) bool { return n.Until <= s.T })
	for i := range s.FX {
		s.FX[i].TTL--
	}
	s.FX = slices.DeleteFunc(s.FX, func(f effect) bool { return f.TTL <= 0 })
	if len(s.FX) > 105 {
		s.FX = s.FX[len(s.FX)-105:]
	}
	if o := s.Offer; o != nil {
		o.TTL--
		if p := s.player(o.Player); p == nil || p.HP == 0 {
			o.TTL = 0
		}
		if o.TTL <= 0 {
			s.choose(0)
		}
	}
	// 所有人都按本帧开始时的倒地状态操作。读完按键再站起，避免把施救误当成开箱或敲钟。
	var healing [4]*player
	for _, p := range s.Players {
		input := controls[p.ID]
		pressed := (input &^ p.Input) | edges[p.ID]
		// 施救键到达前同伴可能已经站起来。保留按住施救，不把这次按下用在设施上。
		if input&rescueOnly != 0 {
			pressed &^= use
		}
		p.Input = input &^ (cursorMask | rescueOnly)
		if p.Ping > 0 {
			p.Ping--
			if p.Ping == 0 {
				p.Mark = nil
			}
		}
		if p.Online && pressed&ping != 0 && p.Ping <= 210 {
			s.mark(p)
		}
		if !p.living() {
			continue
		}
		for _, timer := range []*int{&p.Inv, &p.Skill, &p.Ult, &p.CD, &p.Shot, &p.Slow, &p.Haste} {
			if *timer > 0 {
				*timer--
			}
		}
		if p.Anim < 0 {
			p.Anim++
		} else if p.Anim > 0 {
			p.Anim--
		}
		if s.Offer != nil && s.Offer.Player == p.ID {
			p.Inv = max(2, p.Inv)
			s.choose(pressed)
			continue
		}
		if p.Ride != 0 {
			if pressed&use != 0 {
				s.takeParcel(p)
			}
		} else if q := s.rescueTarget(p); q != nil && input&use != 0 {
			if q.Revive < 74 {
				if q.Revive == 0 {
					s.clearRescueNotices(q)
				}
				healing[q.ID] = p
				q.Revive += 1 + .25*float64(s.Bag["wrap"])
			}
		} else if pressed&use != 0 && s.Phase != "boss" {
			if i := s.focusSite(p); i >= 0 {
				s.interact(p, i)
				if s.Time == 0 || s.Phase == "won" {
					return
				}
				// 只停下正在选择的人。开箱或拆信的当帧也要挡住随后结算的攻击。
				if s.Offer != nil && s.Offer.Player == p.ID {
					p.Inv = max(1, p.Inv)
					continue
				}
			}
		}
		jumped := s.move(p, input, pressed)
		s.weapons(p, input, pressed, jumped)
	}
	for _, p := range s.Players {
		if helper := healing[p.ID]; helper == nil {
			p.Revive = 0
		} else if p.Revive >= 74 {
			s.revive(p, math.Ceil(p.Max*.46), 126)
			helper.Rescues++
			if s.Bag["wrap"] > 0 && s.Bag["cross"] > 0 {
				for _, ally := range s.Players {
					ally.shield(15, 60)
				}
			}
			s.effect("revive", p.point, "#9dffce", "重新出发", 0, 0)
		}
	}
	allies := s.living()
	if v := s.stage.Vault; v != nil && !s.VaultSeen && slices.ContainsFunc(allies, func(p *player) bool { return p.near(v.point, 85, 28) }) {
		s.VaultSeen = true
		s.notify("发现藏星舱 · 拨动一盏灯会改变相邻灯。让四盏灯同时亮起。", "#acf8f3", 490)
	}
	s.advanceJobs(allies)
	s.waves(allies)
	// 精英掉海或跑远消失后，在挑战点附近的队员身边补齐。尚未结算的击败也计入现有数量。
	if s.Trial > 0 && len(allies) > 0 {
		missing := s.Trial
		for _, e := range s.Foes {
			if e.Elite != 0 {
				missing--
			}
		}
		if missing > 0 {
			i := slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "trial" })
			p := closest(s.stage.Sites[i].point, allies)
			for range missing {
				s.spawnNear(p, true)
			}
		}
	}
	s.advanceBullets()
	s.advanceFoes()
	s.advanceDangers()
	elite := s.Stats.Elite
	s.reap()
	if s.Trial > 0 {
		s.Trial -= s.Stats.Elite - elite
		if s.Trial <= 0 {
			item := s.reward(2)
			s.collect(item)
			s.notify("黑潮挑战成功 · "+catalog.Relics[item].Name, "#ffe59d", 185)
		}
	}
	s.pickups(false)
	if !slices.ContainsFunc(s.Players, func(p *player) bool { return p.HP > 0 }) {
		s.reviveOrLose()
	}
}
