package rich

import (
	"cmp"
	"database/sql"
	"encoding/binary"
	"encoding/json"
	"log"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/saves"
)

type member struct {
	seat
	Online      bool `json:"online"`
	Ready       bool `json:"ready"`
	Mic         bool `json:"mic"`
	TextLocked  bool `json:"textLocked"`
	VoiceLocked bool `json:"voiceLocked"`
}

// 暂停时只摘出辨认进度所需的公开信息，不能把带手牌的 player 放进列表。
type pausedTurn struct {
	ID        int    `json:"id"`
	Name      string `json:"name"`
	Pos       int    `json:"pos"`
	Phase     string `json:"phase"`
	Level     int    `json:"level"`
	Remaining int    `json:"remaining"`
}
type summary struct {
	ID       string      `json:"id"`
	Name     string      `json:"name"`
	Locked   bool        `json:"locked"`
	Host     int         `json:"host"`
	Map      int         `json:"map"`
	Rounds   int         `json:"rounds"`
	Bots     int         `json:"bots"`
	Players  int         `json:"players"`
	Playing  bool        `json:"playing"`
	Round    int         `json:"round,omitzero"`
	Names    []string    `json:"names,omitempty"`
	Progress *pausedTurn `json:"progress,omitzero"`
}
type message struct {
	ID   int    `json:"id"`
	From int    `json:"from"`
	Name string `json:"name"`
	Hero int    `json:"hero"`
	Text string `json:"text"`
}
type room struct {
	summary
	Members  []*member `json:"members"`
	Messages []message `json:"messages"`
	Game     *game     `json:"game,omitzero"`
	Deadline int64     `json:"deadline"`
	Paused   bool      `json:"paused"`
	password string
	due      time.Time
	decision time.Time
	serial   int
}

func (r *room) member(id int) *member {
	for _, p := range r.Members {
		if p.ID == id {
			return p
		}
	}
	return nil
}

type Lobby struct {
	db              *sql.DB
	turn, reconnect time.Duration
	rooms           map[string]*room
	membership      map[int]*room
	clients         map[int]*realtime.Client
	pending         map[int]time.Time
}

func New(db *sql.DB, turn, reconnect time.Duration) *Lobby {
	return &Lobby{db: db, turn: turn, reconnect: reconnect, rooms: map[string]*room{}, membership: map[int]*room{}, clients: map[int]*realtime.Client{}, pending: map[int]time.Time{}}
}

// 等待室公开可见，已开局的房间只列给仍有席位的账号。
func (l *Lobby) roomLists() ([]summary, map[int][]summary) {
	waiting := []summary{}
	matches := map[int][]summary{}
	for _, r := range l.rooms {
		info := r.summary
		info.Players = len(r.Members)
		if r.Game == nil {
			waiting = append(waiting, info)
		} else if r.active() {
			info.Playing, info.Round = true, r.Game.Round
			if r.Paused {
				g := r.Game
				p := g.current()
				info.Progress = &pausedTurn{
					ID: p.ID, Name: p.Name, Pos: p.Pos, Phase: g.Phase,
					Level: g.Lots[p.Pos].Level, Remaining: g.Remaining,
				}
			}
			for _, m := range r.Members {
				info.Names = append(info.Names, m.Name)
			}
			for _, m := range r.Members {
				matches[m.ID] = append(matches[m.ID], info)
			}
		}
	}
	return waiting, matches
}

func (l *Lobby) listings(target *realtime.Client) {
	waiting, matches := l.roomLists()
	byID := func(a, b summary) int { return strings.Compare(a.ID, b.ID) }
	slices.SortFunc(waiting, byID)
	for _, c := range l.clients {
		if target == nil || c == target {
			mine := append([]summary{}, matches[c.ID]...)
			slices.SortFunc(mine, byID)
			c.Send(map[string]any{"type": "lobby", "rooms": append(mine, waiting...)})
		}
	}
}

// 牌面、商店选项和领牌详情只发给本人，出牌记录对所有人公开。
func (r *room) view(id int) room {
	v := *r
	v.Players, v.Playing = len(r.Members), r.Game != nil
	if r.Game != nil {
		g := *r.Game
		g.Players = slices.Clone(g.Players)
		for i, p := range g.Players {
			if p.ID == id {
				continue
			}
			back := make([]string, len(p.Hand))
			for j := range back {
				back[j] = "back"
			}
			g.Players[i].Hand = back
		}
		if g.Phase != "shop" || g.current().ID != id {
			g.Sale = []string{}
		}
		g.Events = slices.Clone(g.Events)
		for i, e := range g.Events {
			if e.PublicText != "" && g.Players[e.Actor].ID != id {
				g.Events[i].Text = e.PublicText
			}
			g.Events[i].PublicText = ""
		}
		v.Game = &g
	}
	return v
}

func (l *Lobby) publish(r *room) {
	for _, m := range r.Members {
		if c := l.clients[m.ID]; m.Online && c != nil {
			c.Send(map[string]any{"type": "room", "room": r.view(m.ID)})
		}
	}
}

func (l *Lobby) schedule(r *room) {
	r.Deadline = 0
	r.due = time.Time{}
	r.decision = time.Time{}
	if !r.active() || r.Paused {
		return
	}
	switch r.Game.Phase {
	case "move":
		r.due = time.Now().Add(r.Game.moveDuration())
	case "next":
		r.due = time.Now().Add(1300 * time.Millisecond)
	default:
		l.syncDecision(r, r.Game.current().ID)
	}
}

const autoDelay = 950 * time.Millisecond

// 断线只提前电脑接手的时间。归队时沿用本次选择的截止时间，移动和结算动画不重新计时。
func (l *Lobby) syncDecision(r *room, id int) {
	g := r.Game
	if !r.active() || r.Paused || g.Phase == "move" || g.Phase == "next" || g.current().ID != id {
		return
	}
	p := g.current()
	m := r.member(p.ID)
	now := time.Now()
	if p.Bot || m == nil || !m.Online {
		r.Deadline = 0
		r.due = now.Add(autoDelay)
		if !r.decision.IsZero() && r.decision.Before(r.due) {
			r.due = r.decision
		}
		return
	}
	if r.decision.IsZero() {
		wait := l.turn
		// 进店后不能卖股或卖房。没有能买的卡时，只需留出看清提示的时间。
		if g.Phase == "shop" && !slices.ContainsFunc(g.Sale, func(key string) bool {
			return catalog.Cards[key].Price <= p.Cash
		}) {
			wait = min(wait, 3*time.Second)
		}
		r.decision = now.Add(wait)
	}
	r.due = r.decision
	r.Deadline = r.due.UnixMilli()
}

func (l *Lobby) Connect(c *realtime.Client) {
	l.clients[c.ID] = c
	delete(l.pending, c.ID)
	r := l.membership[c.ID]
	if r == nil {
		c.Send(map[string]any{"type": "room", "room": nil})
	} else {
		m := r.member(c.ID)
		m.Online, m.Mic = true, false
		l.syncDecision(r, c.ID)
		l.publish(r)
	}
	l.listings(c)
}
func (l *Lobby) Disconnect(c *realtime.Client) {
	delete(l.clients, c.ID)
	r := l.membership[c.ID]
	if r == nil {
		return
	}
	m := r.member(c.ID)
	m.Online, m.Mic, m.Ready = false, false, false
	if r.active() {
		if !r.Paused && !slices.ContainsFunc(r.Members, func(p *member) bool { return p.Online }) {
			r.Paused = true
			l.listings(nil)
		}
		if r.Paused {
			l.schedule(r)
		} else {
			l.syncDecision(r, c.ID)
		}
	}
	l.publish(r)
	l.pending[c.ID] = time.Now().Add(l.reconnect)
}

// 离开当前连接时可以保留席位，之后同一个账号能选择重返哪一局。
func (l *Lobby) detach(id int) {
	delete(l.pending, id)
	delete(l.membership, id)
	if c := l.clients[id]; c != nil {
		c.Send(map[string]any{"type": "room", "room": nil})
	}
}

func (r *room) transferHost() {
	next := r.Members[0]
	for _, m := range r.Members {
		if m.Online {
			next = m
			break
		}
	}
	r.Host = next.ID
	next.VoiceLocked, next.TextLocked = false, false
}

func (l *Lobby) leave(id int) {
	r := l.membership[id]
	if r == nil {
		return
	}
	// 所有行动已经结束，离席只跳过结算前的等待，收盘和战绩仍按原名单处理。
	if r.Game != nil && r.Game.awaitingScore() {
		r.Game.act(action{Type: "next"})
		r.Paused = false
		l.score(r, time.Now())
		l.schedule(r)
	}
	r.Members = slices.DeleteFunc(r.Members, func(m *member) bool { return m.ID == id })
	if len(r.Members) == 0 {
		if r.active() {
			if err := saves.Delete(l.db, "rich", r.ID); err != nil {
				log.Print("删除萌岛大亨存档失败 ", err)
			}
		}
		delete(l.rooms, r.ID)
	} else {
		if r.Host == id {
			r.transferHost()
		}
		if r.active() {
			for i, p := range r.Game.Players {
				if p.ID == id {
					r.Game.Players[i].Bot = true
				}
			}
			if !slices.ContainsFunc(r.Members, func(p *member) bool { return p.Online }) {
				r.Paused = true
			}
			if r.Paused || r.Game.current().ID == id {
				l.schedule(r)
			}
			l.autosave(r)
		}
		l.publish(r)
	}
	l.detach(id)
	l.listings(nil)
}

type settings struct{ Hero, Map, Rounds, Bots int }
type request struct {
	Op, Name, Channel, Text           string
	Password                          *string
	ID                                json.Number
	Tag, Hero, Bots, Map, Rounds, Seq int
	Locked, On                        bool
	Settings                          *settings
	Action                            *action
}

func (r *room) play(id int, a request) bool {
	g := r.Game
	return !r.Paused && g != nil && a.Seq == g.Seq && g.current().ID == id && a.Action != nil &&
		g.Phase != "move" && g.Phase != "next" && g.act(*a.Action)
}

func (l *Lobby) Receive(c *realtime.Client, data []byte, isAudio bool) {
	if isAudio {
		r := l.membership[c.ID]
		if len(data) != 1280 || r == nil || !r.member(c.ID).Mic {
			return
		}
		// 语音帧前四字节是发送者编号，其后是 40 毫秒的单声道采样。
		frame := binary.BigEndian.AppendUint32(nil, uint32(c.ID))
		frame = append(frame, data...)
		for _, m := range r.Members {
			if peer := l.clients[m.ID]; m.Online && peer != nil && peer != c {
				peer.Audio(frame)
			}
		}
		return
	}
	a := request{Seq: -1}
	if err := json.Unmarshal(data, &a); err != nil {
		c.Send(map[string]any{"type": "reply", "tag": a.Tag, "error": "无效操作"})
		return
	}
	err := l.handle(c, a)
	c.Send(map[string]any{"type": "reply", "tag": a.Tag, "error": err})
}

func validMap(i, rounds int) bool {
	return i >= 0 && i < len(catalog.Boards) && slices.Contains(catalog.Rounds, rounds)
}
func validHero(i int) bool { return i >= 0 && i < len(catalog.Heroes) }
func (l *Lobby) handle(c *realtime.Client, a request) string {
	id := c.ID
	r := l.membership[id]
	if a.Op == "leave" {
		l.leave(id)
		return ""
	}
	if a.Password != nil && utf8.RuneCountInString(*a.Password) > 32 {
		return "房间密码最多 32 位"
	}
	if a.Op == "return" {
		if r != nil {
			return "请先离开当前房间"
		}
		r = l.rooms[a.ID.String()]
		if r == nil || !r.active() || r.member(id) == nil {
			return "这局已结束或没有你的席位"
		}
		l.membership[id] = r
		r.member(id).Online = true
		l.syncDecision(r, id)
		l.publish(r)
		return ""
	}
	if a.Op == "create" || a.Op == "join" {
		if r != nil {
			return "请先离开当前房间"
		}
		if a.Password == nil {
			return "请填写房间信息"
		}
		hero := a.Hero
		if a.Op == "create" {
			s := a.Settings
			if s == nil || !validHero(s.Hero) || !validMap(s.Map, s.Rounds) || s.Bots < 0 || s.Bots > 2 {
				return "房间设置无效"
			}
			title := strings.TrimSpace(a.Name)
			if utf8.RuneCountInString(title) > 20 {
				return "房间名最多 20 个字"
			}
			hero = s.Hero
			code := realtime.RoomCode()
			for l.rooms[code] != nil {
				code = realtime.RoomCode()
			}
			r = &room{summary: summary{ID: code, Name: cmp.Or(title, c.Name+" 的小岛"), Host: id, Locked: *a.Password != "", Map: s.Map, Rounds: s.Rounds, Bots: s.Bots},
				password: *a.Password, Messages: []message{}}
			l.rooms[code] = r
		} else {
			r = l.rooms[a.ID.String()]
			if r == nil {
				return "未找到房间"
			}
			if r.Game != nil {
				return "对局已经开始"
			}
			if r.password != *a.Password {
				return "房间密码错误"
			}
			if len(r.Members)+r.Bots >= 4 {
				return "房间已满"
			}
			free := func(h int) bool { return !slices.ContainsFunc(r.Members, func(m *member) bool { return m.Hero == h }) }
			if !validHero(hero) || !free(hero) {
				for i := range catalog.Heroes {
					if free(i) {
						hero = i
						break
					}
				}
			}
		}
		r.Members = append(r.Members, &member{seat: seat{id, c.Name, hero}, Online: true})
		l.membership[id] = r
		l.publish(r)
		l.listings(nil)
		return ""
	}
	if r == nil {
		return "请先进入房间"
	}
	m := r.member(id)
	switch a.Op {
	case "save":
		if !r.active() {
			return "只能保存进行中的对局"
		}
		if err := l.save(r); err != nil {
			log.Print("萌岛大亨保存失败 ", err)
			return "暂时无法保存，请稍后重试"
		}
		r.Paused = true
		m.Online, m.Ready, m.Mic = false, false, false
		l.detach(id)
		l.schedule(r)
		l.listings(nil)
	case "resume":
		if !r.active() || !r.Paused {
			return "对局未暂停"
		}
		r.Paused = false
		l.schedule(r)
		l.listings(nil)
	case "say":
		if m.TextLocked {
			return "房主已将你禁言"
		}
		text := strings.TrimSpace(a.Text)
		if text == "" || utf8.RuneCountInString(a.Text) > 200 {
			return "请输入 1～200 个字"
		}
		r.serial++
		msg := message{r.serial, id, c.Name, m.Hero, text}
		r.Messages = append(r.Messages, msg)
		if len(r.Messages) > 80 {
			r.Messages = r.Messages[1:]
		}
		data := realtime.JSON(map[string]any{"type": "message", "message": msg})
		for _, m := range r.Members {
			if peer := l.clients[m.ID]; m.Online && peer != nil {
				peer.Text(data)
			}
		}
		return ""
	case "mic":
		if m.VoiceLocked && a.On {
			return "房主已关闭你的麦克风"
		}
		m.Mic = a.On
	case "moderate":
		uid, _ := strconv.Atoi(a.ID.String())
		if id != r.Host || uid == id {
			return "仅房主可以管理其他成员"
		}
		peer := r.member(uid)
		if peer == nil {
			return "该玩家已离开房间"
		}
		switch a.Channel {
		case "text":
			peer.TextLocked = a.Locked
		case "voice":
			peer.VoiceLocked = a.Locked
			if a.Locked {
				peer.Mic = false
			}
		default:
			return "请选择文字或语音"
		}
		if r.active() {
			l.autosave(r)
		}
	case "configure":
		if r.Game != nil || id != r.Host {
			return "只有房主可以在等待室调整房间"
		}
		if !validMap(a.Map, a.Rounds) {
			return "地图或回合数无效"
		}
		title := strings.TrimSpace(a.Name)
		if title == "" || utf8.RuneCountInString(title) > 20 {
			return "房间名需要 1～20 个字"
		}
		if a.Password != nil {
			r.password = *a.Password
			r.Locked = r.password != ""
		}
		if r.Map != a.Map || r.Rounds != a.Rounds {
			for _, v := range r.Members {
				v.Ready = false
			}
		}
		r.Map, r.Rounds, r.Name = a.Map, a.Rounds, title
		l.listings(nil)
	case "hero":
		if r.Game != nil || !validHero(a.Hero) || slices.ContainsFunc(r.Members, func(v *member) bool { return v.ID != id && v.Hero == a.Hero }) {
			return "该角色已被选择"
		}
		m.Hero, m.Ready = a.Hero, false
	case "bots":
		if r.Game != nil || r.Host != id || a.Bots < 0 || a.Bots > 2 || a.Bots+len(r.Members) > 4 {
			return "无法调整电脑人数"
		}
		if r.Bots != a.Bots {
			for _, v := range r.Members {
				v.Ready = false
			}
		}
		r.Bots = a.Bots
		l.listings(nil)
	case "ready":
		if r.Game != nil || r.Host == id {
			return "现在不能准备"
		}
		m.Ready = !m.Ready
	case "start":
		if r.Game != nil || r.Host != id {
			return "仅房主可以开始游戏"
		}
		if len(r.Members)+r.Bots < 2 {
			return "至少两位玩家才能开始"
		}
		var seats []seat
		for _, p := range r.Members {
			if !p.Online || p.ID != id && !p.Ready {
				return "请等待其他玩家准备"
			}
			seats = append(seats, p.seat)
		}
		r.Game = newGame(r.Map, r.Rounds, seats, r.Bots, nil)
		if err := l.save(r); err != nil {
			log.Print("萌岛大亨开局失败 ", err)
			r.Game = nil
			return "暂时无法保存，请稍后重试"
		}
		l.schedule(r)
		l.listings(nil)
	case "play":
		if !r.play(id, a) {
			return "现在无法执行该操作"
		}
		l.autosave(r)
		l.schedule(r)
	case "finish":
		// 掉线或暂时离开的玩家仍占席位。只允许唯一的真人在破产后跳过电脑的等待时间。
		if !r.active() || r.Paused || !m.Online || len(r.Members) != 1 ||
			slices.ContainsFunc(r.Game.Players, func(p player) bool { return !p.Bot && !p.Out }) {
			return "只有唯一的真人玩家破产后才能直接结算"
		}
		for r.active() {
			r.Game.act(r.Game.auto())
		}
		l.score(r, time.Now())
		l.schedule(r)
	case "reset":
		if r.Host != id || r.Game == nil || r.Game.Phase != "over" {
			return "仅房主可重新开局"
		}
		r.Game = nil
		for _, p := range r.Members {
			p.Ready = false
		}
		l.listings(nil)
	default:
		return "无效操作"
	}
	l.publish(r)
	return ""
}

func (l *Lobby) score(r *room, now time.Time) {
	g := r.Game
	var results []Result
	for place, i := range g.ranking() {
		p := g.Players[i]
		if r.member(p.ID) == nil {
			continue
		}
		results = append(results, Result{UID: p.ID, Hero: p.Hero, Map: g.Map, Rounds: g.Round, Place: place + 1, Total: len(g.Players), Wealth: g.assets(i), Ended: now.UnixMilli()})
	}
	if err := l.saveResults(r.ID, results); err != nil {
		log.Print("保存萌岛大亨战绩失败 ", err)
		return
	}
	// 结算包括代管中的原玩家；新等待室只保留仍在这间房的人。
	r.Members = slices.DeleteFunc(r.Members, func(m *member) bool {
		if !m.Online && l.membership[m.ID] == r {
			l.detach(m.ID)
		}
		return !m.Online
	})
	if r.member(r.Host) == nil {
		r.transferHost()
	}
	l.listings(nil)
}
func (l *Lobby) Tick(now time.Time) {
	for id, deadline := range l.pending {
		if now.After(deadline) {
			if l.membership[id].active() {
				l.detach(id)
			} else {
				l.leave(id)
			}
		}
	}
	for _, r := range l.rooms {
		if r.due.IsZero() || now.Before(r.due) {
			continue
		}
		round := r.Game.Round
		a := r.Game.auto()
		r.Game.act(a)
		if r.Game.Phase == "over" {
			l.score(r, now)
		} else {
			l.autosave(r)
			if r.Game.Round != round {
				l.listings(nil)
			}
		}
		// 在线玩家超时用卡后，电脑接着掷骰。期间手动操作仍可接管。
		if r.Deadline != 0 && a.Type == "card" && r.Game.Phase == "roll" {
			r.decision = time.Now().Add(autoDelay)
			l.syncDecision(r, r.Game.current().ID)
		} else {
			l.schedule(r)
		}
		l.publish(r)
	}
}
