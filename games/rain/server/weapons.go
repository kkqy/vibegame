package rain

import (
	"cmp"
	"math"
	"slices"
)

func (s *run) fire(p *player) {
	h := catalog.Heroes[p.Hero]
	target := s.nearest(p.point, 380, p.Face)
	at := point{p.X, p.Y - 12}
	angle := aim(at, target, p.Face)
	face := p.Face
	if target != nil {
		face = 1
		if target.X < p.X {
			face = -1
		}
	}
	if p.Dash == 0 {
		p.Face = face
	}
	// 正负号记录开火方向，绝对值是射击姿态的剩余帧数，不改变移动朝向。
	p.Anim = 6 * int(face)
	s.effect("spark", at, h.Light, "", math.Cos(angle), math.Sin(angle))
	power := h.Attack
	if p.Alt {
		power = catalog.Sidearms[p.Hero].Attack
		switch p.Hero {
		case 0:
			s.bullet(p.ID, at, angle, 455, power, "disc", h.Light, 77, 40, 8, 0)
		case 1:
			s.bullet(p.ID, at, angle, 438, power, "hook", h.Light, 42, 2, 7, 0)
		case 2:
			var others []*enemy
			for _, e := range s.Foes {
				if e != target && e.HP > 0 && e.distance(p.point) < 315 {
					others = append(others, e)
				}
			}
			slices.SortStableFunc(others, func(a, b *enemy) int { return cmp.Compare(a.distance(p.point), b.distance(p.point)) })
			for i := range 3 {
				var focus *enemy
				color := h.Light
				if i == 0 {
					focus = target
					color = h.Color
				} else if i <= len(others) {
					focus = others[i-1]
				}
				dir, seek := angle+.075, .055
				if focus != nil {
					dir, seek = aim(at, focus, p.Face), 0
				} else if i == 1 {
					dir = angle - .075
				}
				s.bullet(p.ID, at, dir, 457, power, "arrow", color, 51, 0, 3, seek)
			}
		case 3:
			x, y := p.X+p.Face*115, p.Y
			if target != nil {
				x, y = target.X, target.Y
			}
			s.bullet(p.ID, point{x, max(-70, y-151)}, math.Pi/2, 795, power, "bolt", h.Light, 32, 7, 12, 0)
		case 4:
			s.effect("slash", p.point, h.Light, "", float64(p.Shots%2*2-1), 0)
			if p.Shots%3 == 2 {
				s.effect("ring", p.point, h.Color, "", 102, 0)
				for _, e := range s.Foes {
					if p.distance(e.point) < 102 {
						s.hit(p, e, power*2, true)
					}
				}
				remote := s.nearest(p.point, 200, 0)
				if remote != nil && p.distance(remote.point) >= 102 {
					s.effect("line", at, h.Light, "", remote.X, remote.Y-8)
					s.effect("slash", remote.point, h.Color, "", -p.Face, 0)
					s.hit(p, remote, power*3, true)
				}
			} else {
				for _, e := range s.Foes {
					if p.distance(e.point) < 71 {
						s.hit(p, e, power, true)
					}
				}
			}
		case 5:
			for _, d := range []float64{-1, 1} {
				s.bullet(p.ID, at, angle+d*.72, 310, power, "bomb", h.Light, 87, 0, 5, .125)
			}
		}
	} else {
		switch p.Hero {
		case 0:
			s.bullet(p.ID, at, angle, 478, power, "shot", h.Light, 52, 0, 3, .075)
		case 1:
			for i := -2; i <= 2; i++ {
				s.bullet(p.ID, at, angle+.112*float64(i), 426, power, "shell", h.Light, 29, 0, 3, 0)
			}
		case 2:
			s.bullet(p.ID, at, angle, 540, power, "arrow", h.Light, 60, 5, 4, 0)
		case 3:
			s.bullet(p.ID, at, angle, 477, power, "arc", h.Light, 51, 0, 5, .055)
		case 4:
			s.effect("slash", p.point, h.Light, "", p.Face, 0)
			s.bullet(p.ID, at, angle, 360, power, "wave", h.Color, 25, 6, 13, 0)
			for _, e := range s.Foes {
				if p.distance(e.point) < 55 {
					s.hit(p, e, 15, false)
				}
			}
		case 5:
			s.bullet(p.ID, at, angle, 302, power, "bomb", h.Color, 70, 0, 5, .022)
		}
	}
	for i := range s.Bag["prism"] {
		s.bullet(p.ID, at, angle+float64(i%2*2-1)*(.19+.09*float64(i)), 390, power/2, "orb", "#76faff", 55, 0, 3, .12)
	}
}

func (s *run) weapons(p *player, input, pressed int, jumped bool) {
	h, b := catalog.Heroes[p.Hero], s.Bag
	at := point{p.X, p.Y - 12}
	if input&fire != 0 && p.Shot == 0 {
		speed := 1.0
		if s.Tide == "ribbon" && p.Floor < 0 {
			speed = 1.5
		}
		speed += .12 * float64(b["oil"])
		if p.Haste > 0 {
			speed += .6 * float64(b["flag"])
		}
		interval := float64(h.Interval)
		if p.Alt {
			interval = float64(catalog.Sidearms[p.Hero].Interval)
		}
		if s.Rule == 5 {
			interval *= 1.4
		}
		p.Shot = max(3, int(round(interval/speed)))
		s.fire(p)
		p.Shots++
		if p.Shots%5 == 0 {
			for range b["echo"] {
				s.fire(p)
			}
		}
	}
	if pressed&skill != 0 && p.Skill == 0 {
		cd := float64(h.CD)
		if s.Rule == 5 {
			cd *= .5
		}
		p.Skill = int(round(cd / (1 + .16*float64(b["gear"]))))
		if b["flag"] > 0 {
			p.Haste = 180
		}
		if s.stage.Contract == 3 {
			s.Quest++
		}
		s.effect("ring", p.point, h.Color, "", 37, 0)
		switch p.Hero {
		case 0:
			p.Volley = 11
		case 1:
			s.burst(p, p.point, 120, 118, h.Light, 98)
		case 2:
			angle := aim(at, s.nearest(p.point, 420, p.Face), p.Face)
			for i := -4; i <= 4; i++ {
				s.bullet(p.ID, at, angle+float64(i)*.15, 365, 18, "toxin", h.Light, 70, 2, 5, .065)
			}
		case 3:
			for _, e := range s.Foes {
				if p.distance(e.point) < 220 {
					s.hit(p, e, 95, false)
					if !e.Boss {
						e.Stun = max(e.Stun, 90)
					}
					s.effect("line", p.point, h.Light, "", e.X, e.Y)
				}
			}
		case 4:
			// 普攻可向身后出剑，突袭仍按移动方向。没有明确方向时沿用当前朝向。
			switch input & (left | right) {
			case left:
				p.Face = -1
			case right:
				p.Face = 1
			}
			p.Dash, p.Inv, p.Volley = 17, max(p.Inv, 29), 17
		case 5:
			s.danger("turret", p.point, 1, 261, 18, 377, p.ID)
		}
	}
	if p.Volley > 0 {
		if p.Hero == 0 && (p.Volley == 11 || p.Volley == 1) {
			angle := aim(at, s.nearest(p.point, 421, p.Face), p.Face)
			for i := -3; i <= 3; i++ {
				s.bullet(p.ID, at, angle+float64(i)*.14, 464, 17, "shot", h.Color, 55, 3, 4, .026)
			}
		}
		if p.Hero == 4 && p.Volley%4 == 1 {
			s.burst(p, p.point, 52, 43, h.Light, 0)
		}
		p.Volley--
	}
	if pressed&ult != 0 && p.Ult == 0 {
		cd := float64(h.Ult)
		if s.Tide == "battery" {
			p.Skill = 0
			cd *= .5
		}
		p.Ult = int(round(cd / (1 + .2*float64(b["battery"]))))
		if b["aurora"] > 0 {
			p.Aurora = 360
			if b["moon"] > 0 {
				p.Aurora = 540
			}
		}
		s.effect("ring", p.point, h.Light, "", 116, 0)
		s.effect("text", p.point, h.Light, h.Skills[2], 0, 0)
		for _, ally := range s.living() {
			if b["moon"] > 0 {
				s.restore(ally, .3*ally.Max*float64(b["moon"]), true)
			}
			if p.Hero == 1 {
				ally.shield(65, 110)
			}
			if p.Hero == 2 {
				s.restore(ally, .42*ally.Max, true)
			}
		}
		switch p.Hero {
		case 0:
			p.Active = 246
		case 1:
			s.burst(p, p.point, 214, 222, h.Color, 140)
		case 2:
			for i := range 30 {
				s.bullet(p.ID, at, float64(i)*math.Pi/15, 288, 19, "toxin", h.Light, 80, 2, 5, .066)
			}
		case 3:
			p.Active = 140
		case 4:
			p.Active = 150
		case 5:
			p.Active = 170
		}
	}
	if p.Active > 0 {
		if p.Hero == 0 && p.Active%10 == 0 {
			phase := float64(p.Active) / 17
			from := point{p.X + 26*math.Cos(phase), p.Y - 15 + 23*math.Sin(phase)}
			s.bullet(p.ID, from, aim(from, s.nearest(p.point, 340, 0), p.Face), 340, 16, "orb", h.Light, 71, 1, 4, .15)
		}
		if p.Hero == 3 && p.Active%20 == 0 {
			var target *enemy
			for _, e := range s.Foes {
				if e.HP > 0 && e.distance(p.point) < 326 && (target == nil || e.HP > target.HP) {
					target = e
				}
			}
			if target != nil {
				s.effect("line", target.point, h.Light, "", target.X, -60)
				s.burst(p, target.point, 64, 69, h.Color, 40)
			}
		}
		if p.Hero == 4 {
			// 传送、敲钟和落水会重新设置保护时间，轮舞期间仍要免受攻击。
			p.Inv = max(p.Inv, p.Active)
			if p.Active%9 == 0 {
				s.effect("slash", p.point, h.Light, "", float64(p.Active%2*2-1), 0)
				s.burst(p, p.point, 79, 34, h.Color, 0)
			}
		}
		if p.Hero == 5 && p.Active%14 == 0 {
			if e := s.nearest(p.point, 430, p.Face); e != nil {
				s.danger("missile", e.point, 20, 76, 39, 1, p.ID)
			}
		}
		p.Active--
	}
	if p.Aurora > 0 {
		if p.Aurora%45 == 0 {
			if e := s.nearest(p.point, 420, 0); e != nil {
				s.danger("pillar", e.point, 15, 34, float64(59*b["aurora"]), 1, p.ID)
			}
		}
		p.Aurora--
	}
	if b["rudder"] > 0 && p.Dash == 1 {
		angle := aim(at, s.nearest(p.point, 360, 0), p.Face)
		n := 3
		if b["saw"] > 0 {
			n = 6
		}
		for i := range n {
			s.bullet(p.ID, at, angle+(float64(i)-float64(n-1)/2)*.24, 307, float64(13*b["rudder"]), "feather", "#73fdde", 65, 0, 3, .1)
		}
	}
	if b["gun"] > 0 && s.T%35 == 0 {
		if e := s.nearest(p.point, 293, 0); e != nil {
			from := point{p.X - 17*p.Face, p.Y - 32}
			for i := range b["gun"] {
				s.bullet(p.ID, from, aim(from, e, 1)+float64(i)*.13, 315, 13, "orb", "#69f3ff", 60, 0, 3, .08)
			}
		}
	}
	if b["saw"] > 0 && p.Dash > 0 && p.Dash%6 == 0 {
		s.burst(p, p.point, 39, float64(80*b["saw"]), "#ffc36a", 0)
	}
	if s.Tide == "sun" && s.T%240 == 0 {
		s.burst(p, p.point, 185, 95, "#ffed9d", 50)
	}
	if b["sun"] > 0 && s.T%26 == 0 {
		s.burst(p, p.point, 68, float64(22*b["sun"]), "#ffc668", 0)
	}
	if b["wing"] > 0 && jumped {
		for i := range 8 {
			s.bullet(p.ID, at, float64(i)*math.Pi/4, 260, float64(9*b["wing"]), "feather", "#b2f0ff", 60, 0, 4, .12)
		}
	}
	if s.T%180 == 0 && b["tea"] > 0 {
		amount := 2 * b["tea"]
		if b["seed"] > 0 {
			amount += 6
		}
		s.restore(p, float64(amount), true)
	}
	if s.T%60 == 0 && b["letter"] > 0 {
		s.restore(p, float64(b["letter"]), false)
	}
	if s.T%480 == 0 && b["pearl"] > 0 {
		p.shield(float64(s.pearlCharge()), 60)
	}
}

func (s *run) pearlCharge() int {
	if s.Bag["plate"] > 0 {
		return 30 * s.Bag["pearl"]
	}
	return 15 * s.Bag["pearl"]
}
