// Package saves 保存各游戏共用的个人进度、对局快照和真人席位。
package saves

import (
	"database/sql"
	"encoding/json"
)

func Init(db *sql.DB) error {
	_, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS game_saves (
			uid INTEGER NOT NULL REFERENCES users(id), game_id TEXT NOT NULL, slot TEXT NOT NULL,
			state JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
			PRIMARY KEY (uid, game_id, slot)
		);
		CREATE TABLE IF NOT EXISTS game_matches (
			game_id TEXT NOT NULL, code TEXT NOT NULL, state JSONB NOT NULL,
			updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
			PRIMARY KEY (game_id, code)
		);
		CREATE TABLE IF NOT EXISTS game_match_players (
			game_id TEXT NOT NULL, code TEXT NOT NULL, uid INTEGER NOT NULL REFERENCES users(id),
			seat INTEGER NOT NULL, PRIMARY KEY (game_id, code, uid),
			FOREIGN KEY (game_id, code) REFERENCES game_matches(game_id, code) ON DELETE CASCADE
		);
		CREATE INDEX IF NOT EXISTS game_match_members ON game_match_players (uid, game_id);
		CREATE TABLE IF NOT EXISTS game_records (
			id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
			game_id TEXT NOT NULL, uid INTEGER NOT NULL REFERENCES users(id),
			result JSONB NOT NULL, ended BIGINT NOT NULL
		);
		CREATE INDEX IF NOT EXISTS game_records_recent ON game_records (uid, game_id, id DESC);
	`)
	return err
}

// 可以单独保存，也可以和战绩一起在同一个事务内提交。
type writer interface {
	Exec(query string, args ...any) (sql.Result, error)
}

// Save 用一条语句同步对局和席位，未换人的房间只更新对局本身。
func Save(db writer, game, code string, state any, seats map[int]int) error {
	data, err := json.Marshal(state)
	if err != nil {
		return err
	}
	players, err := json.Marshal(seats)
	if err != nil {
		return err
	}
	_, err = db.Exec(`
		WITH snapshot AS (
			INSERT INTO game_matches (game_id, code, state) VALUES ($1, $2, $3)
			ON CONFLICT (game_id, code) DO UPDATE SET state=excluded.state, updated_at=now()
			RETURNING game_id, code
		), members AS (
			SELECT key::int AS uid, value::int AS seat FROM jsonb_each_text($4)
		), departed AS (
			DELETE FROM game_match_players WHERE game_id=$1 AND code=$2
				AND uid NOT IN (SELECT uid FROM members)
		)
		INSERT INTO game_match_players (game_id, code, uid, seat)
			SELECT game_id, code, uid, seat FROM snapshot CROSS JOIN members
		ON CONFLICT (game_id, code, uid) DO UPDATE SET seat=excluded.seat
			WHERE game_match_players.seat <> excluded.seat
	`, game, code, data, players)
	return err
}

// Load 仅用于服务启动时恢复本游戏的房间。浏览器只能取得自己参与的房间号。
func Load(db *sql.DB, game string) (map[string]json.RawMessage, error) {
	rows, err := db.Query("SELECT code, state FROM game_matches WHERE game_id=$1", game)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	rooms := make(map[string]json.RawMessage)
	for rows.Next() {
		var code string
		var data []byte
		if err := rows.Scan(&code, &data); err != nil {
			return nil, err
		}
		rooms[code] = data
	}
	return rooms, rows.Err()
}

func Delete(db writer, game, code string) error {
	_, err := db.Exec("DELETE FROM game_matches WHERE game_id=$1 AND code=$2", game, code)
	return err
}

// Record 由各游戏在结算事务中写入个人战绩。时间统一使用 Unix 秒。
func Record(tx *sql.Tx, game string, uid int, ended int64, result any) error {
	data, err := json.Marshal(result)
	if err != nil {
		return err
	}
	_, err = tx.Exec("INSERT INTO game_records (game_id, uid, result, ended) VALUES ($1, $2, $3, $4)", game, uid, data, ended)
	return err
}
