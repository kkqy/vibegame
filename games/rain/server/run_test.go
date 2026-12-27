package rain

import (
	"math"
	"slices"
	"testing"
)

func TestJoinOverWater(t *testing.T) {
	s := newRun(voyage{Mode: "endless", Seed: "长航0"}, []seat{{ID: 0}})
	// 第一段第 110 帧，1P 快跳到下一座岛，上一处落水点还在身后近 300 像素。
	mate := s.Players[0]
	mate.point, mate.Spawn, mate.Floor = point{421, 332}, point{126, 372}, -1
	mate.VX, mate.VY = 158, 304
	s.joinPlayer(seat{ID: 1, Hero: 2})
	p := s.player(1)
	for range 60 {
		s.move(p, 0, 0)
	}
	if p.HP != p.Max || p.Floor < 0 || p.point != p.Spawn || math.Abs(p.X-mate.X) > 30 {
		t.Fatal("新加入的信使应落在身边的主岛上，不该扣血或回到遥远的重生点")
	}
	mate.Online = false
	s.joinPlayer(mate.seat)
	if mate.point != (point{421, 332}) || mate.VX != 158 || mate.VY != 304 {
		t.Fatal("同一位信使重连应接着完成跳跃")
	}
}

func TestStopAfterFall(t *testing.T) {
	s := newRun(voyage{Mode: "endless", Seed: "长航0", Difficulty: 1}, []seat{{ID: 0}})
	p := s.Players[0]
	for range 157 {
		s.step([4]int{right}, [4]int{})
	}
	if p.HP != 108 {
		t.Fatal("第一次落水应正常扣一成生命")
	}
	if p.Floor != 0 {
		t.Fatal("回岸后要立即站稳，否则接着起跳会耗掉空中跳跃")
	}
	for range 15 {
		s.step([4]int{right}, [4]int{})
	}
	for range 50 {
		s.step([4]int{}, [4]int{})
	}
	if p.Floor != 0 || p.HP != 108 {
		t.Fatal("回岸后稍迟松手，不应跌回海里")
	}
}

func TestMailbagReinforcements(t *testing.T) {
	s := newRun(voyage{Mode: "endless", Seed: "长航1", Difficulty: 1}, []seat{{ID: 0, Hero: 1}, {ID: 1, Hero: 2, Alt: true}})
	s.Depth = 12
	s.stage = makeStage(s.Seed, s.Mode, s.Depth, 0, false)
	s.beginJob(slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "station" && o.Value == 1 }))
	thief := s.Foes[0]
	// 双人慢局，归队后仍按邮袋精英的年龄计算，不重新开始计时。
	s.T, s.Time, s.NextSpawn = 27198, 2407, 2423
	mate := s.Players[1]
	mate.Online = false
	for thief.Age = 30 * 60; thief.Age < 45*60; thief.Age++ {
		if thief.Age == 36*60 {
			s.joinPlayer(mate.seat)
		}
		s.T++
		s.Time++
		s.waves(s.living())
	}
	if len(s.Foes) != 1 || s.NextSpawn <= s.Time || s.NextSpawn > s.Time+65 {
		t.Fatal("喘息期间不应增援，仍应按正常间隔安排下一波")
	}
	s.Time = s.NextSpawn
	s.waves(s.living())
	if len(s.Foes) != 6 || s.NextSpawn != s.Time+65 {
		t.Fatal("恢复时只来一波，不补刷之前的潮兽")
	}
}

func TestSailWithLootInFlight(t *testing.T) {
	for _, wait := range []int{0, 40} {
		s := newRun(voyage{Mode: "story", Seed: "雾松", Difficulty: 1}, []seat{{ID: 0}, {ID: 1, Hero: 1}})
		s.Phase = "clear"
		s.Bag["stamp"], s.Bag["compass"] = 3, 1
		gate := s.stage.Sites[slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "gate" })]
		captain, mate := s.Players[0], s.Players[1]
		captain.point = gate.point
		mate.point, mate.HP = point{gate.X + 110, gate.Y}, 29
		s.Drops = []pickup{
			{point: point{gate.X + 180, gate.Y - 80}, ID: s.nextID(), Age: 1, Type: "gold", Value: 45},
			{point: point{gate.X + 191, gate.Y - 75}, ID: s.nextID(), Age: 1, Type: "hp", Value: 40},
		}
		for range wait {
			s.step([4]int{}, [4]int{})
		}
		s.step([4]int{use}, [4]int{})
		if s.Depth != 2 || s.Gold != 68 || mate.HP != 111 || mate.Shield != 5 || len(s.Drops) != 0 {
			t.Fatalf("等 %d 帧启航后贝币 %d，队友生命 %v，护盾 %v", wait, s.Gold, mate.HP, mate.Shield)
		}
	}
}

func TestShareNearbyOrb(t *testing.T) {
	s := newRun(voyage{Mode: "story", Seed: "雾松"}, []seat{{ID: 0}, {ID: 1}, {ID: 2}, {ID: 3}})
	captain, far, near, away := s.Players[0], s.Players[1], s.Players[2], s.Players[3]
	captain.point, far.point = point{15.75, 100}, point{18, 100}
	near.point, away.point = point{16.22, 100}, point{14, 100}
	away.Online = false
	far.HP, near.HP, away.HP = 10, 10, 10
	take := func() {
		s.Drops = append(s.Drops, pickup{ID: s.nextID(), point: point{0, 100}, Age: 20, Type: "hp", Value: 13})
		s.pickups(false)
	}
	s.Bag["compass"] = 1
	take()
	if captain.Shield != 5 {
		t.Fatal("救生罗盘还能加盾时，球应归最近的队员")
	}
	captain.Shield, s.Tide = 60, "vial"
	take()
	if captain.Shield != 73 {
		t.Fatal("罗盘已满，春雨航线仍可加盾")
	}
	captain.Shield = 80
	take()
	if far.HP != 10 || near.HP != 23 || near.Shield != 5 || away.HP != 10 {
		t.Fatal("最近的队员用不上时，球应给附近最近的在线伤员")
	}
	near.HP, far.X = 0, 19
	take()
	if far.HP != 10 || near.HP != 0 || len(s.Drops) != 0 {
		t.Fatal("倒地和拾取范围外的队友不能接球")
	}
}

func TestBuyLastHammer(t *testing.T) {
	// 这条航线有两家商店都卖锻潮锤。两人同时购买时按共享背包依次扣款。
	s := newRun(voyage{Mode: "story", Difficulty: 1, Seed: "漂流17716"}, []seat{{ID: 0}, {ID: 1}})
	s.Bag["hammer"], s.Gold = 2, 90
	i := 0
	for _, o := range s.stage.Sites {
		if o.Kind == "shop" {
			s.Players[i].point = o.point
			i++
		}
	}
	s.step([4]int{use, use}, [4]int{})
	if s.Bag["hammer"] != 3 || s.Gold != 50 || len(s.Found) != 1 {
		t.Fatal("锻潮锤已达上限，不应继续购买和扣款")
	}
	if !slices.ContainsFunc(s.Notices, func(n notice) bool {
		return n.Text == "获得「锻潮锤」 · 命中后生命低于 25% 时直接击破"
	}) {
		t.Fatal("第三把锻潮锤应显示已达到的击破上限")
	}
}

func TestBuyPearlWithNewPlate(t *testing.T) {
	s := newRun(voyage{Mode: "story", Difficulty: 1, Seed: "铁壁133"}, []seat{{ID: 0}, {ID: 1}})
	buyer := s.player(1)
	for _, o := range s.stage.Sites {
		if o.Kind == "shop" && o.Item == "pearl" {
			buyer.point = o.point
		}
	}
	s.Bag["pearl"], s.Gold, s.RNG.Seed = 2, 120, 11
	if s.reward(2) != "pearl" {
		t.Fatal("没有钢板时第三颗宝珠仍有用")
	}
	s.RNG.Seed = 654
	s.offer(0, 0, 0)
	s.T = 479
	s.step([4]int{one, use}, [4]int{})
	if s.Gold != 120 || s.Bag["pearl"] != 2 || buyer.Shield != 60 {
		t.Fatal("队友先选了钢板，两颗宝珠已能充满护盾，不应再扣款")
	}
	s.RNG.Seed = 11
	if s.reward(2) != "sun" {
		t.Fatal("已有铁壁和两颗宝珠，随机奖励应改为同品级的人造日轮")
	}
}

func TestLastHammerDuringOffer(t *testing.T) {
	s := newRun(voyage{Mode: "endless", Seed: "雾松", Difficulty: 1}, []seat{{ID: 0}, {ID: 1}})
	s.Bag["hammer"], s.RNG.Seed = 2, 240
	s.offer(1, 2, 0)
	s.Quest, s.RNG.Seed = catalog.Contracts[s.stage.Contract].Goal, 2032
	s.pickups(false)
	if s.Bag["hammer"] != 3 || !slices.Equal(s.Offer.Items, []string{"storm", "hammer", "feather"}) {
		t.Fatal("委托送出第三把锤，不能替换队友正在看的选项")
	}
	s.choose(one)
	s.Charge, s.RNG.Seed = 0, 2032
	s.pickups(false)
	if s.Bag["saw"] != 1 || s.RNG.Seed != 2528093858 {
		t.Fatal("满级后委托应发放同品级的遗物，不额外消耗随机数")
	}
	s.RNG.Seed = 240
	s.offer(1, 2, 0)
	if !slices.Equal(s.Offer.Items, []string{"storm", "saw", "feather"}) {
		t.Fatal("新抽取的备选项也应排除已满级的锻潮锤")
	}
}

func TestFullStacksDuringVoyage(t *testing.T) {
	s := newRun(voyage{Mode: "endless", Difficulty: 1, Seed: "空邮0"}, []seat{{ID: 0}})
	s.Bag = map[string]int{"key": 5, "spring": 5, "sole": 9, "glass": 13}
	s.RNG.Seed = 1852
	s.offer(0, 0, 0)
	if !slices.Equal(s.Offer.Items, []string{"spring", "sole", "key"}) {
		t.Fatal("差一件到达上限时仍应抽到原奖励")
	}
	s.Bag = map[string]int{"key": 7, "spring": 6, "sole": 10, "glass": 14}
	s.RNG.Seed = 1852
	s.offer(0, 0, 0)
	if !slices.Equal(s.Offer.Items, []string{"magnet", "tea", "plate"}) || s.RNG.Seed != 1642109154 {
		t.Fatal("叠满后新抽取的三项奖励应与本地一致，且不多用随机数")
	}
}

func TestChargedCoilNotice(t *testing.T) {
	s := newRun(voyage{Mode: "story", Difficulty: 1, Seed: "虹91"}, []seat{{ID: 0}})
	s.collect("storm")
	s.collect("battery")
	s.collect("storm")
	if !slices.ContainsFunc(s.Notices, func(n notice) bool {
		return n.Text == "获得「风暴线圈」 · 弹道或双刃每命中 2 次，电击附近其他敌人，基础伤害 72"
	}) {
		t.Fatal("再次拾取风暴线圈时，提示应反映磁暴的触发间隔和两件线圈的基础伤害")
	}
}

func TestShoreBelowTram(t *testing.T) {
	s := newRun(voyage{Mode: "story", Seed: "雾松"}, []seat{{ID: 0}})
	p := s.Players[0]
	from, to := s.stage.Track[0], s.stage.Track[1]
	p.point, p.Inv = from, 1200
	s.step([4]int{use}, [4]int{})
	for i := 0; i < 550 && p.Ride != 0; i++ {
		s.step([4]int{}, [4]int{})
	}
	shore := s.stage.Ground[slices.IndexFunc(s.stage.Ground, func(o platform) bool {
		return o.Kind == "ground" && to.X > o.X && to.X < o.X+o.W
	})]
	if p.point != to || p.Spawn != (point{to.X, shore.Y}) {
		t.Fatalf("到站后应记住脚下主岛，实际为 %v", p.Spawn)
	}
	p.Floor, p.Y, p.VY = -1, 524, 300
	s.step([4]int{}, [4]int{})
	if p.point != p.Spawn || p.HP != p.Max-math.Ceil(p.Max*.1) {
		t.Fatalf("落水后位置或扣血不对，位置 %v，生命 %v", p.point, p.HP)
	}
}

func TestJumpBackThroughPlatform(t *testing.T) {
	s := newRun(voyage{Mode: "story", Seed: "雾松"}, []seat{{ID: 0}, {ID: 1}})
	p := s.Players[0]
	s.step([4]int{down}, [4]int{})
	s.step([4]int{jump}, [4]int{})
	if p.Y >= p.Spawn.Y {
		t.Fatal("下落后未跳回平台上方")
	}
	p.Inv = 0
	s.hurt(p, 1000)
	for range 74 {
		s.step([4]int{0, use}, [4]int{})
	}
	if p.HP == 0 {
		t.Fatal("平台上的队友未能救起信使")
	}
	hp := p.HP
	for range 60 {
		s.step([4]int{}, [4]int{})
	}
	if p.Floor != 0 || p.HP != hp {
		t.Fatal("获救后静止不动仍穿过平台落水")
	}
}

func TestBossDuringUltimate(t *testing.T) {
	s := newRun(voyage{Mode: "story", Seed: "红月0", Difficulty: 1}, []seat{{Hero: 4}})
	p := s.Players[0]
	gate := slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "gate" })
	s.Station.Lit = 2
	p.point = s.stage.Sites[gate].point
	s.step([4]int{ult}, [4]int{})
	s.step([4]int{use}, [4]int{})
	if s.Phase != "boss" || p.Inv < p.Active {
		t.Fatal("敲钟进入守卫战应保留红月轮舞的免伤")
	}
	s.step([4]int{down}, [4]int{})
	for p.Active > 0 {
		s.step([4]int{}, [4]int{})
	}
	if p.HP != p.Max-math.Ceil(p.Max*.1) {
		t.Fatalf("轮舞期间只应扣落水的生命，实际剩余 %v", p.HP)
	}
}

func TestAssaultDirection(t *testing.T) {
	for _, dir := range []int{left, right, 0, left | right} {
		s := newRun(voyage{Mode: "story", Seed: "逆风", Difficulty: 1}, []seat{{Hero: 4}})
		p := s.Players[0]
		p.X = 180
		want := 1.0
		if dir == left {
			want = -1
		}
		s.spawn(2, p.X-87*want, p.Y, false, false)
		s.step([4]int{dir | fire | skill}, [4]int{})
		if len(s.Bullets) != 1 || s.Bullets[0].VX*want >= 0 {
			t.Fatal("同帧发出的剑气仍应瞄准敌人")
		}
		if dir == 0 || dir == left|right {
			want = -want
		}
		s.step([4]int{}, [4]int{})
		if p.Face != want || p.VX*want <= 0 {
			t.Fatalf("按键 %d，突袭应向 %v，实际速度 %v", dir, want, p.VX)
		}
	}
}

func TestDashDuringUltimate(t *testing.T) {
	s := newRun(voyage{Mode: "story", Seed: "潮", Difficulty: 1}, []seat{{Hero: 4}})
	p := s.Players[0]
	s.step([4]int{ult}, [4]int{})
	s.step([4]int{skill}, [4]int{})
	if p.Dash == 0 {
		t.Fatal("未发动破风突袭")
	}
	for p.Active > 0 {
		s.hurt(p, 20)
		s.step([4]int{}, [4]int{})
	}
	if p.HP != p.Max {
		t.Fatal("破风突袭提前结束了红月轮舞的免伤")
	}
	s.step([4]int{}, [4]int{})
	s.hurt(p, 20)
	if p.HP == p.Max {
		t.Fatal("绝技结束后仍在免伤")
	}
}

func TestHuntWithoutRandomElites(t *testing.T) {
	s := newRun(voyage{Mode: "story", Seed: "长航57"}, []seat{{ID: 0}})
	m := s.stage
	// 旧档的最后一项是萤火旗，不能将已送达的专递误当成完成了黑潮。
	if m.Contract != 5 || m.Express.Site != 36 || m.Sites[36].Kind != "express" || len(m.Sites) != 38 || m.Sites[37].Kind != "trial" {
		t.Fatal("黑潮应追加在萤火旗之后")
	}
	s.Phase, s.Found = "clear", []int{36}
	s.Players[0].point = m.Sites[37].point
	s.step([4]int{use}, [4]int{})
	if s.Trial != 2 || len(s.Foes) != 2 {
		t.Fatal("清场后应能主动挑战两名精英")
	}
	for _, e := range s.Foes {
		e.HP = 0
	}
	s.step([4]int{}, [4]int{})
	if s.Quest != 2 || s.Charge != 1 || s.Trial != 0 {
		t.Fatal("黑潮的两名精英应足以完成猎潮行动")
	}
}

func TestTrialAfterGuardians(t *testing.T) {
	s := newRun(voyage{Mode: "story", Seed: "挑战58", Difficulty: 1}, []seat{{ID: 0}})
	s.Phase = "clear"
	i := slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "trial" })
	s.Players[0].point = s.stage.Sites[i].point
	s.step([4]int{use}, [4]int{})
	// 守卫战后不再刷怪。这条路线的弹簧螺会跳进海里，剩余目标应由补出的精英完成。
	for range 240 {
		s.step([4]int{fire | skill | ult}, [4]int{})
	}
	if s.Trial != 0 || s.Stats.Elite != 2 || len(s.Foes) != 0 || len(s.Loot) != 1 {
		t.Fatalf("挑战还需击败 %d，实际击败 %d，场上剩余 %d，奖品 %v", s.Trial, s.Stats.Elite, len(s.Foes), s.Loot)
	}
}

func TestCollectAfterRevival(t *testing.T) {
	s := newRun(voyage{Mode: "story", Seed: "潮"}, []seat{{ID: 0}})
	s.collect("star")
	s.collect("anchor")
	s.Players[0].HP = 0
	s.step([4]int{}, [4]int{})
	if s.Bag["star"] != 0 || !slices.Contains(s.Loot, "star") {
		t.Fatal("消耗归航星后，图鉴仍应保留发现记录")
	}
	s.collect("star")
	if !slices.Equal(s.Loot, []string{"anchor", "star"}) || s.Bag["star"] != 1 {
		t.Fatalf("再次拾取后顺序或数量不符，记录 %v，背包 %v", s.Loot, s.Bag)
	}
}

func TestRescueAtGate(t *testing.T) {
	for _, seats := range [][]seat{
		{{ID: 0}, {ID: 1}, {ID: 3}},
		{{ID: 1}, {ID: 3}, {ID: 0}},
	} {
		s := newRun(voyage{Mode: "story", Seed: "雾松", Difficulty: 1}, seats)
		gate := slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "gate" })
		s.Station.Lit = 1
		for _, p := range s.Players {
			p.point, p.Inv = s.stage.Sites[gate].point, 0
		}
		q := s.player(1)
		q.JumpBuffer = 3
		s.hurt(q, 1000)
		for range 73 {
			s.step([4]int{use}, [4]int{})
		}
		// 最后一帧，倒地者按交互和呼救，另一名队友赶来帮忙。
		held := [4]int{use, use | ping, 0, use}
		s.step(held, [4]int{})
		if q.HP == 0 || q.Inv != 126 || q.Mark != nil || s.player(0).Rescues+s.player(3).Rescues != 1 {
			t.Fatalf("席位 %v 复苏时机、标记或救援次数不符", seats)
		}
		if q.JumpBuffer != 0 {
			t.Fatal("获救后不应执行倒下前预按的跳跃")
		}
		s.step(held, [4]int{})
		if s.Phase != "roam" {
			t.Fatalf("席位 %v 在施救时误敲钟", seats)
		}
		s.step([4]int{}, [4]int{})
		s.step([4]int{0, use}, [4]int{})
		if s.Phase != "boss" {
			t.Fatal("获救后重新按交互应能敲钟")
		}
	}
}

func TestLateRescueAtChest(t *testing.T) {
	s := newRun(voyage{Mode: "endless", Seed: "归队27", Difficulty: 2}, []seat{{ID: 0}, {ID: 1}, {ID: 2}, {ID: 3}})
	down := s.player(2)
	down.HP, down.Revive = 0, 73
	s.step([4]int{0, use | rescueOnly}, [4]int{})
	if down.HP == 0 || s.player(1).Rescues != 1 {
		t.Fatal("施救按键仍能救起队友")
	}
	// 4P 看到的是施救提示，按键到达时 2P 已救起了 3P。
	late := [4]int{0, 0, 0, use | rescueOnly}
	s.step(late, late)
	s.step([4]int{0, 0, 0, use | fire}, [4]int{0, 0, 0, fire})
	if s.Offer != nil || s.player(3).Input != use|fire {
		t.Fatal("迟到的施救或继续按住交互时不应开箱")
	}
	s.step([4]int{}, [4]int{})
	s.step([4]int{0, 0, 0, use}, [4]int{})
	if s.Offer == nil || s.Offer.Player != 3 {
		t.Fatal("松开后再按交互应由 4P 开箱")
	}
}

func TestRescueWhenAnotherFallenPlayerReturns(t *testing.T) {
	for _, tc := range []struct{ gap, progress float64 }{{33, 1}, {0, 0}} {
		s := newRun(voyage{Mode: "story", Seed: "雾松"}, []seat{{ID: 0}, {ID: 1}, {ID: 2}, {ID: 3}})
		a, b, c, d := s.player(0), s.player(1), s.player(2), s.player(3)
		c.X, d.X = s.stage.Sites[0].X, s.stage.Sites[0].X
		a.X, b.X = c.X-tc.gap, c.X-tc.gap
		b.HP, d.HP, b.Online = 0, 0, false
		for range 72 {
			s.step([4]int{0, 0, use}, [4]int{})
		}
		s.joinPlayer(b.seat)
		s.step([4]int{0, 0, use}, [4]int{})
		if d.Revive != 73 {
			t.Fatalf("2P 在相距 %g 处归队，中断了 3P 对 4P 的施救", tc.gap)
		}
		s.step([4]int{use, 0, use}, [4]int{})
		if d.HP == 0 || b.Revive != tc.progress || s.Offer != nil {
			t.Fatalf("应先救起 4P，相距 %g 时 2P 进度为 %g", tc.gap, b.Revive)
		}
	}
}

func TestOfferOpeningFrame(t *testing.T) {
	for _, paid := range []bool{false, true} {
		s := newRun(voyage{Mode: "story", Seed: "雾松", Difficulty: 1}, []seat{{ID: 0}, {ID: 1}})
		mate, owner := s.Players[0], s.Players[1]
		for _, o := range s.stage.Sites {
			if o.Kind == "chest" && o.Value == 2 {
				owner.point = o.point
			}
			if o.Kind == "diary" {
				mate.point = o.point
			}
		}
		owner.HP, owner.Inv, s.Gold = 1, 0, 0
		if paid {
			s.Gold = 500
		}
		s.bullet(-1, point{owner.X - 15, owner.Y - 10}, 0, 300, 17, "enemy", "#fff", 60, 0, 3, 0)
		s.step([4]int{0, use}, [4]int{})
		if !paid {
			if owner.HP != 0 || s.Offer != nil {
				t.Fatal("开箱失败不应挡住攻击")
			}
			continue
		}
		s.step([4]int{use | dash}, [4]int{})
		if owner.HP != 1 || s.Offer == nil || s.Offer.Player != owner.ID {
			t.Fatal("开箱当帧应保护选择人，保留他的选项")
		}
		if mate.Dash == 0 {
			t.Fatal("队友暂时不能拆信，但仍可同时按下冲刺")
		}
	}
}

func TestOfflineOfferAtGate(t *testing.T) {
	s := newRun(voyage{Mode: "story", Seed: "潮"}, []seat{{ID: 0}, {ID: 2}})
	owner, mate := s.Players[0], s.Players[1]
	s.offer(owner.ID, 0, 0)
	s.Offer.Cursor = 1
	pending := s.Offer
	mate.point = s.stage.Sites[slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "gate" })].point
	ring := [4]int{0, 0, use}
	s.Station.Lit = 1
	owner.Online = false
	s.step([4]int{}, [4]int{})
	owner.Online = true
	before := len(s.Notices)
	s.step(ring, ring)
	if s.Offer != pending || s.Offer.Cursor != 1 || s.Phase != "roam" {
		t.Fatal("短暂掉线后应能继续挑选遗物，队友敲钟仍需等待")
	}
	if len(s.Notices) != before {
		t.Fatal("等待只在设施旁提示，不应发全队通知")
	}
	owner.Online = false
	s.Station.Lit = 0
	s.step(ring, ring)
	if s.Offer != pending || s.Phase != "roam" {
		t.Fatal("尚未点亮邮站，敲钟不应代选")
	}
	s.Station.Lit = 1
	mate.HP = 0
	s.step(ring, ring)
	if s.Offer != pending {
		t.Fatal("倒下的队员不能代选")
	}
	mate.HP = mate.Max
	s.step(ring, ring)
	if s.Phase != "boss" || s.Offer != nil || s.Bag[pending.Items[1]] != 1 {
		t.Fatal("有效敲钟应确认离线队员已选中的遗物并开始战斗")
	}
}

func TestOfflineLetterAtChest(t *testing.T) {
	s := newRun(voyage{Mode: "story", Seed: "潮"}, []seat{{ID: 0}, {ID: 1}})
	owner, mate := s.Players[0], s.Players[1]
	owner.point = s.stage.Sites[slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "diary" })].point
	s.step([4]int{use}, [4]int{})
	s.step([4]int{2 * cursorUnit}, [4]int{})
	owner.Online = false
	letter := s.Offer
	chest := slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "chest" && o.Value == 2 })
	mate.point = s.stage.Sites[chest].point
	s.Gold = 0
	s.step([4]int{0, use}, [4]int{})
	if s.Offer != letter || len(s.Replies) != 0 {
		t.Fatal("贝币不足时不能代选回信")
	}
	s.Gold = s.siteCost(s.stage.Sites[chest])
	s.step([4]int{}, [4]int{})
	s.step([4]int{0, use}, [4]int{})
	if !slices.Equal(s.Replies, []int{s.stage.Region*2 + 1}) || s.Bag[letter.Items[1]] != 1 ||
		s.Offer == nil || s.Offer.Player != mate.ID || s.Offer.Letter != nil {
		t.Fatal("开箱时应按原光标记录离线队员的回信，再交给开箱者挑选遗物")
	}
}

func TestBackpedalAnimation(t *testing.T) {
	s := newRun(voyage{Mode: "story", Seed: "回望"}, []seat{{ID: 0}})
	p := s.Players[0]
	s.spawn(0, p.X-40, p.Y, false, false)
	s.step([4]int{right | fire}, [4]int{})
	for i := range 6 {
		if p.Anim != i-6 || p.VX <= 0 {
			t.Fatalf("向右跑向左射击，第 %d 帧动作 %d，速度 %v", i+1, p.Anim, p.VX)
		}
		s.step([4]int{right}, [4]int{})
	}
	if p.Anim != 0 || p.Face != 1 {
		t.Fatal("射击姿态应结束，不应改变实际朝向")
	}
}
