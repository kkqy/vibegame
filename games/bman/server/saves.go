package bman

import (
	"encoding/json"
	"log"
	"slices"
	"strings"

	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/saves"
)

// 房间密码和炸弹威力不随画面广播。放弹后火力可能改变，需要保留放弹当时的威力。
type snapshot struct {
	Room          *table
	Password      string
	State         *game
	Powers        []int
	ForecastDirty bool
}

func (t *table) active() bool {
	return t.game != nil && t.game.Phase != "over"
}

func (l *Lobby) checkpoint(t *table) error {
	g := t.game
	data := snapshot{Room: t, Password: t.password, State: g, ForecastDirty: g.forecastDirty}
	for _, b := range g.Bombs {
		data.Powers = append(data.Powers, b.Power)
	}
	seats := make(map[int]int)
	for i, p := range g.Players {
		if !p.Bot && !p.Gone {
			seats[p.ID] = i
		}
	}
	return saves.Save(l.db, "bman", t.Code, data, seats)
}

func (l *Lobby) autosave(t *table) {
	if err := l.checkpoint(t); err != nil {
		log.Print("爆弹喵队自动保存失败 ", err)
	}
}

func (l *Lobby) restore() error {
	rows, err := saves.Load(l.db, "bman")
	if err != nil {
		return err
	}
	for code, raw := range rows {
		var data snapshot
		if err := json.Unmarshal(raw, &data); err != nil {
			return err
		}
		t, g := data.Room, data.State
		t.game, t.password = g, data.Password
		g.forecastDirty = data.ForecastDirty
		for i, power := range data.Powers {
			g.Bombs[i].Power = power
		}
		for _, s := range t.Seats {
			s.Online = s.Bot
			if !s.Bot {
				p := g.player(s.ID)
				p.Dir, p.Queued = -1, -1
			}
		}
		t.Paused = true
		l.tables[code] = t
	}
	return nil
}

func (l *Lobby) matches(c *realtime.Client) {
	type match struct {
		listing
		Solo  bool `json:"solo"`
		Floor int  `json:"floor"`
		Round int  `json:"round"`
	}
	items := []match{}
	for _, t := range l.tables {
		if t.active() && t.seat(c.ID) != nil {
			items = append(items, match{t.listing, t.Solo, t.game.Floor, t.game.Round})
		}
	}
	slices.SortFunc(items, func(a, b match) int { return strings.Compare(a.Code, b.Code) })
	c.Send(map[string]any{"type": "matches", "matches": items})
}
