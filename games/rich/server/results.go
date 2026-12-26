package rich

import "database/sql"

func createTables(db *sql.DB) error {
	_, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS rich_results (
			id INTEGER PRIMARY KEY, uid INTEGER NOT NULL REFERENCES users(id), hero INTEGER NOT NULL,
			map INTEGER NOT NULL, rounds INTEGER NOT NULL, place INTEGER NOT NULL, total INTEGER NOT NULL,
			wealth INTEGER NOT NULL, ended INTEGER NOT NULL
		);
		CREATE INDEX IF NOT EXISTS rich_recent ON rich_results(uid,id DESC);
	`)
	return err
}

func (l *Lobby) record(uid int) (Record, error) {
	var r Record
	err := l.db.QueryRow("SELECT count(*),count(*) FILTER (WHERE place=1) FROM rich_results WHERE uid=?", uid).Scan(&r.Games, &r.Wins)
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

func (l *Lobby) saveResults(results []Result) error {
	tx, err := l.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, r := range results {
		_, err = tx.Exec("INSERT INTO rich_results(uid,hero,map,rounds,place,total,wealth,ended) VALUES(?,?,?,?,?,?,?,?)",
			r.UID, r.Hero, r.Map, r.Rounds, r.Place, r.Total, r.Wealth, r.Ended)
		if err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (l *Lobby) history(uid int) ([]Result, error) {
	rows, err := l.db.Query("SELECT hero,map,rounds,place,total,wealth,ended FROM rich_results WHERE uid=? ORDER BY id DESC LIMIT 10", uid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Result{}
	for rows.Next() {
		var r Result
		if err = rows.Scan(&r.Hero, &r.Map, &r.Rounds, &r.Place, &r.Total, &r.Wealth, &r.Ended); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}
