package bman

import "testing"

func TestCoopFrostOnOverlappingBlasts(t *testing.T) {
	const cell = 143
	for _, damage := range []int{1, 2} {
		g := newGame("story", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}, {member: member{ID: 3}}}, 45, 3, false)
		g.Now, g.Phase = g.Started+100, "play"
		strong, cold, ally := g.Players[0], g.Players[1], g.Players[2]
		cold.Cards = []string{"frost"}
		ally.stand(cell)
		boss := g.Enemies[0]
		g.Enemies = g.Enemies[:1]
		boss.stand(cell)
		boss.HP = 2 * damage
		g.Fires = []fire{
			{Cells: []int{cell}, Owner: strong.ID, Start: g.Now - 2, End: g.Now + 11, Damage: damage},
			{Cells: []int{cell}, Owner: cold.ID, Start: g.Now - 1, End: g.Now + 12, Damage: 1},
		}
		g.resolveDamage()
		if boss.HP != damage || boss.Frozen != g.Now+15 || ally.HP != ally.MaxHP {
			t.Fatal("霜花与队友的等强或更强余火重叠，应只扣一次血，冻结后不再撞伤队员")
		}
		g.Now++
		g.resolveDamage()
		if boss.HP != damage || boss.Frozen != g.Now+14 {
			t.Fatal("受击保护期间不能重复冰冻或扣血")
		}
		g.Now = boss.Inv
		g.Fires[0].Start, g.Fires[0].End = g.Now, g.Now+13
		g.Fires[1].Start, g.Fires[1].End = g.Now, g.Now+13
		g.resolveDamage()
		if strong.Kills != 1 || strong.Score != 800 || cold.Kills != 0 || cold.Score != 0 {
			t.Fatal("击杀仍应归属最强爆风，等伤时归先结算者")
		}
	}
}

func TestCoopFrostCannotPierceLighthouseShield(t *testing.T) {
	g := newGame("story", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}, 45, 12, false)
	g.Now, g.Phase = g.Started+100, "play"
	g.Players[1].Cards = []string{"frost"}
	boss := g.Enemies[0]
	g.Fires = []fire{
		{Cells: []int{boss.Cell}, Owner: 1, Start: g.Now, End: g.Now + 13, Damage: 2},
		{Cells: []int{boss.Cell}, Owner: 2, Start: g.Now - 12, End: g.Now + 1, Damage: 1},
	}
	g.resolveDamage()
	if boss.HP != boss.MaxHP || boss.Frozen != 0 {
		t.Fatal("灯台护盾尚在时不能伤害或冰冻首领")
	}
	for i := range g.Lamps {
		g.Lamps[i].Lit = true
	}
	g.Now++
	g.explode()
	g.resolveDamage()
	if boss.HP != boss.MaxHP-2 || boss.Frozen != 0 {
		t.Fatal("护盾消散后不能借用已熄灭的霜花余火")
	}
}
