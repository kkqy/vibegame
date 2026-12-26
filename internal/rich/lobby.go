package rich

import (
	"cmp"
	"encoding/binary"
	"encoding/json"
	"log"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/kkqy/vibegame/internal/account"
	"github.com/kkqy/vibegame/internal/realtime"
)

type member struct {
	seat
	Online      bool `json:"online"`
	Ready       bool `json:"ready"`
	Mic         bool `json:"mic"`
	TextLocked  bool `json:"textLocked"`
	VoiceLocked bool `json:"voiceLocked"`
}

type summary struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Locked  bool   `json:"locked"`
	Host    int    `json:"host"`
	Map     int    `json:"map"`
	Rounds  int    `json:"rounds"`
	Bots    int    `json:"bots"`
	Players int    `json:"players"`
	Playing bool   `json:"playing"`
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
	password string
	due      time.Time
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
	users           *account.Store
	turn, reconnect time.Duration
	rooms           map[string]*room
	membership      map[int]*room
	clients         map[int]*realtime.Client
	pending         map[int]time.Time
}

func New(users *account.Store, turn, reconnect time.Duration) *Lobby {
	return &Lobby{users: users, turn: turn, reconnect: reconnect, rooms: map[string]*room{}, membership: map[int]*room{}, clients: map[int]*realtime.Client{}, pending: map[int]time.Time{}}
}

func (l *Lobby) listings(target *realtime.Client) {
	rooms := []summary{}
	for _, r := range l.rooms {
		r.Players, r.Playing = len(r.Members), r.Game != nil
		rooms = append(rooms, r.summary)
	}
	slices.SortFunc(rooms, func(a, b summary) int { return strings.Compare(a.ID, b.ID) })
	data := realtime.JSON(map[string]any{"type": "lobby", "rooms": rooms})
	if target != nil {
		target.Text(data)
		return
	}
	for _, c := range l.clients {
		c.Text(data)
	}
}

// 保留对手的手牌张数，每位玩家只收到自己的牌面。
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
		v.Game = &g
	}
	return v
}

func (l *Lobby) publish(r *room) {
	for _, m := range r.Members {
		if c := l.clients[m.ID]; c != nil {
			c.Send(map[string]any{"type": "room", "room": r.view(m.ID)})
		}
	}
}

func (l *Lobby) schedule(r *room) {
	r.Deadline = 0
	r.due = time.Time{}
	g := r.Game
	if g == nil || g.Phase == "over" {
		return
	}
	p := g.current()
	m := r.member(p.ID)
	now := time.Now()
	delay := l.turn
	switch {
	case g.Phase == "move":
		delay = g.moveDuration()
	case g.Phase == "next":
		delay = 1300 * time.Millisecond
	case p.Bot || m == nil || !m.Online:
		delay = 950 * time.Millisecond
	default:
		r.Deadline = now.Add(delay).UnixMilli()
	}
	r.due = now.Add(delay)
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
		if r.Game != nil && r.Game.current().ID == c.ID {
			l.schedule(r)
		}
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
	if r.Game != nil && r.Game.current().ID == c.ID {
		l.schedule(r)
	}
	l.publish(r)
	l.pending[c.ID] = time.Now().Add(l.reconnect)
}
func (l *Lobby) leave(id int) {
	r := l.membership[id]
	if r == nil {
		return
	}
	delete(l.pending, id)
	delete(l.membership, id)
	if c := l.clients[id]; c != nil {
		c.Send(map[string]any{"type": "room", "room": nil})
	}
	r.Members = slices.DeleteFunc(r.Members, func(m *member) bool { return m.ID == id })
	if len(r.Members) == 0 {
		delete(l.rooms, r.ID)
	} else {
		if r.Host == id {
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
		if g := r.Game; g != nil {
			for i := range g.Players {
				if g.Players[i].ID == id {
					g.Players[i].Bot = true
					if i == g.Turn {
						l.schedule(r)
					}
					break
				}
			}
		}
		l.publish(r)
	}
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
			if peer := l.clients[m.ID]; peer != nil && peer != c {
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
			if peer := l.clients[m.ID]; peer != nil {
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
		l.schedule(r)
		l.listings(nil)
	case "play":
		g := r.Game
		if g == nil || a.Seq != g.Seq || g.current().ID != id || a.Action == nil || g.Phase == "move" || g.Phase == "next" || !g.act(*a.Action) {
			return "现在无法执行该操作"
		}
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
	var results []account.Result
	for place, i := range g.ranking() {
		p := g.Players[i]
		if r.member(p.ID) == nil {
			continue
		}
		results = append(results, account.Result{UID: p.ID, Hero: p.Hero, Map: g.Map, Rounds: g.Round, Place: place + 1, Total: len(g.Players), Wealth: g.assets(i), Ended: now.UnixMilli()})
	}
	if err := l.users.SaveRich(results); err != nil {
		log.Print("保存萌岛大亨战绩失败 ", err)
		return
	}
	for _, v := range results {
		if c := l.clients[v.UID]; c != nil {
			c.Rich.Games++
			if v.Place == 1 {
				c.Rich.Wins++
			}
			c.Send(map[string]any{"type": "account", "user": map[string]any{"id": c.ID, "name": c.Name, "games": c.Rich.Games, "wins": c.Rich.Wins}})
		}
	}
}
func (l *Lobby) Tick(now time.Time) {
	for id, deadline := range l.pending {
		if now.After(deadline) {
			l.leave(id)
		}
	}
	for _, r := range l.rooms {
		if r.due.IsZero() || now.Before(r.due) {
			continue
		}
		r.Game.act(r.Game.auto())
		if r.Game.Phase == "over" {
			l.score(r, now)
		}
		l.schedule(r)
		l.publish(r)
	}
}
