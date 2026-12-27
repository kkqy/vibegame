package bman

import (
	"slices"
	"testing"
)

// 不拆箱、不借载具和传送门也能走到所有陆地，避免刷出无法交战的怪物。
func checkRoutes(t *testing.T, g *game) {
	t.Helper()
	var seen [width * height]bool
	queue := []int{(height/2)*width + width/2}
	seen[queue[0]] = true
	for i := 0; i < len(queue); i++ {
		for _, d := range offsets {
			c := queue[i] + d
			if !seen[c] && g.canEnter(c) && !slices.Contains(g.Gates, c) {
				queue = append(queue, c)
				seen[c] = true
			}
		}
	}
	for c, tile := range g.Grid {
		if edge(c) == 0 && tile != "_" {
			t.Fatalf("第 %d 关外围不应允许落脚", g.Floor)
		}
		if walkable(tile) && !seen[c] && !slices.Contains(g.Gates, c) {
			t.Fatalf("%s 第 %d 关第 %d 回合封圈 %d 后，无法步行到 (%d,%d)", g.Mode, g.Floor, g.Round, g.Ring, c%width, c/width)
		}
		if (tile == "~" || slices.Contains(g.Gates, c)) && !slices.ContainsFunc(offsets, func(d int) bool { return seen[c+d] }) {
			t.Fatalf("%s 第 %d 关第 %d 回合，水道或传送门 (%d,%d) 不临陆地", g.Mode, g.Floor, g.Round, c%width, c/width)
		}
	}
	for _, v := range g.Vehicles {
		if !seen[v.Cell] || !g.canEnter(v.Cell) {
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
		if !slices.ContainsFunc(g.Vehicles, func(v drop) bool { return distance(v.Cell, start) <= 5 }) ||
			slices.ContainsFunc(g.Vehicles, func(v drop) bool { return distance(v.Cell, start) < 3 }) {
			t.Fatalf("出生点 %d 附近的载具不在三至五格内", start)
		}
		for _, d := range offsets {
			if edge(start+d) > 0 && (!g.canEnter(start+d) || !g.canEnter(start+2*d)) {
				t.Fatalf("出生点 %d 没有预留两格冲刺通路", start)
			}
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
			if len(g.Gates) != 2*bonus(g.Chapter == 1 || g.Chapter == 3) || len(g.Lamps) != 2*bonus(g.Floor%12 == 0) {
				t.Fatalf("第 %d 关缺少传送门或灯", g.Floor)
			}
			for _, l := range g.Lamps {
				if !g.canEnter(l.Cell) || !slices.ContainsFunc(offsets, func(d int) bool { return g.canEnter(l.Cell + d) }) {
					t.Fatalf("第 %d 关灯旁无处放弹", g.Floor)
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
	for seed := range 24 {
		g := newGame("pvp", []*seat{{member: member{ID: 1}}, {member: member{ID: -10, Bot: true}}}, uint32(seed)*123456789, 1, false)
		for round := 1; round <= 4; round++ {
			g.Round = round
			g.startFloor()
			var items [width * height]string
			for _, v := range g.Vehicles {
				items[v.Cell] = v.Kind
			}
			for c, tile := range g.Grid {
				x, y := c%width, c/width
				mirror := min(y, height-1-y)*width + min(x, width-1-x)
				if tile != g.Grid[mirror] || items[c] != items[mirror] {
					t.Fatalf("第 %d 回合竞技场不对称", round)
				}
			}
			checkRoutes(t, g)
			bot := g.Players[1]
			g.Phase = "play"
			g.practice()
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
	g.collect(bot, c)
	g.practice()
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
