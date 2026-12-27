package rain

import (
	"math"
	"strings"
	"testing"
)

func TestEndlessLeech(t *testing.T) {
	for _, tc := range []struct {
		mode  string
		depth int
		heal  float64
	}{{"story", 5, 2.6}, {"endless", 14, 2.6}, {"endless", 15, 1.95}} {
		s := newRun(voyage{Mode: tc.mode, Seed: "回廊4"}, []seat{{ID: 0}})
		s.Depth, s.stage.Weather = tc.depth, 0
		s.Bag["glass"], s.Bag["leech"], s.Bag["vial"] = 14, 1, 1
		s.collect("leech")
		message := s.Notices[len(s.Notices)-1].Text
		if !strings.Contains(message, "伤害的 4% 转为生命") || strings.Contains(message, "基础威力的 1.5 倍") != (tc.depth == 15) {
			t.Fatalf("第 %d 段虹吸花说明有误 %s", tc.depth, message)
		}
		p := s.Players[0]
		p.HP = 50
		e := s.spawn(13, p.X, p.Y, false, false)
		// 暴击仍造成 50 点伤害。第 15 段起先按 37.5 点算虹吸，再叠加两朵花和甘露。
		s.hit(p, e, 25, true)
		if p.Damage != 50 || math.Abs(p.HP-50-tc.heal) > 1e-9 {
			t.Fatalf("%s 第 %d 段暴击伤害 %v，虹吸回复 %v", tc.mode, tc.depth, p.Damage, p.HP-50)
		}
		e.Wind = 20
		s.hit(p, e, 25, false)
		if p.Damage != 65 || math.Abs(p.HP-50-tc.heal-.78) > 1e-9 {
			t.Fatal("减伤后只按本次 15 点伤害回复")
		}
	}
}
