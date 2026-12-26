package account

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
func (s *Store) SaveBman(uid int, delta Stats) (Stats, error) {
	var v Stats
	err := s.db.QueryRow(`INSERT INTO bman_stats VALUES(?,?,?,?,?,?) ON CONFLICT(uid) DO UPDATE SET
		cleared=max(cleared,excluded.cleared), endless=max(endless,excluded.endless),
		wins=wins+excluded.wins, games=games+excluded.games, best=max(best,excluded.best)
		RETURNING cleared,endless,wins,games,best`,
		uid, delta.Cleared, delta.Endless, delta.Wins, delta.Games, delta.Best).Scan(&v.Cleared, &v.Endless, &v.Wins, &v.Games, &v.Best)
	return v, err
}

func (s *Store) Ranking(mode string) ([]Rank, error) {
	by := "best"
	switch mode {
	case "endless":
		by = "endless"
	case "pvp":
		by = "wins"
	}
	rows, err := s.db.Query(`SELECT name,cleared,endless,wins,games,best FROM bman_stats JOIN users ON uid=users.id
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

func (s *Store) SaveRich(results []Result) error {
	tx, err := s.db.Begin()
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

func (s *Store) History(uid int) ([]Result, error) {
	rows, err := s.db.Query("SELECT hero,map,rounds,place,total,wealth,ended FROM rich_results WHERE uid=? ORDER BY id DESC LIMIT 10", uid)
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
