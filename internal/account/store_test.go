package account_test

import (
	"testing"

	"github.com/kkqy/vibegame/internal/account"
	"github.com/kkqy/vibegame/internal/testdb"
)

func TestSessionAfterRestart(t *testing.T) {
	dsn := testdb.URL(t)
	store, err := account.Open(dsn)
	if err != nil {
		t.Fatal(err)
	}
	p, err := store.Login("白帆", "落日的栈桥灯光", true, "")
	if err != nil {
		t.Fatal(err)
	}
	if err = store.Close(); err != nil {
		t.Fatal(err)
	}
	reopened, err := account.Open(dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close()
	s, err := reopened.Current(p.Token)
	if err != nil || s == nil {
		t.Fatalf("会话没有恢复 %v", err)
	}
	if s.User != p.User {
		t.Fatalf("重启前后账号信息不一致 %+v", s.User)
	}
}
