package rain

import (
	"math"
	"slices"
)

var baseHP = []float64{38, 28, 41, 46, 32, 50, 110, 32, 69, 84, 78, 68, 71, 115, 86, 83}
var speeds = []float64{44, 40, 24, 42, 48, 44, 35, 56, 28, 41, 42, 31, 50, 34, 45, 42}
var delays = []int{70, 82, 107, 78, 83, 129, 156, 52, 137, 111, 116, 139, 105, 145, 137, 133}

func flying(kind int) bool { return slices.Contains([]int{1, 4, 5, 7, 10, 12, 14, 15}, kind) }
func (s *run) spawn(kind int, x, y float64, boss, rare bool) *enemy {
	level := s.dangerLevel()
	rate := .036
	if s.Rule == 4 {
		rate = .32
	}
	rate += .036*float64(s.Difficulty) + min(.25, level*.03)
	if s.stage.Weather == 6 {
		rate += .22
	}
	elite := 0
	if !boss && (rare || s.RNG.roll() < rate) {
		elite = 1 + s.RNG.index(3)
	}
	allies := float64(max(0, len(s.living())-1))
	base, team, size, cd := baseHP[kind]*(1+.41*level), 1+allies*.28, 10.0, 76
	if boss {
		base = 1720 + 540*level
		if kind == 8 {
			base += 1080
		}
		team, size = 1+allies*.83, 31
	} else {
		if kind == 6 || kind == 9 || kind == 13 {
			size = 15
		}
		if elite != 0 {
			size += 3
		}
		cd = 36 + s.RNG.index(58)
	}
	if s.Rule == 7 {
		base *= 1.3
	}
	hp := base * catalog.Difficulties[s.Difficulty].Life * team
	if elite != 0 {
		hp *= 2.1
	}
	hp = math.Ceil(hp * (1 + .065*level*level))
	e := &enemy{unit: unit{point: point{x, y}, HP: hp, Max: hp, Face: -1}, ID: s.nextID(), Kind: kind, Elite: elite, Boss: boss, CD: cd,
		TX: x, TY: y, Credit: -1, Size: size, Phase: 1}
	s.Foes = append(s.Foes, e)
	return e
}
func (s *run) spawnNear(p *player, rare bool) {
	types := catalog.Regions[s.stage.Region].Foes
	kind := types[s.RNG.index(len(types))]
	var ground, away []platform
	for _, o := range s.stage.Ground {
		d := math.Abs(o.X + o.W/2 - p.X)
		if o.Kind == "ground" && d < 420 {
			ground = append(ground, o)
			if d > 147 {
				away = append(away, o)
			}
		}
	}
	if len(away) > 0 {
		ground = away
	}
	tile := ground[s.RNG.index(len(ground))]
	x := clamp(tile.X+20+s.RNG.roll()*(tile.W-40), 20, s.stage.Width-20)
	if flying(kind) {
		tile.Y -= 65
	}
	s.spawn(kind, x, tile.Y, false, rare)
}
func (s *run) spray(e *enemy, count int, angle, spread, speed, power float64, ice bool) {
	at := point{e.X, e.Y - e.Size*.6}
	style, color, size := "enemy", "#ff5067", 4.0
	if ice {
		style, color = "ice", "#8adfff"
	}
	if e.Boss {
		size = 5
	}
	for i := range count {
		a := angle + (float64(i)-float64(count-1)/2)*spread
		s.bullet(-1, at, a, speed, power, style, color, 171, 0, size, 0)
	}
}
func (e *enemy) windup(p *player, frames int) { e.Wind, e.TX, e.TY = frames, p.X, p.Y-10 }

func (s *run) monsterStep(e *enemy, p *player) {
	d := p.distance(e.point)
	air, speed := flying(e.Kind), speeds[e.Kind]
	if e.Slow > 0 {
		speed *= .45
	}
	if e.Elite > 0 {
		speed *= 1.18
	}
	switch {
	case e.Action > 0:
		e.Action--
		if e.Kind == 10 && e.Action%9 == 0 {
			s.spray(e, 1, math.Atan2(p.Y-e.Y, p.X-e.X), 0, 188, 12, false)
		}
	case e.Wind > 0:
		e.VX = 0
		if air {
			e.VY = 0
		}
		e.Wind--
		if e.Wind == 0 {
			a := math.Atan2(e.TY-e.Y+6, e.TX-e.X)
			e.CD = delays[e.Kind]
			if e.Elite == 3 {
				s.danger("pillar", point{e.TX, e.TY}, 51, 15, 14, 6, -1)
			}
			switch e.Kind {
			case 0, 3, 9:
				e.VX = clamp((e.TX-e.X)*1.75, -218, 218)
				e.VY = -338
				if e.Kind == 0 {
					e.VY = -191
				}
				e.Action = 34
			case 1, 4, 13:
				e.VX = math.Cos(a) * 238
				if air {
					e.VY = math.Sin(a) * 238
				}
				e.Action = 43
				if e.Kind == 1 {
					e.Action = 23
				}
			case 2:
				s.spray(e, 1, a, 0, 159, 14, false)
			case 5:
				s.spray(e, 3, a, .26, 131, 13, false)
			case 6:
				s.danger("shock", e.point, 20, 77, 23, 10, -1)
			case 7:
				s.danger("pulse", e.point, 7, 53, 22, 1, -1)
				e.HP = 0
			case 8:
				for _, other := range s.Foes {
					if !other.Boss && other.HP > 0 && e.distance(other.point) < 156 {
						other.HP = min(other.Max, other.HP+other.Max*.24)
						s.effect("heal", other.point, "#a8ff94", "+", 0, 0)
					}
				}
			case 10:
				e.Action = 27
			case 11:
				s.danger("pillar", point{e.TX, e.TY}, 42, 19, 17, 9, -1)
			case 12:
				e.X, e.Y = e.TX-34*e.Face, e.TY
			case 14:
				s.spray(e, 8, a, math.Pi/4, 122, 12, true)
			case 15:
				s.danger("fire", point{e.TX, e.TY}, 40, 38, 17, 102, -1)
			}
		}
	default:
		ranged := slices.Contains([]int{2, 5, 8, 10, 11, 14, 15}, e.Kind)
		dx := p.X - e.X
		e.Face = 1
		if dx < 0 {
			e.Face = -1
		}
		limit, hover, reach := 7.0, 9.0, 147.0
		if ranged {
			limit, hover, reach = 117, 89, 276
		}
		e.VX = 0
		if math.Abs(dx) > limit {
			e.VX = e.Face * speed
		}
		if air {
			dy := p.Y - e.Y + math.Sin(float64(e.Age)*.046+float64(e.ID))*17 - hover
			e.VY = clamp(dy*1.6, -speed, speed)
		} else if e.VY == 0 && math.Abs(dx) > 12 {
			ahead := point{e.X + e.Face*11, e.Y}
			if e.Y-p.Y > 42 || s.stage.landing(ahead, e.Y+22, -1) < 0 {
				e.VY, e.VX, e.Action = -356, e.Face*139, 40
			} else if p.Y > e.Y+54 {
				e.Y += 3
			}
		}
		e.CD--
		frames := 24
		if e.Kind == 7 {
			reach, frames = 37, 36
		} else if e.Kind == 6 {
			reach = 74
		}
		if e.CD <= 0 && d < reach {
			e.windup(p, frames)
		}
	}
	e.X = clamp(e.X+e.VX/60, 8, s.stage.Width-8)
	if air {
		e.Y = clamp(e.Y+e.VY/60, 27, 488)
	} else {
		e.VY += float64(gravity) / 60
		index := s.stage.landing(e.point, e.Y+e.VY/60, -1)
		if index >= 0 {
			e.Y = s.stage.Ground[index].Y
			e.VY = 0
		} else {
			e.Y += e.VY / 60
		}
	}
}

func closest(at point, targets []*player) *player {
	best := targets[0]
	for _, p := range targets[1:] {
		if at.distance(p.point) <= at.distance(best.point) {
			best = p
		}
	}
	return best
}

func (s *run) advanceFoes() {
	targets := s.living()
	if len(targets) == 0 {
		return
	}
	for i := 0; i < len(s.Foes); i++ {
		e := s.Foes[i]
		if e.HP <= 0 {
			continue
		}
		e.Age++
		e.Hit = max(0, e.Hit-1)
		e.Slow = max(0, e.Slow-1)
		if e.Burn > 0 {
			e.Burn--
			if e.Burn%30 == 0 {
				damage := float64(6 * max(1, s.Bag["ember"]))
				// 普通命中会更新击败归属，持续伤害仍记给实际点燃或延长效果的队员。
				owner := e.Credit
				if e.BurnBy != nil {
					owner = *e.BurnBy
				}
				if p := s.player(owner); p != nil {
					p.Damage += min(damage, e.HP)
				}
				if e.Burn == 0 {
					e.BurnBy = nil
				}
				e.HP -= damage
				s.impact(e, damage, false, "#ff9669")
				if e.HP <= 0 {
					continue
				}
			}
		}
		if e.Stun > 0 {
			e.Stun--
			continue
		}
		target := closest(e.point, targets)
		if e.Boss {
			s.bossStep(e, target)
		} else {
			s.monsterStep(e, target)
		}
		if e.Elite == 1 && e.Age%91 == 0 {
			s.danger("fire", e.point, 18, 27, 11, 68, -1)
		}
		if e.Elite == 2 && e.Age%159 == 0 {
			s.spray(e, 6, float64(e.Age), math.Pi/3, 100, 9, true)
		}
		for _, p := range targets {
			if e.Age < 41 || math.Hypot(p.X-e.X, p.Y-10-e.Y+e.Size*.6) > e.Size+6 {
				continue
			}
			damage := 12.0
			if e.Boss {
				damage = 21
			} else if e.Elite > 0 {
				damage = 17
			}
			s.hurt(p, damage)
		}
	}
	s.Foes = slices.DeleteFunc(s.Foes, func(e *enemy) bool {
		return !e.Boss && e.ID != s.Station.Target && (e.Y >= 530 || !slices.ContainsFunc(targets, func(p *player) bool { return e.distance(p.point) < 770 }))
	})
}
