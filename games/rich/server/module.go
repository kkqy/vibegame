package rich

import (
	"net/url"
	"time"

	"github.com/kkqy/vibegame/internal/platform"
)

func Open(s platform.Services) (platform.Game, error) {
	turn := time.Duration(platform.PositiveEnv("TURN_SECONDS", 45)) * time.Second
	reconnect := time.Duration(platform.PositiveEnv("RECONNECT_SECONDS", 90)) * time.Second
	lobby := New(s.DB, turn, reconnect)
	if err := lobby.restore(); err != nil {
		return platform.Game{}, err
	}
	return platform.Game{
		Lobby:     lobby,
		SaveSlots: []string{"solo", "medals"},
		Interval:  time.Second / 30,
		Profile:   func(uid int) (any, error) { return lobby.record(uid) },
		Queries: map[string]platform.Query{
			"history": func(uid int, _ url.Values) (any, error) { return lobby.history(uid) },
		},
	}, nil
}
