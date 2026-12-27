package bman

import (
	"slices"
	"testing"

	"github.com/kkqy/vibegame/internal/realtime"
)

func TestBossTargetsDistinctNearestCells(t *testing.T) {
	aim := func(seed uint32, cells ...int) (int, uint32) {
		const center = width * height / 2
		g := game{RNG: seed, Enemies: []*enemy{{Kind: "boss", actor: actor{Cell: center, To: center}}}}
		for _, c := range cells {
			g.Players = append(g.Players, &player{actor: actor{Cell: c, To: c, HP: 1}})
		}
		g.monsters()
		return g.Warnings[0].Cells[0], g.RNG
	}
	a, b := corners[0], corners[1]
	near := a + 1
	for _, cells := range [][]int{{near}, {near, near}, {near, near, b}} {
		target, state := aim(17, cells...)
		if target != near || state != 17 {
			t.Fatal("只有一个最近落点时不能抽签")
		}
	}
	seen := map[int]bool{}
	seed := uint32(17)
	for range 32 {
		target, next := aim(seed, corners...)
		seen[target] = true
		direct, state := aim(seed, a, b)
		if stacked, stackedState := aim(seed, a, a, b); stacked != direct || stackedState != state {
			t.Fatal("同格队员不应提高该位置被点名的机会")
		}
		seed = next
	}
	if len(seen) != 4 {
		t.Fatal("四个出生点距中央相同，应都有机会成为首领的施法目标")
	}
}

func TestFurnaceMeteors(t *testing.T) {
	const target = 6*width + 7
	const source = target + 1
	for _, level := range []struct {
		mode    string
		floor   int
		furnace bool
	}{
		{"story", 9, true}, {"story", 12, false},
		{"endless", 9, false}, {"endless", 21, true}, {"endless", 24, false},
		{"endless", 33, false}, {"endless", 45, true}, {"endless", 69, true},
	} {
		g := newGame(level.mode, []*seat{{member: member{ID: 1}}}, 8, level.floor, true)
		boss := g.Enemies[0]
		if (boss.Attack == g.Started+2*ticks) != level.furnace {
			t.Fatalf("%s 第 %d 关首领首次施法时机异常", level.mode, level.floor)
		}
		// 同一片空地与随机序列。终关第三招也是陨石，应保留原本所有落点。
		for c := range g.Grid {
			if edge(c) > 0 {
				g.Grid[c] = "."
			}
		}
		g.Now, g.RNG, boss.Sequence = boss.Attack, 8, 2
		g.Grid[source], g.Grid[target-2] = "v", "!"
		g.cast(boss, target)
		want := []int{target, 46, 57, 139, 117, 154}
		if level.furnace {
			want[len(want)-1] = source
		}
		w := g.Warnings[0]
		if !slices.Equal(w.Cells, want) || w.Time != g.Now+43 || boss.Attack != g.Now+130 {
			t.Fatalf("%s 第 %d 关陨石落点或预警时间异常：%v", level.mode, level.floor, w)
		}
		if !level.furnace {
			continue
		}
		aimed := []int{target, target - 2, 154}
		g.aimFurnace(aimed)
		if aimed[2] != 154 {
			t.Fatal("已瞄准火药箱时应保留其他随机落点")
		}
		g.Now = w.Time
		g.explode()
		if len(g.Warnings) != 1 {
			t.Fatalf("喷口应在陨石落地后发出预警：%v", g.Warnings)
		}
		chain := g.Warnings[0]
		if chain.Kind != "barrel" || chain.Time != g.Now+23 || chain.Owner != -1 || chain.Cells[0] != source {
			t.Fatalf("喷口预警的起点、时间或归属异常：%v", chain)
		}
	}
}

func TestForecastChainAndBarrel(t *testing.T) {
	const c = 5*width + 6
	g := newGame("story", []*seat{{member: member{ID: 1}}}, 8, 1, true)
	p := g.Players[0]
	p.Cards = []string{"bloom", "pulse"}
	g.Now = 100
	for i := c - 5; i <= c+4; i++ {
		g.Grid[i] = "."
	}
	g.Grid[c+2], g.Grid[c-2] = "+", "!"
	g.Bombs = []bomb{
		{Cell: c, Owner: 1, Time: 110, Power: 2},
		{Cell: c + 1, Owner: 1, Time: 150, Power: 3},
		{Cell: c - 5, Owner: 1, Time: 160, Power: 1},
	}
	rng, serial := g.RNG, g.Serial
	g.forecast()
	if g.RNG != rng || g.Serial != serial || p.Score != 0 || len(g.Warnings) != 0 || g.Grid[c+2] != "+" || g.Grid[c-2] != "!" {
		t.Fatal("预警改变了实际战局")
	}
	a, b, d := g.Bombs[0], g.Bombs[1], g.Bombs[2]
	if a.Trigger != 0 || b.Trigger != 110 || d.Trigger != 133 || !slices.Contains(b.Cells, c+4) {
		t.Fatal("未计入同帧拆箱后扩散或延时火药箱引爆")
	}
	if !slices.Contains(a.Secondary, c-5) || slices.Contains(a.Secondary, c-2) {
		t.Fatal("提前标出火药箱会波及的远端炸弹，第一波已覆盖的格子不重复标记")
	}
	g.Now = 110
	first := g.explode()
	if len(first) != 2 || !slices.Equal(a.Cells, first[0].Cells) || !slices.Equal(b.Cells, first[1].Cells) {
		t.Fatal("预警与实际连锁范围不同")
	}
	g.Now = 133
	second := g.explode()
	if len(second) != 1 || !slices.Equal(d.Cells, second[0].Cells) {
		t.Fatal("火药箱连锁与预警范围不同")
	}
}

func TestForecastAfterWarningAndSeal(t *testing.T) {
	g := newGame("pvp", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}, 8, 1, false)
	g.Now, g.Phase = 100, "play"
	p := g.Players[0]
	g.input(p, -1, "bomb")
	g.step()
	g.warn([]int{p.Cell}, 25)
	g.step()
	if g.Bombs[0].Trigger != 126 {
		t.Fatal("新增火焰预警应提前引爆炸弹")
	}
	g.Warnings = append(g.Warnings, warning{[]int{p.Cell}, 126, "seal", -1})
	g.forecast()
	if g.Bombs[0].Cells != nil || g.Bombs[0].Trigger != 0 || p.HP != 2 {
		t.Fatal("同帧封圈应取消炸弹预警，不能提前淘汰玩家")
	}
}

func TestInputAckAndReconnect(t *testing.T) {
	l := New(nil)
	c := &realtime.Client{}
	c.ID = 1
	room := &table{Seats: []*seat{{member: member{ID: c.ID}, Online: true}}}
	l.playing[c.ID] = room
	g := newGame("story", room.Seats, 8, 1, true)
	room.game = g
	p := g.Players[0]
	l.Receive(c, []byte(`{"op":"input","dir":2,"seq":5}`), false)
	l.Receive(c, []byte(`{"op":"input","dir":-1,"seq":6}`), false)
	if p.Queued != -1 || p.Dir != -1 || p.Ack != 6 {
		t.Fatal("倒计时中松开方向，不能到开局才走出这一步")
	}
	g.Now = g.Started - 1
	l.Receive(c, []byte(`{"op":"input","dir":1,"seq":7}`), false)
	if p.Ack != 7 || p.AckTick != g.Now || p.Cell != p.To {
		t.Fatal("倒计时末帧应确认方向，下一帧才能移动")
	}
	g.step()
	if p.Start != p.AckTick+1 || p.To != p.Cell+1 {
		t.Fatal("移动应从确认后的第一帧开始")
	}
	l.Receive(c, []byte(`{"op":"input","dir":1,"seq":8,"action":"bomb"}`), false)
	if p.Ack != 8 || p.AckTick != g.Now || len(g.Bombs) != 1 {
		t.Fatal("方向不变的动作也要确认")
	}
	l.Receive(c, []byte(`{"op":"input","dir":-1,"seq":9}`), false)
	l.Receive(c, []byte(`{"op":"input","dir":4,"seq":10}`), false)
	if p.Ack != 9 || p.Dir != -1 {
		t.Fatal("同帧松开应覆盖前一条确认，非法方向不能覆盖确认")
	}

	l.offline(room, c.ID)
	if p.Ack != 0 || p.AckTick != 0 {
		t.Fatal("离线时应清空旧连接的确认")
	}
	room.Seats[0].Online, room.Paused = true, false
	l.Receive(c, []byte(`{"op":"input","dir":1,"action":"hold","seq":1}`), false)
	if p.Ack != 1 || p.Dir != 1 || p.Queued != -1 {
		t.Fatal("重连续走应恢复方向，不再排队走一步")
	}
	l.Receive(c, []byte(`{"op":"input","dir":-1,"seq":2}`), false)
	dest := p.To
	for range p.Until - g.Now {
		g.step()
	}
	if p.To != dest {
		t.Fatal("重连后在落地前松开方向，不应多走一格")
	}
	l.Receive(c, []byte(`{"op":"input","dir":2,"seq":3}`), false)
	l.Receive(c, []byte(`{"op":"input","dir":-1,"seq":4}`), false)
	if p.Ack != 4 || p.AckTick != g.Now || p.Dir != -1 || p.Queued != 2 {
		t.Fatal("轻按后松开仍应保留已排队的方向")
	}
}

func TestEarlyTurnAtPillar(t *testing.T) {
	g := newGame("pvp", []*seat{{member: member{ID: 1}}}, 8, 1, false)
	g.Now, g.Phase = 100, "play"
	p := g.Players[0]
	start := p.Cell
	g.input(p, 1, "")
	g.movePlayers()
	g.input(p, 2, "")
	g.Now = p.Until
	g.movePlayers()
	if p.To != start+2 {
		t.Fatal("提前按住下方应沿原方向经过石柱")
	}
	g.Now = p.Until
	g.movePlayers()
	if p.To != start+2+width {
		t.Fatal("应在紧邻路口转弯")
	}
	p.stand(start)
	g.input(p, 1, "")
	g.movePlayers()
	g.input(p, 2, "")
	g.input(p, -1, "")
	g.Now = p.Until
	g.movePlayers()
	if p.To != start+1 {
		t.Fatal("松手后不应再自动前进")
	}
}

func TestLateTurnAtJunction(t *testing.T) {
	const junction = 3*width + 3
	g := newGame("story", []*seat{{member: member{ID: 1}}}, 1, 1, true)
	g.Phase = "play"
	p := g.Players[0]
	p.Speed, p.Vehicle = 3, "bike"
	g.Grid[junction], g.Grid[junction+1], g.Grid[junction+width] = ".", ".", "."
	g.Grid[junction+2], g.Grid[junction+1+width] = "#", "+"
	for _, late := range []int{0, 1, 2} {
		p.stand(junction)
		p.Dir = 1
		p.walk(100, junction+1, 3)
		g.Now = 100 + late
		g.input(p, 2, "")
		g.input(p, -1, "")
		g.Now++
		g.movePlayers()
		if late <= 1 && (p.Cell != junction || p.To != junction+width) {
			t.Fatalf("晚 %d 帧轻点应从原路口转弯，实际为 %d → %d", late, p.Cell, p.To)
		}
		if late == 2 && p.To != junction+1 {
			t.Fatal("已经过半格不能拉回上一路口")
		}
	}
}

func TestPulseNeedsNewBlast(t *testing.T) {
	for _, remaining := range []int{1, 2} {
		g := newGame("story", []*seat{{member: member{ID: 1}}}, 1, 1, true)
		g.Now, g.Phase, g.Modifier = g.Started, "play", "dusk"
		p := g.Players[0]
		p.Cards, p.Boost = []string{"pulse"}, 1
		g.Fires = []fire{{Cells: []int{p.Cell}, Start: g.Now - 5, End: g.Now + remaining, Owner: p.ID}}
		g.input(p, -1, "bomb")
		g.Now++
		fires := g.explode()
		if remaining == 2 {
			if len(fires) != 1 || fires[0].Damage != 2 || fires[0].Kind != "instant" || p.Score != 0 {
				t.Fatal("在余火里原地放弹应立即爆炸，保留罐头强化，不触发风暴线圈")
			}
			continue
		}
		if len(fires) != 0 || len(g.Bombs) != 1 || g.Bombs[0].Time != g.Started+47 {
			t.Fatal("下一帧就熄灭的火不应点燃炸弹")
		}
		g.Bombs = append(g.Bombs, bomb{Cell: p.Cell + 1, Owner: p.ID, Time: g.Now + 1, Power: 1})
		g.Now++
		fires = g.explode()
		if len(fires) != 2 || fires[1].Damage != 4 || p.Score != 50 {
			t.Fatal("放好后再被新爆风引燃才应触发风暴线圈")
		}
	}
}

func TestMonsterCrossing(t *testing.T) {
	for _, outcome := range []string{"相撞", "击败", "冻结", "倒下"} {
		g := newGame("story", []*seat{{member: member{ID: 1}}}, 1, 1, true)
		g.Now, g.Phase = 99, "play"
		p := g.Players[0]
		// 第 100 帧双方迎面走过同一条边，正好交换判定格。
		p.walk(96, p.Cell+1, 7)
		e := &enemy{actor: actor{Cell: p.Cell + 1, HP: 1}, Kind: "slime"}
		e.walk(89, p.Cell, 21)
		g.Enemies = []*enemy{e}
		if outcome == "倒下" {
			p.HP = 1
		} else if outcome != "相撞" {
			g.Bombs = []bomb{{Cell: p.Cell, Owner: p.ID, Time: 100}}
		}
		if outcome == "冻结" {
			p.Cards, e.HP = []string{"frost"}, 2
		}
		g.step()
		if outcome == "倒下" {
			if p.HP != 0 || p.DownCause != "slime" {
				t.Fatal("迎面换格倒下时应记下相撞的怪物")
			}
			continue
		}
		if p.HP != p.MaxHP-bonus(outcome == "相撞") {
			t.Fatalf("%s：迎面换格后生命为 %d", outcome, p.HP)
		}
	}
}

func TestFrostStopsAtBlast(t *testing.T) {
	const c = 4*width + 4
	g := newGame("story", []*seat{{member: member{ID: 1}}}, 1, 1, true)
	g.Now = 100
	g.Players[0].Cards = []string{"frost", "echo"}
	e := &enemy{actor: actor{Cell: c, To: c + 1, Start: 98, Until: 110, HP: 2}, Kind: "beetle"}
	g.Enemies = []*enemy{e}
	g.Bombs = []bomb{{Cell: c, Time: g.Now, Owner: 1}}
	g.explode()
	g.resolveDamage()
	if e.HP != 1 || e.Frozen != 160 || e.Cell != c || e.To != c {
		t.Fatal("霜花命中时应立即停住，不能继续走完原来的一格")
	}
	for range 27 {
		g.Now++
		g.monsters()
		g.explode()
		g.resolveDamage()
	}
	if len(g.Enemies) != 0 || g.Players[0].Kills != 1 {
		t.Fatal("原地冻结的铁甲虫应被回音击败")
	}
}

func TestFrostLeavesRoomForFollower(t *testing.T) {
	const c = 4*width + 4
	g := newGame("story", []*seat{{member: member{ID: 1}}}, 1, 1, true)
	g.Now = 100
	g.Players[0].Cards = []string{"frost"}
	e := &enemy{actor: actor{Cell: c, To: c + 1, Start: 98, Until: 110, HP: 4}, Kind: "boss"}
	g.Enemies = []*enemy{e, {actor: actor{Cell: c - 1, To: c, HP: 1, Start: 99, Until: 111}}}
	g.hurtEnemy(e, fire{Owner: 1, Damage: 1}, c)
	if e.Cell != c+1 || e.To != c+1 || e.Until > g.Now || e.Frozen != 115 {
		t.Fatal("后方有怪物跟进时，首领要停在前格，仍然只冻结半秒")
	}
}

func TestChainReaction(t *testing.T) {
	const c = 6*width + 7
	g := newGame("story", []*seat{{member: member{ID: 1}}}, 8, 1, true)
	g.Now = 300
	g.Enemies = nil
	for i := range g.Grid {
		if i >= width && i < width*(height-1) && i%width != 0 && i%width != width-1 {
			g.Grid[i] = "."
		}
	}
	p := g.Players[0]
	p.stand(c)
	p.Cards = []string{"echo", "pulse", "frost"}
	g.Grid[c-2], g.Grid[c-5] = "!", "!"
	g.spawn("boss", c+1, 10)
	g.Bombs = []bomb{{Cell: c, Time: g.Now, Owner: p.ID, Power: 2}, {Cell: c + 2, Time: g.Now + 5, Owner: p.ID, Power: 2, Boosted: true}}
	g.explode()
	g.resolveDamage()
	if len(g.Bombs) != 0 || g.Enemies[0].HP != 6 || g.Enemies[0].Frozen != g.Now+15 || p.Score != 60 {
		t.Fatal("连锁爆炸应合并同帧伤害并应用冰冻")
	}
	if g.Grid[c-2] != "." || g.Grid[c-5] != "!" {
		t.Fatal("远处火药箱被提前引爆")
	}
	g.Now += 23
	g.explode()
	if g.Grid[c-5] != "." {
		t.Fatal("火药箱未在延迟后连锁引爆")
	}
}

func TestStoryAndEndlessDivergeAfterFloor12(t *testing.T) {
	for _, mode := range []string{"story", "endless"} {
		g := newGame(mode, []*seat{{member: member{ID: 1}}}, 8, 1, true)
		for floor := 1; floor <= 12; floor++ {
			if g.Floor != floor {
				t.Fatalf("%s 关卡推进到 %d，期望 %d", mode, g.Floor, floor)
			}
			g.Enemies = nil
			for range g.Until - g.Now {
				g.step()
			}
			if mode == "story" && floor == 12 {
				break
			}
			for range ticks * 30 {
				g.step()
			}
			if g.Phase != "draft" {
				t.Fatal("单人选卡不应超时")
			}
			g.choose(g.Players[0], 0)
		}
		if g.Cleared != 12 || mode == "story" && g.Phase != "over" || mode == "endless" && g.Floor != 13 {
			t.Fatalf("%s 第十二关结算错误 %s %d", mode, g.Phase, g.Floor)
		}
	}
}

func TestHumanHost(t *testing.T) {
	l := New(nil)
	a := &seat{member: member{ID: 1}, Online: true, Ready: true}
	b := &seat{member: member{ID: 2, Cat: 1}, Online: true}
	bot := &seat{member: member{ID: -1, Cat: 2, Bot: true}, Online: true, Ready: true}
	room := &table{listing: listing{Code: "123456", Mode: "pvp"}, Seats: []*seat{a, b, bot}, Host: 1}
	l.tables[room.Code] = room
	l.playing[1], l.playing[2] = room, room
	l.leave(1)
	if room.Host != 2 || !b.Ready {
		t.Fatal("下一名真人应接任房主")
	}
	l.leave(2)
	if len(l.tables) != 0 {
		t.Fatal("只剩陪练时房间应结束")
	}
}
