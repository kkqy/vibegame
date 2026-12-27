package bman

import (
	"slices"
	"testing"
)

func TestCoopPickupOrder(t *testing.T) {
	for _, reverse := range []bool{false, true} {
		g := newGame("story", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}, 1, 1, false)
		a, b := g.Players[0], g.Players[1]
		if reverse {
			slices.Reverse(g.Players)
		}
		g.Enemies = nil
		a.Cards = []string{"magnet"}
		b.stand(a.Cell + 1)
		b.HP--
		g.Drops = []drop{{b.Cell, "heart"}, {b.Cell, "star"}}
		g.resolveDamage()
		if b.HP != b.MaxHP || b.Stars != 1 || b.Score != 50 || a.Score != 0 || len(g.Drops) != 0 {
			t.Fatal("满血队员的磁铁不应抢走脚下的爱心，同样能用的星屑应由近处队员拾取")
		}
		g.Drops = []drop{{b.Cell, "heart"}}
		a.HP--
		g.resolveDamage()
		if a.HP != a.MaxHP || a.Score != 25 || len(g.Drops) != 0 {
			t.Fatal("踩着爱心的队员已满血时，受伤队员的磁铁应能收取爱心")
		}
	}
}

func TestCoopMagnetLeavesSupplies(t *testing.T) {
	g := newGame("story", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}, 1, 1, false)
	g.Now, g.Phase = g.Started, "play"
	a, b := g.Players[0], g.Players[1]
	a.Cards, a.Shield = []string{"magnet"}, 3
	b.HP--
	b.stand(a.Cell + 3)
	b.walk(g.Now, a.Cell+2, 7)
	g.Drops = []drop{{a.Cell + 2, "heart"}, {a.Cell + 1, "shield"}}
	g.Now += 3
	g.collectDrops()
	if len(g.Drops) != 2 || a.Score != 0 {
		t.Fatal("满值磁铁不应在赶来的队员之前把爱心和护盾换成分数")
	}
	g.Now++
	g.collectDrops()
	if b.HP != b.MaxHP || b.Score != 25 || len(g.Drops) != 1 {
		t.Fatal("队员下一帧走到爱心上应能回血")
	}
	a.stand(a.Cell + 1)
	g.collectDrops()
	if a.Score != 25 || len(g.Drops) != 0 {
		t.Fatal("满盾玩家主动踩上护盾仍能得分")
	}
	b.HP = 0
	g.Drops = []drop{{a.Cell + 1, "heart"}}
	g.collectDrops()
	if a.Score != 50 || len(g.Drops) != 0 {
		t.Fatal("无需为已倒下的队员保留爱心")
	}
}

func TestCappedPickupScore(t *testing.T) {
	g := newGame("pvp", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}, 1, 1, false)
	a, b := g.Players[0], g.Players[1]
	b.stand(a.Cell)
	a.Shield = 1
	b.Shield = 0
	g.RNG = 1
	g.Drops = []drop{{a.Cell, "shield"}}
	g.resolveDamage()
	if a.Shield != 1 || b.Shield != 0 || a.Score != 25 || b.Score != 0 || len(g.Drops) != 0 {
		t.Fatal("抽到的玩家护盾已满时只计一次分，不转送给对手")
	}
	g.RNG = 1024
	g.Drops = []drop{{a.Cell, "shield"}}
	g.resolveDamage()
	if a.Shield != 1 || b.Shield != 1 || a.Score != 25 || b.Score != 25 || len(g.Drops) != 0 {
		t.Fatal("同格争夺时后一个席位也能获得道具和得分")
	}
}

func TestLastBlastDropsBeforeDraft(t *testing.T) {
	g := newGame("story", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}, {member: member{ID: 3}}}, 1, 1, false)
	g.Phase, g.Now = "play", g.Started
	a, b, c := g.Players[0], g.Players[1], g.Players[2]
	const center = width + 3
	a.stand(center)
	b.stand(center + 1)
	c.stand(center - 1)
	a.Cards, a.Shield = []string{"bubble"}, 2
	b.Cards, b.Shield, b.Capacity = []string{"magnet"}, 2, 5
	b.HP--
	c.HP, c.Inv = 1, 0
	g.Enemies = nil
	g.spawn("slime", center, 1)
	g.Vehicles = []drop{{center, "bike"}}
	g.Drops = []drop{{center, "shield"}, {center - 1, "heart"}, {center + 1, "bomb"}, {center + 4, "star"}}
	g.Fires = []fire{{Cells: []int{center - 1, center, center + 1, center + 4}, Owner: c.ID, End: g.Now + 5, Damage: 1}}
	g.step()
	if g.Phase != "draft" || c.HP != 0 || a.Vehicle != "" || a.Shield != 2 || b.HP != b.MaxHP || b.Shield != 3 {
		t.Fatal("最后一击后先判定倒下，磁铁应吸取爱心和铃铛队友不需要的护盾，不捡车")
	}
	if b.Score != 800 || b.Stars != 1 || slices.ContainsFunc(g.Events, func(e event) bool { return e.Type == "pickup" }) {
		t.Fatal("过关补给不应额外计分、重复提示或吸取两格外的星屑")
	}
	if slices.Contains(b.Options, "guard") || slices.Contains(b.Options, "rest") || slices.Contains(b.Options, "pack") {
		t.Fatalf("应按结算后的属性生成遗物候选：%v", b.Options)
	}
}

func TestSharedCellDamageEvent(t *testing.T) {
	g := newGame("pvp", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}, 1, 1, false)
	a, b := g.Players[0], g.Players[1]
	g.Now = a.Inv
	b.stand(a.Cell)
	a.Shield = 1
	g.Fires = []fire{{Cells: []int{a.Cell}, Start: g.Now, End: g.Now + 10, Owner: a.ID}}
	g.resolveDamage()
	if a.HP != a.MaxHP || a.Shield != 0 || b.HP != b.MaxHP-1 || len(g.Events) != 2 {
		t.Fatal("同格爆风应分别结算护盾和生命")
	}
	if g.Events[0].Player != a.ID || g.Events[0].Type != "guard" || g.Events[1].Player != b.ID || g.Events[1].Type != "hurt" {
		t.Fatal("同格受击提示要标明各自的玩家和实际损失")
	}
}

func TestCoopActionFeedback(t *testing.T) {
	g := newGame("story", []*seat{{member: member{ID: 17}}, {member: member{ID: 39}}}, 8, 5, false)
	g.Now, g.Phase, g.Enemies = g.Started+ticks, "play", nil
	a, b := g.Players[0], g.Players[1]
	a.Cards, b.Cards = []string{"magnet"}, []string{"charm"}
	b.stand(g.Gates[0] + width)
	g.Vehicles = []drop{{b.Cell, "bike"}}
	g.Drops = []drop{{a.Cell + 1, "star"}}
	g.collect()
	g.input(b, 0, "")
	g.movePlayers()
	g.input(b, -1, "")
	g.Now = b.Until
	g.movePlayers()
	g.input(b, -1, "bomb")
	g.Fires = []fire{{Cells: []int{b.Cell}, Owner: b.ID}}
	g.resolveDamage()
	g.input(a, 1, "dash")
	want := []event{
		{Type: "ride", Player: b.ID}, {Type: "pickup", Player: a.ID},
		{Type: "dash", Player: b.ID}, {Type: "dash", Player: b.ID},
		{Type: "plant", Player: b.ID}, {Type: "pickup", Player: b.ID},
		{Type: "dash", Player: a.ID},
	}
	if !slices.EqualFunc(g.Events, want, func(e, w event) bool { return e.Type == w.Type && e.Player == w.Player }) {
		t.Fatalf("拾车、磁铁收取、传送两端、放弹、猫爪护身和冲刺应标出本人：%+v", g.Events)
	}
}

func TestPublicActionFeedback(t *testing.T) {
	human := &seat{member: member{ID: 17}}
	bot := &seat{member: member{ID: -10, Bot: true}}
	for _, g := range []*game{
		newGame("story", []*seat{human}, 8, 1, true),
		newGame("pvp", []*seat{human, bot}, 8, 1, false),
	} {
		g.Phase = "play"
		for _, p := range g.Players {
			g.input(p, -1, "bomb")
		}
		if len(g.Events) != len(g.Players) || slices.ContainsFunc(g.Events, func(e event) bool { return e.Player != 0 }) {
			t.Fatalf("单人和竞技的动作音效应保留：%+v", g.Events)
		}
	}
}
