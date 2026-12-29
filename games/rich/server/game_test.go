package rich

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestAllBoardsMatchLocalGame(t *testing.T) {
	// 用浏览器单人版的固定随机序列回放，比较操作总数、冠军和最终资产。
	expected := [][3]int{{709, 2, 11698}, {669, 2, 23626}, {701, 2, 11605}, {718, 0, 10576},
		{707, 2, 19094}, {742, 0, 15409}, {653, 0, 26353}, {719, 1, 10122}}
	for island, want := range expected {
		n := uint32(54896 + island)
		var seats []seat
		for i := range 4 {
			seats = append(seats, seat{ID: -i - 1, Hero: i})
		}
		g := newGame(island, 40, seats, 0, func() float64 { n = n*1664525 + 1013904223; return float64(n) / 4294967296 })
		for range want[0] {
			a := g.auto()
			if !g.act(a) {
				t.Fatalf("岛 %d 第 %d 步无法执行 %+v", island, g.Seq, a)
			}
		}
		first := g.ranking()[0]
		if g.Phase != "over" || first != want[1] || g.assets(first) != want[2] {
			t.Errorf("岛 %d 第 %d 步的结果与单人版不一致，阶段 %s，首位 %d，资产 %d", island, g.Seq, g.Phase, first, g.assets(first))
		}
	}
}

func TestAutoCardChoices(t *testing.T) {
	g := newGame(2, 12, []seat{{ID: 1}, {ID: 2}}, 0, func() float64 { return 0 })
	p := g.current()
	p.Hand = []string{"mine", "swap"}
	g.Players[1].Pos = 3
	if a := g.auto(); a.Type != "card" || a.Index != 0 || a.Target != 5 {
		t.Fatalf("代管应在对手前方且离自己至少五步的格子埋雷，得到 %+v", a)
	}
	g.Traps[4] = "stop"
	if a := g.auto(); a.Type != "card" || a.Index != 1 {
		t.Fatalf("对手被路障拦住时应跳过地雷，得到 %+v", a)
	}
	delete(g.Traps, 4)
	g.Players[1].Pos = 0
	p.Cash = 399
	if a := g.auto(); a.Type != "roll" {
		t.Fatalf("现金不够赔付地雷且对手同格时应保留卡片，得到 %+v", a)
	}
	g.Players[1].Pos = 2
	if a := g.auto(); a.Type != "card" || a.Index != 1 || a.Target != 1 {
		t.Fatalf("跳过地雷后仍可与异地对手换位，得到 %+v", a)
	}
	if !g.act(action{"card", 0, 1}) {
		t.Fatal("玩家仍可自行在前方一格埋雷")
	}
}

func TestAutoFirstStepBlocked(t *testing.T) {
	g := newGame(0, 12, []seat{{ID: 1}, {ID: 2}}, 0, func() float64 { return 0 })
	g.Round = 2
	p := g.current()
	p.Hand = []string{"steer", "boost"}
	g.Traps[1] = "stop"
	if a := g.auto(); a.Type != "roll" {
		t.Fatalf("唯一出口有路障，代管不应消耗改变点数的卡片，得到 %+v", a)
	}
	g.Traps[1] = "mine"
	p.Hand = append(p.Hand, "back")
	if a := g.auto(); a.Type != "card" || a.Index != 2 {
		t.Fatalf("应保留遥控骰子和火箭背包，用回头箭避雷，得到 %+v", a)
	}
	p.Pos, g.Traps[5] = 4, "mine"
	if a := g.auto(); a.Type != "card" || a.Index != 0 {
		t.Fatalf("路口还有另一条路能走，代管可用遥控骰子，得到 %+v", a)
	}
}

func TestAutoShieldBlockedRent(t *testing.T) {
	g := newGame(5, 40, []seat{{ID: 1}, {ID: 2}}, 2, func() float64 { return 0 })
	p := g.current()
	p.Pos, p.Hand = 2, []string{"magnet", "shield"}
	g.Traps[3] = "stop"
	g.Lots[3] = lot{Owner: 1, Level: 1}
	if a := g.auto(); a.Type != "card" || a.Index != 0 {
		t.Fatalf("磁铁能收 450，低租金 429 时保持原顺序，得到 %+v", a)
	}
	g.Lots[3].Level = 4
	if a := g.auto(); a.Type != "card" || a.Index != 1 {
		t.Fatalf("被路障拦停且必付高租金时应先用盾，得到 %+v", a)
	}
	p.Shields = 1
	if a := g.auto(); a.Type != "card" || a.Index != 0 {
		t.Fatalf("已有护盾时不再加盾，得到 %+v", a)
	}
	p.Shields, p.Cash, g.Traps[3] = 0, 399, "mine"
	if a := g.auto(); a.Type != "card" || a.Index != 0 {
		t.Fatalf("现金不够付地雷时应先用磁铁，得到 %+v", a)
	}
}

func TestAutoFinalDraw(t *testing.T) {
	g := newGame(3, 40, []seat{{ID: 1, Hero: 4}, {ID: 2}}, 0, func() float64 { return 0 })
	g.Round = g.Limit
	p := g.current()
	p.Pos, p.Cash, p.Hand = 1, 100, []string{"steer", "steer", "steer"}
	if a := g.auto(); a != (action{"card", 0, 5}) {
		t.Fatalf("末轮应领岔路的 150 金币，得到 %+v", a)
	}
	// 角色和甜点岛各多抽一张。出牌前握四张牌，过起点后恰好满手，后面的幸运卡能折现。
	p.Pos = g.board[0].Back[0]
	path := []int{0, 1, 2, 3, 4, 5}
	before := g.score(path, false)
	p.Hand = append(p.Hand, "steer")
	if g.score(path, false) <= before {
		t.Fatal("过起点抽满手牌后，应计入幸运卡折现")
	}
	if !g.act(action{"card", 0, 6}) || !g.act(action{Type: "settle"}) || p.Cash != 100+g.lapReward()+200 {
		t.Fatalf("实际起点和折现收入不符，余额 %d", p.Cash)
	}
}

func TestAutoFinalProperty(t *testing.T) {
	g := newGame(0, 12, []seat{{ID: 1, Hero: 1}, {ID: 2}}, 0, func() float64 { return 0 })
	p := g.current()
	p.Pos, p.Hand = 2, []string{"steer"}
	g.Lots[7] = lot{Owner: 0, Level: 1}
	g.Round = g.Limit - 1
	if a := g.auto(); a != (action{"card", 0, 5}) {
		t.Fatalf("还有下一轮时应保留加盖偏好，得到 %+v", a)
	}
	g.Round++
	if a := g.auto(); a != (action{"card", 0, 4}) {
		t.Fatalf("末轮加盖不增值，应改去前一格领宝藏，得到 %+v", a)
	}
	// 桃桃以九折买下 800 金币的珊瑚街区地皮，仍有 80 金币净收益。
	g.Phase, p.Pos, g.Remaining = "fork", 56, 2
	if g.score([]int{57, 58}, false) != 180 || g.auto().Index != 1 {
		t.Fatal("末轮选路应计入买地折扣，但仍优先领取另一条路的宝藏")
	}
}

func TestAutoRollRisk(t *testing.T) {
	seats := []seat{{ID: 1, Hero: 1}, {ID: 2}}
	g := newGame(3, 12, seats, 0, func() float64 { return 0 })
	p := g.current()
	p.Pos, p.Hand, p.Cash = g.board[0].Back[0], []string{"back"}, 5000
	for _, i := range []int{1, 2, 4} {
		g.Lots[i] = lot{Owner: 1, Level: 4}
	}
	if g.auto().Type != "roll" {
		t.Fatal("即使前方平均支出较高，付得起租金时也保留必得的过圈奖励")
	}
	p.Cash = 1000
	if g.auto().Type != "card" {
		t.Fatal("过圈后仍可能破产，应使用回头箭")
	}

	g = newGame(0, 12, seats, 0, func() float64 { return 0 })
	p = g.current()
	p.Pos, p.Hand, p.Cash, p.Shares[0] = 6, []string{"swap"}, 400, 4
	g.Players[1].Pos = 7
	g.Lots[5], g.Lots[7], g.Traps[8] = lot{Owner: 0, Level: 1}, lot{Owner: 1, Level: 4}, "mine"
	if g.auto().Type != "card" {
		t.Fatal("变现后只有 1160，换位虽踩雷但可避开 1250 租金导致的破产")
	}
	p.Shares[0]++
	if g.auto().Type != "roll" || !g.act(action{"card", 0, 1}) {
		t.Fatal("能够变现 1260 后代管不再主动换到必踩雷的位置，玩家仍可自行换位")
	}
}

func TestAutoBackNearStart(t *testing.T) {
	g := newGame(3, 12, []seat{{ID: 1}, {ID: 2}}, 0, nil)
	p := g.current()
	p.Hand, p.Shields = []string{"back"}, 1
	// 布丁巷正反走都只有一个点数会付维修费，倒退六步也到不了起点。
	p.Pos = 56
	if g.auto().Type != "roll" {
		t.Fatal("支出相同时应保留回头箭，继续向前走")
	}
	for _, pos := range []int{0, 2} {
		p.Pos = pos
		if g.auto().Type != "card" {
			t.Fatalf("从格 %d 倒退能在下一轮再次经过起点", pos)
		}
	}
	g.Round, p.Pos = g.Limit, 56
	if g.auto().Type != "card" {
		t.Fatal("末轮无需为下一轮保留回头箭")
	}
}

func TestAutoStop(t *testing.T) {
	g := newGame(7, 40, []seat{{ID: 1}, {ID: 2}}, 0, func() float64 { return 0 })
	p := g.current()
	p.Pos, p.Hand, p.Shields = 15, []string{"stop"}, 1
	g.Lots[1] = lot{Owner: 1, Level: 3}
	g.Lots[17] = g.Lots[1]
	for _, i := range g.targets("stop") {
		if i != 16 && i != 17 && i != 91 {
			g.Traps[i] = "stop"
		}
	}
	if a := g.auto(); a.Type != "roll" {
		t.Fatalf("只剩对方房产、通往对方房产的传送门和维修站时应保留路障，得到 %+v", a)
	}
	delete(g.Traps, 88)
	if a := g.auto(); a != (action{"card", 0, 88}) {
		t.Fatalf("代管应改在宝藏格放路障，得到 %+v", a)
	}
	if !g.act(action{"card", 0, 16}) {
		t.Fatal("仍可手动在传送门放路障")
	}
}

func TestAutoPortal(t *testing.T) {
	g := newGame(7, 40, []seat{{ID: 1}, {ID: 2}}, 0, nil)
	p := g.current()
	p.Pos, p.Cash = 15, 500
	g.Phase, g.Remaining = "fork", 1
	g.Lots[1] = lot{Owner: 1, Level: 4}
	if g.auto().Index != 1 {
		t.Fatal("代管应避开跃迁后付不起的租金")
	}
	p.Shields = 1
	g.Traps[1] = "mine"
	if g.auto().Index != 0 {
		t.Fatal("护盾可以免租，跃迁也不会触发终点的地雷")
	}
	g.Traps[16] = "mine"
	if !g.act(g.auto()) || !g.act(g.auto()) || p.Pos != 91 || p.Cash != 250 || p.Shields != 1 {
		t.Fatal("入口地雷不能用护盾抵扣，应改走只需维修的支路")
	}
}

func TestPortalRentLog(t *testing.T) {
	g := newGame(7, 40, []seat{{ID: 1, Name: "甲"}, {ID: 2, Name: "乙"}}, 0, nil)
	r := room{Game: g}
	g.Lots[1] = lot{Owner: 1, Level: 4}
	g.current().Shields, g.current().Cash = 1, 500
	for _, want := range []string{"星环路 · 甲 用护盾免付租金 1500", "星环路 · 甲 向 乙 支付租金 500（应付 1500）"} {
		g.Phase, g.Remaining, g.Path = "move", 1, []int{16}
		if !g.act(action{Type: "settle"}) {
			t.Fatal("跃迁失败")
		}
		for _, p := range g.Players {
			events := r.view(p.ID).Game.Events
			if events[0].Kind == "out" {
				events = events[1:]
			}
			if events[0].Text != want {
				t.Fatalf("双方都应看到实际落点和免付或实付金额，收到 %s", events[0].Text)
			}
		}
	}
}

func TestAutoFinalShop(t *testing.T) {
	g := newGame(0, 12, []seat{{ID: 1}, {ID: 2}}, 0, nil)
	g.Phase, g.Sale = "shop", []string{"steer"}
	g.current().Hand = nil
	g.Round = g.Limit - 1
	if a := g.auto(); a.Type != "shop" {
		t.Fatal("还有下一回合时可购卡")
	}
	g.Round++
	if a := g.auto(); a.Type != "pass" || !g.act(action{Type: "shop", Index: 0}) {
		t.Fatal("最后一回合代管应离店，玩家仍能手动购卡")
	}
}

func TestAutoLateMinePurchase(t *testing.T) {
	g := newGame(2, 12, []seat{{ID: 1}, {ID: 2}}, 0, func() float64 { return 0 })
	g.Phase, g.Sale, g.Round = "shop", []string{"mine", "steer"}, 8
	g.current().Hand = nil
	if a := g.auto(); a.Type != "shop" || a.Index != 0 {
		t.Fatal("剩四轮时仍可买雷")
	}
	g.Round++
	if g.auto().Type != "pass" || !g.act(action{Type: "shop", Index: 0}) {
		t.Fatal("剩三轮时代管应直接离店，玩家仍可买雷")
	}
	g.Phase, g.Round, g.Players[1].Pos = "roll", 10, 3
	if a := g.auto(); a != (action{"card", 0, 5}) {
		t.Fatalf("已有地雷仍可在对手前方布置，得到 %+v", a)
	}
}

func TestAutoShopEnoughCards(t *testing.T) {
	g := newGame(0, 12, []seat{{ID: 1}, {ID: 2}}, 0, nil)
	g.Phase, g.Sale, g.Round = "shop", []string{"shield", "steer"}, 10
	p := g.current()
	p.Hand = []string{"shield"}
	if a := g.auto(); a.Type != "shop" || a.Index != 0 {
		t.Fatal("两轮只剩一张盾卡时仍可补充")
	}
	p.Shields = 1
	if g.auto().Type != "pass" {
		t.Fatal("现有护盾加手中盾卡足够时，直接离店")
	}
	g.Sale = []string{"magnet", "steer"}
	p.Hand = []string{"magnet", "magnet"}
	if g.auto().Type != "pass" || !g.act(action{Type: "shop", Index: 0}) || len(p.Hand) != 3 {
		t.Fatal("同名卡已足够时，代管离店，玩家仍可购买")
	}
}

func TestReconnectKeepsDecisionDeadline(t *testing.T) {
	l := Lobby{turn: 45 * time.Second}
	seats := []seat{{ID: 1}, {ID: 2}}
	r := &room{Game: newGame(0, 12, seats, 0, nil),
		Members: []*member{{seat: seats[0], Online: true}, {seat: seats[1], Online: true}}}
	l.schedule(r)
	first := r.due
	for range 3 {
		r.Members[0].Online = false
		l.syncDecision(r, 1)
		if !r.due.Before(first) || r.Deadline != 0 {
			t.Fatal("暂时离线时应切到电脑接手的短等待")
		}
		r.Members[0].Online = true
		l.syncDecision(r, 1)
		if r.due != first || r.Deadline != first.UnixMilli() {
			t.Fatal("连续重连不能给同一次选择续时")
		}
	}
	r.decision = time.Now().Add(100 * time.Millisecond)
	r.Members[0].Online = false
	l.syncDecision(r, 1)
	if r.due != r.decision {
		t.Fatal("接近截止时断线也不能延后电脑接手")
	}

	r.Game.act(action{Type: "roll"})
	l.schedule(r)
	moving := r.due
	r.Members[0].Online = true
	l.syncDecision(r, 1)
	if r.due != moving || !r.decision.IsZero() {
		t.Fatal("重连不应重新播放移动计时或保留上个阶段的期限")
	}
	r.Game.Turn, r.Game.Phase = 1, "roll"
	l.schedule(r)
	next := r.due
	l.syncDecision(r, 1)
	if r.due != next || !next.After(moving) || r.Deadline != next.UnixMilli() {
		t.Fatal("轮到下一位玩家时应有独立的完整操作时间")
	}
	r.Paused = true
	l.schedule(r)
	if !r.decision.IsZero() || !r.due.IsZero() || r.Deadline != 0 {
		t.Fatal("明确暂停时应停止所有倒计时")
	}
}

func TestPausedRoomLists(t *testing.T) {
	seats := []seat{{ID: 1, Name: "白帆"}, {ID: 2, Name: "小岛"}}
	l := Lobby{rooms: map[string]*room{}}
	for i, code := range []string{"123456", "654321"} {
		g := newGame(0, 12, seats, 0, nil)
		g.Turn = i
		if i == 1 {
			g.current().Pos, g.Phase, g.Remaining = 4, "fork", 2
		}
		l.rooms[code] = &room{summary: summary{ID: code, Name: "小岛冒险"}, Paused: true, Game: g,
			Members: []*member{{seat: seats[0]}, {seat: seats[1]}}}
	}
	waiting, byPlayer := l.roomLists()
	if len(waiting) != 0 || len(byPlayer) != 2 || len(byPlayer[1]) != 2 || len(byPlayer[2]) != 2 {
		t.Fatal("暂停局只能出现在保有席位的账号列表里")
	}
	want := map[string]pausedTurn{
		"123456": {ID: 1, Name: "白帆", Phase: "roll"},
		"654321": {ID: 2, Name: "小岛", Pos: 4, Phase: "fork", Remaining: 2},
	}
	for _, info := range byPlayer[1] {
		if info.Progress == nil || *info.Progress != want[info.ID] {
			t.Fatalf("同名房间没有对应到实际进度 %+v", info)
		}
	}
	raw, err := json.Marshal(byPlayer[1])
	if err != nil || strings.Contains(string(raw), "hand") || strings.Contains(string(raw), "steer") {
		t.Fatal("列表不应携带任何人的手牌")
	}
	resumed := l.rooms["654321"]
	resumed.Paused = false
	resumed.Members = resumed.Members[:1]
	_, byPlayer = l.roomLists()
	if len(byPlayer[2]) != 1 || byPlayer[2][0].ID != "123456" {
		t.Fatal("已放弃席位的账号不应再看到这局")
	}
	for _, info := range byPlayer[1] {
		if info.ID == resumed.ID && info.Progress != nil {
			t.Fatal("恢复游戏后不能继续显示旧的待办操作")
		}
	}
}

func TestPrivateHandAndTurnSequence(t *testing.T) {
	seats := []seat{{ID: 1, Name: "一号"}, {ID: 2, Name: "二号", Hero: 1}}
	r := &room{summary: summary{Host: 1}, Members: []*member{{seat: seats[0], Online: true}, {seat: seats[1], Online: true}},
		Game: newGame(0, 12, seats, 0, nil)}
	v := r.view(1)
	if v.Game.Players[1].Hand[0] != "back" || r.view(2).Game.Players[1].Hand[0] != "steer" || r.Game.Players[0].Hand[0] != "steer" {
		t.Fatal("手牌应只向持有人展示")
	}
	g := r.Game
	var cmd request
	if err := json.Unmarshal([]byte(`{"op":"play","seq":0,"action":{"type":"trade","index":0,"target":2}}`), &cmd); err != nil {
		t.Fatal(err)
	}
	if r.play(2, cmd) || !r.play(1, cmd) || r.play(1, cmd) || g.Players[0].Shares[0] != 2 || g.Seq != 1 {
		t.Fatal("仅当前玩家可以执行一次本回合交易")
	}
	var missing action
	if err := json.Unmarshal([]byte(`{"type":"trade","index":0}`), &missing); err != nil {
		t.Fatal(err)
	}
	g.Traded = false
	if g.act(missing) || g.Seq != 1 {
		t.Fatal("缺少交易数量时不能误卖一股")
	}
}

func TestTransferCardEvents(t *testing.T) {
	seats := []seat{{ID: 1, Name: "甲"}, {ID: 2, Name: "乙", Hero: 1}, {ID: 3, Name: "丙", Hero: 2}}
	g := newGame(0, 24, seats, 0, nil)
	r := room{Game: g}
	p, q := &g.Players[0], &g.Players[1]
	p.Hand = []string{"magnet", "swap", "shield"}
	p.Cash, q.Cash = 51, 138
	if !g.act(action{Type: "card", Index: 0}) || p.Cash != 339 || q.Cash != 0 || q.Out {
		t.Fatal("金币磁铁只扣现有现金，不应使对手破产")
	}
	g.Used = false
	p.Pos, q.Pos = 3, 9
	if !g.act(action{Type: "card", Index: 0, Target: 1}) || p.Pos != 9 || q.Pos != 3 {
		t.Fatal("未能交换位置")
	}
	for _, id := range []int{1, 2} {
		v := r.view(id).Game
		if v.Events[1].Text != "甲 使用了金币磁铁，收到 288 金币（乙 138、丙 150）" ||
			v.Events[0].Text != "甲 使用了换位手套，移至岛民邀约，乙移至幸运卡" {
			t.Fatalf("双方应看到准确的换位地点和收支 %+v", v.Events)
		}
		if id == 2 && v.Players[0].Hand[0] != "back" {
			t.Fatal("不能透露尚未使用的卡")
		}
	}
}

func TestPrivateCardEvents(t *testing.T) {
	seats := []seat{{ID: 1, Name: "甲"}, {ID: 2, Name: "乙", Hero: 1}}
	g := newGame(0, 12, seats, 0, func() float64 { return .1 })
	r := room{Game: g}
	g.draw(1)
	g.Phase, g.Sale = "shop", []string{"mine", "boost", "build"}
	if len(r.view(2).Game.Sale) != 0 || len(r.view(1).Game.Sale) != 3 {
		t.Fatal("只有选购者能看到商店卡片")
	}
	if !g.act(action{Type: "shop", Index: 0}) || len(r.view(2).Game.Sale) != 0 {
		t.Fatal("购买后不应透露商店选项")
	}
	g.Phase = "visit"
	if !g.act(action{Type: "visit", Index: 1}) || !g.act(action{Type: "next"}) {
		t.Fatal("未能领取活动奖励并交接回合")
	}
	other := r.view(2).Game
	owner := r.view(1).Game
	if got := owner.Events[1].Text; got != "甲 买了弹跳地雷，支付 240，剩余 2960 金币" {
		t.Fatalf("本人应看到购卡当时的价格和余额，收到 %s", got)
	}
	for i, want := range []string{"甲 获得 1 张卡片 · 160 金币", "甲 买了 1 张卡片", "甲 获得 1 张卡片"} {
		e := other.Events[i]
		if e.Text != want || e.Kind != owner.Events[i].Kind || e.Seq != owner.Events[i].Seq {
			t.Fatalf("对手看到的记录有误 %+v", e)
		}
	}
	for i, name := range []string{"遥控骰子", "地雷", "火箭背包"} {
		if !strings.Contains(owner.Events[i].Text, name) {
			t.Fatalf("本人记录缺少%s，收到 %s", name, owner.Events[i].Text)
		}
	}
	if !g.act(action{Type: "card", Index: 1}) {
		t.Fatal("乙未能使用免租盾")
	}
	played := r.view(1).Game.Events[0]
	if played.Text != "乙 使用了免租盾" || played.Played == nil || played.Played.Key != "shield" {
		t.Fatalf("已使用的卡片应公开 %+v", played)
	}
}
