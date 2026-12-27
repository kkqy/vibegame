package bman

import "testing"

func TestCoopChainScores(t *testing.T) {
	g := newGame("story", []*seat{{member: member{ID: 17}}, {member: member{ID: 39}}}, 8, 1, false)
	a, b := g.Players[0], g.Players[1]
	b.Cards = []string{"pulse"}
	// 中间的炸弹按时爆炸，两侧同时连锁，只有右侧放弹的队员带风暴线圈。
	const center = width + 2
	g.Bombs = []bomb{
		{Cell: center, Owner: a.ID, Power: 1, Time: 1},
		{Cell: center - 1, Owner: a.ID, Power: 1, Time: 2},
		{Cell: center + 1, Owner: b.ID, Power: 1, Time: 2},
	}
	g.forecast()
	g.Now++
	fires := g.explode()
	if len(g.Events) != 3 || a.Score != 0 || b.Score != 50 || fires[1].Damage != 1 || fires[2].Damage != 2 {
		t.Fatal("只给携带风暴线圈的连锁炸弹翻倍伤害并计一次分")
	}
	ordinary, boosted := g.Events[1], g.Events[2]
	if ordinary.Type != "chain" || ordinary.ScoreOwner != 0 || ordinary.Points != 0 {
		t.Fatalf("普通连锁不飘分：%+v", ordinary)
	}
	if boosted.Type != "chain" || boosted.Cell != center+1 || boosted.Player != 0 || boosted.ScoreOwner != b.ID || boosted.Points != b.Score {
		t.Fatalf("风暴线圈应标明被引爆的炸弹归属和实得分数：%+v", boosted)
	}
}

func TestCoopDefeatScores(t *testing.T) {
	g := newGame("story", []*seat{{member: member{ID: 17}}, {member: member{ID: 39}}, {member: member{ID: 52}}}, 8, 3, false)
	a, b, c := g.Players[0], g.Players[1], g.Players[2]
	g.Now, c.HP = g.Started+ticks, 1
	const center = width * height / 2
	g.Enemies = nil
	g.spawn("boss", center, 2)
	g.spawn("slime", center+1, 1)
	// 两人的爆风同时覆盖首领，另一名队员同帧被环境火焰击倒。
	g.Fires = []fire{
		{Cells: []int{center, center + 1}, Owner: a.ID, Damage: 1},
		{Cells: []int{center}, Owner: b.ID, Damage: 2},
		{Cells: []int{c.Cell}, Owner: -1, Damage: 1},
	}
	g.resolveDamage()
	if a.Score != 100 || b.Score != 800 || c.Score != 0 || len(g.Events) != 3 {
		t.Fatal("小怪和首领应各自只计分一次，环境击倒不计分")
	}
	for i, want := range []event{
		{Cell: center, ScoreOwner: b.ID, Points: 800},
		{Cell: center + 1, ScoreOwner: a.ID, Points: 100},
		{Cell: c.Cell},
	} {
		e := g.Events[i]
		if e.Type != "defeat" || e.Player != 0 || e.Cell != want.Cell || e.ScoreOwner != want.ScoreOwner || e.Points != want.Points {
			t.Fatalf("计分提示应全场可见，且标明实际得分者：%+v", e)
		}
	}
}

func TestArenaDefeatScores(t *testing.T) {
	g := newGame("pvp", []*seat{{member: member{ID: 17}}, {member: member{ID: 39}}}, 8, 1, false)
	a, b := g.Players[0], g.Players[1]
	g.Now, a.HP, b.HP = g.Started+ticks, 1, 1
	b.stand(a.Cell)
	g.Fires = []fire{{Cells: []int{a.Cell}, Owner: a.ID, Damage: 1}}
	g.resolveDamage()
	g.finishStep()
	if g.Winner != -1 || a.Score != 500 || b.Score != 0 || len(g.Events) != 2 {
		t.Fatal("同归于尽仍平局，只计一次对手击倒分")
	}
	self, rival := g.Events[0], g.Events[1]
	if self.ScoreOwner != 0 || self.Points != 0 || rival.ScoreOwner != a.ID || rival.Points != 500 || rival.Player != 0 {
		t.Fatalf("自炸不飘分，击倒对手应标明放弹者：%+v", g.Events)
	}
	if a.DownCause != "bomb" || a.Killer != 0 || b.DownCause != "bomb" || b.Killer != a.ID {
		t.Fatal("同一枚炸弹应区分自炸和对手击倒")
	}
	g.startFloor()
	if a.DownCause != "" || b.DownCause != "" || b.Killer != 0 {
		t.Fatal("新回合不能沿用上回合击倒信息")
	}
}

func TestDownCause(t *testing.T) {
	for _, kind := range []string{"echo", "barrel", "fire", "chain", "seal"} {
		g := newGame("story", []*seat{{member: member{ID: 11}}, {member: member{ID: 22}}}, 9, 2, false)
		p, ally := g.Players[0], g.Players[1]
		g.Now, g.Phase, p.HP = g.Started+ticks, "play", 1
		w := warning{Cells: []int{p.Cell}, Owner: p.ID, Time: g.Now, Kind: kind}
		switch kind {
		case "seal":
			g.Mode, w.Owner, p.Shield = "pvp", -1, 1
		case "fire":
			w.Owner = -1
		case "chain":
			// 队友的余震无伤，但能点燃自己的炸弹。
			w.Kind, w.Owner = "echo", ally.ID
			g.Bombs = []bomb{{Cell: p.Cell, Owner: p.ID, Time: g.Now + 20}}
		}
		g.Warnings = []warning{w}
		g.explode()
		// 预警已经消失，仍能从余火判别这次倒下的原因。
		g.Now += 3
		g.resolveDamage()
		if p.HP != 0 || p.DownCause != kind || p.Killer != 0 {
			t.Fatalf("%s 误报为 %s，击倒者 %d", kind, p.DownCause, p.Killer)
		}
	}
}
