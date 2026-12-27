package rain

import (
	"slices"
	"testing"
)

func TestTwinGuardiansOpening(t *testing.T) {
	for _, tc := range []struct{ depth, players, windup int }{{10, 2, 160}, {15, 1, 48}, {25, 4, 48}} {
		seats := []seat{{ID: 0}, {ID: 1}, {ID: 2}, {ID: 3}}
		s := newRun(voyage{Mode: "endless", Seed: "回廊5"}, seats[:tc.players])
		s.Depth = tc.depth
		s.stage = makeStage(s.Seed, s.Mode, s.Depth, 0, false)
		s.Station.Lit = 2
		gate := slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "gate" })
		s.Players[0].point = s.stage.Sites[gate].point
		s.step([4]int{use}, [4]int{})
		// 敲钟当帧两名守卫都已行动一次。
		if len(s.Foes) != 2 || s.Foes[0].CD != 75 || s.Foes[1].CD != tc.windup-1 {
			t.Fatalf("第 %d 段双守卫开场顺序有误", tc.depth)
		}
		for range tc.windup - 1 {
			s.step([4]int{}, [4]int{})
		}
		if s.Foes[1].Wind != 47 {
			t.Fatalf("第 %d 段副守卫首招应保留 47 帧预警", tc.depth)
		}
	}
}
