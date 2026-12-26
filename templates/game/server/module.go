// Package server 演示同一游戏内的玩家如何共享实时状态。
package server

import (
	"time"

	"github.com/kkqy/vibegame/internal/platform"
	"github.com/kkqy/vibegame/internal/realtime"
)

type lobby struct {
	players map[int]*realtime.Client
	stars   int
}

func Open(platform.Services) (platform.Game, error) {
	return platform.Game{
		Lobby:    &lobby{players: make(map[int]*realtime.Client)},
		Interval: time.Second / 30,
	}, nil
}

func (l *lobby) Connect(c *realtime.Client) {
	l.players[c.ID] = c
	c.Send(l.stars)
}

func (l *lobby) Receive(_ *realtime.Client, data []byte, binary bool) {
	if binary || string(data) != "star" {
		return
	}
	l.stars++
	for _, p := range l.players {
		p.Send(l.stars)
	}
}

func (l *lobby) Disconnect(c *realtime.Client) { delete(l.players, c.ID) }
func (l *lobby) Tick(time.Time)                {}
