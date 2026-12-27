package rich

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/kkqy/vibegame/internal/account"
	"github.com/kkqy/vibegame/internal/platform"
	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/testdb"
)

func openLobby(t *testing.T, store *account.Store) *Lobby {
	t.Helper()
	game, err := Open(platform.Services{DB: store.DB()})
	if err != nil {
		t.Fatal(err)
	}
	return game.Lobby.(*Lobby)
}

func players(t *testing.T, store *account.Store) (*realtime.Client, *realtime.Client) {
	t.Helper()
	p, err := store.Login("白帆", "落日的栈桥灯光", true, "")
	if err != nil {
		t.Fatal(err)
	}
	q, err := store.Login("小岛", "小岛密码六个字", true, "")
	if err != nil {
		t.Fatal(err)
	}

	return &realtime.Client{User: p.User}, &realtime.Client{User: q.User}
}

func TestRecordAndHistory(t *testing.T) {
	store := testdb.Open(t)
	p, q := players(t, store)
	lobby := openLobby(t, store)
	for i := range 12 {
		err := lobby.saveResults("123456", []Result{{UID: p.ID, Place: 1, Total: 2, Wealth: 4200, Ended: int64(i)}, {UID: q.ID, Place: 2, Total: 2, Wealth: 2600, Ended: int64(i)}})
		if err != nil {
			t.Fatal(err)
		}
	}
	lobby = openLobby(t, store)
	if got, err := lobby.record(p.ID); err != nil || got != (Record{Games: 12, Wins: 12}) {
		t.Fatalf("重开数据库后战绩不符 %+v %v", got, err)
	}
	history, err := lobby.history(q.ID)
	if err != nil || len(history) != 10 || history[0].Ended != 11 || history[9].Ended != 2 {
		t.Fatalf("最近十场记录不符 %+v %v", history, err)
	}
	for _, r := range history {
		if r.Place != 2 || r.Wealth != 2600 {
			t.Fatalf("混入了另一位玩家的成绩 %+v", r)
		}
	}
}

func TestPauseAndRestore(t *testing.T) {
	store := testdb.Open(t)
	a, b := players(t, store)
	l := openLobby(t, store)
	send := func(c *realtime.Client, req request) {
		t.Helper()
		if err := l.handle(c, req); err != "" {
			t.Fatal(req.Op, err)
		}
	}
	send(a, request{Op: "create", Settings: &settings{Rounds: 12}, Password: new("海风")})
	r := l.membership[a.ID]
	code := json.Number(r.ID)
	send(b, request{Op: "join", ID: code, Password: new("海风")})
	send(b, request{Op: "ready"})
	send(a, request{Op: "start"})
	send(a, request{Op: "play", Action: &action{Type: "trade", Index: 0, Target: 2}})
	l.Disconnect(a)
	if r.Paused || r.due.IsZero() {
		t.Fatal("好友还在线时应由电脑代管")
	}
	l.Disconnect(b)
	l.Tick(time.Now().Add(30 * 24 * time.Hour))
	if !r.Paused || !r.due.IsZero() || r.Game.Seq != 1 || len(r.Members) != 2 || len(l.membership) != 0 {
		t.Fatal("全员离线应暂停并长期保留原席位")
	}

	before := r.Game
	l = openLobby(t, store)
	r = l.rooms[code.String()]
	if r == nil || !r.Paused || r.member(a.ID).Online || r.Game.Players[0].Shares[0] != 2 || r.password != "海风" {
		t.Fatal("服务重启后房间和操作未恢复")
	}
	if r.Game.random() != before.random() || r.Game.cost(1) != before.cost(1) || r.view(a.ID).Game.Players[1].Hand[0] != "back" {
		t.Fatal("读档后随机序列、地图或手牌可见性不符")
	}
	back := request{Op: "return", ID: code}
	if l.handle(&realtime.Client{User: account.User{ID: 99}}, back) == "" {
		t.Fatal("非原玩家不能接管席位")
	}
	send(a, back)
	if l.handle(a, request{Op: "play", Seq: 1, Action: &action{Type: "roll"}}) == "" {
		t.Fatal("暂停时不应能操作")
	}
	send(b, back)
	send(a, request{Op: "save"})
	send(b, request{Op: "resume"})
	r.Game.Round, r.Game.Turn, r.Game.Phase = r.Game.Limit, 1, "next"
	l.Tick(r.due)
	l = openLobby(t, store)
	if len(l.rooms) != 0 {
		t.Fatal("对局已结束，存档应已移除")
	}
	for _, c := range []*realtime.Client{a, b} {
		if v, err := l.record(c.ID); err != nil || v.Games != 1 {
			t.Fatalf("原玩家战绩不符 %+v %v", v, err)
		}
	}
}
