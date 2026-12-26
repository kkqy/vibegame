package rich

import (
	"path/filepath"
	"testing"

	"github.com/kkqy/vibegame/internal/account"
	"github.com/kkqy/vibegame/internal/platform"
)

func TestRecordAndHistory(t *testing.T) {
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
	for i := range 12 {
		err = lobby.saveResults([]Result{{UID: p.ID, Place: 1, Total: 2, Wealth: 4200, Ended: int64(i)}, {UID: q.ID, Place: 2, Total: 2, Wealth: 2600, Ended: int64(i)}})
		if err != nil {
			t.Fatal(err)
		}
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
