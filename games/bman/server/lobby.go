package bman

import (
	"cmp"
	"database/sql"
	"encoding/json"
	"log"
	"math/rand/v2"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/saves"
)

type seat struct {
	member
	Online bool `json:"online"`
	Ready  bool `json:"ready"`
}
type listing struct {
	Code    string `json:"code"`
	Title   string `json:"title"`
	Mode    string `json:"mode"`
	Locked  bool   `json:"locked"`
	Count   int    `json:"count"`
	Playing bool   `json:"playing"`
}
type table struct {
	listing
	Host     int     `json:"host"`
	Seats    []*seat `json:"seats"`
	Solo     bool    `json:"solo"`
	Paused   bool    `json:"paused"`
	password string
	game     *game
}

func (t *table) seat(id int) *seat {
	for _, s := range t.Seats {
		if s.ID == id {
			return s
		}
	}
	return nil
}
func (t *table) freeCat(preferred int) int {
	for _, n := range []int{preferred, 0, 1, 2, 3} {
		if n >= 0 && n < 4 && !slices.ContainsFunc(t.Seats, func(s *seat) bool { return s.Cat == n }) {
			return n
		}
	}
	return -1
}

type Lobby struct {
	db      *sql.DB
	tables  map[string]*table
	playing map[int]*table
	clients map[int]*realtime.Client
	absent  map[int]time.Time
}

func New(db *sql.DB) *Lobby {
	return &Lobby{db: db, tables: map[string]*table{}, playing: map[int]*table{}, clients: map[int]*realtime.Client{}, absent: map[int]time.Time{}}
}
func (l *Lobby) broadcast(t *table, msg any) {
	data := realtime.JSON(msg)
	for _, s := range t.Seats {
		if c := l.clients[s.ID]; c != nil && s.Online {
			c.Text(data)
		}
	}
}
func (l *Lobby) announce(t *table) {
	t.Host, t.Count, t.Playing = t.Seats[0].ID, len(t.Seats), t.game != nil
	l.broadcast(t, map[string]any{"type": "room", "room": t})
}
func (l *Lobby) listings(target *realtime.Client) {
	rooms := []listing{}
	for _, t := range l.tables {
		if !t.Solo && !t.Paused {
			rooms = append(rooms, t.listing)
		}
	}
	slices.SortFunc(rooms, func(a, b listing) int { return strings.Compare(a.Code, b.Code) })
	data := realtime.JSON(map[string]any{"type": "list", "rooms": rooms})
	if target != nil {
		target.Text(data)
		return
	}
	for id, c := range l.clients {
		if l.playing[id] == nil {
			c.Text(data)
		}
	}
}
func (l *Lobby) Connect(c *realtime.Client) {
	l.clients[c.ID] = c
	delete(l.absent, c.ID)
	if t := l.playing[c.ID]; t != nil {
		l.rejoin(t, c)
	} else {
		l.matches(c)
		l.listings(c)
	}
}

// 全体真人离开后暂停，多人回来时等人到齐，或由已归队玩家选择先继续。
func (t *table) syncPause() {
	if !t.active() {
		return
	}
	online, humans := 0, 0
	for _, s := range t.Seats {
		if !s.Bot {
			humans++
			if s.Online {
				online++
			}
		}
	}
	if online == 0 {
		t.Paused = true
	} else if online == humans && (!t.Solo || t.game.Phase == "draft") {
		t.Paused = false
	}
}

func (l *Lobby) rejoin(t *table, c *realtime.Client) {
	l.playing[c.ID] = t
	t.seat(c.ID).Online = true
	t.syncPause()
	l.announce(t)
	if t.game != nil {
		c.Send(map[string]any{"type": "game", "state": t.game})
	}
}

func (l *Lobby) Disconnect(c *realtime.Client) {
	delete(l.clients, c.ID)
	if t := l.playing[c.ID]; t != nil {
		l.offline(t, c.ID)
		if t.active() {
			l.autosave(t)
		} else {
			l.absent[c.ID] = time.Now().Add(45 * time.Second)
		}
	}
}

func (l *Lobby) offline(t *table, id int) {
	t.seat(id).Online = false
	if t.game != nil {
		t.game.player(id).resetInput()
		t.syncPause()
	}
	l.announce(t)
}

func (l *Lobby) leave(id int) {
	delete(l.absent, id)
	t := l.playing[id]
	if t == nil {
		return
	}
	delete(l.playing, id)
	t.Seats = slices.DeleteFunc(t.Seats, func(s *seat) bool { return s.ID == id })
	if len(t.Seats) == 0 || t.Seats[0].Bot {
		delete(l.tables, t.Code)
		if t.active() {
			if err := saves.Delete(l.db, "bman", t.Code); err != nil {
				log.Print("删除爆弹喵队存档失败 ", err)
			}
		}
	} else {
		if g := t.game; t.active() {
			p := g.player(id)
			p.resetInput()
			p.Gone, p.HP = true, 0
			p.stand(p.at(g.Now))
			g.advanceDraft()
			t.syncPause()
		}
		t.Seats[0].Ready = true
		l.announce(t)
		if t.active() {
			l.autosave(t)
		}
	}
	if c := l.clients[id]; c != nil {
		c.Send(map[string]any{"type": "room", "room": nil})
		l.matches(c)
	}
	l.listings(nil)
}
func (l *Lobby) begin(t *table, floor int) {
	t.game = newGame(t.Mode, t.Seats, rand.Uint32(), floor, t.Solo)
	l.announce(t)
	l.autosave(t)
	l.broadcast(t, map[string]any{"type": "game", "state": t.game})
	l.listings(nil)
}

type request struct {
	Op, Code, Title, Password, Mode, Action string
	Cat, Floor, Index, Dir, Seq             int
}

var phrases = []string{"准备好了！", "再等一位队友", "一起冲呀！", "干得漂亮！", "再来一局吧", "稍等一下"}
var modes = []string{"story", "endless", "pvp"}

func (l *Lobby) Receive(c *realtime.Client, data []byte, binary bool) {
	var r request
	if binary || json.Unmarshal(data, &r) != nil {
		return
	}
	id := c.ID
	t := l.playing[id]
	fail := func(message string) { c.Send(map[string]string{"type": "error", "message": message}) }
	switch r.Op {
	case "leave":
		l.leave(id)
		return
	case "list":
		l.listings(c)
		return
	case "rejoin":
		saved := l.tables[r.Code]
		if t != nil || saved == nil || !saved.active() || saved.seat(id) == nil {
			fail("无法返回这场对局")
			l.matches(c)
			return
		}
		l.rejoin(saved, c)
		return
	case "create", "solo", "join":
		if t != nil {
			fail("请先离开当前房间")
			return
		}
		if r.Op == "join" {
			t = l.tables[r.Code]
			switch {
			case t == nil || t.Solo:
				fail("房间不存在或已解散")
				return
			case t.game != nil:
				fail("对局已经开始")
				return
			case len(t.Seats) == 4:
				fail("房间已满")
				return
			case t.password != r.Password:
				fail("房间密码不正确")
				return
			}
		} else {
			if !slices.Contains(modes, r.Mode) {
				fail("请选择游戏模式")
				return
			}
			solo := r.Op == "solo"
			if solo {
				stats, err := l.stats(id)
				if err != nil {
					log.Print("读取闯关进度失败 ", err)
					fail("暂时无法读取闯关进度")
					return
				}
				if r.Mode == "pvp" || !slices.Contains([]int{1, 4, 7, 10}, r.Floor) || r.Floor > 1+3*(stats.Cleared/3) || r.Mode == "endless" && r.Floor != 1 {
					fail("暂时无法开始这一关")
					return
				}
			} else if utf8.RuneCountInString(r.Password) > 24 || utf8.RuneCountInString(r.Title) > 18 {
				fail("请检查房名和密码长度")
				return
			}
			code := realtime.RoomCode()
			for l.tables[code] != nil {
				code = realtime.RoomCode()
			}
			t = &table{listing: listing{Code: code, Title: cmp.Or(strings.TrimSpace(r.Title), c.Name+"的小队"), Mode: r.Mode, Locked: r.Password != ""}, password: r.Password, Solo: solo}
			l.tables[code] = t
		}
		n := 0
		for _, s := range t.Seats {
			if !s.Bot {
				n++
			}
		}
		s := &seat{member: member{ID: id, Name: c.Name, Cat: t.freeCat(r.Cat)}, Online: true, Ready: n == 0}
		t.Seats = slices.Insert(t.Seats, n, s)
		l.playing[id] = t
		if t.Solo {
			l.begin(t, r.Floor)
		} else {
			l.announce(t)
			l.listings(nil)
		}
		return
	}
	if t == nil {
		fail("请先加入房间")
		return
	}
	s := t.seat(id)
	host := t.Host == id
	if r.Op == "say" && r.Index >= 0 && r.Index < len(phrases) {
		l.broadcast(t, map[string]string{"type": "info", "message": s.Name + "  ·  " + phrases[r.Index]})
		return
	}
	if g := t.game; g != nil {
		p := g.player(id)
		switch r.Op {
		case "save":
			if !t.active() {
				return
			}
			if err := l.checkpoint(t); err != nil {
				log.Print("保存爆弹喵队对局失败 ", err)
				fail("暂时无法保存，请稍后重试")
				return
			}
			delete(l.playing, id)
			l.offline(t, id)
			c.Send(map[string]string{"type": "saved"})
			l.matches(c)
			l.listings(nil)
		case "continue":
			if !t.Solo && t.Paused {
				t.Paused = false
				l.announce(t)
			}
		case "input":
			if !t.Paused && r.Dir >= -1 && r.Dir < 4 && g.input(p, r.Dir, r.Action) {
				p.Ack, p.AckTick = r.Seq, g.Now
			}
		case "choose":
			if !t.Paused && g.Phase == "draft" {
				g.choose(p, r.Index)
				l.autosave(t)
			}
		case "pause":
			if t.Solo && (g.Phase == "play" || g.Phase == "count") {
				t.Paused = !t.Paused
				p.Dir, p.Queued = -1, -1
				l.announce(t)
				if t.Paused {
					l.autosave(t)
				}
			}
		case "back":
			if g.Phase == "over" && host && !t.Solo {
				t.game = nil
				for i, v := range t.Seats {
					v.Ready = i == 0 || v.Bot
				}
				l.announce(t)
				l.listings(nil)
			}
		}
		return
	}
	switch r.Op {
	case "bot":
		if !host || t.Mode != "pvp" {
			return
		}
		if r.Index == -1 {
			cat := t.freeCat(0)
			if cat < 0 {
				fail("房间已满")
				return
			}
			name := []string{"墨墨", "小雪", "橘子", "紫苏"}[cat]
			t.Seats = append(t.Seats, &seat{member{ID: -1000000000 - cat, Name: name, Cat: cat, Bot: true}, true, true})
		} else if r.Index >= 0 && r.Index < len(t.Seats) && t.Seats[r.Index].Bot {
			t.Seats = slices.Delete(t.Seats, r.Index, r.Index+1)
		}
	case "ready":
		if !host {
			s.Ready = !s.Ready
		}
	case "start":
		if !host {
			fail("只有房主可以开始")
			return
		}
		if len(t.Seats) < 2 {
			fail("至少需要两名玩家")
			return
		}
		if slices.ContainsFunc(t.Seats, func(v *seat) bool { return !v.Online || !v.Ready }) {
			fail("请等所有玩家准备好")
			return
		}
		l.begin(t, 1)
		return
	case "cat":
		if t.freeCat(r.Index) != r.Index || r.Index < 0 {
			fail("这只猫已经被选走了")
			return
		}
		s.Cat = r.Index
	case "mode":
		if !host || !slices.Contains(modes, r.Mode) || r.Mode == t.Mode {
			return
		}
		t.Mode = r.Mode
		t.Seats = slices.DeleteFunc(t.Seats, func(s *seat) bool { return s.Bot })
		for i, v := range t.Seats {
			v.Ready = i == 0
		}
	default:
		return
	}
	l.announce(t)
	if r.Op == "bot" || r.Op == "mode" {
		l.listings(nil)
	}
}

func (l *Lobby) Tick(now time.Time) {
	for id, deadline := range l.absent {
		if now.After(deadline) {
			l.leave(id)
		}
	}
	for _, t := range l.tables {
		g := t.game
		if g == nil || t.Paused || g.Phase == "over" {
			continue
		}
		before := g.Phase
		if g.Mode == "pvp" {
			g.practice()
		}
		g.step()
		if before != g.Phase && (g.Phase == "draft" || g.Phase == "over") {
			if err := l.saveResults(t); err != nil {
				log.Print("保存爆弹喵队战绩失败 ", err)
			}
			if g.Phase == "over" {
				// 已保存离开的队员可能在玩其他局，结算后释放他们在本房间的席位。
				t.Seats = slices.DeleteFunc(t.Seats, func(s *seat) bool {
					if s.Bot || s.Online {
						return false
					}
					if l.playing[s.ID] == t {
						delete(l.playing, s.ID)
					}
					if c := l.clients[s.ID]; c != nil {
						l.matches(c)
					}
					return true
				})
				l.announce(t)
				l.listings(nil)
			}
		}
		if t.active() && (g.Now%ticks == 0 || before != g.Phase) {
			l.autosave(t)
		}
		stride := 2
		if g.Phase == "draft" {
			stride = 6
		}
		if g.Now%stride == 0 || before != g.Phase {
			l.broadcast(t, map[string]any{"type": "game", "state": g})
		}
	}
}
