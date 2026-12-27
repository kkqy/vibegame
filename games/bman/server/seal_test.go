package bman

import (
	"slices"
	"testing"
)

func TestSealCancelsDelayedBlast(t *testing.T) {
	const source, seal = width + 4, 200
	const inside = source + width
	for _, tile := range []string{"!", "v"} {
		for _, delay := range []int{-1, 0, 1} {
			g := newGame("pvp", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}, 8, 1, false)
			g.Grid[source-1], g.Grid[source], g.Grid[inside] = ".", tile, "."
			g.Warnings = []warning{{[]int{source - 1, source}, seal, "seal", -1}}
			// 外圈先点燃火药箱或喷口，只有封圈前已经喷出的火才能引爆内圈炸弹。
			ignite := seal + delay - 23
			g.Bombs = []bomb{
				{Cell: source - 1, Owner: 1, Time: ignite, Power: 1},
				{Cell: inside, Owner: 2, Time: seal + 20, Power: 1},
			}
			g.forecast()
			wantTrigger := 0
			if delay < 0 {
				wantTrigger = seal + delay
			}
			if g.Bombs[1].Trigger != wantTrigger {
				t.Fatalf("%s 封圈偏移 %d，预演的连锁时间错误 %d", tile, delay, g.Bombs[1].Trigger)
			}
			if slices.Contains(g.Bombs[0].Secondary, inside) != (delay < 0) {
				t.Fatalf("%s 封圈偏移 %d，内圈的二次爆风提示应与机关是否触发一致", tile, delay)
			}
			g.Now = ignite
			g.explode()
			if len(g.Warnings) != 1+bonus(delay < 0) {
				t.Fatalf("%s 封圈偏移 %d，延时爆风预警错误", tile, delay)
			}
			for g.Now < seal+1 {
				g.Now++
				g.explode()
			}
			if g.burning(inside) != (delay < 0) || len(g.Bombs) != bonus(delay >= 0) {
				t.Fatalf("%s 封圈偏移 %d，内圈实际爆风和预演不符", tile, delay)
			}
		}
	}
}
