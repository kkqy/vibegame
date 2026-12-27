package rain

import (
	"context"
	"testing"
	"time"
)

func TestPeriodicSaveDuringPlay(t *testing.T) {
	l, r := crewForTest(t)
	r.start()
	l.rooms[r.Code], l.active[r.Code] = r, r
	if err := l.save(r); err != nil {
		t.Fatal(err)
	}

	// 独占存档行，让两次定时检查都发生在第一笔写入完成之前。
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	tx, err := l.config.DB.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	if _, err := tx.Exec("SELECT code FROM game_matches WHERE game_id='rain' AND code=$1 FOR UPDATE", r.Code); err != nil {
		t.Fatal(err)
	}
	l.Tick(l.last.Add(time.Second / 60))
	pending := r.saving
	first := r.Run.T
	r.Run.Players[0].Kills++
	l.Tick(l.last.Add(time.Second / 60))
	if pending == nil || pending != r.saving || !r.dirty || r.Run.T <= first {
		t.Fatal("旧存档未完成时应继续战斗，保留新进度且不追加写入")
	}
	if err := tx.Rollback(); err != nil {
		t.Fatal(err)
	}

	check := func(tick, kills int) {
		t.Helper()
		r.waitSave()
		restored, err := New(l.config)
		if err != nil {
			t.Fatal(err)
		}
		s := restored.rooms[r.Code].Run
		if s.T != tick || s.Players[0].Kills != kills {
			t.Fatalf("读档得到第 %d 帧、%d 次击败，期望第 %d 帧、%d 次", s.T, s.Players[0].Kills, tick, kills)
		}
	}
	check(first, 0)
	l.periodicSave(r)
	check(r.Run.T, 1)
}
