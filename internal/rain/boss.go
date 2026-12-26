package rain

import "math"

var patterns = [][]int{
	{0, 1, 2, 1}, {2, 3, 1, 4}, {4, 3, 5, 2}, {3, 6, 1, 3},
	{5, 0, 2, 1}, {6, 3, 2, 4}, {1, 6, 5, 4}, {0, 4, 6, 2},
	{6, 1, 4, 3, 5, 0}, {4, 2, 5, 6}, {0, 3, 6, 1},
}

// 半血招式在蓄力时就放出全部预警区域，玩家可以提前规划走位。
func (s *run) signature(e *enemy, p *player, y float64) {
	x := s.stage.Goal
	e.Move = 7
	e.windup(p, 65)
	s.notify(catalog.Regions[e.Kind].Boss+" · "+catalog.Signatures[e.Kind], "#ffac8c", 120)
	s.effect("ring", e.point, "#ff6558", "", 105, 0)
	switch e.Kind {
	case 0:
		for _, d := range []float64{-1, 1} {
			s.danger("shock", point{x + d*159, y}, 65, 131, 23, 15, -1)
		}
		s.danger("pillar", point{x, y}, 109, 51, 22, 11, -1)
	case 1:
		s.danger("tide", point{x, y - 11}, 65, 18, 19, 18, -1)
		s.danger("tide", point{x, y - 92}, 108, 22, 21, 17, -1)
	case 2:
		for i := -2; i <= 2; i++ {
			offset := 13.0
			if i%2 != 0 {
				offset = 63
			}
			s.danger("fire", point{x + float64(i*109), y - offset}, 65+8*max(i, -i), 39, 17, 132, -1)
		}
	case 3:
		for _, d := range []float64{-1, 1} {
			for i := range 3 {
				s.danger("pillar", point{x + d*float64(227-i*90), y}, 64+i*23, 22, 18, 11, -1)
			}
		}
	case 4:
		for i := -3; i <= 3; i++ {
			s.danger("fire", point{x + float64(i*79), y - 4}, 65+10*(3+i), 45, 19, 96, -1)
		}
	case 5:
		for i := -3; i <= 3; i++ {
			delay := 103
			if i%2 != 0 {
				delay = 65
			}
			s.danger("pillar", point{x + float64(i*76), y}, delay, 21, 20, 13, -1)
		}
	case 6:
		for i, dy := range []float64{0, 69, 143} {
			s.danger("shock", point{x, y - dy}, 66+i*26, 320, 21, 14, -1)
		}
	case 7:
		for i, dy := range []float64{27, 111, 195} {
			s.danger("tide", point{x, y - dy}, 65+i*18, 23, 17, 11, -1)
		}
	case 8:
		for i := range 8 {
			s.danger("pillar", point{x + e.Face*float64(i*73-258), y}, 61+i*12, 30, 23, 11, -1)
		}
		s.danger("tide", point{x, y - 9}, 126, 17, 24, 14, -1)
	case 9:
		for _, target := range s.living() {
			s.danger("pulse", point{target.X, target.Y - 12}, 65, 78, 22, 12, -1)
			s.danger("pulse", point{x*2 - target.X, y - 33}, 102, 73, 23, 12, -1)
		}
	case 10:
		s.danger("tide", point{x, y - 19}, 66, 31, 21, 18, -1)
		s.danger("tide", point{x, y - 164}, 66, 32, 21, 18, -1)
		s.danger("tide", point{x, y - 88}, 117, 42, 23, 22, -1)
	}
}

func (s *run) bossStep(e *enemy, p *player) {
	m := s.stage
	var y float64
	for _, o := range m.Sites {
		if o.Kind == "gate" {
			y = o.Y
			break
		}
	}
	if e.HP <= e.Max/2 && e.Phase == 1 {
		e.Phase, e.Cycle, e.Action, e.VX, e.VY = 2, 0, 0, 0, 0
		s.signature(e, p, y)
		return
	}
	rage := e.Phase == 2
	switch {
	case e.Action > 0:
		e.Action--
		e.X = clamp(e.X+e.VX/60, m.Goal-265, m.Width-36)
		e.Y = clamp(e.Y+e.VY/60, y-184, y)
		if e.Action == 0 {
			e.VX, e.VY = 0, 0
		}
	case e.Wind > 0:
		e.Wind--
		if e.Wind > 0 {
			return
		}
		if e.Move == 7 {
			e.CD = 72
			if e.Kind == 5 {
				s.spray(e, 12, 0, math.Pi/6, 129, 14, true)
			}
			return
		}
		a := math.Atan2(e.TY-e.Y+18, e.TX-e.X)
		switch e.Move {
		case 0:
			e.VX, e.VY = math.Cos(a)*425, math.Sin(a)*425
			e.Action = 35
			if rage {
				e.Action = 47
			}
		case 1:
			radius := 162.0
			if rage {
				radius = 205
			}
			s.danger("shock", point{e.TX, y}, 36, radius, 25, 14, -1)
			if rage {
				s.danger("pulse", point{e.TX, y - 99}, 51, 45, 17, 6, -1)
			}
		case 2:
			if rage {
				s.spray(e, 9, a, .215, 173, 16, false)
			} else {
				s.spray(e, 5, a, .215, 142, 16, false)
			}
		case 3:
			n := 12
			if rage {
				n = 18
			}
			s.spray(e, n, float64(e.Age)*.085, math.Pi*2/float64(n), 113, 14, e.Kind == 5)
		case 4:
			n := 2
			if rage {
				n = 3
			}
			types := catalog.Regions[e.Kind].Foes
			for i := range n {
				kind := types[s.RNG.index(len(types))]
				sy := y
				if flying(kind) {
					sy -= 100
				}
				s.spawn(kind, m.Goal+float64(i-1)*157, sy, false, false)
			}
		case 5:
			life := 62
			if rage {
				life = 135
			}
			for i := -2; i <= 2; i++ {
				s.danger("fire", point{e.TX + 80*float64(i), p.Y}, 34+9*(i+2), 34, 19, life, -1)
			}
		case 6:
			radius := 19.0
			if rage {
				radius = 25
			}
			for i := -1; i <= 1; i++ {
				s.danger("pillar", point{e.TX + 106*float64(i), y}, 42+8*(1+i), radius, 22, 14, -1)
			}
		}
		e.CD = 72
		if rage {
			e.CD = 44
			if e.Move != 2 {
				s.spray(e, 3, a, .33, 139, 12, false)
			}
		}
	default:
		e.Face = 1
		if p.X < e.X {
			e.Face = -1
		}
		hover := 80.0
		if e.Kind == 0 || e.Kind == 4 || e.Kind == 6 {
			hover = 20
		}
		dest := m.Goal + 142*math.Cos(float64(e.Age)*.018+float64(e.Kind))
		e.X += clamp(dest-e.X, -1.53, 1.53)
		e.Y += (y - hover - math.Sin(float64(e.Age)*.044)*16 - e.Y) * .051
		e.CD--
		if e.CD <= 0 {
			moves := patterns[e.Kind]
			if rage && e.Cycle == len(moves) {
				e.Cycle = 0
				s.signature(e, p, y)
				return
			}
			e.Move = moves[e.Cycle%len(moves)]
			e.Cycle++
			frames := 47
			if rage {
				frames = 35
			}
			e.windup(p, frames)
		}
	}
}
