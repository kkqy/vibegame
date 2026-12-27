package rich

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/kkqy/vibegame/internal/account"
	"github.com/kkqy/vibegame/internal/realtime"
)

func TestAllBoardsMatchLocalGame(t *testing.T) {
	// 用浏览器单人版的固定随机序列回放，比较操作总数、冠军和最终资产。
	expected := [][3]int{{706, 0, 9973}, {678, 2, 16182}, {677, 2, 10826}, {717, 3, 12397},
		{694, 0, 15359}, {719, 0, 14429}, {728, 1, 20356}, {700, 1, 13366}}
	for island, want := range expected {
		n := uint32(54896 + island)
		var seats []seat
		for i := range 4 {
			seats = append(seats, seat{ID: -i - 1, Hero: i})
		}
		g := newGame(island, 40, seats, 0, func() float64 { n = n*1664525 + 1013904223; return float64(n) / 4294967296 })
		for range want[0] {
			a := g.auto()
			if !g.act(a) {
				t.Fatalf("岛 %d 第 %d 步无法执行 %+v", island, g.Seq, a)
			}
		}
		first := g.ranking()[0]
		if g.Phase != "over" || first != want[1] || g.assets(first) != want[2] {
			t.Errorf("岛 %d 第 %d 步的结果与单人版不一致，阶段 %s，首位 %d，资产 %d", island, g.Seq, g.Phase, first, g.assets(first))
		}
	}
}

func TestPrivateHandAndTurnSequence(t *testing.T) {
	l := New(nil, 45*time.Second, 90*time.Second)
	a := &realtime.Client{User: account.User{ID: 1, Name: "一号"}}
	b := &realtime.Client{User: account.User{ID: 2, Name: "二号"}}
	seats := []seat{{ID: a.ID, Name: a.Name}, {ID: b.ID, Name: b.Name, Hero: 1}}
	r := &room{summary: summary{Host: a.ID}, Members: []*member{{seat: seats[0], Online: true}, {seat: seats[1], Online: true}},
		Game: newGame(0, 12, seats, 0, nil)}
	l.membership[a.ID], l.membership[b.ID] = r, r
	v := r.view(a.ID)
	if v.Game.Players[1].Hand[0] != "back" || r.view(b.ID).Game.Players[1].Hand[0] != "steer" || r.Game.Players[0].Hand[0] != "steer" {
		t.Fatal("手牌应只向持有人展示")
	}
	g := r.Game
	var cmd request
	if err := json.Unmarshal([]byte(`{"op":"play","seq":0,"action":{"type":"trade","index":0,"target":2}}`), &cmd); err != nil {
		t.Fatal(err)
	}
	if l.handle(b, cmd) == "" || l.handle(a, cmd) != "" || l.handle(a, cmd) == "" || g.Players[0].Shares[0] != 2 || g.Seq != 1 {
		t.Fatal("仅当前玩家可以执行一次本回合交易")
	}
	var missing action
	if err := json.Unmarshal([]byte(`{"type":"trade","index":0}`), &missing); err != nil {
		t.Fatal(err)
	}
	g.Traded = false
	if g.act(missing) || g.Seq != 1 {
		t.Fatal("缺少交易数量时不能误卖一股")
	}
}
