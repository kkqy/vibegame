package bman

import "slices"

var vehicleNames = map[string]string{"bike": "疾风摩托", "drill": "钻头车", "skiff": "气垫艇"}

// 步行时踩到载具直接骑上，换乘则要停在道具上操作。两次换乘共用同一个冲刺冷却。
func (g *game) ride(p *player, cell int) {
	if p.Vehicle != "" && p.Until > g.Now {
		return
	}
	for i, item := range g.Vehicles {
		if item.Cell != cell || item.Kind == p.Vehicle || g.burning(cell) {
			continue
		}
		if p.Vehicle == "" {
			p = g.pickupWinner(p, cell, true)
			g.Vehicles = slices.Delete(g.Vehicles, i, i+1)
		} else {
			g.Vehicles[i].Kind = p.Vehicle
		}
		p.Vehicle = item.Kind
		g.emitAction(p, "ride", cell, vehicleNames[item.Kind])
		return
	}
}

func (g *game) canDrive(p *player, c int) bool {
	return g.canEnter(c) || p.Vehicle == "skiff" && g.Grid[c] == "~"
}

func (g *game) driveTime(p *player, dest int) int {
	duration := 7 - p.Speed
	switch p.Vehicle {
	case "bike":
		return duration - 1
	case "skiff":
		if g.Grid[dest] == "~" {
			return duration - 2
		}
	}
	return duration
}

// 陪练试算落点时不破箱，只有实际冲刺才改变地形。
func (g *game) dashTarget(p *player, cell, dir int) int {
	steps := 2
	if p.Vehicle == "bike" {
		steps = 4
	}
	dest := cell
	for i := 1; i <= steps; i++ {
		c := cell + offsets[dir]*i
		if edge(c) == 0 {
			break
		}
		tile := g.Grid[c]
		if p.Vehicle == "drill" && tile == "+" {
			return c
		}
		// 可以掠过炸弹，气垫艇还能越过一格断崖。这两处都不能落脚。
		if p.Vehicle == "skiff" && i == 1 && tile == "_" {
			continue
		}
		if g.canDrive(p, c) {
			dest = c
		} else if !walkable(tile) {
			break
		}
	}
	return dest
}
func (g *game) dash(p *player, cell, dir int) {
	if dir < 0 {
		dir = p.Face
	}
	cd, inv := 5*ticks, 16
	switch p.Vehicle {
	case "bike":
		inv = 12
	case "drill":
		cd = 6 * ticks
	}
	dest := g.dashTarget(p, cell, dir)
	if g.Grid[dest] == "+" {
		g.reveal([]int{dest}, p)
		g.forecastDirty = true
	}
	p.stand(dest)
	if g.Tutorial == "practice" && p.Vehicle == "bike" && dest != cell {
		g.Tutorial = "ride"
	}
	p.Face, p.Queued = dir, -1
	if p.has("blur") {
		cd, inv = cd/2, 27
	}
	p.Dash, p.DashFX, p.Inv = g.Now+cd, g.Now+9, max(p.Inv, g.Now+inv)
	g.emitAction(p, "dash", cell, "")
}
