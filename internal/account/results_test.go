package account

import (
	"path/filepath"
	"testing"
)

func TestSharedAccountAndSeparateResults(t *testing.T) {
	path := filepath.Join(t.TempDir(), "games.db")
	store, err := Open(path)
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

	// 中途过关、最终成绩和重复挑战都不能覆盖此前的最高分。
	for _, change := range []Stats{
		{Cleared: 3, Best: 950}, {Cleared: 5, Best: 1650, Games: 1}, {Cleared: 1, Best: 410, Games: 1},
		{Endless: 8, Games: 1}, {Games: 1, Wins: 1},
	} {
		if _, err = store.SaveBman(p.ID, change); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = store.SaveBman(q.ID, Stats{Best: 2500, Games: 1}); err != nil {
		t.Fatal(err)
	}
	for i := range 12 {
		err = store.SaveRich([]Result{{UID: p.ID, Place: 1, Total: 2, Wealth: 4200, Ended: int64(i)}, {UID: q.ID, Place: 2, Total: 2, Wealth: 2600, Ended: int64(i)}})
		if err != nil {
			t.Fatal(err)
		}
	}
	if err = store.Close(); err != nil {
		t.Fatal(err)
	}
	reopened, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close()
	s, err := reopened.Current(p.Token)
	if err != nil || s == nil {
		t.Fatalf("会话没有恢复 %v", err)
	}
	if s.ID != p.ID || s.Bman != (Stats{Cleared: 5, Endless: 8, Wins: 1, Games: 4, Best: 1650}) || s.Rich != (Record{Games: 12, Wins: 12}) {
		t.Fatalf("重开数据库后账号或成绩不符 %+v", s.User)
	}
	for mode, name := range map[string]string{"story": q.Name, "endless": p.Name, "pvp": p.Name} {
		ranks, err := reopened.Ranking(mode)
		if err != nil || len(ranks) == 0 || ranks[0].Name != name {
			t.Fatalf("%s 榜首不符 %+v %v", mode, ranks, err)
		}
	}
	history, err := reopened.History(q.ID)
	if err != nil || len(history) != 10 || history[0].Ended != 11 || history[9].Ended != 2 {
		t.Fatalf("最近十场记录不符 %+v %v", history, err)
	}
	for _, r := range history {
		if r.Place != 2 || r.Wealth != 2600 {
			t.Fatalf("混入了另一位玩家的成绩 %+v", r)
		}
	}
}
