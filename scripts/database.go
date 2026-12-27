// 单游戏开发保留独立 schema，浏览器测试在应用重启期间共用临时 schema。
package main

import (
	"cmp"
	"database/sql"
	"fmt"
	"io"
	"log"
	"net/url"
	"os"

	"github.com/jackc/pgx/v5"
	"github.com/kkqy/vibegame/internal/testdb"
)

func main() {
	if len(os.Args) == 2 {
		dsn := os.Getenv("DATABASE_URL")
		u, err := url.Parse(dsn)
		if err != nil {
			log.Fatal(err)
		}
		db, err := sql.Open("pgx", dsn)
		if err != nil {
			log.Fatal(err)
		}
		defer db.Close()
		schema := pgx.Identifier{"vibe_dev_" + os.Args[1]}.Sanitize()
		if _, err = db.Exec("CREATE SCHEMA IF NOT EXISTS " + schema); err != nil {
			log.Fatal(err)
		}
		params := u.Query()
		params.Set("search_path", schema)
		u.RawQuery = params.Encode()
		fmt.Println(u)
		return
	}
	address, cleanup, err := testdb.Temporary(cmp.Or(os.Getenv("TEST_DATABASE_URL"), os.Getenv("DATABASE_URL")))
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(address)
	io.Copy(io.Discard, os.Stdin)
	if err := cleanup(); err != nil {
		log.Fatal(err)
	}
}
