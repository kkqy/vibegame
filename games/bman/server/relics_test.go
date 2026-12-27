package bman

import (
	"encoding/json"
	"slices"
	"testing"
)

func TestTimeoutPick(t *testing.T) {
	g := newGame("endless", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}, 36, 4, false)
	p := g.Players[0]
	p.HP, p.Options = 0, []string{"milk", "guard", "revive"}
	if g.timeoutPick(p) != 1 {
		t.Fatal("倒下本就会恢复两血，琥珀与九命同补三点，应按原顺序选琥珀")
	}
	p.HP, p.Shield, p.Cards = 1, 1, []string{"bubble"}
	p.Options = []string{"guard", "milk", "fire"}
	if g.timeoutPick(p) != 1 {
		t.Fatal("铃铛已补到两层盾，琥珀只能加一层，牛奶可回两血")
	}
	p.HP++
	if g.timeoutPick(p) != 0 {
		t.Fatal("下关已有四点生命和护盾，应沿用第一件")
	}
	p.HP, p.Shield, p.Cards = 1, 0, nil
	p.Options = []string{"fire", "revive", "rest"}
	if g.timeoutPick(p) != 2 {
		t.Fatal("午睡可从一血补到四血一盾，收益高于九命")
	}
	p.Cards, p.Options = []string{"revive"}, []string{"fire", "rest"}
	if g.timeoutPick(p) != 0 {
		t.Fatal("已有九命时应沿用第一件")
	}
}

func TestTimeoutPickReroll(t *testing.T) {
	g := newGame("story", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}, 36, 4, false)
	p, q := g.Players[0], g.Players[1]
	g.Phase, g.Now, g.RNG = "draft", g.Until-1, 265
	p.HP, p.Stars = 2, 6
	g.roll(p)
	if p.AutoPick != 2 || p.Options[2] != "revive" {
		t.Fatalf("超时应优先选九命：%v", p.Options)
	}
	g.choose(p, -1)
	if !slices.Equal(p.Options, []string{"blur", "guard", "fire"}) || p.AutoPick != 1 {
		t.Fatalf("刷新后应保留原顺序并改选琥珀：%v", p.Options)
	}
	q.HP, q.Options = 2, []string{"fire", "guard"}
	q.AutoPick = g.timeoutPick(q)
	fireBefore := q.Fire
	g.choose(q, 0)
	data, err := json.Marshal(g)
	if err != nil {
		t.Fatal(err)
	}
	var restored game
	if err := json.Unmarshal(data, &restored); err != nil {
		t.Fatal(err)
	}
	restored.step()
	p, q = restored.Players[0], restored.Players[1]
	if restored.Phase != "count" || p.Shield != 3 || p.Stars != 3 || q.Fire != fireBefore+1 || q.Shield != 0 || p.AutoPick != 0 || q.AutoPick != 0 {
		t.Fatal("读档后超时不再扣星，不覆盖队友手选，换关后清空自动选择")
	}
}

func TestSecondRerollAfterResume(t *testing.T) {
	g := newGame("story", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}, 36, 6, false)
	g.Phase = "draft"
	p := g.Players[0]
	p.HP, p.Stars = 0, 12
	p.Options = []string{"fire", "pulse", "feast"}
	if g.choose(p, -2) || !g.choose(p, -1) || p.Stars != 9 || g.choose(p, -1) {
		t.Fatal("首次刷新只应按三颗星屑结算一次")
	}
	data, err := json.Marshal(g)
	if err != nil {
		t.Fatal(err)
	}
	var resumed game
	if err := json.Unmarshal(data, &resumed); err != nil {
		t.Fatal(err)
	}
	p = resumed.Players[0]
	second := slices.Clone(p.Options)
	if !resumed.choose(p, -2) || p.Stars != 3 || len(p.Skipped) != 2 || !slices.Equal(p.Skipped[1], second) {
		t.Fatal("读档后第二次刷新应扣六颗星屑，并保留前两组候选")
	}
	for _, group := range p.Skipped {
		if slices.ContainsFunc(p.Options, func(k string) bool { return slices.Contains(group, k) }) {
			t.Fatalf("还有足够的新候选时不应重复：%v → %v", p.Skipped, p.Options)
		}
	}
	if p.supply(p.Options[p.AutoPick]) <= 0 || resumed.choose(p, -2) || resumed.hasAlternatives(p) {
		t.Fatalf("低血队员应能选到补给，且不能再刷新：%v", p.Options)
	}
	resumed.Now = resumed.Until - 1
	resumed.Players[1].Options = []string{"pack"}
	resumed.step()
	if resumed.Floor != 7 || len(p.Skipped) != 0 || p.Stars != 3 {
		t.Fatal("超时自动选取后应重置刷新次数，星屑留到下一关")
	}
}

func TestSecondRerollSupplies(t *testing.T) {
	g := newGame("story", []*seat{{member: member{ID: 1}}}, 7, 10, true)
	p := g.Players[0]
	g.Phase = "draft"
	p.HP, p.Stars = 0, 5
	p.Skipped = [][]string{{"guard", "bubble", "rest"}}
	p.Options = []string{"revive", "charge", "milk"}
	if g.choose(p, -2) || p.Stars != 5 {
		t.Fatal("星屑不够第二次刷新时应保留当前选项")
	}
	p.Stars = 6
	if !g.choose(p, -2) || !slices.Contains(p.Options, "rest") || p.Stars != 0 {
		t.Fatalf("见过所有补给后，低血队员应能换到午睡：%v", p.Options)
	}
}

func TestStoryRelicTiming(t *testing.T) {
	g := newGame("story", []*seat{{member: member{ID: 1}}}, 714094605, 1, true)
	p := g.Players[0]
	if slices.Contains(g.pool(p), "charge") {
		t.Fatal("第二关都是一击即倒的怪物，第一关通过后不应抽到雷光罐头")
	}
	g.Floor = 2
	if !slices.Contains(g.pool(p), "charge") {
		t.Fatal("首领战前应能选择雷光罐头")
	}
	g.Floor, p.Shield = 11, 3
	if slices.Contains(g.pool(p), "bubble") {
		t.Fatal("只剩最终战且已满盾时不应抽到潮汐铃铛")
	}
	p.Shield, p.HP = 1, 2
	if !slices.Contains(g.pool(p), "bubble") {
		t.Fatal("缺血又缺两层盾时，铃铛、午睡和琥珀收益不同")
	}
	g.Mode, p.Shield = "endless", 3
	if !slices.Contains(g.pool(p), "bubble") {
		t.Fatal("无尽后续关卡仍能补盾")
	}
	g.Floor = 1
	if !slices.Contains(g.pool(p), "charge") {
		t.Fatal("无尽第二关可能遇到铁甲祝福")
	}
}

func TestEquivalentShieldOffers(t *testing.T) {
	g := newGame("story", []*seat{{member: member{ID: 1}}}, 8, 11, true)
	p := g.Players[0]
	p.Shield = 2
	if pool := g.pool(p); !slices.Contains(pool, "guard") || slices.Contains(pool, "rest") || slices.Contains(pool, "bubble") {
		t.Fatal("最终战前满血且只缺一层盾，三种补盾只保留琥珀")
	}
	p.Shield = 1
	if pool := g.pool(p); !slices.Contains(pool, "guard") || !slices.Contains(pool, "rest") || slices.Contains(pool, "bubble") {
		t.Fatal("最终战前满血且缺两层盾，午睡和铃铛效果相同，琥珀仍有区别")
	}
	g.Mode = "endless"
	if !slices.Contains(g.pool(p), "bubble") {
		t.Fatal("后面还有多关时铃铛能继续补盾")
	}
	// 存档里已给出午睡，换成琥珀也只加一层盾，不应扣费刷新。
	p.Cards = slices.Concat(relics[1], relics[2])
	p.Speed, p.Fire, p.Capacity, p.Stars = 3, 7, 5, 3
	g.Phase, p.Options = "draft", []string{"milk", "charge", "rest"}
	g.choose(p, -1)
	if p.Stars != 3 || len(p.Skipped) != 0 || !slices.Equal(p.Options, []string{"milk", "charge", "rest"}) {
		t.Fatal("只剩同效选项时应保留原选项和星屑")
	}
	p.HP--
	if !g.hasAlternatives(p) {
		t.Fatal("受伤时午睡还会回血，和琥珀不再相同")
	}
}

func TestDraftShieldAndHealing(t *testing.T) {
	g := newGame("story", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}, 36, 2, false)
	p := g.Players[0]
	p.Shield = 3
	g.roll(p)
	if len(p.Options) != 3 || slices.Contains(p.Options, "rest") || slices.Contains(p.Options, "guard") {
		t.Fatalf("满血满盾时仍抽到无收益遗物 %v", p.Options)
	}
	p.Shield, p.Cards = 2, []string{"bubble"}
	if pool := g.pool(p); slices.Contains(pool, "rest") || slices.Contains(pool, "guard") {
		t.Fatal("未计入潮汐铃铛的开局护盾")
	}
	p.HP--
	if pool := g.pool(p); !slices.Contains(pool, "rest") || slices.Contains(pool, "guard") {
		t.Fatal("受伤时应保留能补满生命的午睡")
	}
	p.HP, p.Shield = 0, 0
	g.Phase, p.Options = "draft", []string{"milk", "guard", "rest"}
	g.choose(p, 0)
	if p.HP != 2 || p.MaxHP != 5 || p.Shield != 0 {
		t.Fatal("倒下时选牛奶应立即恢复 2 点生命")
	}
	g.Players[1].Options = []string{"charge"}
	g.choose(g.Players[1], 0)
	if g.Phase != "count" || p.HP != 2 || p.Shield != 1 {
		t.Fatal("下一关开始时不应重复恢复生命，铃铛应补上护盾")
	}
}

func TestLateEndlessDraft(t *testing.T) {
	g := newGame("endless", []*seat{{member: member{ID: 1}}}, 7, 30, false)
	p := g.Players[0]
	p.Speed, p.Fire, p.Capacity = 3, 7, 5
	p.MaxHP, p.HP, p.Shield, p.Stars = 8, 8, 2, 6
	p.Cards = slices.Concat(relics[1], relics[2])
	g.Phase, g.Now = "draft", g.Until-1
	g.roll(p)
	g.choose(p, -1)
	if !slices.Equal(p.Options, []string{"charge"}) || p.Stars != 6 {
		t.Fatalf("只剩一项时不能扣费刷新 %v", p.Options)
	}
	g.step()
	if g.Floor != 31 || p.Boost != 5 || p.Shield != 3 {
		t.Fatal("只剩一项时超时选择未带着奖励进入下一关")
	}
	// 旧存档中的无效项不影响刷新到新遗物。
	p.Cards = slices.DeleteFunc(p.Cards, func(k string) bool { return k == "revive" })
	g.Phase, p.Options = "draft", []string{"guard", "charge", "rest"}
	g.choose(p, -1)
	if len(p.Options) != 2 || p.Options[0] != "revive" || p.Stars != 3 || g.hasAlternatives(p) {
		t.Fatalf("应以新选项替换无收益的护盾 %v", p.Options)
	}
}
