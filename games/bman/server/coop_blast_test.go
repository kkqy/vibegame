package bman

import "testing"

func TestCoopBlastIgnitesOwnBomb(t *testing.T) {
	for _, test := range []struct {
		kind  string
		delay int
	}{{"余火", 1}, {"余火", 2}, {"barrel", 5}, {"echo", 4}} {
		g := newGame("story", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}, {member: member{ID: 3}}}, 8, 1, false)
		g.Now, g.Phase = g.Started+ticks, "play"
		p, ally, witness := g.Players[0], g.Players[1], g.Players[2]
		witness.stand(p.Cell)
		cells := []int{p.Cell + 1, p.Cell}
		start := g.Now
		when := start + test.delay
		if test.kind == "余火" {
			g.Fires = []fire{{Cells: cells, Owner: ally.ID, Start: when - 13, End: when, Damage: 1}}
		} else {
			g.Warnings = []warning{{Cells: cells, Owner: ally.ID, Time: when, Kind: test.kind}}
		}
		g.input(p, -1, "bomb")
		g.step()
		if test.kind == "余火" && test.delay == 1 {
			if len(g.Bombs) != 1 || g.Bombs[0].Time != start+bombFuse || p.HP != p.MaxHP {
				t.Fatal("队友余火在下一帧熄灭时应保留完整引信")
			}
			continue
		}
		if test.kind != "余火" {
			for range test.delay - 1 {
				if len(g.Bombs) != 1 || g.Bombs[0].Trigger != when {
					t.Fatalf("队友触发的 %s 应预告自己的炸弹提前引爆", test.kind)
				}
				g.step()
			}
		}
		if len(g.Bombs) != 0 || p.HP != p.MaxHP-1 || witness.HP != witness.MaxHP {
			t.Fatalf("%s 应点燃新弹，只伤到放弹者，同格队员应无伤", test.kind)
		}
	}
}
