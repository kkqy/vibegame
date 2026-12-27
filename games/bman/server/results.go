package bman

import (
	"database/sql"
	"errors"
	"slices"
	"time"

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

// 结算战绩和移除存档一起提交，避免重启后从最后一帧再结算一次。
func (l *Lobby) saveResults(t *table) error {
	g := t.game
	over := g.Phase == "over"
	practice := slices.ContainsFunc(g.Players, func(p *player) bool { return p.Bot })
	tx, err := l.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if over {
		if err := saves.Delete(tx, "bman", t.Code); err != nil {
			return err
		}
	}
	updated := make(map[int]Stats)
	ended := time.Now().Unix()
	for _, p := range g.Players {
		if practice || p.Gone {
			continue
		}
		var change Stats
		if g.Mode == "story" {
			change.Cleared, change.Best = g.Cleared, p.Score
		}
		if g.Mode == "endless" {
			change.Endless = g.Cleared
		}
		if over {
			change.Games = 1
			change.Wins = bonus(g.Mode == "pvp" && g.Winner == p.ID)
			result := map[string]any{
				"mode": g.Mode, "solo": g.Solo, "floor": g.Floor, "cleared": g.Cleared, "score": p.Score,
				"kills": p.Kills, "seconds": g.Elapsed / ticks, "wins": p.Wins, "winner": g.Winner,
			}
			if err := saves.Record(tx, "bman", p.ID, ended, result); err != nil {
				return err
			}
		}
		updated[p.ID], err = saveStats(tx, p.ID, change)
		if err != nil {
			return err
		}
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	for id, stats := range updated {
		if c := l.clients[id]; c != nil {
			c.Send(map[string]any{"type": "stats", "stats": stats})
		}
	}
	return nil
}
