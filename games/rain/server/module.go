package rain

import (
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
	return host.Game{Lobby: lobby, Interval: time.Second / 60, SaveSlots: []string{"single", "duo", "log"}}, err
}
