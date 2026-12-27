package saves

import (
	"database/sql"
	"encoding/json"
)

// Library 随游戏页面下发，不包含服务端的联机快照和其他玩家的个人进度。
type Library struct {
	Saves   json.RawMessage `json:"saves"`
	Matches json.RawMessage `json:"matches"`
}

func Read(db *sql.DB, game string, uid int) (Library, error) {
	var result Library
	err := db.QueryRow(`
		SELECT
			(SELECT coalesce(jsonb_object_agg(slot, state), '{}')
			 FROM game_saves WHERE uid=$1 AND game_id=$2),
			(SELECT coalesce(jsonb_agg(code ORDER BY updated_at DESC, code), '[]')
			 FROM game_match_players JOIN game_matches USING (game_id, code)
			 WHERE uid=$1 AND game_id=$2)
	`, uid, game).Scan(&result.Saves, &result.Matches)
	return result, err
}

func Write(db *sql.DB, game string, uid int, slot string, state json.RawMessage) error {
	if string(state) == "null" {
		_, err := db.Exec("DELETE FROM game_saves WHERE uid=$1 AND game_id=$2 AND slot=$3", uid, game, slot)
		return err
	}
	_, err := db.Exec(`
		INSERT INTO game_saves (uid, game_id, slot, state) VALUES ($1, $2, $3, $4)
		ON CONFLICT (uid, game_id, slot) DO UPDATE SET state=excluded.state, updated_at=now()
	`, uid, game, slot, state)
	return err
}
