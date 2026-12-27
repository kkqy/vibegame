package rain

import (
	"slices"
	"testing"
)

func TestShieldDamageLabel(t *testing.T) {
	for _, tc := range []struct {
		shield, loss float64
		label        string
	}{{22, 0, "盾−22"}, {21, 1, "破盾 −1"}} {
		s := newRun(voyage{Mode: "story", Seed: "银鱼", Difficulty: 1}, []seat{{ID: 0}})
		p := s.Players[0]
		p.Shield, p.Inv = tc.shield, 0
		s.Bag["lens"], s.Bag["stone"] = 1, 1
		target := s.spawn(13, p.X+83, p.Y, false, false)
		s.hurt(p, 22)
		if p.Shield != 0 || p.HP != p.Max-tc.loss || s.FX[0].Label != tc.label || target.Stun == 0 {
			t.Fatal("扣完护盾时应触发碎光，只有溢出伤害扣除生命", s.FX[0].Label, p.HP, target.Stun)
		}
	}
}

func TestStarWaitsForReconnect(t *testing.T) {
	s := newRun(voyage{Mode: "story", Seed: "归航115", Difficulty: 1}, []seat{{ID: 0, Hero: 1}, {ID: 1, Hero: 2}})
	a, b := s.Players[0], s.Players[1]
	s.Bag["star"] = 1
	b.HP, a.Online = 0, false
	for range 30*60 - 1 {
		s.step([4]int{}, [4]int{})
	}
	if s.T != 0 || s.Bag["star"] != 1 || b.HP != 0 {
		t.Fatal("等待最后一名幸存者时不应消耗归航星")
	}
	a.Online = true
	s.step([4]int{}, [4]int{})
	if s.Waiting != 0 || s.Bag["star"] != 1 || b.HP != 0 {
		t.Fatal("幸存者及时归队后应保留归航星，仍需施救")
	}
	a.Online = false
	for range 30 * 60 {
		s.step([4]int{}, [4]int{})
	}
	if s.Phase != "roam" || s.Waiting != 0 || s.Bag["star"] != 0 || a.HP != a.Max || b.HP != 60 {
		t.Fatal("等待超时应使用归航星，只救起倒下的栖")
	}
}

func TestUnassistedExplosion(t *testing.T) {
	s := newRun(voyage{Mode: "endless", Seed: "潮汐47", Difficulty: 1}, []seat{{ID: 0, Hero: 1}, {ID: 1}})
	s.sail(0, false)
	s.Phase = "clear"
	a, b := s.Players[0], s.Players[1]
	i := slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "trial" })
	b.point = s.stage.Sites[i].point
	s.step([4]int{0, use}, [4]int{})
	if len(s.Foes) != 2 || s.Foes[0].Kind != 7 || s.Foes[1].Kind != 7 {
		t.Fatal("应出现两条精英引信鱼")
	}
	for range 180 {
		s.step([4]int{}, [4]int{})
	}
	if s.Kills != 2 || s.Trial != 0 || s.Charge != 1 || len(s.Loot) != 2 {
		t.Fatal("引信鱼自爆仍应完成黑潮挑战和猎潮行动")
	}
	if a.Kills != 0 || b.Kills != 0 || a.Damage != 0 || b.Damage != 0 {
		t.Fatal("无人攻击的引信鱼不应记给任一队员")
	}
}

func TestContinuousBurn(t *testing.T) {
	health := func(ember bool) float64 {
		s := newRun(voyage{Mode: "story", Seed: "风铃", Difficulty: 1}, []seat{{ID: 0}})
		if ember {
			s.Bag["ember"] = 1
		}
		p := s.Players[0]
		boss := s.spawn(0, p.X+90, p.Y, true, false)
		for range 100 {
			s.step([4]int{fire}, [4]int{})
		}
		if p.Hits < 7 {
			t.Fatal("未形成持续命中")
		}
		return boss.HP
	}
	if damage := health(false) - health(true); damage != 18 {
		t.Fatalf("持续射击应保留三次灼烧，实际额外伤害 %g", damage)
	}
}

func TestTeamPoisonAndBurn(t *testing.T) {
	s := newRun(voyage{Mode: "story", Seed: "风铃", Difficulty: 1}, []seat{{ID: 0, Hero: 2}, {ID: 1}})
	s.Bag["ember"] = 1
	e := s.spawn(0, 144, s.Players[0].Y, true, false)
	s.bullet(0, e.point, 0, 0, 18, "toxin", "#ffffff", 60, 0, 3, 0)
	s.advanceBullets()
	if e.Burn != 270 {
		t.Fatal("毒雨命中时灯芯不应改变首次扣血时间")
	}
	for range 29 {
		s.advanceFoes()
	}
	s.hit(s.Players[1], e, 12, true)
	if e.Burn != 241 {
		t.Fatal("队友点燃不能缩短毒雨")
	}
	hp := e.HP
	poison, shot := s.Players[0].Damage, s.Players[1].Damage
	s.advanceFoes()
	if e.HP != hp-6 {
		t.Fatal("队友点燃不能推迟已有的持续伤害")
	}
	if s.Players[0].Damage != poison+6 || s.Players[1].Damage != shot || e.Credit != 1 {
		t.Fatal("毒雨伤害应记给施放者，击败归属仍看最近命中")
	}
}

func TestFinishingDamage(t *testing.T) {
	s := newRun(voyage{Mode: "story", Seed: "风铃", Difficulty: 1}, []seat{{ID: 0}})
	p := s.Players[0]
	e := s.spawn(0, p.X+90, p.Y, true, false)
	e.HP, e.Burn, e.BurnBy = 3, 1, new(p.ID)
	s.advanceFoes()
	if p.Damage != 3 {
		t.Fatal("灼烧击败时只应记入实际扣除的生命")
	}
	s.Bag["hammer"], s.Bag["leech"] = 1, 1
	e.HP, p.HP = 100, 50
	s.hit(p, e, 10, false)
	if e.HP != 0 || p.Damage != 103 || p.HP >= 51 {
		t.Fatal("锻潮锤击破的剩余生命应计入伤害，但不应额外吸血")
	}
}

func TestTeamStun(t *testing.T) {
	s := newRun(voyage{Mode: "story", Seed: "风铃", Difficulty: 1}, []seat{
		{ID: 0, Hero: 1, Alt: true}, {ID: 1, Hero: 3},
	})
	s.Depth = 9
	p := s.Players[0]
	e := s.spawn(14, p.X+90, p.Y, false, false)
	s.step([4]int{fire | ult, skill}, [4]int{})
	if e.Stun != 139 {
		t.Fatal("铃的战技缩短了钢铁港湾的眩晕")
	}
	for range 19 {
		s.step([4]int{}, [4]int{})
	}
	if p.Hits != 1 || e.Stun != 120 {
		t.Fatal("锚炮命中后应保留较长的眩晕")
	}
}
