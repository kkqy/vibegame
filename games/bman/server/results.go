package bman

import (
	"cmp"
	"database/sql"
	"encoding/json"
	"errors"
	"slices"
	"time"

	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/saves"
)

func createTables(db *sql.DB) error {
	_, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS bman_stats (
			uid INTEGER PRIMARY KEY REFERENCES users(id), cleared INTEGER NOT NULL,
			endless INTEGER NOT NULL, wins INTEGER NOT NULL, games INTEGER NOT NULL, best INTEGER NOT NULL
		);
	`)
	return err
}

func (l *Lobby) stats(uid int) (Stats, error) {
	var s Stats
	err := l.db.QueryRow("SELECT cleared,endless,wins,games,best FROM bman_stats WHERE uid=$1", uid).Scan(&s.Cleared, &s.Endless, &s.Wins, &s.Games, &s.Best)
	if errors.Is(err, sql.ErrNoRows) {
		return Stats{}, nil
	}
	return s, err
}

type Stats struct {
	Cleared int `json:"cleared"`
	Endless int `json:"endless"`
	Wins    int `json:"wins"`
	Games   int `json:"games"`
	Best    int `json:"best"`
}

type Rank struct {
	Name string `json:"name"`
	Stats
}

type result struct {
	Mode    string `json:"mode"`
	Solo    bool   `json:"solo"`
	Cat     int    `json:"cat"`
	Floor   int    `json:"floor"`
	Cleared int    `json:"cleared"`
	Score   int    `json:"score"`
	Kills   int    `json:"kills"`
	Seconds int    `json:"seconds"`
	Wins    int    `json:"wins"`
	Winner  int    `json:"winner"`
	Ended   int64  `json:"ended,omitzero"`
}

func (l *Lobby) history(uid int) ([]result, error) {
	rows, err := l.db.Query("SELECT result, ended FROM game_records WHERE game_id='bman' AND uid=$1 ORDER BY id DESC LIMIT 10", uid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []result{}
	for rows.Next() {
		var data []byte
		var r result
		if err = rows.Scan(&data, &r.Ended); err != nil {
			return nil, err
		}
		if err = json.Unmarshal(data, &r); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// 过关时只更新最高纪录，整场结束才累计局数和胜场。
func saveStats(tx *sql.Tx, uid int, delta Stats) (Stats, error) {
	var v Stats
	err := tx.QueryRow(`INSERT INTO bman_stats AS s VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(uid) DO UPDATE SET
		cleared=greatest(s.cleared,excluded.cleared), endless=greatest(s.endless,excluded.endless),
		wins=s.wins+excluded.wins, games=s.games+excluded.games, best=greatest(s.best,excluded.best)
		RETURNING cleared,endless,wins,games,best`,
		uid, delta.Cleared, delta.Endless, delta.Wins, delta.Games, delta.Best).Scan(&v.Cleared, &v.Endless, &v.Wins, &v.Games, &v.Best)
	return v, err
}

func (l *Lobby) ranking(mode string) ([]Rank, error) {
	by := "best"
	switch mode {
	case "endless":
		by = "endless"
	case "pvp":
		by = "wins"
	}
	rows, err := l.db.Query(`SELECT name,cleared,endless,wins,games,best FROM bman_stats JOIN users ON uid=users.id
		WHERE ` + by + `>0 ORDER BY ` + by + ` DESC,uid LIMIT 20`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Rank{}
	for rows.Next() {
		var r Rank
		if err = rows.Scan(&r.Name, &r.Cleared, &r.Endless, &r.Wins, &r.Games, &r.Best); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// 每次过关只带走本关的成绩和收件人，写入期间不再读取房间、玩家或大厅的连接表。
type playerResult struct {
	id     int
	client *realtime.Client
	stats  Stats
	record result
}

func (l *Lobby) saveResults(t *table) error {
	g, code := t.game, t.Code
	over := g.Phase == "over"
	practice := slices.ContainsFunc(g.Players, func(p *player) bool { return p.Bot })
	var players []playerResult
	for _, p := range g.Players {
		if practice || p.Gone {
			continue
		}
		update := playerResult{id: p.ID, client: l.clients[p.ID]}
		switch g.Mode {
		case "story":
			update.stats.Cleared, update.stats.Best = g.Cleared, p.Score
		case "endless":
			update.stats.Endless = g.Cleared
		}
		if over {
			update.stats.Games = 1
			update.stats.Wins = bonus(g.Mode == "pvp" && g.Winner == p.ID)
			update.record = result{
				Mode: g.Mode, Solo: g.Solo, Cat: p.Cat, Floor: g.Floor, Cleared: g.Cleared, Score: p.Score,
				Kills: p.Kills, Seconds: g.Elapsed / ticks, Wins: p.Wins, Winner: g.Winner,
			}
		}
		players = append(players, update)
	}
	// 玩家换队后旧局仍可能推进。不同房间按同一顺序更新战绩，避免座次相反时互相等锁。
	slices.SortFunc(players, func(a, b playerResult) int { return cmp.Compare(a.id, b.id) })
	if over {
		t.waitSave()
		return l.commitResults(code, players, nil, nil)
	}
	data, seats, err := t.encodeSave()
	if err != nil {
		return err
	}
	t.queueWrite(func() error {
		return l.commitResults(code, players, data, seats)
	})
	return nil
}

// 过关时在同一事务中保存选卡画面与进度。整局结束时改为删除存档并记录最终战绩。
func (l *Lobby) commitResults(code string, players []playerResult, data json.RawMessage, seats map[int]int) error {
	tx, err := l.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if data != nil {
		err = saves.Save(tx, "bman", code, data, seats)
	} else {
		err = saves.Delete(tx, "bman", code)
	}
	if err != nil {
		return err
	}
	ended := time.Now().Unix()
	for i, p := range players {
		if data == nil {
			if err := saves.Record(tx, "bman", p.id, ended, p.record); err != nil {
				return err
			}
		}
		players[i].stats, err = saveStats(tx, p.id, p.stats)
		if err != nil {
			return err
		}
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	for _, p := range players {
		if p.client != nil {
			p.client.Send(map[string]any{"type": "stats", "stats": p.stats})
		}
	}
	return nil
}
