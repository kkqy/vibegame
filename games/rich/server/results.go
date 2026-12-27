package rich

import (
	"encoding/json"

	"github.com/kkqy/vibegame/internal/saves"
)

func (l *Lobby) record(uid int) (Record, error) {
	var r Record
	err := l.db.QueryRow("SELECT count(*),count(*) FILTER (WHERE result->>'place'='1') FROM game_records WHERE game_id='rich' AND uid=$1", uid).Scan(&r.Games, &r.Wins)
	return r, err
}

type Record struct {
	Wins  int `json:"wins"`
	Games int `json:"games"`
}

type Result struct {
	UID    int   `json:"-"`
	Hero   int   `json:"hero"`
	Map    int   `json:"map"`
	Rounds int   `json:"rounds"`
	Place  int   `json:"place"`
	Total  int   `json:"total"`
	Wealth int   `json:"wealth"`
	Ended  int64 `json:"ended"`
}

func (l *Lobby) saveResults(code string, results []Result) error {
	tx, err := l.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := saves.Delete(tx, "rich", code); err != nil {
		return err
	}
	for _, r := range results {
		// 客户端的日期使用毫秒。
		if err := saves.Record(tx, "rich", r.UID, r.Ended/1000, r); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (l *Lobby) history(uid int) ([]Result, error) {
	rows, err := l.db.Query("SELECT result FROM game_records WHERE game_id='rich' AND uid=$1 ORDER BY id DESC LIMIT 10", uid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Result{}
	for rows.Next() {
		var data []byte
		if err = rows.Scan(&data); err != nil {
			return nil, err
		}
		var r Result
		if err = json.Unmarshal(data, &r); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}
