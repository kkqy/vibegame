package bman

import (
	"path/filepath"
	"testing"

	"github.com/kkqy/vibegame/internal/account"
	"github.com/kkqy/vibegame/internal/platform"
)

func TestProgressAndRanking(t *testing.T) {
	path := filepath.Join(t.TempDir(), "games.db")
	store, err := account.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	p, err := store.Login("白帆", "落日的栈桥灯光", true, "")
	if err != nil {
		t.Fatal(err)
	}
	q, err := store.Login("小岛", "小岛密码六个字", true, "")
	if err != nil {
		t.Fatal(err)
	}

	load := func(users *account.Store) *Lobby {
		t.Helper()
		game, err := Open(platform.Services{DB: users.DB()})
		if err != nil {
			t.Fatal(err)
		}
		return game.Lobby.(*Lobby)
	}
	lobby := load(store)
	if stats, err := lobby.stats(p.ID); err != nil || stats != (Stats{}) {
		t.Fatalf("新玩家进度不为空 %+v %v", stats, err)
	}
	// 中途过关、最终成绩和重复挑战都不能覆盖此前的最高分。
	for _, change := range []Stats{
		{Cleared: 3, Best: 950}, {Cleared: 5, Best: 1650, Games: 1}, {Cleared: 1, Best: 410, Games: 1},
		{Endless: 8, Games: 1}, {Games: 1, Wins: 1},
	} {
		if _, err = lobby.saveStats(p.ID, change); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = lobby.saveStats(q.ID, Stats{Best: 2500, Games: 1}); err != nil {
		t.Fatal(err)
	}
	if err = store.Close(); err != nil {
		t.Fatal(err)
	}
	reopened, err := account.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close()
	lobby = load(reopened)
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
