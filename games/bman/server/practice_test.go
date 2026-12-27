package bman

import "testing"

func TestPracticeOpeningSkiff(t *testing.T) {
	// 潮汐遗迹横、竖两种开局。方向枚举顺序曾让陪练从一个角直取艇，换个角就绕远。
	seats := []*seat{{member: member{ID: 1}}, {member: member{ID: -10, Bot: true}}}
	for _, seed := range []uint32{1, 1234} {
		for _, level := range []int{-1, 0, 1} {
			g := newGame("pvp", seats, seed, 2, false)
			g.Now, g.Phase = g.Started, "play"
			for range ticks {
				g.practice(level)
				g.step()
			}
			if g.Players[1].Vehicle != "skiff" {
				t.Errorf("种子 %d 强度 %d 的陪练错过了出生点前方的气垫艇", seed, level)
			}
		}
	}
}

func TestPracticeExpertEscape(t *testing.T) {
	const start = 6*width + 5
	for _, test := range []struct {
		ride, obstacle string
		steps          int
	}{{"bike", ".", 4}, {"skiff", "_", 2}, {"skiff", ".", 2}, {"drill", "+", 1}} {
		g := newGame("pvp", []*seat{{member: member{ID: 1}}, {member: member{ID: -10, Bot: true}}}, 1, 1, false)
		g.Now, g.Phase, g.RNG = g.Started+ticks, "play", 1
		for i := range g.Grid {
			g.Grid[i] = "#"
		}
		for i := range 5 {
			g.Grid[start+i] = "."
		}
		g.Grid[start+1] = test.obstacle
		if test.ride == "bike" {
			g.Bombs = []bomb{{Cell: start + 1, Time: g.Now + bombFuse, Owner: 1, Power: 2}}
		}
		bot := g.Players[1]
		bot.stand(start)
		g.Vehicles = []drop{{Cell: start, Kind: test.ride}}
		dest := start + test.steps
		g.Warnings = []warning{{Cells: []int{start, start + 2}, Time: g.Now + 6}}
		g.practice(1)
		if bot.Dash != 0 || bot.Vehicle != "" || g.Grid[start+1] != test.obstacle {
			t.Fatal("拾车前不能使用载具能力", test.ride)
		}
		g.collect()
		g.Warnings[0].Cells = []int{start, dest}
		g.practice(1)
		if bot.Dash != 0 || g.Grid[start+1] != test.obstacle {
			t.Fatal("试算危险落点不应发动技能或改变地形", test.ride)
		}
		g.Warnings[0].Cells = []int{start}
		if test.ride == "skiff" && test.obstacle == "." {
			// 前一格能走，但走到那里时已经起火。艇能直接飞到第二格。
			g.Warnings[0].Cells = append(g.Warnings[0].Cells, start+1)
		}
		g.practice(0)
		if bot.Dash != 0 {
			t.Fatal("标准陪练不使用高手的越障策略")
		}
		g.practice(1)
		if bot.Vehicle != test.ride || bot.Cell != dest || bot.Dash <= g.Now || g.Grid[dest] != "." {
			t.Fatal("应按已拾载具的实际技能脱困", test.ride, bot.Cell)
		}
	}
}

func TestPracticeExpertDrillsShortcut(t *testing.T) {
	// 琥珀熔炉右下角，向上取车后可以钻开左侧木箱。两秒内还没有炸弹自然引爆。
	const box = 8*width + 12
	for _, level := range []int{0, 1} {
		seats := []*seat{{member: member{ID: 1}}, {member: member{ID: -10, Bot: true}}, {member: member{ID: -11, Bot: true}}}
		g := newGame("pvp", seats, 2, 1, false)
		g.Round = 3
		g.startFloor()
		g.Now, g.Phase = g.Started, "play"
		for range 2 * ticks {
			g.practice(level)
			g.step()
		}
		bot := g.Players[1]
		if bot.Vehicle != "drill" {
			t.Fatalf("强度 %d 的陪练没有拿到钻头车", level)
		}
		if level == 0 && (g.Grid[box] != "+" || bot.Dash != 0) {
			t.Fatal("标准陪练仍应保留冲刺")
		}
		if level == 1 && (g.Grid[box] != "." || bot.Dash <= g.Now) {
			t.Fatal("对手还远时高手应使用真实冲刺钻箱开路")
		}
	}
}

func TestPracticeFollowsTurningTarget(t *testing.T) {
	g := newGame("pvp", []*seat{{member: member{ID: 1}}, {member: member{ID: -10, Bot: true}}}, 3827160459, 1, false)
	g.Now, g.Phase = g.Started, "play"
	target := g.Players[0]
	// 玩家在出生点上下折返。固定按上、右、下、左寻路时，陪练会在远处同步折返到封圈。
	for range 20 * ticks {
		if target.Until <= g.Now+1 {
			dir := 2
			if target.To != corners[0] {
				dir = 0
			}
			g.input(target, dir, "")
		}
		g.practice(0)
		g.step()
		if target.HP < target.MaxHP {
			return
		}
	}
	t.Fatal("陪练应绕过石柱追上折返的玩家")
}

func TestPracticeBreaksCornerLoop(t *testing.T) {
	// 真人倒下后，两辆同速摩托相差两帧到达拐角，每次追到的都是对角格。
	seats := []*seat{{member: member{ID: 1}}, {member: member{ID: -10, Bot: true}}, {member: member{ID: -11, Bot: true}}}
	g := newGame("pvp", seats, 4053527507, 1, false)
	g.Now, g.Phase = g.Started+390, "play"
	g.Players[0].HP = 0
	a, b := g.Players[1], g.Players[2]
	a.Vehicle, b.Vehicle = "bike", "bike"
	const corner = 8*width + 10
	a.stand(corner + width)
	b.stand(corner + 1)
	a.walk(g.Now, corner, 6)
	b.walk(g.Now-2, corner+width+1, 6)
	a.Dir, b.Dir = a.Face, b.Face
	for range 5 * ticks {
		g.practice(0)
		if len(g.Bombs) > 0 {
			return
		}
		g.step()
	}
	t.Fatal("陪练应尝试封住拐角，不能一直绕着四格追逐")
}

func TestPracticeBreaksPillarLoop(t *testing.T) {
	// 两辆摩托分处石柱两侧，同速绕圈时对手始终不在十字爆风内。
	seats := []*seat{{member: member{ID: 1}}, {member: member{ID: -10, Bot: true}}, {member: member{ID: -11, Bot: true}}}
	g := newGame("pvp", seats, 4, 1, false)
	g.Now, g.Phase, g.RNG = g.Started+390, "play", 4
	g.Players[0].HP = 0
	g.Vehicles = nil
	const pillar = 6*width + 7
	for c := range g.Grid {
		if edge(c) > 0 {
			g.Grid[c] = "."
		}
	}
	g.Grid[pillar] = "#"
	for i, side := range []int{1, -1} {
		bot := g.Players[i+1]
		bot.Vehicle = "bike"
		bot.stand(pillar + side*(1-width))
		bot.walk(g.Now-3, pillar+side, 6)
		bot.Dir = bot.Face
	}
	for range 5 * ticks {
		g.practice(0)
		if len(g.Bombs) > 0 {
			return
		}
		g.step()
	}
	t.Fatal("陪练应尝试用爆风封住绕柱路线")
}

func TestPracticeDetour(t *testing.T) {
	// 月影浮城的右下角隔着一排岩石，接近对手需要先向左绕行。
	seed := uint32(67)
	g := newGame("pvp", []*seat{{member: member{ID: 1}}, {member: member{ID: -10, Bot: true}}}, seed*123456789, 1, false)
	g.Round = 4
	g.startFloor()
	g.Now, g.Phase = g.Started, "play"
	target, bot := g.Players[0], g.Players[1]
	target.stand(8*width + 12)
	bot.stand(7*width + 11)
	bot.Vehicle = "bike"
	for range 6 * ticks {
		g.practice(0)
		g.step()
		if target.HP < target.MaxHP {
			return
		}
	}
	t.Fatal("陪练未能绕过岩石攻击静止对手")
}

func TestPracticeChecksEscapeBeforePlanting(t *testing.T) {
	g := newGame("pvp", []*seat{{member: member{ID: 1}}, {member: member{ID: -10, Bot: true}}}, 1, 1, false)
	g.Now, g.Phase = g.Started, "play"
	const start = 6*width + 5
	for i := range g.Grid {
		g.Grid[i] = "#"
	}
	for i := range 5 {
		g.Grid[start+i] = "."
	}
	bot := g.Players[1]
	bot.stand(start)
	g.Players[0].stand(start + 1)
	// 陪练的炸弹会覆盖前三格。第四格虽能躲开这颗，却在另一颗的爆风里。
	g.Bombs = []bomb{{Cell: start + 4, Owner: 1, Time: g.Now + 50, Power: 2}}
	g.forecast()
	g.RNG = 1
	g.practice(0)
	if bot.Planted != 0 {
		t.Fatal("唯一的退路已有爆风预警，不应放弹")
	}
	g.Bombs = nil
	g.RNG = 1
	g.practice(0)
	if bot.Planted != 1 {
		t.Fatal("同样的局面有退路时应能放弹")
	}
}

func TestPracticeChainCounter(t *testing.T) {
	const start = 6*width + 7
	for _, test := range []struct {
		level, remaining int
		corner, earlier  bool
		counter          bool
	}{
		{0, 24, true, false, false},  // 标准只避险。
		{1, 18, true, false, false},  // 剩余时间太短。
		{1, 24, false, false, false}, // 高草可能被同一波炸掉，不能依赖直线退路。
		{1, 24, true, true, false},   // 另一个爆风会先扫过拐角。
		{1, 24, true, false, true},
	} {
		g := newGame("pvp", []*seat{{member: member{ID: 1}}, {member: member{ID: -10, Bot: true}}}, 1, 1, false)
		g.Now, g.Phase, g.RNG = g.Started+2*ticks, "play", 1
		for c := range g.Grid {
			g.Grid[c] = "#"
		}
		g.Grid[start], g.Grid[start+1], g.Grid[start+width] = ".", ".", "."
		g.Grid[start-1], g.Grid[start-2] = "g", "."
		if test.corner {
			g.Grid[start-1-width] = "."
		}
		target, bot := g.Players[0], g.Players[1]
		target.stand(start + 1)
		bot.stand(start)
		g.Bombs = []bomb{{Cell: start + width, Owner: target.ID, Power: 1, Time: g.Now + test.remaining}}
		if test.earlier {
			g.Bombs = append(g.Bombs, bomb{Cell: start - 2, Owner: target.ID, Power: 1, Time: g.Now + 9})
		}
		g.forecast()
		g.practice(test.level)
		if (bot.Planted == 1) != test.counter {
			t.Fatalf("连锁反击判断不符 %+v", test)
		}
		if test.counter {
			for range test.remaining {
				g.step()
				g.practice(test.level)
			}
			if bot.HP != 2 || bot.Cell != start-1-width || target.HP != 1 {
				t.Fatal("高手应在引爆前拐弯避开自己的连锁爆风，并击中对手")
			}
		}
	}
}

func TestPracticeAttacksFromBank(t *testing.T) {
	g := newGame("pvp", []*seat{{member: member{ID: 1}}, {member: member{ID: -10, Bot: true}}}, 1, 1, false)
	g.Now, g.Phase = g.Started, "play"
	const start = 6*width + 6
	for i := range g.Grid {
		g.Grid[i] = "#"
	}
	g.Grid[start], g.Grid[start+1] = "~", "~"
	g.Grid[start-width], g.Grid[start+1-width] = "=", "="
	target, bot := g.Players[0], g.Players[1]
	target.stand(start + 1)
	bot.stand(start)
	target.Vehicle, bot.Vehicle = "skiff", "skiff"
	g.practice(0)
	g.step()
	if bot.To != start-width {
		t.Fatal("两艘气垫艇相邻时，陪练应驶上能放弹的栈桥")
	}
	bot.stand(start)
	g.Grid[start-width], g.Grid[start-1] = "#", "."
	g.practice(0)
	g.step()
	if bot.To != start-1 {
		t.Fatal("身边有岸时应先上岸，不能跟着对手在两格水面间折返")
	}
}

func TestPracticeFinalThree(t *testing.T) {
	g := newGame("pvp", []*seat{{member: member{ID: 1}}, {member: member{ID: -10, Bot: true}}}, 1, 1, false)
	g.Now, g.Phase, g.Ring = g.Started+87*ticks, "play", 5
	g.NextRing = g.Now + 4*ticks
	const start = 6*width + 6
	for i := range g.Grid {
		g.Grid[i] = "#"
	}
	for i := range 3 {
		g.Grid[start+i] = "."
	}
	human, bot := g.Players[0], g.Players[1]
	human.stand(start + 2)
	human.Score = 200
	bot.stand(start)
	bot.BaseScore, bot.Score = 900, 1200
	g.RNG = 1
	g.practice(0)
	if bot.Planted != 0 {
		t.Fatal("本回合领先时不应冒险炸满最后三格")
	}
	bot.Score, bot.Vehicle = 1000, "bike"
	g.RNG = 1
	g.practice(0)
	if bot.Planted != 0 {
		t.Fatal("摩托的冲刺不能挡住整段爆风")
	}
	bot.Vehicle = ""
	g.RNG = 1
	g.practice(0)
	if bot.Planted != 1 {
		t.Fatal("累计分高但当轮落后，有闪避时应能尝试争胜")
	}
	g.forecast()
	g.Now, g.RNG = g.Bombs[0].Time-2, 1
	g.practice(0)
	if bot.Dash <= g.Now || bot.Inv <= g.Bombs[0].Time {
		t.Fatal("末圈没有退路，应能在引爆前主动闪避")
	}
}
