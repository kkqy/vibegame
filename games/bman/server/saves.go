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
	SpawnShift    int `json:",omitzero"`
	FirstArena    int `json:",omitzero"`
}

// 只有未结束的正式对局保留存档和可重连的席位。
func (t *table) active() bool {
	return t.game != nil && t.game.Tutorial == "" && t.game.Phase != "over"
}

func (t *table) snapshot() (snapshot, map[int]int) {
	g := t.game
	data := snapshot{
		Room: t, Password: t.password, State: g, ForecastDirty: g.forecastDirty,
		SpawnShift: g.spawnShift, FirstArena: g.firstArena,
	}
	for _, b := range g.Bombs {
		data.Powers = append(data.Powers, b.Power)
	}
	seats := make(map[int]int)
	for i, p := range g.Players {
		if !p.Bot && !p.Gone {
			seats[p.ID] = i
		}
	}
	return data, seats
}

// 同步保存、结算和放弃都要等本房上一笔写完，避免旧快照覆盖新进度或恢复已删除的对局。
func (t *table) waitSave() {
	if t.saving != nil {
		<-t.saving
		t.saving = nil
	}
}

func (l *Lobby) checkpoint(t *table) error {
	t.waitSave()
	data, seats := t.snapshot()
	return saves.Save(l.db, "bman", t.Code, data, seats)
}

// 整秒存档不排队。若上一笔仍在进行，下一秒再取最新战局。
func (l *Lobby) periodicSave(t *table) {
	if t.saving != nil {
		select {
		case <-t.saving:
		default:
			return
		}
	}
	l.queueSave(t)
}

// 战局会继续推进，交给后台前先在游戏循环中固定快照。
func (t *table) encodeSave() (json.RawMessage, map[int]int, error) {
	state, seats := t.snapshot()
	data, err := json.Marshal(state)
	return data, seats, err
}

func (l *Lobby) queueSave(t *table) <-chan error {
	code := t.Code
	data, seats, err := t.encodeSave()
	result := make(chan error, 1)
	t.queueWrite(func() error {
		if err == nil {
			err = saves.Save(l.db, "bman", code, data, seats)
		}
		result <- err
		return err
	})
	return result
}

// 暂停、过关和选卡不能等下一秒。每个房间交给后台的写入按触发顺序完成。
func (t *table) queueWrite(write func() error) {
	previous, done := t.saving, make(chan struct{})
	t.saving = done
	go func() {
		defer close(done)
		if previous != nil {
			<-previous
		}
		if err := write(); err != nil {
			log.Print("保存爆弹喵队进度失败 ", err)
		}
	}()
}

// 结果在游戏循环中处理。写库时同房的其他玩家仍能操作，失败时把申请离开的玩家接回原席。
func (l *Lobby) confirmExit(c *realtime.Client, err error) {
	delete(l.exiting, c)
	t := l.playing[c.ID]
	if t.game.Phase == "over" {
		// 写入期间队友已打完最后一关。保留席位接收本帧结算，不能再提示可续玩。
		t.seat(c.ID).Online = true
		return
	}
	if err != nil {
		l.rejoin(t, c)
		c.Send(map[string]string{"type": "error", "message": "暂时无法保存，请稍后重试"})
		return
	}
	delete(l.playing, c.ID)
	c.Send(map[string]string{"type": "saved"})
	l.matches(c)
	l.listings(nil)
}

func (l *Lobby) checkExits() {
	for c, result := range l.exiting {
		select {
		case err := <-result:
			l.confirmExit(c, err)
		default:
		}
	}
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
		g.Speed = 0
		g.forecastDirty = data.ForecastDirty
		g.spawnShift = data.SpawnShift
		g.firstArena = data.FirstArena
		for i, power := range data.Powers {
			g.Bombs[i].Power = power
		}
		for _, s := range t.Seats {
			s.Online = s.Bot
			if !s.Bot {
				g.player(s.ID).resetInput()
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
		Solo    bool   `json:"solo"`
		Floor   int    `json:"floor"`
		Round   int    `json:"round"`
		Chapter int    `json:"chapter"`
		Phase   string `json:"phase"`
		Elapsed int    `json:"elapsed"`
		Cat     int    `json:"cat"`
		HP      int    `json:"hp"`
		Score   int    `json:"score"`
		Vehicle string `json:"vehicle"`
		Chosen  bool   `json:"chosen"`
	}
	items := []match{}
	for _, t := range l.tables {
		if t.active() && t.seat(c.ID) != nil {
			g := t.game
			p := g.player(c.ID)
			items = append(items, match{
				listing: t.listing, Solo: t.Solo, Floor: g.Floor, Round: g.Round, Chapter: g.Chapter, Phase: g.Phase, Elapsed: g.Elapsed,
				Cat: p.Cat, HP: p.HP, Score: p.Score, Vehicle: p.Vehicle, Chosen: p.Chosen,
			})
		}
	}
	slices.SortFunc(items, func(a, b match) int { return strings.Compare(a.Code, b.Code) })
	c.Send(map[string]any{"type": "matches", "matches": items})
}
