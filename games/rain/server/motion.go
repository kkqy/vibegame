package rain

import (
	"math"
	"slices"
)

const (
	gravity = 870
	abyss   = 525
)

func (m *stage) landing(at point, y float64, ignore int) int {
	index, top := -1, math.Inf(1)
	for i, tile := range m.Ground {
		if i != ignore && at.X >= tile.X-3 && at.X <= tile.X+tile.W+3 && at.Y <= tile.Y && y >= tile.Y && tile.Y < top {
			index, top = i, tile.Y
		}
	}
	return index
}
func (s *run) move(p *player, input, pressed int) bool {
	h, b, m := catalog.Heroes[p.Hero], s.Bag, s.stage
	dir := 0.0
	if input&right != 0 {
		dir++
	}
	if input&left != 0 {
		dir--
	}
	if p.Ride != 0 {
		if p.Dash != 0 || pressed&(jump|down|dash) != 0 {
			p.Ride, p.VX = 0, 0
		} else {
			a, z := m.Track[0], m.Track[1]
			p.VX = p.Ride * 270
			p.X = clamp(p.X+p.VX/60, a.X, z.X)
			p.Y = m.trackHeight(p.X)
			if p.X == a.X || p.X == z.X {
				p.Ride, p.VX = 0, 0
				p.Floor = m.landing(p.point, p.Y, -1)
			}
			return false
		}
	}
	jumped := false
	if dir != 0 && p.Dash == 0 {
		p.Face = dir
	}
	if pressed&dash != 0 && p.CD <= 0 && p.Dash == 0 {
		cd := 78.0
		if s.Tide == "watch" {
			cd = 39
		}
		p.CD = int(round(cd / (1 + float64(b["tail"])*.16)))
		p.Dash = 11
		p.Inv = max(16, p.Inv)
		if b["stone"] > 0 {
			p.shield(float64(4*b["stone"]), 60)
		}
		if b["flag"] > 0 && b["tail"] > 0 {
			p.Haste = 180
		}
		if m.Contract == 4 {
			s.Quest++
		}
		s.effect("dash", p.point, h.Color, "", p.Face, 0)
	}
	onLand := p.Floor >= 0
	if onLand {
		p.Coyote = 6
		p.Jumps = s.jumps()
		if input&down != 0 && pressed&(jump|down) != 0 {
			p.Through, p.Floor = p.Floor, -1
			p.Coyote, p.JumpBuffer = 0, 0
			p.Y += 2
			p.VY = 64
		}
	}
	if pressed&jump != 0 && input&down == 0 {
		p.JumpBuffer = 7
	}
	if p.Dash == 0 && p.JumpBuffer > 0 && (p.Coyote > 0 || p.Jumps > 0) {
		if p.Coyote == 0 {
			p.Jumps--
		}
		p.VY = -345 * (1 + .08*float64(min(6, b["spring"])))
		p.Floor = -1
		p.JumpBuffer, p.Coyote = 0, 0
		jumped = true
		color := h.Light
		if p.Jumps != 0 {
			color = "#9ef5ee"
		}
		s.effect("jump", p.point, color, "", 0, 0)
	}
	p.Coyote = max(0, p.Coyote-1)
	p.JumpBuffer = max(0, p.JumpBuffer-1)
	p.Boost = max(0, p.Boost-1)
	if p.Through >= 0 && p.Y > m.Ground[p.Through].Y+8 {
		p.Through = -1
	}
	if p.Dash > 0 {
		p.VX, p.VY = 522*p.Face, 0
		p.Dash--
	} else {
		speed := h.Speed
		if s.Rule == 6 {
			speed *= 1.25
		}
		speed *= 1 + min(.9, .09*float64(b["sole"]))
		if p.Slow > 0 {
			speed *= .58
		}
		accel := .32
		if onLand {
			accel = .55
		}
		p.VX += (dir*speed - p.VX) * accel
		fall := float64(gravity)
		if m.Weather == 2 {
			fall *= .75
		}
		p.VY = min(550, p.VY+fall/60)
		if p.Boost == 0 && slices.ContainsFunc(m.Sites, func(o site) bool { return o.Kind == "spring" && p.near(o.point, 17, 12) }) {
			p.VY = -581
			p.Boost = 52
			p.Jumps = s.jumps()
			s.effect("jump", p.point, "#6dffea", "", 0, 0)
		}
	}
	minX := 8.0
	if s.Phase == "boss" {
		minX = m.Goal - 319
	}
	p.X = clamp(p.X+p.VX/60, minX, m.Width-8)
	y := p.Y + p.VY/60
	p.Floor = m.landing(p.point, y, p.Through)
	if p.Floor >= 0 {
		block := m.Ground[p.Floor]
		p.Y, p.VY = block.Y, 0
		if block.Kind == "ground" && p.X > block.X+19 && p.X < block.X+block.W-19 {
			p.Spawn = p.point
		}
	} else {
		p.Y = max(24, y)
	}
	if p.Y > abyss {
		p.HP = max(1, p.HP-math.Ceil(p.Max*.1))
		p.point = p.Spawn
		p.VX, p.VY = 0, 0
		p.Inv, p.Through = 78, -1
		s.effect("text", p.point, "#ff9c79", "落水", 0, 0)
	}
	return jumped
}
