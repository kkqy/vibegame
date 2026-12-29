package rich

import (
	"encoding/json"
	"log"
	"math/rand/v2"
	"strings"

	"github.com/kkqy/vibegame/internal/saves"
)

// 存档保留完整手牌、随机序列和房间设置。聊天和连接状态只在当前服务有效。
type snapshot struct {
	Info     summary
	Members  []*member
	Game     *game
	Random   []byte
	Password string
}

func (r *room) active() bool {
	return r.Game != nil && r.Game.Phase != "over"
}

func (l *Lobby) save(r *room) error {
	rng, err := r.Game.rng.MarshalBinary()
	if err != nil {
		return err
	}
	seats := make(map[int]int)
	for i, p := range r.Game.Players {
		if !p.Bot {
			seats[p.ID] = i
		}
	}
	data := snapshot{r.summary, r.Members, r.Game, rng, r.password}
	return saves.Save(l.db, "rich", r.ID, data, seats)
}

func (l *Lobby) autosave(r *room) {
	if err := l.save(r); err != nil {
		log.Print("萌岛大亨自动保存失败 ", err)
	}
}

func (l *Lobby) restore() error {
	rooms, err := saves.Load(l.db, "rich")
	if err != nil {
		return err
	}
	for code, raw := range rooms {
		var data snapshot
		if err := json.Unmarshal(raw, &data); err != nil {
			return err
		}
		g := data.Game
		// 连排地皮重排过格号，只恢复当前版本的房间。
		if g.BoardVersion != catalog.BoardVersion {
			continue
		}
		g.board = catalog.Boards[g.Map]
		// 旧存档的领牌记录只有本人文案，恢复时补上公开摘要。
		for i, e := range g.Events {
			if e.PublicText != "" || e.Kind != "card" && e.Kind != "coin" {
				continue
			}
			name := g.Players[e.Actor].Name
			switch {
			case strings.HasPrefix(e.Text, name+" 获得 "):
				g.Events[i].PublicText = name + " 获得了卡片"
			case strings.HasPrefix(e.Text, name+" 买了"):
				g.Events[i].PublicText = name + " 买了 1 张卡片"
			case strings.HasPrefix(e.Text, name+" 选择了"):
				for _, card := range catalog.Cards {
					if strings.Contains(e.Text, "，获得 "+card.Name) {
						g.Events[i].PublicText = name + " 领取了活动奖励"
						break
					}
				}
			}
		}
		if err := g.rng.UnmarshalBinary(data.Random); err != nil {
			return err
		}
		g.random = rand.New(&g.rng).Float64
		for _, m := range data.Members {
			m.Online, m.Ready, m.Mic = false, false, false
		}
		l.rooms[code] = &room{summary: data.Info, Members: data.Members, Game: g,
			Messages: []message{}, password: data.Password, Paused: true}
	}
	return nil
}
