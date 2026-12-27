package rain

import (
	"fmt"
	"math"
	"slices"
	"strconv"
)

func (p *player) downMessage() string {
	return fmt.Sprintf("%dP %s 倒下了 · 靠近并按住交互施救", p.ID+1, p.Name)
}

func (p *player) pingMessage(title string) string {
	return fmt.Sprintf("%dP %s · %s", p.ID+1, p.Name, title)
}

func (s *run) clearRescueNotices(p *player) {
	down, call := p.downMessage(), p.pingMessage("请求救援")
	s.Notices = slices.DeleteFunc(s.Notices, func(n notice) bool { return n.Text == down || n.Text == call })
}

func (s *run) revive(p *player, hp float64, inv int) {
	p.HP, p.Inv, p.Revive = hp, inv, 0
	// 旧存档也可能保留倒下前预按的跳跃。
	p.JumpBuffer = 0
	s.clearRescueNotices(p)
}

func (s *run) restore(p *player, amount float64, show bool) {
	if p.HP == 0 {
		return
	}
	before := p.HP
	added := amount * (1 + .3*float64(s.Bag["vial"]))
	if s.Rule == 7 {
		added *= 1.75
	}
	hp := before + added
	if s.Tide == "vial" && hp > p.Max {
		p.shield(math.Floor(hp-p.Max), 80)
	}
	p.HP = min(p.Max, hp)
	if show && p.HP-before >= 1 {
		s.effect("heal", p.point, "#84ffb0", "+"+strconv.Itoa(int(round(p.HP-before))), 0, 0)
	}
}

func (s *run) hurt(p *player, amount float64) {
	if p.Inv > 0 || !p.living() {
		return
	}
	b := s.Bag
	multiplier := (1 + .24*s.dangerLevel()) * catalog.Difficulties[s.Difficulty].Power
	if s.Rule == 1 {
		multiplier *= 1.5
	}
	if s.stage.Weather == 7 {
		multiplier *= 1.28
	}
	damage := max(1, round(amount*multiplier*math.Pow(.72, float64(b["anchor"]))-float64(2*b["plate"])))
	blocked := min(damage, p.Shield)
	before := math.Ceil(p.HP)
	p.HP = max(0, p.HP-(damage-blocked))
	p.Shield -= blocked
	p.Inv = 41 + 21*b["watch"]
	if blocked == damage {
		s.effect("down", p.point, "#8deafd", "盾−"+strconv.Itoa(int(damage)), 0, 0)
	} else {
		label := "−" + strconv.Itoa(int(before-math.Ceil(p.HP)))
		if blocked > 0 {
			label = "破盾 " + label
		}
		s.effect("down", p.point, "#ff696e", label, 0, 0)
	}
	if blocked > 0 && p.Shield == 0 && b["lens"] > 0 && b["stone"] > 0 {
		s.burst(p, p.point, 116, 62, "#8deafd", 68)
	}
	if b["flare"] > 0 {
		for i := range 6 {
			s.bullet(p.ID, p.point, float64(i)*math.Pi/3, 270, float64(16*b["flare"]), "orb", "#ff925c", 75, 0, 4, .09)
		}
	}
	if b["thorn"] > 0 {
		s.burst(p, p.point, 91, float64(45*b["thorn"]), "#ff928e", 0)
	}
	if p.HP <= 0 {
		p.Mark = nil
		p.Ping, p.Ride, p.VX, p.VY, p.Dash = 0, 0, 0, 0, 0
		p.Floor = s.stage.landing(p.point, abyss, -1)
		if p.Floor < 0 {
			p.point = p.Spawn
			p.Floor = s.stage.landing(p.point, p.Y, -1)
		} else {
			p.Y = s.stage.Ground[p.Floor].Y
		}
		p.Dead++
		p.Revive = 0
		s.notify(p.downMessage(), "#ff9d98", 185)
	}
}

func (s *run) nearest(at point, radius, face float64) *enemy {
	var target *enemy
	for _, e := range s.Foes {
		if e.HP <= 0 || e.Kind == 12 && !e.Boss && e.Wind > 12 {
			continue
		}
		d := math.Hypot(at.X-e.X, at.Y-e.Y+e.Size/2)
		if (e.X-at.X)*face < 0 {
			d *= 1.42
		}
		if d < radius {
			radius, target = d, e
		}
	}
	return target
}

// 同一目标的连续命中合并飘字，伤害和触发效果仍逐次计算。
func (s *run) impact(e *enemy, amount float64, crit bool, color string) {
	for i := range s.FX {
		f := &s.FX[i]
		if f.Target != e.ID || f.TTL <= 30 {
			continue
		}
		f.ID = s.nextID()
		prev, _ := strconv.Atoi(f.Label)
		f.Label = strconv.Itoa(prev + int(amount))
		if crit {
			f.Type, f.Color = "crit", "#ffcd56"
		}
		return
	}
	kind := "hit"
	if crit {
		kind, color = "crit", "#ffcd56"
	}
	s.FX = append(s.FX, effect{point: point{e.X, e.Y - e.Size}, ID: s.nextID(), Target: e.ID, Type: kind, Color: color, Label: strconv.Itoa(int(amount)), TTL: 42})
}

// 点燃和毒雨共用持续伤害。刷新时保留下一跳的时间和已有的更长效果。
func (e *enemy) ignite(owner, delay, count int) {
	if e.Burn > 0 {
		delay = (e.Burn-1)%30 + 1
	}
	if duration := delay + 30*(count-1); duration > e.Burn {
		e.Burn, e.BurnBy = duration, new(owner)
	}
}

func (s *run) leechLimited() bool {
	return s.Mode == "endless" && s.Depth >= 15
}

func (s *run) hit(p *player, e *enemy, base float64, proc bool) {
	if e.HP <= 0 {
		return
	}
	b := s.Bag
	distance := p.distance(e.point)
	far := b["sight"] > 0 && distance > 180
	chance := .05
	if far && b["scope"] > 0 {
		chance += .2
	}
	chance += .07 * float64(b["glass"])
	if b["wing"] > 0 && b["ribbon"] > 0 && p.Floor < 0 {
		chance += .25
	}
	crit := s.RNG.roll() < chance
	power := 1 + .11*float64(s.Level-1) + .12*float64(b["shell"]) + .35*float64(b["letter"])
	if p.Shield > 0 {
		power += .18 * float64(b["lens"])
	}
	if far {
		power += .24 * float64(b["sight"])
	}
	if distance < 110 {
		power += .25 * float64(b["blade"])
	}
	if p.Floor < 0 {
		power += .26 * float64(b["ribbon"])
	}
	if e.Elite > 0 || e.Boss {
		power += .25 * float64(b["flute"])
	}
	power += min(1, .05*float64(s.Gold/20)) * float64(b["crown"])
	if crit {
		power *= 2 + .6*float64(b["scope"])
		if b["spool"] > 0 {
			p.Skill = max(0, p.Skill-15*b["spool"])
			if b["glass"] > 0 {
				p.Ult = max(0, p.Ult-15)
			}
		}
	}
	if !e.Boss && e.Kind == 13 && e.Wind > 0 {
		power *= .3
	}
	if b["ember"] > 0 && b["frost"] > 0 {
		power *= 1.2
	}
	if s.stage.Weather == 7 {
		power *= 1.28
	}
	if s.Rule == 1 {
		power *= 1.5
	}
	if s.Rule == 4 && (e.Boss || e.Elite > 0) {
		power *= 1.35
	}
	damage := round(base * power)
	before := e.HP
	e.HP -= damage
	e.Credit, e.Hit = p.ID, 5
	if b["hammer"] > 0 && e.HP/e.Max < min(.25, float64(b["hammer"])*.1) {
		e.HP = 0
	}
	p.Damage += before - max(0, e.HP)
	if b["leech"] > 0 {
		drain := damage
		if s.leechLimited() {
			drain = min(damage, base*1.5)
		}
		s.restore(p, drain*.02*float64(b["leech"]), false)
	}
	s.impact(e, damage, crit, "#ffffff")
	if !proc {
		return
	}
	if b["frost"] > 0 {
		e.Slow = 60 * b["frost"]
	}
	if b["ember"] > 0 {
		e.ignite(p.ID, 25, 5)
	}
	p.Hits++
	if b["harpoon"] > 0 && p.Hits%7 == 0 {
		at := point{p.X, p.Y - 12}
		s.bullet(p.ID, at, aim(at, e, p.Face), 580, float64(53*b["harpoon"]), "spear", "#ffdf91", 62, 10, 6, 0)
	}
	interval := 4
	if b["battery"] > 0 {
		interval = 2
	}
	thunder := b["storm"] > 0 && p.Hits%interval == 0
	if thunder || p.Hero == 3 {
		count, power := 2, 10.0
		if thunder {
			count, power = 4, float64(36*b["storm"])
		}
		for _, other := range s.Foes {
			if e == other || other.HP <= 0 || other.distance(e.point) > 123 {
				continue
			}
			s.effect("line", e.point, "#a2efff", "", other.X, other.Y)
			s.hit(p, other, power, false)
			count--
			if count == 0 {
				break
			}
		}
	}
}

func (s *run) burst(p *player, at point, radius, power float64, color string, stun int) {
	s.effect("blast", at, color, "", radius, 0)
	for _, e := range s.Foes {
		if e.HP <= 0 || e.distance(at) > radius+e.Size {
			continue
		}
		s.hit(p, e, power, false)
		if !e.Boss {
			e.Stun = max(e.Stun, stun)
		}
	}
}
func aim(at point, target *enemy, face float64) float64 {
	if target != nil {
		return math.Atan2(target.Y-target.Size*.6-at.Y, target.X-at.X)
	}
	if face == 1 {
		return 0
	}
	return math.Pi
}
