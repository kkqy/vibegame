package rich

import (
	"slices"
	"testing"
)

func TestRentRowSale(t *testing.T) {
	g := newGame(5, 12, []seat{{ID: 1}, {ID: 2}}, 0, nil)
	for _, i := range []int{1, 3, 4, 8} {
		g.Lots[i] = lot{Owner: 1, Level: 1}
	}
	if g.rent(2) != 0 || g.rent(1) != 286 || g.rent(3) != 429+286 {
		t.Fatal("待售地应隔开左右两排，同街区另一排不加租")
	}
	g.Turn = 1
	if !slices.Equal(g.rentRow(2), []int{1, 2, 3, 4}) || g.score([]int{2}, false) != 500+286+429+286 {
		t.Fatal("电脑选路应计入填补空缺后能连收的三栋租金")
	}
	g.current().Pos, g.Phase = 2, "land"
	if !g.act(action{Type: "buy"}) {
		t.Fatal("买地失败")
	}
	for _, i := range []int{1, 2, 3, 4} {
		if got := g.rent(i); got != 286+358+429+286 {
			t.Fatalf("买下后第 %d 格租金为 %d", i, got)
		}
	}
	g.Phase = "roll"
	if !g.act(action{Type: "sell", Index: 2}) || g.rent(1) != 286 || g.rent(4) != 429+286 {
		t.Fatal("卖掉中间一栋后应拆成独栋和两栋连排")
	}
	g.Lots[2] = lot{Owner: 0, Level: 4}
	if !slices.Equal(g.rentRow(3), []int{3, 4}) || g.rent(1) != 286 {
		t.Fatal("其他玩家买下中间地块不应连排")
	}
}

func TestRentRowSettlement(t *testing.T) {
	g := newGame(5, 12, []seat{{ID: 1, Name: "甲"}, {ID: 2, Name: "乙"}}, 0, nil)
	p, q := &g.Players[0], &g.Players[1]
	for _, i := range []int{10, 14, 15, 16, 26} {
		g.Lots[i] = lot{Owner: 1, Level: 1}
	}
	g.Lots[14].Level = 2
	for _, i := range []int{14, 15, 16} {
		if got := g.rent(i); got != 780+501+358 {
			t.Fatalf("第 %d 格应按黄金地段逐栋取整后合计，得到 %d", i, got)
		}
	}
	land := func(path ...int) {
		g.Phase, g.Path, g.Remaining = "move", path, len(path)
		if !g.act(action{Type: "settle"}) {
			t.Fatal("落地结算失败")
		}
	}
	p.Shields = 1
	land(14, 15, 16, 17)
	if p.Shields != 1 {
		t.Fatal("路过连排不消耗护盾")
	}
	land(14, 15)
	if p.Shields != 0 || g.Events[0].Text != "蓝调街（3 栋连排） · 甲 用护盾免付租金 1639" {
		t.Fatalf("一枚护盾应免去整笔租金，得到 %s", g.Events[0].Text)
	}
	land(14, 15, 16)
	if p.Cash != 1561 || q.Cash != 4839 {
		t.Fatal("经过三栋房屋后只应付一次整排租金")
	}
	land(14)
	if !p.Out || p.Report.Paid != 3200 || q.Report.Collected != 3200 ||
		g.Events[1].Text != "蓝调路（3 栋连排） · 甲 向 乙 支付租金 1561（应付 1639）" {
		t.Fatalf("破产时只记录实收，账单仍列应付金额，得到 %s", g.Events[1].Text)
	}
}
