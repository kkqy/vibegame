package bman

import (
	"testing"

	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/testdb"
)

func TestSharedStoryChapters(t *testing.T) {
	store := testdb.Open(t)
	a, b := players(t, store)
	c, err := store.Login("白沙", "海边慢慢散步", true, "")
	if err != nil {
		t.Fatal(err)
	}
	l := loadLobby(t, store)
	_, err = store.DB().Exec("INSERT INTO bman_stats VALUES ($1,12,0,0,0,0),($2,7,0,0,0,0)", a.ID, b.ID)
	if err != nil {
		t.Fatal(err)
	}
	host, guest := &realtime.Client{User: a.User}, &realtime.Client{User: b.User}
	l.Receive(host, []byte(`{"op":"create","mode":"story"}`), false)
	r := l.playing[a.ID]
	join := []byte(`{"op":"join","code":"` + r.Code + `"}`)
	last := []byte(`{"op":"startChapter","index":3}`)
	l.Receive(host, last, false)
	if r.StartChapter != 3 || r.MaxChapter != 3 {
		t.Fatal("已通关的房主可以选择最后一章")
	}
	l.Receive(guest, join, false)
	l.Receive(guest, []byte(`{"op":"startChapter","index":1}`), false)
	l.Receive(host, last, false)
	if r.StartChapter != 2 || r.MaxChapter != 2 {
		t.Fatal("新队员只能从第三章出发，队员和房主都不能跳过共同进度")
	}
	l.Receive(guest, []byte(`{"op":"ready"}`), false)
	l.Receive(host, []byte(`{"op":"startChapter","index":1}`), false)
	if r.seat(b.ID).Ready {
		t.Fatal("更换起点后应请队友重新准备")
	}
	l.Receive(&realtime.Client{User: c.User}, join, false)
	if r.StartChapter != 0 || r.MaxChapter != 0 {
		t.Fatal("没有战绩的新玩家不能跳关")
	}
	l.leave(c.ID)
	if r.StartChapter != 0 || r.MaxChapter != 2 {
		t.Fatal("队员离开后重新开放章节，仍保留当前选择")
	}
	l.Receive(host, []byte(`{"op":"startChapter","index":2}`), false)
	l.Receive(guest, []byte(`{"op":"ready"}`), false)
	l.Receive(host, []byte(`{"op":"start"}`), false)
	if r.game.Floor != 7 || r.game.Cleared != 6 || r.game.Chapter != 2 || r.game.Players[0].Vehicle != "" {
		t.Fatal("第三章应从第七关步行出发")
	}
	saved := loadLobby(t, store).tables[r.Code]
	if saved.game.Floor != 7 || saved.game.Chapter != 2 || saved.StartChapter != 2 {
		t.Fatal("重启后应从选中的章节继续")
	}
	// 从第七关打到最后一章。结算后要能直接重试新章节，不沿用开局的旧解锁上限。
	r.game.Floor, r.game.Chapter, r.game.Cleared, r.game.Phase = 10, 3, 9, "over"
	if err := l.saveResults(r); err != nil {
		t.Fatal(err)
	}
	l.Receive(host, []byte(`{"op":"back"}`), false)
	if r.StartChapter != 3 || r.MaxChapter != 3 || r.seat(b.ID).Ready {
		t.Fatal("失败后应允许全队重新准备，从刚解锁的最后一章再战")
	}
	l.Receive(host, []byte(`{"op":"mode","mode":"endless"}`), false)
	l.Receive(host, last, false)
	l.Receive(guest, []byte(`{"op":"ready"}`), false)
	l.Receive(host, []byte(`{"op":"start"}`), false)
	if r.game.Floor != 1 || r.game.Cleared != 0 || r.MaxChapter != 0 {
		t.Fatal("改成无尽模式后不能沿用闯关起点")
	}
}
