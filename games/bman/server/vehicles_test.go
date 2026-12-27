package bman

import (
	"slices"
	"testing"
)

func TestArenaOpeningDash(t *testing.T) {
	seats := []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}, {member: member{ID: 3}}, {member: member{ID: 4}}}
	g := newGame("pvp", seats, 1, 1, false)
	for round := 1; round <= len(arenas); round++ {
		for _, seed := range []uint32{1, 1024} {
			g.Round, g.RNG = round, seed
			g.startFloor()
			g.Now, g.Phase = g.Started, "play"
			// 四个出生点都先按闪避，再沿默认朝向走一步，应同时拾到首车。
			for _, p := range g.Players {
				start := p.Cell
				g.input(p, -1, "dash")
				if distance(start, p.Cell) != 2 || p.Vehicle != "" {
					t.Fatalf("第 %d 场玩家 %d 开局闪避未走两格", round, p.ID)
				}
				g.input(p, p.Face, "")
			}
			for range 5 {
				g.step()
			}
			for _, p := range g.Players {
				if p.Vehicle == "" || p.Dash != g.Started+5*ticks {
					t.Fatalf("第 %d 场玩家 %d 未拾到车或丢失冷却", round, p.ID)
				}
			}
		}
	}
	g.startFloor()
	g.Now, g.Phase = g.Started, "play"
	p := g.Players[0]
	dir := 3 - p.Face // 左上角的另一条路
	g.input(p, dir, "dash")
	if p.Cell != corners[0]+2*offsets[dir] {
		t.Fatal("同时给出的方向应优先于出生朝向")
	}
}

func TestContestedVehicleExchange(t *testing.T) {
	g := newGame("pvp", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}, {member: member{ID: 3}}}, 1, 1, false)
	g.Now, g.Phase = g.Started, "play"
	a, b, c := g.Players[0], g.Players[1], g.Players[2]
	b.stand(a.Cell)
	c.stand(a.Cell)
	a.Vehicle, b.Vehicle = "drill", "skiff"
	g.Vehicles = []drop{{a.Cell, "bike"}}
	rng := g.RNG
	g.input(b, -1, "ride")
	g.collect()
	if a.Vehicle != "drill" || b.Vehicle != "bike" || c.Vehicle != "skiff" || len(g.Vehicles) != 0 || g.RNG != rng {
		t.Fatal("主动换乘按指令执行，原车只有一名步行玩家能捡，不抽签")
	}
}

func TestCollectAndExchangeVehicles(t *testing.T) {
	g := newGame("story", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}, 1, 1, false)
	a, b := g.Players[0], g.Players[1]
	g.Phase, g.Now = "play", g.Started
	c := corners[0] + 3
	g.Vehicles = []drop{{c, "bike"}, {c + 1, "drill"}}
	a.Cards = []string{"magnet"}
	a.stand(c - 1)
	g.input(a, -1, "ride")
	g.collect()
	if a.Vehicle != "" || b.Vehicle != "" || len(g.Vehicles) != 2 {
		t.Fatal("开局、隔格操作或磁铁都不能凭空获得载具")
	}
	a.stand(c)
	b.stand(c)
	g.resolveDamage()
	if a.Vehicle != "bike" || b.Vehicle != "" || len(g.Vehicles) != 1 {
		t.Fatal("同一辆载具只能被一名玩家收走")
	}
	a.stand(c + 1)
	g.collect()
	if a.Vehicle != "bike" {
		t.Fatal("驾驶时路过其他载具不应自动换车")
	}
	a.Dash = g.Now + 30
	g.input(a, -1, "ride")
	if a.Vehicle != "drill" || a.Dash != g.Now+30 || !slices.Equal(g.Vehicles, []drop{{c + 1, "bike"}}) {
		t.Fatal("换车时原车应当留在地上，技能冷却延续")
	}
	b.stand(c + 1)
	g.resolveDamage()
	if b.Vehicle != "bike" || len(g.Vehicles) != 0 {
		t.Fatal("换下的车应可被另一名玩家拾取")
	}
	g.Floor++
	g.startFloor()
	if a.Vehicle != "" || b.Vehicle != "" || len(g.Vehicles) == 0 {
		t.Fatal("新关卡应重新布置载具，所有玩家步行出发")
	}
}

func TestDrillChangesPendingBlast(t *testing.T) {
	const c = width*5 + 4
	g := newGame("story", []*seat{{member: member{ID: 1}}}, 1, 1, true)
	g.Phase, g.Now = "play", g.Started
	p := g.Players[0]
	p.stand(c)
	g.Vehicles = []drop{{c, "drill"}}
	g.Grid[c], g.Grid[c+1], g.Grid[c+2], g.Grid[c+3] = ".", "+", ".", "."
	g.Bombs = []bomb{{Cell: c + 3, Owner: p.ID, Power: 3, Time: g.Now + 60}}
	g.forecast()
	if slices.Contains(g.Bombs[0].Cells, c) {
		t.Fatal("完整的木箱应能挡住爆风")
	}
	g.collect()
	g.input(p, 1, "dash")
	if p.Cell != c+1 || g.Grid[c+1] != "." || p.Dash != g.Now+6*ticks {
		t.Fatal("钻头车应在第一个木箱处破箱停止")
	}
	g.step()
	if !slices.Contains(g.Bombs[0].Cells, c) {
		t.Fatal("钻穿木箱后，已经放好的炸弹也要更新预警")
	}
}

func TestVehiclesCrossTerrain(t *testing.T) {
	const c = width*6 + 4
	g := newGame("story", []*seat{{member: member{ID: 1}}}, 1, 1, true)
	g.Phase, g.Now = "play", g.Started
	p := g.Players[0]
	p.stand(c)
	for i := range 5 {
		g.Grid[c+i] = "."
	}
	g.Grid[c+1] = "~"
	g.input(p, 1, "")
	g.movePlayers()
	if p.To != c {
		t.Fatal("步行不得过河")
	}
	g.Vehicles = []drop{{c, "skiff"}, {c + 3, "bike"}}
	g.collect()
	g.movePlayers()
	if p.To != c+1 || p.Until != g.Now+5 {
		t.Fatal("气垫艇应能直接驶入水道并提速")
	}
	g.Now = p.Until
	g.input(p, -1, "bomb")
	if len(g.Bombs) != 0 {
		t.Fatal("水上不能放弹")
	}
	g.Grid[c+2] = "_"
	g.input(p, 1, "dash")
	if p.Cell != c+3 {
		t.Fatal("气垫艇应能横越一格断崖")
	}
	g.input(p, -1, "ride")
	g.Now = p.Dash
	g.input(p, 3, "dash")
	if p.Cell != c+3 {
		t.Fatal("摩托不能穿过断崖")
	}
	g.Grid[c+1], g.Grid[c+2], g.Grid[c-1] = ".", ".", "."
	g.Now = p.Dash
	g.input(p, 3, "dash")
	if p.Cell != c-1 || g.driveTime(p, c) != 6 {
		t.Fatal("摩托应能加速移动并冲出四格")
	}
}
