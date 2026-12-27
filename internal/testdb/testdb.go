// Package testdb 给每个测试独立的 PostgreSQL schema，允许多个游戏并行联调。
package testdb

import (
	"crypto/rand"
	"database/sql"
	"net/url"
	"os"
	"strings"
	"testing"

	"github.com/kkqy/vibegame/internal/account"
	"github.com/kkqy/vibegame/internal/saves"
)

// Temporary 的调用方可用同一个连接地址重复启动服务，最后调用返回的清理函数。
func Temporary(databaseURL string) (string, func() error, error) {
	u, err := url.Parse(databaseURL)
	if err != nil {
		return "", nil, err
	}
	db, err := sql.Open("pgx", databaseURL)
	if err != nil {
		return "", nil, err
	}
	schema := "vibe_test_" + strings.ToLower(rand.Text())
	if _, err = db.Exec("CREATE SCHEMA " + schema); err != nil {
		db.Close()
		return "", nil, err
	}
	params := u.Query()
	params.Set("search_path", schema)
	u.RawQuery = params.Encode()
	return u.String(), func() error {
		defer db.Close()
		_, err := db.Exec("DROP SCHEMA " + schema + " CASCADE")
		return err
	}, nil
}

func URL(t *testing.T) string {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("设置 TEST_DATABASE_URL 可执行 PostgreSQL 集成测试")
	}
	address, cleanup, err := Temporary(dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := cleanup(); err != nil {
			t.Error(err)
		}
	})
	return address
}

func Open(t *testing.T) *account.Store {
	t.Helper()
	store, err := account.Open(URL(t))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { store.Close() })
	if err = saves.Init(store.DB()); err != nil {
		t.Fatal(err)
	}
	return store
}
