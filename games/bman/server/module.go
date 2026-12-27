package bman

import (
	"net/url"
	"time"

	"github.com/kkqy/vibegame/internal/platform"
)

func Open(s platform.Services) (platform.Game, error) {
	if err := createTables(s.DB); err != nil {
		return platform.Game{}, err
	}
	lobby := New(s.DB)
	if err := lobby.restore(); err != nil {
		return platform.Game{}, err
	}
	return platform.Game{
		Lobby:    lobby,
		Interval: time.Second / 30,
		Profile:  func(uid int) (any, error) { return lobby.stats(uid) },
		Queries: map[string]platform.Query{
			"ranking": func(_ int, params url.Values) (any, error) { return lobby.ranking(params.Get("mode")) },
			"history": func(uid int, _ url.Values) (any, error) { return lobby.history(uid) },
		},
	}, nil
}
