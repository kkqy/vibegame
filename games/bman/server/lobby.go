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
	Code     string `json:"code"`
	Title    string `json:"title"`
	Mode     string `json:"mode"`
	Locked   bool   `json:"locked"`
	Count    int    `json:"count"`
	Playing  bool   `json:"playing"`
	Bots     int    `json:"bots,omitzero"`
	BotLevel int    `json:"botLevel,omitzero"`
	Arena    int    `json:"arena,omitzero"` // 0 随机，1 至 4 为房主选的首张地图。
}
type table struct {
	listing
	Host             int     `json:"host"`
	Seats            []*seat `json:"seats"`
	Solo             bool    `json:"solo"`
	Paused           bool    `json:"paused"`
	WaitingForPlayer bool    `json:"waitingForPlayer,omitzero"`
	StartChapter     int     `json:"startChapter,omitzero"`
	MaxChapter       int     `json:"maxChapter,omitzero"`
	password         string
	game             *game
	previous         *frameBase
	saving           <-chan struct{}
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

func (t *table) chooseChapter(chapter int) {
	if chapter == t.StartChapter {
		return
	}
	t.StartChapter = chapter
	for _, s := range t.Seats[1:] {
		s.Ready = false
	}
}

// 只在闯关队伍变化或结算返回时查询。没有战绩的新玩家只解锁了第一章。
func (l *Lobby) sharedChapters(t *table) {
	if t.Mode != "story" {
		t.StartChapter, t.MaxChapter = 0, 0
		return
	}
	ids := make([]int, len(t.Seats))
	for i, s := range t.Seats {
		ids[i] = s.ID
	}
	var cleared int
	if err := l.db.QueryRow(`SELECT min(coalesce(cleared,0))
		FROM unnest($1::integer[]) AS team(uid) LEFT JOIN bman_stats USING(uid)`, ids).Scan(&cleared); err != nil {
		log.Print("读取小队闯关进度失败 ", err)
	}
	t.MaxChapter = min(3, cleared/3)
	t.chooseChapter(min(t.StartChapter, t.MaxChapter))
}

type Lobby struct {
	db      *sql.DB
	tables  map[string]*table
	playing map[int]*table
	clients map[int]*realtime.Client
	absent  map[int]time.Time
	exiting map[*realtime.Client]<-chan error
}

func New(db *sql.DB) *Lobby {
	return &Lobby{
		db: db, tables: map[string]*table{}, playing: map[int]*table{},
		clients: map[int]*realtime.Client{}, absent: map[int]time.Time{},
		exiting: map[*realtime.Client]<-chan error{},
	}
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
	t.Bots = 0
	for _, s := range t.Seats {
		if s.Bot {
			t.Bots++
		}
	}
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

// 合作战斗中只剩观战者在线时，等能操作的队友归队。全灭时仍要走完结算。
func (t *table) syncPause() {
	if !t.active() {
		return
	}
	online, humans := 0, 0
	fighting := !t.Solo && t.game.Mode != "pvp" && (t.game.Phase == "play" || t.game.Phase == "count")
	alive, canPlay := false, false
	for _, s := range t.Seats {
		if !s.Bot {
			humans++
			if s.Online {
				online++
			}
			if fighting && t.game.player(s.ID).HP > 0 {
				alive = true
				canPlay = canPlay || s.Online
			}
		}
	}
	t.WaitingForPlayer = online > 0 && alive && !canPlay
	if online == 0 || t.WaitingForPlayer {
		t.Paused = true
	} else if online == humans && (!t.Solo || t.game.Phase == "draft") || fighting && !alive {
		t.Paused = false
	}
}

func (l *Lobby) rejoin(t *table, c *realtime.Client) {
	l.playing[c.ID] = t
	t.seat(c.ID).Online = true
	t.syncPause()
	l.announce(t)
	if t.game != nil {
		// 重连者拿到的当前状态可能介于两次广播之间，下一帧全员重新对齐。
		t.previous = nil
		c.Send(map[string]any{"type": "game", "state": t.game})
	}
}

// 选离在线队友最近的安全陆地，避开传送门、载具、敌人和爆风。
func (t *table) regroupCell() int {
	g := t.game
	var allies []int
	for _, s := range t.Seats {
		if p := g.player(s.ID); s.Online && p.HP > 0 {
			allies = append(allies, p.at(g.Now))
		}
	}
	if len(allies) == 0 {
		return -1
	}
	best, closest := -1, width+height
	for c := range g.Grid {
		d := distance(c, nearest(c, allies))
		if d == 0 || d >= closest || !g.canEnter(c) || g.burning(c) || slices.Contains(g.Gates, c) ||
			slices.ContainsFunc(g.Vehicles, func(v drop) bool { return v.Cell == c }) ||
			slices.ContainsFunc(g.Warnings, func(w warning) bool { return slices.Contains(w.Cells, c) }) ||
			slices.ContainsFunc(g.Enemies, func(e *enemy) bool {
				return distance(c, e.at(g.Now)) <= 1 || distance(c, e.To) <= 1
			}) {
			continue
		}
		best, closest = c, d
	}
	return best
}

func (l *Lobby) Disconnect(c *realtime.Client) {
	if result := l.exiting[c]; result != nil {
		l.confirmExit(c, <-result)
	}
	delete(l.clients, c.ID)
	if t := l.playing[c.ID]; t != nil {
		if t.game != nil && t.game.Tutorial != "" {
			l.leave(c.ID)
			return
		}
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
		t.game.Speed = 0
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
			t.waitSave()
			if err := saves.Delete(l.db, "bman", t.Code); err != nil {
				log.Print("删除爆弹喵队存档失败 ", err)
			}
		}
	} else {
		if g := t.game; t.active() {
			p := g.player(id)
			p.resetInput()
			p.Gone, p.HP, p.RegroupAt = true, 0, 0
			p.stand(p.at(g.Now))
			g.advanceDraft()
			t.syncPause()
		}
		t.Seats[0].Ready = true
		if t.game == nil {
			l.sharedChapters(t)
		}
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
func (l *Lobby) begin(t *table, start int) {
	if t.Mode == "pvp" {
		start = t.Arena
	}
	t.game = newGame(t.Mode, t.Seats, rand.Uint32(), start, t.Solo)
	l.announce(t)
	l.autosave(t)
	l.broadcast(t, t.gameFrame())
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
	if binary || l.exiting[c] != nil || json.Unmarshal(data, &r) != nil {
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
	case "matches":
		l.matches(c)
		return
	case "stats":
		// 队友可能在断线期间过关。等本房的过关存档写完，再把账号成绩发到新连接。
		refresh := func() error {
			stats, err := l.stats(id)
			if err == nil {
				c.Send(map[string]any{"type": "stats", "stats": stats})
			}
			return err
		}
		if t != nil && t.active() {
			t.queueWrite(refresh)
		} else if err := refresh(); err != nil {
			log.Print("读取爆弹喵队战绩失败 ", err)
		}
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
	case "create", "solo", "join", "tutorial", "driving", "dodge", "lights":
		if t != nil {
			fail("请先离开当前房间")
			return
		}
		training := r.Op == "tutorial" || r.Op == "driving" || r.Op == "dodge" || r.Op == "lights"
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
			if training {
				r.Mode = "story"
			}
			if !slices.Contains(modes, r.Mode) {
				fail("请选择游戏模式")
				return
			}
			solo := r.Op == "solo" || training
			if r.Op == "solo" {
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
		// 陪练始终排在真人后面，新加入的伙伴插到第一名陪练之前。
		n := len(t.Seats) - t.Bots
		s := &seat{member: member{ID: id, Name: c.Name, Cat: t.freeCat(r.Cat)}, Online: true, Ready: n == 0}
		t.Seats = slices.Insert(t.Seats, n, s)
		l.playing[id] = t
		if training {
			t.game = newGame(r.Op, t.Seats, 0, 1, true)
			l.announce(t)
			l.broadcast(t, t.gameFrame())
		} else if t.Solo {
			l.begin(t, r.Floor)
		} else {
			l.sharedChapters(t)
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
			l.offline(t, id)
			l.exiting[c] = l.queueSave(t)
		case "continue":
			if !t.Solo && t.Paused && !t.WaitingForPlayer {
				t.Paused = false
				l.announce(t)
			}
		case "input":
			if !t.Paused && r.Dir >= -1 && r.Dir < 4 && g.input(p, r.Dir, r.Action) {
				p.Ack, p.AckTick = r.Seq, g.Now
			}
		case "signal":
			// 合作时倒下的队友也能指路。标记只发给当前在场的人，不写入存档。
			if t.Solo || t.Paused || g.Mode == "pvp" || g.Phase != "play" {
				return
			}
			cell := r.Index
			if cell == -1 {
				cell = p.at(g.Now)
			}
			if cell >= 0 && cell < len(g.Grid) && g.Grid[cell] != "_" {
				l.broadcast(t, map[string]any{"type": "signal", "cat": p.Cat, "cell": cell, "until": g.Now + 2*ticks})
			}
		case "speed":
			// 放弃的真人也保留在开局名单里，不能把多人对战变成单人陪练赛。
			if g.Mode != "pvp" || g.Phase != "play" || t.Paused || !s.Online || p.HP > 0 ||
				len(g.Players) < 3 || slices.ContainsFunc(g.Players, func(q *player) bool { return q != p && !q.Bot }) {
				return
			}
			switch r.Index {
			case 4:
				g.Speed = 4
			case 1:
				g.Speed = 0
			}
		case "regroup":
			if t.Solo || g.Mode == "pvp" || g.Phase != "play" || t.Paused || !s.Online ||
				p.Gone || p.HP > 0 || p.RegroupAt <= 0 || g.Now < p.RegroupAt {
				return
			}
			cell := t.regroupCell()
			if cell < 0 {
				fail("附近没有安全的位置，请稍后再试")
				return
			}
			p.stand(cell)
			p.resetInput()
			p.HP, p.Inv, p.RegroupAt = 2, g.Now+ticks, -1
			p.DownCause, p.Killer = "", 0
			g.emit("revive", cell, "已归队")
			l.autosave(t)
		case "choose":
			if !t.Paused && g.choose(p, r.Index) {
				l.queueSave(t)
			}
		case "pause":
			if t.Solo && (g.Phase == "play" || g.Phase == "count") {
				t.Paused = !t.Paused
				p.Dir, p.Queued = -1, -1
				l.announce(t)
				if t.Paused && t.active() {
					l.queueSave(t)
				}
			}
		case "back":
			if g.Phase == "over" && host && !t.Solo {
				t.game = nil
				t.previous = nil
				if g.Mode == "story" {
					t.StartChapter = g.Chapter
					if g.Cleared == 12 {
						t.StartChapter = 0
					}
					l.sharedChapters(t)
				}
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
	case "startChapter":
		if !host || t.Mode != "story" || r.Index < 0 || r.Index > t.MaxChapter {
			return
		}
		t.chooseChapter(r.Index)
	case "arena":
		if !host || t.Mode != "pvp" || r.Index < 0 || r.Index > len(arenas) {
			return
		}
		t.Arena = r.Index
	case "botLevel":
		if !host || t.Mode != "pvp" || r.Index < -1 || r.Index > 1 ||
			!slices.ContainsFunc(t.Seats, func(s *seat) bool { return s.Bot }) {
			return
		}
		t.BotLevel = r.Index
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
		l.begin(t, 1+3*t.StartChapter)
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
		t.BotLevel, t.Arena = 0, 0
		t.Seats = slices.DeleteFunc(t.Seats, func(s *seat) bool { return s.Bot })
		l.sharedChapters(t)
		for i, v := range t.Seats {
			v.Ready = i == 0
		}
	default:
		return
	}
	l.announce(t)
	if r.Op == "bot" || r.Op == "botLevel" || r.Op == "mode" || r.Op == "arena" {
		l.listings(nil)
	}
}

// 快进时每个实际时钟推进四帧。整秒存档和完整画面仍按实际时钟发送。
func (g *game) realTick() int {
	return g.Now / max(1, g.Speed)
}

func (l *Lobby) Tick(now time.Time) {
	l.checkExits()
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
		for range max(1, g.Speed) {
			if g.Mode == "pvp" {
				g.practice(t.BotLevel)
			}
			g.step()
			if g.Phase != "play" {
				g.Speed = 0
				break
			}
		}
		if !g.Solo && g.Mode != "pvp" && g.Phase == "play" {
			t.syncPause()
			if t.Paused {
				l.announce(t)
			}
		}
		if g.Tutorial == "" && before != g.Phase && (g.Phase == "draft" || g.Phase == "over") {
			if err := l.saveResults(t); err != nil {
				log.Print("保存爆弹喵队战绩失败 ", err)
			}
			if g.Phase == "over" {
				// 结算已经等完本房的存档，先确认离开，再释放已下线的席位。
				l.checkExits()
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
		} else if t.active() {
			// 倒计时自然结束时没有新的选择或结算，和战斗中的例行存档一样在后台写入。
			started := before == "count" && g.Phase == "play"
			if t.Paused || before != g.Phase && !started {
				l.autosave(t)
			} else if started || g.realTick()%ticks == 0 {
				l.periodicSave(t)
			}
		}
		if before != g.Phase || t.Paused || t.frameDue() {
			l.broadcast(t, t.gameFrame())
		}
	}
}
