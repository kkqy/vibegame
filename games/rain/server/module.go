package rain

import (
	"encoding/json"
	"net/url"
	"time"

	host "github.com/kkqy/vibegame/internal/platform"
)

func Open(s host.Services) (host.Game, error) {
	lobby, err := New(Config{
		DB:           s.DB,
		TTL:          time.Duration(host.PositiveEnv("ROOM_TTL_SECONDS", 1800)) * time.Second,
		SaveInterval: time.Duration(host.PositiveEnv("SAVE_INTERVAL_SECONDS", 5)) * time.Second,
		MaxRooms:     host.PositiveEnv("MAX_ROOMS", 64),
	})
	return host.Game{
		Lobby:     lobby,
		Interval:  time.Second / 60,
		SaveSlots: []string{"single", "duo", "log"},
		Queries: map[string]host.Query{
			"voyages": func(uid int, _ url.Values) (any, error) { return lobby.voyages(uid) },
		},
	}, err
}

// 只取本账号仍持有席位的房间。队伍只展示游戏内身份，不带账号编号和战局快照。
type voyageEntry struct {
	voyage
	Code   string `json:"code"`
	Seat   int    `json:"seat"`
	Played bool   `json:"played"`
	Crew   []seat `json:"crew"`
	Run    *struct {
		Depth  int    `json:"depth"`
		Phase  string `json:"phase"`
		T      int    `json:"t"`
		Detour int    `json:"detour"`
		Black  bool   `json:"black"`
	} `json:"run"`
}

func (l *Lobby) voyages(uid int) ([]voyageEntry, error) {
	rows, err := l.config.DB.Query(`
		SELECT seat, state, COALESCE(state->'run'->'players' @> jsonb_build_array(jsonb_build_object('id',seat)), false)
		FROM game_match_players JOIN game_matches USING (game_id, code)
		WHERE game_id='rain' AND uid=$1 ORDER BY updated_at DESC, code`, uid)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	entries := []voyageEntry{}
	for rows.Next() {
		var entry voyageEntry
		var data []byte
		if err := rows.Scan(&entry.Seat, &data, &entry.Played); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(data, &entry); err != nil {
			return nil, err
		}
		entries = append(entries, entry)
	}
	return entries, rows.Err()
}
