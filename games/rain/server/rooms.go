package rain

import (
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"log"
	"slices"
	"strings"
	"time"

	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/saves"
)

type Config struct {
	DB                *sql.DB
	TTL, SaveInterval time.Duration
	MaxRooms          int
}

type member struct {
	seat
	UserID int  `json:"userId"`
	Ready  bool `json:"ready"`
	Online bool `json:"online"`
}
type room struct {
	voyage
	Code      string    `json:"code"`
	Host      int       `json:"host"`
	Round     int       `json:"round"`
	Crew      []*member `json:"crew"`
	Run       *run      `json:"run"`
	IdleSince time.Time `json:"idleSince,omitzero"`
	dirty     bool
}
type link struct {
	c            *realtime.Client
	room         *room
	member       *member
	input, edges int
}
type Lobby struct {
	config         Config
	rooms          map[string]*room
	active         map[string]*room // 仅有玩家在线的房间参与逐帧推进并占用名额。
	links          map[int]*link
	nextSave, last time.Time
	remaining      time.Duration
}

func New(config Config) (*Lobby, error) {
	rows, err := saves.Load(config.DB, "rain")
	if err != nil {
		return nil, err
	}
	l := &Lobby{config: config, rooms: map[string]*room{}, active: map[string]*room{}, links: map[int]*link{}, last: time.Now()}
	for code, raw := range rows {
		var r room
		if err := json.Unmarshal(raw, &r); err != nil {
			return nil, err
		}
		if r.IdleSince.IsZero() {
			r.IdleSince = l.last
		}
		if r.expired(l.last, config.TTL) {
			if err := saves.Delete(config.DB, "rain", code); err != nil {
				return nil, err
			}
			continue
		}
		l.rooms[code] = &r
		for _, m := range r.Crew {
			m.Online = false
		}
		if s := r.Run; s != nil {
			for _, p := range s.Players {
				p.Online = false
				p.Input = 0
			}
			s.stage = makeStage(s.Seed, s.Mode, s.Depth, s.Detour, s.Black)
		}
	}
	return l, nil
}

func (r *room) expired(now time.Time, ttl time.Duration) bool {
	return (r.Run == nil || r.Run.finished()) && !r.IdleSince.IsZero() && now.Sub(r.IdleSince) >= ttl
}

func (r *room) seats() map[int]int {
	seats := make(map[int]int, len(r.Crew))
	for _, m := range r.Crew {
		seats[m.UserID] = m.ID
	}
	return seats
}

func (l *Lobby) save(r *room) error {
	err := saves.Save(l.config.DB, "rain", r.Code, r, r.seats())
	r.dirty = err != nil
	if err != nil {
		log.Print("保存余潮信使房间失败 ", err)
	}
	return err
}

// 结算画面仍可让队伍回到准备室，最终帧和每位信使的战绩一起提交。
func (l *Lobby) finish(r *room, now time.Time) error {
	tx, err := l.config.DB.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := saves.Save(tx, "rain", r.Code, r, r.seats()); err != nil {
		return err
	}
	s := r.Run
	for _, m := range r.Crew {
		p := s.player(m.ID)
		result := map[string]any{
			"mode": s.Mode, "difficulty": s.Difficulty, "seed": s.Seed, "phase": s.Phase,
			"depth": s.Depth, "seconds": s.T / 60, "hero": p.Hero, "kills": p.Kills, "rescues": p.Rescues,
		}
		if err := saves.Record(tx, "rain", m.UserID, now.Unix(), result); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (l *Lobby) remove(r *room) error {
	if err := saves.Delete(l.config.DB, "rain", r.Code); err != nil {
		log.Print("删除余潮信使房间失败 ", err)
		return err
	}
	delete(l.rooms, r.Code)
	return nil
}

func (l *Lobby) broadcast(r *room, data []byte) {
	for _, m := range r.Crew {
		if v := l.links[m.UserID]; v != nil && v.room == r {
			v.c.Text(data)
		}
	}
}
func (l *Lobby) publish(r *room) error {
	err := l.save(r)
	info := struct {
		voyage
		Code     string    `json:"code"`
		Host     int       `json:"host"`
		Round    int       `json:"round"`
		Crew     []*member `json:"crew"`
		Underway bool      `json:"underway"`
	}{r.voyage, r.Code, r.Host, r.Round, r.Crew, r.Run != nil}
	l.broadcast(r, realtime.JSON(map[string]any{"type": "lobby", "lobby": info}))
	return err
}

func (l *Lobby) sync(r *room) {
	if r.Run != nil {
		l.broadcast(r, realtime.JSON(map[string]any{"type": "state", "frame": r.Run}))
	}
}
func (l *Lobby) Connect(*realtime.Client) {}

func (l *Lobby) Disconnect(c *realtime.Client) { l.disconnect(c, false) }
func (l *Lobby) disconnect(c *realtime.Client, leave bool) error {
	v := l.links[c.ID]
	if v == nil {
		return nil
	}
	delete(l.links, c.ID)
	r, m := v.room, v.member
	m.Online = false
	if s := r.Run; s != nil {
		p := s.player(m.ID)
		p.Input, p.Online = 0, false
		label := " 已离线"
		if leave {
			label = " 离开了队伍"
		}
		s.notify(m.Name+label, "#ffc6a0", 185)
	}
	if leave {
		r.Crew = slices.DeleteFunc(r.Crew, func(q *member) bool { return q == m })
		if s := r.Run; s != nil {
			s.Players = slices.DeleteFunc(s.Players, func(p *player) bool { return p.ID == m.ID })
			s.Bullets = slices.DeleteFunc(s.Bullets, func(b *bullet) bool { return b.Owner == m.ID })
			s.Dangers = slices.DeleteFunc(s.Dangers, func(a *danger) bool { return a.Owner == m.ID })
			if s.Offer != nil && s.Offer.Player == m.ID {
				s.Offer.TTL = 0
				s.choose(0)
			}
		}
	}
	next := slices.IndexFunc(r.Crew, func(p *member) bool { return p.Online })
	if next < 0 {
		delete(l.active, r.Code)
		r.IdleSince = time.Now()
		if len(r.Crew) == 0 {
			return l.remove(r)
		}
	} else if r.Host == m.ID {
		r.Host = r.Crew[next].ID
		r.Crew[next].Ready = true
	}
	return l.publish(r)
}

func roomCode() string {
	const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	var data [5]byte
	rand.Read(data[:])
	for i, n := range data {
		data[i] = letters[int(n)%len(letters)]
	}
	return string(data[:])
}

type packet struct {
	Type, Code        string
	Config            voyage
	Hero, Mask, Stamp int
	Ready, Alt        bool
}

func (l *Lobby) join(c *realtime.Client, a packet) {
	fail := func(message string) { c.Send(map[string]any{"type": "error", "message": message, "fatal": true}) }
	var r *room
	if len(l.active) >= l.config.MaxRooms && (a.Type == "create" || l.active[strings.ToUpper(a.Code)] == nil) {
		fail("房间已满，请稍后再试")
		return
	}
	if a.Type == "create" {
		config := a.Config
		if config.Mode != "endless" {
			config.Mode = "story"
		}
		if config.Difficulty < 0 || config.Difficulty >= len(catalog.Difficulties) {
			config.Difficulty = 1
		}
		seed := []rune(strings.TrimSpace(config.Seed))
		config.Seed = string(seed[:min(len(seed), 24)])
		if config.Seed == "" {
			config.Seed = roomCode()
		}
		code := roomCode()
		for l.rooms[code] != nil {
			code = roomCode()
		}
		r = &room{voyage: config, Code: code}
		l.rooms[code] = r
	} else {
		r = l.rooms[strings.ToUpper(a.Code)]
		if r == nil {
			fail("房间不存在或已结束")
			return
		}
	}
	var m *member
	// 席位归属以登录账号为准，同一账号重新输入房间码也能返回原位。
	for _, q := range r.Crew {
		if q.UserID == c.ID {
			m = q
			break
		}
	}
	if m != nil {
		if s := r.Run; s != nil {
			p := s.player(m.ID)
			p.Online, p.Input, p.Inv = true, 0, max(p.Inv, 90)
			s.notify(m.Name+" 已回到队伍", "#8cffde", 185)
		}
	} else {
		if a.Type == "resume" {
			fail("席位已释放，请重新加入")
			return
		}
		if len(r.Crew) >= 4 {
			fail("房间已满，最多 4 人")
			return
		}
		if r.Run != nil && r.Run.finished() {
			fail("本局已结束，请等待房主返回准备室")
			return
		}
		id := 0
		for slices.ContainsFunc(r.Crew, func(q *member) bool { return q.ID == id }) {
			id++
		}
		m = &member{seat: seat{ID: id, Hero: a.Hero, Alt: a.Alt, Name: c.Name}, UserID: c.ID, Ready: len(r.Crew) == 0 || r.Run != nil}
		r.Crew = append(r.Crew, m)
		if s := r.Run; s != nil {
			p := newPlayer(m.seat)
			mate := s.Players[0]
			for _, q := range s.Players {
				if q.living() {
					mate = q
					break
				}
			}
			p.point, p.Spawn = mate.point, mate.Spawn
			p.Max += float64(6*(s.Level-1) + 22*s.Bag["heart"] + s.Growth)
			p.HP = p.Max
			s.Players = append(s.Players, p)
			s.hint(m.Name + " 加入了航程")
		}
	}
	if !slices.ContainsFunc(r.Crew, func(q *member) bool { return q.Online && q.ID == r.Host }) {
		r.Host = m.ID
		m.Ready = true
	}
	m.Online = true
	r.IdleSince = time.Time{}
	l.active[r.Code] = r
	l.links[c.ID] = &link{c: c, room: r, member: m}
	c.Send(map[string]any{"type": "welcome", "code": r.Code, "id": m.ID})
	l.publish(r)
	l.sync(r)
}

func (l *Lobby) Receive(c *realtime.Client, data []byte, binary bool) {
	var a packet
	if binary || json.Unmarshal(data, &a) != nil {
		return
	}
	if a.Type == "ping" {
		c.Send(map[string]any{"type": "pong", "stamp": a.Stamp})
		return
	}
	if a.Hero < 0 || a.Hero >= len(catalog.Heroes) {
		a.Hero = 0
	}
	v := l.links[c.ID]
	if v == nil {
		if a.Type == "create" || a.Type == "join" || a.Type == "resume" {
			l.join(c, a)
		}
		return
	}
	r, m := v.room, v.member
	switch a.Type {
	case "input":
		next := a.Mask & 32767
		v.edges |= next &^ v.input
		v.input = next
		return
	case "saveExit", "leave":
		if err := l.disconnect(c, a.Type == "leave"); err != nil {
			c.Send(map[string]any{"type": "error", "message": "未能保存房间变更，请重新进入房间", "fatal": true})
			return
		}
		c.Send(map[string]any{"type": "left", "code": r.Code, "saved": a.Type == "saveExit"})
		return
	case "ready":
		if r.Run != nil || m.ID == r.Host || m.Ready == a.Ready {
			return
		}
		m.Ready = a.Ready
	case "hero":
		if r.Run != nil || m.Hero == a.Hero && m.Alt == a.Alt {
			return
		}
		m.Hero, m.Alt, m.Ready = a.Hero, a.Alt, m.ID == r.Host
	case "start":
		if r.Host != m.ID || r.Run != nil {
			return
		}
		var seats []seat
		for _, q := range r.Crew {
			if q.Online && !q.Ready {
				c.Send(map[string]any{"type": "error", "message": "还有队友尚未准备", "fatal": false})
				return
			}
			seats = append(seats, q.seat)
		}
		r.Round++
		r.Run = newRun(r.voyage, seats)
		for i, q := range r.Crew {
			r.Run.Players[i].Online = q.Online
			if conn := l.links[q.UserID]; conn != nil && conn.room == r {
				conn.input, conn.edges = 0, 0
			}
		}
	case "lobby":
		if r.Host != m.ID || r.Run == nil || !r.Run.finished() {
			return
		}
		r.Run = nil
		for _, q := range r.Crew {
			q.Ready = q.ID == r.Host
		}
	default:
		return
	}
	l.publish(r)
	l.sync(r)
}

func (l *Lobby) Tick(now time.Time) {
	l.remaining += min(250*time.Millisecond, now.Sub(l.last))
	l.last = now
	const frame = time.Second / 60
	for l.remaining >= frame {
		l.remaining -= frame
		for _, r := range l.active {
			s := r.Run
			if s == nil || s.finished() {
				continue
			}
			var held, edges [4]int
			for _, m := range r.Crew {
				if v := l.links[m.UserID]; v != nil && v.room == r {
					held[m.ID], edges[m.ID] = v.input|v.edges, v.edges
					v.edges = 0
				}
			}
			s.step(held, edges)
			r.dirty = !s.finished()
			if s.finished() {
				if err := l.finish(r, now); err != nil {
					log.Print("保存余潮信使战绩失败 ", err)
				}
			}
			if (s.T+s.Waiting)%3 == 0 || s.finished() {
				l.sync(r)
			}
		}
	}
	if now.After(l.nextSave) {
		l.nextSave = now.Add(l.config.SaveInterval)
		for _, r := range l.rooms {
			if r.expired(now, l.config.TTL) {
				l.remove(r)
			} else if r.dirty {
				l.save(r)
			}
		}
	}
}
