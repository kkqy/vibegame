package bman

import (
	"database/sql"
	"fmt"
	"reflect"
	"testing"
	"time"

	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/testdb"
)

func TestContestedVehicleAfterRestore(t *testing.T) {
	store := testdb.Open(t)
	a, b := players(t, store)
	l := loadLobby(t, store)
	r := &table{listing: listing{Code: "587002", Mode: "pvp"}, Seats: []*seat{
		{member: member{ID: a.ID}, Online: true}, {member: member{ID: b.ID}, Online: true},
	}}
	g := newGame("pvp", r.Seats, 1, 1, false)
	r.game = g
	g.Now, g.Phase, g.RNG = g.Started, "play", 1024
	// 甲先到，但火里不能上车。乙在余火熄灭的同一帧跨过半格。
	cell := corners[0] + 1
	g.Players[0].stand(cell)
	g.Players[1].stand(cell + 1)
	g.Players[1].walk(g.Now-2, cell, 7)
	g.Vehicles = []drop{{cell, "bike"}}
	g.Fires = []fire{{Cells: []int{cell}, Owner: a.ID, Start: g.Now - 11, End: g.Now + 2, Damage: 1}}
	g.step()
	if g.RNG != 1024 || len(g.Vehicles) != 1 {
		t.Fatal("余火未熄时不能提前抽签或拿车")
	}
	if err := l.checkpoint(r); err != nil {
		t.Fatal(err)
	}
	restored := loadLobby(t, store).tables[r.Code].game
	g.step()
	restored.step()
	if g.Players[0].Vehicle != "" || g.Players[1].Vehicle != "bike" || len(g.Vehicles) != 0 || !reflect.DeepEqual(g, restored) {
		t.Fatal("两人应在火熄后同时争车，读档不能改变归属和后续随机序列")
	}
}

// 让后台写入等待本房的存档行，检查暂停、过关和其他房间的操作能否照常返回。
func whileSaveLocked(t *testing.T, db *sql.DB, code string, play func()) {
	t.Helper()
	tx, err := db.Begin()
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	if _, err := tx.Exec("SELECT code FROM game_matches WHERE game_id='bman' AND code=$1 FOR UPDATE", code); err != nil {
		t.Fatal(err)
	}
	done := make(chan struct{})
	go func() {
		play()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		tx.Rollback()
		<-done
		t.Fatal("上一笔存档阻塞了游戏循环")
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
}

func TestPeriodicSaveDoesNotBlockTick(t *testing.T) {
	store := testdb.Open(t)
	a, b := players(t, store)
	l := loadLobby(t, store)
	for i, id := range []int{a.ID, b.ID} {
		r := &table{listing: listing{Code: fmt.Sprintf("%06d", id), Mode: "pvp"}, Seats: []*seat{
			{member: member{ID: id}, Online: true}, {member: member{ID: -1, Bot: true}, Online: true},
		}}
		l.tables[r.Code], l.playing[id] = r, r
		l.begin(r, 1)
		r.game.Now, r.game.Phase = 119-i*8, "play"
	}
	r := l.playing[a.ID]
	var first <-chan struct{}
	whileSaveLocked(t, store.DB(), r.Code, func() {
		l.Tick(time.Now())
		first = r.saving
		r.game.Now += ticks - 1
		r.game.Players[0].Score = 300
		l.Receive(&realtime.Client{User: b.User}, []byte(`{"op":"input","dir":1,"seq":5}`), false)
		l.Tick(time.Now())
	})
	if first == nil || first != r.saving || l.playing[b.ID].game.Now != 113 || l.playing[b.ID].game.Players[0].Ack != 5 {
		t.Fatal("同房重复写入，或另一房间的输入和帧未推进")
	}
	r.waitSave()
	saved := loadLobby(t, store).tables[r.Code].game
	if saved.Now != 120 || saved.Players[0].Score != 0 {
		t.Fatal("存档必须是触发写入时的独立快照")
	}
}

func TestCountdownSaveBeforePause(t *testing.T) {
	store := testdb.Open(t)
	a, _ := players(t, store)
	l := loadLobby(t, store)
	r := &table{listing: listing{Code: "220001", Mode: "story"}, Solo: true, Seats: []*seat{
		{member: member{ID: a.ID}, Online: true},
	}}
	l.tables[r.Code], l.playing[a.ID] = r, r
	l.begin(r, 1)
	r.game.Now = r.game.Started - 1
	c := &realtime.Client{User: a.User}
	var started bool
	whileSaveLocked(t, store.DB(), r.Code, func() {
		l.Tick(time.Now())
		started = r.game.Phase == "play" && r.saving != nil
		l.Receive(c, []byte(`{"op":"input","dir":-1,"action":"bomb"}`), false)
		pause := []byte(`{"op":"pause"}`)
		l.Receive(c, pause, false)
		l.Receive(c, pause, false)
		l.Tick(time.Now())
		l.Receive(c, pause, false)
	})
	if !started {
		t.Fatal("单人倒计时结束时应在后台保存，即使还没到整秒")
	}
	r.waitSave()
	saved := loadLobby(t, store).tables[r.Code].game
	if !r.Paused || saved.Now != saved.Started+1 || saved.Phase != "play" || len(saved.Bombs) != 1 {
		t.Fatal("开局放弹后连续两次暂停，应保留最后一帧和新炸弹")
	}
}

func TestClearAndChooseDuringSave(t *testing.T) {
	store := testdb.Open(t)
	a, _ := players(t, store)
	l := loadLobby(t, store)
	r := &table{listing: listing{Code: "220002", Mode: "story"}, Solo: true, Seats: []*seat{
		{member: member{ID: a.ID}, Online: true},
	}}
	l.tables[r.Code], l.playing[a.ID] = r, r
	l.begin(r, 1)
	g := r.game
	g.Now, g.Phase, g.Enemies = g.Started, "play", nil
	var score int
	whileSaveLocked(t, store.DB(), r.Code, func() {
		l.periodicSave(r)
		l.Tick(time.Now())
		score = g.Players[0].Score
		l.Receive(&realtime.Client{User: a.User}, []byte(`{"op":"choose","index":0}`), false)
		g.Players[0].Score += 100
	})
	r.waitSave()
	saved := loadLobby(t, store).tables[r.Code].game
	stats, err := l.stats(a.ID)
	if err != nil || stats.Cleared != 1 || stats.Best != score || stats.Games != 0 {
		t.Fatalf("过关成绩应固定在选卡前且不能提前结算 %+v %v", stats, err)
	}
	if saved.Floor != 2 || saved.Phase != "count" || saved.Players[0].Score != score || saved.RNG != g.RNG {
		t.Fatal("选卡后的进度应晚于过关和例行存档，不能读入随后发生的得分")
	}
}

func TestPeriodicSaveBeforeLeaving(t *testing.T) {
	store := testdb.Open(t)
	a, _ := players(t, store)
	l := loadLobby(t, store)
	for _, op := range []string{"主动保存", "断线", "回合切换", "结算", "放弃"} {
		t.Run(op, func(t *testing.T) {
			r := &table{listing: listing{Code: "110001", Mode: "pvp"}, Seats: []*seat{
				{member: member{ID: a.ID}, Online: true}, {member: member{ID: -1, Bot: true}, Online: true},
			}}
			l.tables[r.Code], l.playing[a.ID] = r, r
			l.begin(r, 1)
			g := r.game
			g.Now, g.Phase = 119, "play"
			l.Tick(time.Now())
			g.Players[0].Score = 300
			switch op {
			case "主动保存":
				if err := l.checkpoint(r); err != nil {
					t.Fatal(err)
				}
			case "断线":
				l.Disconnect(&realtime.Client{User: a.User})
			case "回合切换", "结算":
				// 阶段切换和例行存档落在同一帧时，应优先同步保存。
				g.Now += ticks - 1
				g.Players[0].Wins, g.Players[1].HP = bonus(op == "结算"), 0
				l.Tick(time.Now())
			case "放弃":
				l.leave(a.ID)
			}
			if r.saving != nil {
				t.Fatal("未等完上一笔例行写入")
			}
			saved := loadLobby(t, store).tables[r.Code]
			if op == "结算" || op == "放弃" {
				if saved != nil {
					t.Fatal("已结束的房间被旧快照恢复")
				}
			} else if saved == nil || saved.game.Players[0].Score != 300 {
				t.Fatal("最新进度被旧快照覆盖")
			}
		})
	}
}

func TestPartnerMovesWhileSaving(t *testing.T) {
	store := testdb.Open(t)
	a, b := players(t, store)
	l := loadLobby(t, store)
	r := &table{listing: listing{Code: "220003", Mode: "story"}, Seats: []*seat{
		{member: member{ID: a.ID}, Online: true}, {member: member{ID: b.ID, Cat: 1}, Online: true},
	}}
	l.tables[r.Code], l.playing[a.ID], l.playing[b.ID] = r, r, r
	l.begin(r, 1)
	g := r.game
	g.Now, g.Phase = g.Started, "play"
	g.player(a.ID).Vehicle = "bike"
	c := &realtime.Client{User: a.User}
	whileSaveLocked(t, store.DB(), r.Code, func() {
		l.Receive(c, []byte(`{"op":"save"}`), false)
		l.Receive(&realtime.Client{User: b.User}, []byte(`{"op":"input","dir":3,"seq":1}`), false)
		l.Tick(time.Now())
	})
	if r.seat(a.ID).Online || l.playing[a.ID] != r || l.exiting[c] == nil {
		t.Fatal("保存中的队员应暂离战场，写入完成前不能确认离开")
	}
	if g.Now != g.Started+1 || g.player(b.ID).Ack != 1 {
		t.Fatal("队员存档时，同房的伙伴还能移动")
	}
	if err := <-l.exiting[c]; err != nil {
		t.Fatal(err)
	}
	saved := loadLobby(t, store).tables[r.Code]
	if saved.seat(a.ID) == nil || saved.seat(b.ID) == nil || saved.game.player(a.ID).Vehicle != "bike" {
		t.Fatal("保存离开时应保留双方席位和离开者的载具")
	}
}
