package bman

import (
	"reflect"
	"testing"
	"time"

	"github.com/kkqy/vibegame/internal/account"
	"github.com/kkqy/vibegame/internal/platform"
	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/testdb"
)

func loadLobby(t *testing.T, store *account.Store) *Lobby {
	t.Helper()
	game, err := Open(platform.Services{DB: store.DB()})
	if err != nil {
		t.Fatal(err)
	}
	return game.Lobby.(*Lobby)
}

func players(t *testing.T, store *account.Store) (*account.Session, *account.Session) {
	t.Helper()
	p, err := store.Login("白帆", "落日的栈桥灯光", true, "")
	if err != nil {
		t.Fatal(err)
	}
	q, err := store.Login("小岛", "小岛密码六个字", true, "")
	if err != nil {
		t.Fatal(err)
	}

	return p, q
}

func TestProgressAndRanking(t *testing.T) {
	store := testdb.Open(t)
	p, q := players(t, store)
	lobby := loadLobby(t, store)
	if stats, err := lobby.stats(p.ID); err != nil || stats != (Stats{}) {
		t.Fatalf("新玩家进度不为空 %+v %v", stats, err)
	}
	// 中途过关、最终成绩和重复挑战都不能覆盖此前的最高分。
	tx, err := store.DB().Begin()
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	for _, change := range []Stats{
		{Cleared: 3, Best: 950}, {Cleared: 5, Best: 1650, Games: 1}, {Cleared: 1, Best: 410, Games: 1},
		{Endless: 8, Games: 1}, {Games: 1, Wins: 1},
	} {
		if _, err = saveStats(tx, p.ID, change); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = saveStats(tx, q.ID, Stats{Best: 2500, Games: 1}); err != nil {
		t.Fatal(err)
	}
	if err = tx.Commit(); err != nil {
		t.Fatal(err)
	}
	lobby = loadLobby(t, store)
	if got, err := lobby.stats(p.ID); err != nil || got != (Stats{Cleared: 5, Endless: 8, Wins: 1, Games: 4, Best: 1650}) {
		t.Fatalf("重开数据库后进度不符 %+v %v", got, err)
	}
	for mode, name := range map[string]string{"story": q.Name, "endless": p.Name, "pvp": p.Name} {
		ranks, err := lobby.ranking(mode)
		if err != nil || len(ranks) == 0 || ranks[0].Name != name {
			t.Fatalf("%s 榜首不符 %+v %v", mode, ranks, err)
		}
	}
}

func TestRestoreBattleAndFinishOnce(t *testing.T) {
	store := testdb.Open(t)
	a, b := players(t, store)
	l := loadLobby(t, store)
	room := &table{listing: listing{Code: "567890", Mode: "pvp", Locked: true}, password: "小鱼", Seats: []*seat{
		{member: member{ID: a.ID, Name: a.Name, Cat: 3}, Online: true, Ready: true},
		{member: member{ID: b.ID, Name: b.Name, Cat: 2}, Online: true, Ready: true},
	}}
	l.tables[room.Code], l.playing[a.ID], l.playing[b.ID] = room, room, room
	l.begin(room, 1)
	g := room.game
	g.Now, g.Phase = g.Started+15, "play"
	p := g.Players[0]
	p.Vehicle, p.Dash, p.Fire = "bike", g.Now+35, 5
	l.Receive(&realtime.Client{User: a.User}, []byte(`{"op":"input","dir":1,"action":"bomb","seq":3}`), false)
	p.Fire = 6
	if err := l.checkpoint(room); err != nil {
		t.Fatal(err)
	}
	saved := loadLobby(t, store).tables[room.Code].game.player(a.ID)
	if saved.Dir != -1 || saved.Queued != -1 || saved.Ack != 0 || saved.AckTick != 0 {
		t.Fatal("从在线时的快照恢复，不应沿用旧连接的方向与确认")
	}
	l.Disconnect(&realtime.Client{User: a.User})
	if room.Paused {
		t.Fatal("尚有队员在线时不应暂停")
	}
	l.Disconnect(&realtime.Client{User: b.User})
	now := g.Now
	l.Tick(time.Now().Add(24 * time.Hour))
	if !room.Paused || g.Now != now || l.playing[a.ID] != room || p.Dir != -1 || p.Queued != -1 {
		t.Fatal("全员掉线后应保留席位、清空输入、冻结战场")
	}

	l = loadLobby(t, store)
	resumed := l.tables[room.Code]
	if resumed == nil || !resumed.Paused || resumed.password != room.password || !reflect.DeepEqual(resumed.game, g) {
		t.Fatal("重启后应保留密码、载具、技能冷却、炸弹威力和预警状态")
	}
	resumed.seat(b.ID).Online = true
	resumed.syncPause()
	l.Tick(time.Now())
	if !resumed.Paused || resumed.game.Now != now {
		t.Fatal("未到齐时应等待队友")
	}
	resumed.seat(a.ID).Online = true
	resumed.syncPause()
	g.step()
	l.Tick(time.Now())
	if !reflect.DeepEqual(resumed.game, g) {
		t.Fatal("重启前后的下一帧应一致")
	}
	resumed.game.Players[0].Wins = 1
	resumed.game.Players[1].HP = 0
	l.Tick(time.Now())
	l = loadLobby(t, store)
	if len(l.tables) != 0 {
		t.Fatal("重启不应恢复已结算对局")
	}
	if stats, err := l.stats(a.ID); err != nil || stats.Wins != 1 || stats.Games != 1 {
		t.Fatalf("结算后战绩不符 %+v %v", stats, err)
	}
	var count int
	if err := store.DB().QueryRow("SELECT count(*) FROM game_records WHERE game_id='bman'").Scan(&count); err != nil || count != 2 {
		t.Fatalf("应为两位玩家各保存一条战绩 %d %v", count, err)
	}
	for _, p := range resumed.game.Players {
		rows, err := l.history(p.ID)
		if err != nil || len(rows) != 1 || rows[0].Cat != p.Cat || rows[0].Wins != p.Wins || rows[0].Winner != a.ID || rows[0].Ended == 0 {
			t.Fatalf("重启后应只读到本人的出战伙伴和获胜回合 %+v %v", rows, err)
		}
	}
}
