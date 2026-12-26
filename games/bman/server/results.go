package bman

import (
	"database/sql"
	"errors"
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
	err := l.db.QueryRow("SELECT cleared,endless,wins,games,best FROM bman_stats WHERE uid=?", uid).Scan(&s.Cleared, &s.Endless, &s.Wins, &s.Games, &s.Best)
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
func (l *Lobby) saveStats(uid int, delta Stats) (Stats, error) {
	var v Stats
	err := l.db.QueryRow(`INSERT INTO bman_stats VALUES(?,?,?,?,?,?) ON CONFLICT(uid) DO UPDATE SET
		cleared=max(cleared,excluded.cleared), endless=max(endless,excluded.endless),
		wins=wins+excluded.wins, games=games+excluded.games, best=max(best,excluded.best)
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
