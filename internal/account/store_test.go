package account

import (
	"path/filepath"
	"testing"
)

func TestSessionAfterRestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "games.db")
	store, err := Open(path)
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
	reopened, err := Open(path)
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
