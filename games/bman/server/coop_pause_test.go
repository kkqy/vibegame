package bman

import (
	"testing"
	"time"

	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/testdb"
)

func TestCoopSpectatorPause(t *testing.T) {
	store := testdb.Open(t)
	a, b := players(t, store)
	c, err := store.Login("白沙", "海边慢慢散步", true, "")
	if err != nil {
		t.Fatal(err)
	}
	l := loadLobby(t, store)
	r := &table{listing: listing{Code: "712345", Mode: "story"}, Seats: []*seat{
		{member: member{ID: a.ID}, Online: true},
		{member: member{ID: b.ID, Cat: 2}, Online: true},
		{member: member{ID: c.ID, Cat: 3}},
	}}
	l.tables[r.Code], l.playing[a.ID], l.playing[b.ID] = r, r, r
	g := newGame(r.Mode, r.Seats, 14, 1, false)
	r.game = g
	g.Now, g.Phase = g.Started+ticks, "play"
	g.player(c.ID).HP = 0
	p := g.player(b.ID)
	p.HP = 1
	g.Fires = []fire{{Cells: []int{p.Cell}, Owner: p.ID, Start: g.Now, End: g.Now + 10, Damage: 1}}
	l.Disconnect(&realtime.Client{User: a.User})
	if r.Paused {
		t.Fatal("还有在线队员能战斗")
	}
	l.Tick(time.Now())
	if !r.Paused || !r.WaitingForPlayer || p.HP != 0 {
		t.Fatal("最后一名在线队员倒下时应立即暂停")
	}
	// 重开后先回来的观战者不能让离线队员独自挨打。
	l = loadLobby(t, store)
	r = l.tables[r.Code]
	r.seat(b.ID).Online, l.playing[b.ID] = true, r
	r.syncPause()
	l.Receive(&realtime.Client{User: b.User}, []byte(`{"op":"continue"}`), false)
	l.Tick(time.Now())
	if !r.Paused || !r.WaitingForPlayer || r.game.Now != g.Now || r.game.player(b.ID).HP != 0 {
		t.Fatal("观战者应在倒下的那一帧等队友回来")
	}
	r.seat(a.ID).Online, l.playing[a.ID] = true, r
	r.syncPause()
	if !r.Paused || r.WaitingForPlayer {
		t.Fatal("还有人没回来，存活队员可以决定是否先继续")
	}
	l.Receive(&realtime.Client{User: a.User}, []byte(`{"op":"continue"}`), false)
	l.Tick(time.Now())
	if r.Paused || r.game.Now != g.Now+1 {
		t.Fatal("存活队员回来后应该能继续")
	}
	l.Disconnect(&realtime.Client{User: a.User})
	if !r.Paused || !r.WaitingForPlayer {
		t.Fatal("只剩观战者在线时应再次暂停")
	}
	r.seat(a.ID).Online = true
	r.syncPause()
	l.leave(a.ID)
	l.Tick(time.Now())
	if r.Paused || r.game.Phase != "over" || len(loadLobby(t, store).tables) != 0 {
		t.Fatal("最后一名存活队员放弃后应正常结算")
	}
}
