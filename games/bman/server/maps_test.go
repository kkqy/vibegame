package bman

import (
	"slices"
	"testing"
)

func walkingSteps(g *game, start, blocked int) [width * height]int {
	var steps [width * height]int
	for i := range steps {
		steps[i] = -1
	}
	queue := []int{start}
	steps[start] = 0
	for i := 0; i < len(queue); i++ {
		for _, d := range offsets {
			c := queue[i] + d
			if c != blocked && steps[c] < 0 && g.canEnter(c) && !slices.Contains(g.Gates, c) {
				queue = append(queue, c)
				steps[c] = steps[queue[i]] + 1
			}
		}
	}
	return steps
}

// 不拆箱、不借载具和传送门也能走到所有陆地，避免刷出无法交战的怪物。
func checkRoutes(t *testing.T, g *game) {
	t.Helper()
	steps := walkingSteps(g, width*height/2, -1)
	for c, tile := range g.Grid {
		if edge(c) == 0 && tile != "_" {
			t.Fatalf("第 %d 关外围不应允许落脚", g.Floor)
		}
		if walkable(tile) && steps[c] < 0 && !slices.Contains(g.Gates, c) {
			t.Fatalf("%s 第 %d 关第 %d 回合封圈 %d 后，无法步行到 (%d,%d)", g.Mode, g.Floor, g.Round, g.Ring, c%width, c/width)
		}
		if (tile == "~" || slices.Contains(g.Gates, c)) && !slices.ContainsFunc(offsets, func(d int) bool { return steps[c+d] >= 0 }) {
			t.Fatalf("%s 第 %d 关第 %d 回合，水道或传送门 (%d,%d) 不临陆地", g.Mode, g.Floor, g.Round, c%width, c/width)
		}
	}
	for _, v := range g.Vehicles {
		if steps[v.Cell] < 0 || !g.canEnter(v.Cell) {
			t.Fatalf("载具 %s 在不可达或已封锁的格子 %d", v.Kind, v.Cell)
		}
	}
	if g.Ring > 0 {
		return
	}
	for _, kind := range []string{"bike", "drill", "skiff"} {
		if !slices.ContainsFunc(g.Vehicles, func(v drop) bool { return v.Kind == kind }) {
			t.Fatalf("第 %d 关第 %d 回合没有 %s", g.Floor, g.Round, kind)
		}
	}
	for _, start := range corners {
		// 初始步速每格 7 帧，走 5 格才取车会错过开局 30 帧保护。
		fromSpawn := walkingSteps(g, start, -1)
		if g.Mode == "story" && g.Floor > 1 && g.Floor%3 == 1 {
			// 章节倒数提示按地图翻转，先沿外沿走两格，第三步直走或转向取车。
			i := slices.IndexFunc(g.Vehicles, func(v drop) bool { return distance(start, v.Cell) == 3 })
			if i < 0 || fromSpawn[g.Vehicles[i].Cell] != 3 {
				t.Fatalf("第 %d 关从 %d 按提示走三格无法取车", g.Floor, start)
			}
			v := g.Vehicles[i]
			if v.Kind == "skiff" {
				d := (v.Cell - start) / 3
				if d != 1 && d != -1 || g.Floor < 10 && g.Grid[v.Cell+d] != "~" {
					t.Fatalf("第 %d 关从 %d 沿水平方向取艇的路线不通", g.Floor, start)
				}
			}
		}
		if !slices.ContainsFunc(g.Vehicles, func(v drop) bool { return fromSpawn[v.Cell] <= 4 }) ||
			slices.ContainsFunc(g.Vehicles, func(v drop) bool { return fromSpawn[v.Cell] < 3 }) {
			t.Fatalf("%s 第 %d 关从出生点 %d 走三至四格应能取车", g.Mode, g.Floor, start)
		}
		for _, d := range offsets {
			if edge(start+d) > 0 && (!g.canEnter(start+d) || !g.canEnter(start+2*d)) {
				t.Fatalf("出生点 %d 没有预留两格冲刺通路", start)
			}
		}
	}
}

func TestCorridorSkiffRoutes(t *testing.T) {
	// 第五关右侧水格的左、下方都刷出岩石。左艇可驶进潮汐门，右艇仍能向上靠岸。
	g := newGame("story", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}, {member: member{ID: 3}}}, 709, 5, false)
	const water = 2*width + 10
	if g.Grid[water-1] != "#" || g.Grid[water+width] != "#" {
		t.Fatal("未覆盖水道两侧有岩石的布局")
	}
	for g.Phase == "count" {
		g.step()
	}
	left, right := g.Players[0], g.Players[2]
	drive := func(a, b, frames int) {
		g.input(left, a, "")
		g.input(right, b, "")
		for range frames {
			g.step()
		}
	}
	drive(1, 3, 14)
	drive(2, 2, 7)
	drive(1, 3, 5)
	for _, p := range []*player{left, right} {
		if p.Vehicle != "skiff" || g.Grid[p.at(g.Now)] != "~" || p.Inv <= g.Now {
			t.Fatalf("玩家 %d 应在开局保护结束前拾艇下水", p.ID)
		}
	}
	drive(1, 0, 8)
	if left.at(g.Now) != g.Gates[1] || right.at(g.Now) != water-width {
		t.Fatal("水道应能通往传送门或岸上")
	}
}

// 钻头车旁有木箱，气垫艇旁有水道或能跳过的窄崖。
func checkVehicleTerrain(t *testing.T, g *game) {
	t.Helper()
	for _, v := range g.Vehicles {
		if v.Kind == "bike" {
			continue
		}
		p := &player{}
		p.Vehicle = v.Kind
		useful := false
		for dir, d := range offsets {
			tile := g.Grid[v.Cell+d]
			target := g.dashTarget(p, v.Cell, dir)
			if v.Kind == "drill" && tile == "+" && target == v.Cell+d ||
				v.Kind == "skiff" && (tile == "~" || tile == "_" && target == v.Cell+2*d) {
				useful = true
				break
			}
		}
		if !useful {
			t.Fatalf("第 %d 关 %d 处的 %s 旁没有可用地形", g.Floor, v.Cell, v.Kind)
		}
	}
}

func TestIslandRoutes(t *testing.T) {
	seats := []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}, {member: member{ID: 3}}, {member: member{ID: 4}}}
	for seed := range 24 {
		for n := range 24 {
			mode := "story"
			if n >= 12 {
				mode = "endless"
			}
			g := newGame(mode, seats, uint32(seed)*123456789, n+1, false)
			checkRoutes(t, g)
			if n >= 12 {
				checkVehicleTerrain(t, g)
			}
			if len(g.Gates) != 2*bonus(g.Chapter == 1 || g.Chapter == 3) || len(g.Lamps) != 2*bonus(g.Floor%12 == 0) {
				t.Fatalf("第 %d 关缺少传送门或灯", g.Floor)
			}
			for _, l := range g.Lamps {
				if !g.canEnter(l.Cell) || !slices.ContainsFunc(offsets, func(d int) bool { return g.canEnter(l.Cell + d) }) {
					t.Fatalf("第 %d 关灯旁无处放弹", g.Floor)
				}
				if !slices.ContainsFunc([]int{-width - 1, -width + 1, width - 1, width + 1}, func(d int) bool {
					return g.Grid[l.Cell+d] == "s"
				}) {
					t.Fatalf("第 %d 关的金灯 %d 不能从斜角星纹台点亮", g.Floor, l.Cell)
				}
			}
			for _, e := range g.Enemies {
				if !g.canEnter(e.Cell) || slices.Contains(g.Gates, e.Cell) || slices.ContainsFunc(corners, func(c int) bool { return distance(c, e.Cell) < 5 }) {
					t.Fatalf("第 %d 关刷怪位置无效 %d", g.Floor, e.Cell)
				}
			}
			if g.Floor%3 == 0 {
				boss := g.Enemies[0]
				if boss.Kind != "boss" || !slices.ContainsFunc(offsets, func(d int) bool { return g.canEnter(boss.Cell + d) }) {
					t.Fatalf("第 %d 关首领无法移动", g.Floor)
				}
				g.cast(boss, corners[0])
				for _, c := range g.Warnings[0].Cells {
					if blocksBlast(g.Grid[c]) {
						t.Fatalf("第 %d 关首领技能落在场外或岩石上", g.Floor)
					}
				}
			}
		}
	}
}

func TestArenaAfterSeals(t *testing.T) {
	pickups := make([][2]bool, len(arenas))
	for seed := range 24 {
		g := newGame("pvp", []*seat{{member: member{ID: 1}}, {member: member{ID: -10, Bot: true}}}, uint32(seed)*123456789, 1, false)
		for round := 1; round <= 4; round++ {
			g.Round = round
			g.startFloor()
			var items [width * height]string
			for _, v := range g.Vehicles {
				items[v.Cell] = v.Kind
			}
			for i, d := range []int{1, width} {
				if items[corners[0]+3*d] != "" {
					pickups[g.Chapter][i] = true
				}
			}
			for c, tile := range g.Grid {
				x, y := c%width, c/width
				mirror := min(y, height-1-y)*width + min(x, width-1-x)
				if tile != g.Grid[mirror] || items[c] != items[mirror] {
					t.Fatalf("第 %d 回合竞技场不对称", round)
				}
				// 即使有一颗炸弹堵在路上，仍应能从出生区绕到中心。
				if c == mirror && c != corners[0] && c != width*height/2 && walkable(tile) &&
					walkingSteps(g, width*height/2, c)[corners[0]] < 0 {
					t.Fatalf("第 %d 回合封住 (%d,%d) 后无法离开出生区", round, x, y)
				}
			}
			checkRoutes(t, g)
			checkVehicleTerrain(t, g)
			bot := g.Players[1]
			g.Phase = "play"
			g.practice(0)
			g.movePlayers()
			if bot.Vehicle != "" || bot.Cell == bot.To || !g.canEnter(bot.To) || bot.Until-g.Now != 7 {
				t.Fatal("陪练应和玩家一样步行出发")
			}
			for range 5 {
				g.Now = g.NextRing
				g.hazards()
				g.Now = g.Warnings[0].Time
				g.explode()
				checkRoutes(t, g)
			}
		}
	}
	for i, routes := range pickups {
		if !routes[0] || !routes[1] {
			t.Fatalf("竞技场 %d 没有同时覆盖横向和纵向取车路线", i+1)
		}
	}
}

func TestArenaStarLandingEscape(t *testing.T) {
	seats := []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}, {member: member{ID: 3}}}
	g := newGame("pvp", seats, 1, 4, false)
	for g.Phase == "count" {
		g.step()
	}
	a, b := g.Players[0], g.Players[2]
	advance := func(frame int) {
		for g.Now < g.Started+frame {
			g.step()
		}
	}
	// 两艇向中间抢桥。一方先起跳，在桥心放弹，另一方晚五帧落地。
	g.input(a, 1, "")
	g.input(b, 3, "")
	advance(21)
	g.input(a, 1, "dash")
	advance(26)
	g.input(a, 2, "bomb")
	g.input(b, 3, "dash")
	if len(g.Bombs) != 1 || g.Bombs[0].Cell != width+7 || b.Cell != width+8 || g.Grid[b.Cell] != "s" {
		t.Fatal("气垫艇应能越崖落在桥头的星纹台")
	}
	advance(27)
	g.input(b, 2, "")
	advance(26 + bombFuse)
	if b.HP != b.MaxHP || b.at(g.Now)/width < 3 {
		t.Fatal("飞跃冷却时应能沿侧桥逃离，不会被堵在断崖边")
	}
}

func TestArenaFurnaceSkiffEscape(t *testing.T) {
	seats := []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}, {member: member{ID: 3}}, {member: member{ID: 4}}}
	g := newGame("pvp", seats, 1, 1, false)
	g.Round, g.RNG = 3, 3 // 横向取车，中线气垫艇靠中心的一侧是岩石。
	g.startFloor()
	advance := func(frame int) {
		for range g.Started + frame - g.Now {
			g.step()
		}
	}
	advance(0)
	p, q := g.Players[0], g.Players[3]
	// 两人沿左边的同一列抢艇，在艇的上下同时放弹，一人继续向前。
	g.input(p, 1, "")
	g.input(q, 1, "")
	advance(14)
	g.input(p, 2, "")
	g.input(q, 0, "")
	advance(42)
	g.input(p, 2, "bomb")
	g.input(q, 2, "bomb")
	advance(49)
	const bank = 6*width + 3
	if p.Vehicle != "skiff" || p.at(g.Now) != bank || g.canDrive(q, bank-1) {
		t.Fatal("应先抢到中线的气垫艇，步行不能下水")
	}
	g.input(p, 3, "")
	advance(42 + bombFuse)
	if !g.burning(bank) || p.at(g.Now) != bank-1 || p.HP != p.MaxHP {
		t.Fatal("气垫艇应能驶进外侧水格避开夹击")
	}
	advance(42 + bombFuse + 13)
	g.input(p, 1, "")
	advance(42 + bombFuse + 23)
	if !g.burning(bank-1) || p.at(g.Now) != bank || p.HP != p.MaxHP {
		t.Fatal("喷口仍会扫到水格，首轮火熄灭后应来得及返回岸上")
	}
}

func TestSkiffAcrossStarIslands(t *testing.T) {
	for floor := 10; floor <= 12; floor++ {
		for seed := range 8 {
			g := newGame("story", []*seat{{member: member{ID: 1}}}, uint32(seed)*123456789, floor, true)
			for _, v := range slices.Clone(g.Vehicles) {
				if v.Kind != "skiff" {
					continue
				}
				p := g.Players[0]
				p.Vehicle = ""
				p.stand(v.Cell)
				g.collect()
				dir := slices.IndexFunc(offsets, func(d int) bool {
					return edge(v.Cell+d) > 0 && g.Grid[v.Cell+d] == "_" && g.canEnter(v.Cell+2*d)
				})
				if dir < 0 {
					t.Fatalf("第 %d 关气垫艇 %d 旁没有窄断崖", floor, v.Cell)
				}
				g.dash(p, p.Cell, dir)
				if p.Cell != v.Cell+2*offsets[dir] || floor < 12 && g.Grid[p.Cell] != "s" {
					t.Fatalf("第 %d 关拾取气垫艇后未能飞跃到对岸平台", floor)
				}
			}
		}
	}
}

func TestPracticeUsesWaterway(t *testing.T) {
	g := newGame("pvp", []*seat{{member: member{ID: 1}}, {member: member{ID: -10, Bot: true}}}, 9, 1, false)
	const c = 6*width + 4
	g.Phase, g.Now = "play", g.Started
	g.Players[0].stand(c + 4)
	bot := g.Players[1]
	bot.stand(c)
	g.Vehicles = []drop{{c, "skiff"}}
	for i := range g.Grid {
		g.Grid[i] = "_"
	}
	g.Grid[c], g.Grid[c+1], g.Grid[c+2], g.Grid[c+3], g.Grid[c+4] = ".", "~", ".", ".", "."
	g.collect()
	g.practice(0)
	g.movePlayers()
	if bot.To != c+1 || bot.Until-g.Now != 5 {
		t.Fatal("陪练拾到气垫艇后应按水上速度穿过水道追击")
	}
}

func TestTerrainChainForecast(t *testing.T) {
	const c = 6*width + 7
	g := newGame("story", []*seat{{member: member{ID: 1}}}, 1, 1, true)
	for i := range g.Grid {
		if edge(i) > 0 {
			g.Grid[i] = "."
		}
	}
	g.Grid[c], g.Grid[c-1], g.Grid[c+1] = "s", "~", "g"
	g.Grid[c-width], g.Grid[c-2*width], g.Grid[c+width+1] = "=", "v", "_"
	g.Bombs = []bomb{{Cell: c, Owner: 1, Power: 3, Time: 100}, {Cell: c - 2*width + 2, Owner: 1, Power: 1, Time: 150}}
	g.forecast()
	zone := g.Bombs[0].Cells
	for _, i := range []int{c - 1, c + 1, c - width, c - 2*width, c + width - 1} {
		if !slices.Contains(zone, i) {
			t.Fatalf("桥上爆风、草丛、水道边缘或星纹斜角漏报 %d", i)
		}
	}
	for _, i := range []int{c - 2, c + 2, c + width + 1} {
		if slices.Contains(zone, i) {
			t.Fatalf("爆风错误穿过水道、草丛或悬崖 %d", i)
		}
	}
	if g.Bombs[1].Trigger != 123 || g.Grid[c+1] != "g" || g.Grid[c-2*width] != "v" {
		t.Fatal("喷口预警未提前引爆或改变了真实地形")
	}
	g.Now = 100
	g.explode()
	if g.Grid[c+1] != "." || g.Grid[c-2*width] != "." || len(g.Warnings) != 1 || g.Warnings[0].Owner != 1 {
		t.Fatal("草丛应烧尽，喷口应按引爆者阵营预警一次")
	}
	if !slices.Contains(g.blastCells(bomb{Cell: c, Power: 2}), c+2) {
		t.Fatal("草丛烧尽后仍然挡住爆风")
	}
	g.Now = 123
	g.explode()
	if len(g.Bombs) != 0 || len(g.Warnings) != 0 {
		t.Fatal("喷口没有触发连锁，或再次点燃了自己")
	}
}
