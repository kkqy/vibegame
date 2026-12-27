package rain

import (
	"math"
	"slices"
)

func (s *run) bullet(owner int, at point, angle, speed, damage float64, style, color string, ttl, pierce int, size, seek float64) {
	if owner < 0 && s.Tide == "watch" {
		speed *= .65
	}
	s.Bullets = append(s.Bullets, &bullet{point: at, ID: s.nextID(), Owner: owner, VX: math.Cos(angle) * speed, VY: math.Sin(angle) * speed,
		TTL: ttl, Damage: damage, Style: style, Pierce: pierce, Size: size, Color: color, Hits: []int{}, Seek: seek})
}
func (s *run) danger(shape string, at point, delay int, radius, damage float64, life, owner int) {
	s.Dangers = append(s.Dangers, &danger{point: at, ID: s.nextID(), Shape: shape, Time: delay, Radius: radius, Damage: damage, Life: life, Owner: owner})
}

func (s *run) advanceBullets() {
	// 命中遗物触发的新弹道也在本帧推进。
	for i := 0; i < len(s.Bullets); i++ {
		a := s.Bullets[i]
		a.TTL--
		if a.Style == "disc" && a.TTL <= 48 {
			if a.TTL == 48 {
				a.Hits = []int{}
			}
			owner := s.player(a.Owner)
			dx, dy := owner.X-a.X, owner.Y-12-a.Y
			d := math.Hypot(dx, dy)
			if d < 11 {
				a.TTL = 0
				continue
			}
			a.VX, a.VY = 485*dx/d, 485*dy/d
		}
		if a.Seek != 0 {
			if target := s.nearest(a.point, 315, 0); target != nil {
				speed := math.Hypot(a.VX, a.VY)
				rad := aim(a.point, target, 1)
				a.VX += (math.Cos(rad)*speed - a.VX) * a.Seek
				a.VY += (math.Sin(rad)*speed - a.VY) * a.Seek
			}
		}
		a.X += a.VX / 60
		a.Y += a.VY / 60
		if a.Owner < 0 {
			for _, p := range s.Players {
				if !p.living() || p.Inv > 0 || math.Hypot(a.X-p.X, a.Y-p.Y+10) > a.Size+8 {
					continue
				}
				s.hurt(p, a.Damage)
				if a.Style == "ice" {
					p.Slow = 93
				}
				a.TTL = 0
				break
			}
			continue
		}
		p := s.player(a.Owner)
		if p == nil {
			a.TTL = 0
			continue
		}
		for _, e := range s.Foes {
			if e.HP <= 0 || slices.Contains(a.Hits, e.ID) {
				continue
			}
			if math.Hypot(a.X-e.X, a.Y-e.Y+e.Size*.6) > a.Size+e.Size {
				continue
			}
			if a.Style == "toxin" {
				e.ignite(p.ID, 30, 9)
			}
			s.hit(p, e, a.Damage, a.Style != "spear")
			if a.Style == "hook" && !e.Boss && e.Elite == 0 && e.Size < 15 {
				e.X += (p.X - e.X) * .56
				e.Stun = max(e.Stun, 33)
				s.effect("line", p.point, "#87ffed", "", e.X, e.Y)
			}
			if a.Style == "bomb" {
				s.burst(p, a.point, 49, a.Damage*.53, "#ffb760", 0)
			}
			a.Pierce--
			if a.Pierce < 0 {
				a.TTL = 0
				break
			}
			a.Hits = append(a.Hits, e.ID)
		}
	}
	s.Bullets = slices.DeleteFunc(s.Bullets, func(b *bullet) bool {
		return b.TTL <= 0 || b.X <= -30 || b.X >= s.stage.Width+30 || b.Y >= 585 || b.Y <= -90
	})
}

func (s *run) advanceDangers() {
	for _, a := range s.Dangers {
		a.Time--
		if a.Time > 0 {
			continue
		}
		a.Life--
		if a.Owner >= 0 {
			p := s.player(a.Owner)
			if p == nil {
				a.Life = 0
				continue
			}
			switch a.Shape {
			case "turret", "beacon":
				interval := 15
				if a.Shape == "beacon" {
					interval = 8
				}
				if a.Life%interval == 0 {
					if e := s.nearest(a.point, a.Radius, 0); e != nil {
						s.bullet(p.ID, a.point, aim(a.point, e, 1), 380, a.Damage, "orb", catalog.Heroes[p.Hero].Light, 66, 1, 4, .12)
					}
				}
			case "pillar":
				s.effect("line", a.point, "#8fffe2", "", a.X, -36)
				for _, e := range s.Foes {
					if math.Abs(e.X-a.X) <= a.Radius+e.Size {
						s.hit(p, e, a.Damage, false)
					}
				}
			default:
				s.burst(p, a.point, a.Radius, a.Damage, catalog.Heroes[p.Hero].Color, 0)
			}
			continue
		}
		if a.Time == 0 {
			s.effect("blast", a.point, "#ff616b", "", a.Radius, 0)
		}
		for _, p := range s.Players {
			if !p.living() {
				continue
			}
			var close bool
			switch a.Shape {
			case "pillar":
				close = math.Abs(a.X-p.X) < a.Radius
			case "tide":
				close = math.Abs(p.Y-10-a.Y) < a.Radius+7
			case "shock":
				close = math.Abs(a.X-p.X) < a.Radius && math.Abs(p.Y-a.Y) < 23
			default:
				close = math.Hypot(a.X-p.X, a.Y-p.Y+8) < a.Radius
			}
			if close {
				s.hurt(p, a.Damage)
			}
		}
	}
	s.Dangers = slices.DeleteFunc(s.Dangers, func(a *danger) bool { return a.Life <= 0 })
}
