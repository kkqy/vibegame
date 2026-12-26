package rain

import (
	"crypto/rand"
	"encoding/json"
	"errors"
	"log"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/kkqy/vibegame/internal/realtime"
)

type Config struct {
	DataDir           string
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
}
type link struct {
	c            *realtime.Client
	room         *room
	member       *member
	input, edges int
}
type Lobby struct {
	config         Config
	path           string
	rooms          map[string]*room
	links          map[int]*link
	dirty          bool
	nextSave, last time.Time
	remaining      time.Duration
}

func New(config Config) (*Lobby, error) {
	l := &Lobby{config: config, path: filepath.Join(config.DataDir, "rain.json"), rooms: map[string]*room{}, links: map[int]*link{}, last: time.Now()}
	raw, err := os.ReadFile(l.path)
	if errors.Is(err, os.ErrNotExist) {
		return l, nil
	}
	if err != nil {
		return nil, err
	}
	if err = json.Unmarshal(raw, &l.rooms); err != nil {
		return nil, err
	}
	for code, r := range l.rooms {
		if r.IdleSince.IsZero() {
			r.IdleSince = time.Now()
		}
		if time.Since(r.IdleSince) >= config.TTL {
			delete(l.rooms, code)
			continue
		}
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

func (l *Lobby) save() {
	if !l.dirty {
		return
	}
	data, err := json.Marshal(l.rooms)
	if err == nil {
		err = os.WriteFile(l.path, data, 0600)
	}
	if err != nil {
		log.Print("保存余潮信使房间失败 ", err)
		return
	}
	l.dirty = false
	l.nextSave = time.Now().Add(l.config.SaveInterval)
}
func (l *Lobby) broadcast(r *room, data []byte) {
	for _, m := range r.Crew {
		if v := l.links[m.UserID]; v != nil && v.room == r {
			v.c.Text(data)
		}
	}
}
func (l *Lobby) publish(r *room) {
	l.dirty = true
	info := struct {
		voyage
		Code     string    `json:"code"`
		Host     int       `json:"host"`
		Round    int       `json:"round"`
		Crew     []*member `json:"crew"`
		Underway bool      `json:"underway"`
	}{r.voyage, r.Code, r.Host, r.Round, r.Crew, r.Run != nil}
	l.broadcast(r, realtime.JSON(map[string]any{"type": "lobby", "lobby": info}))
}

func (l *Lobby) sync(r *room) {
	if r.Run != nil {
		l.broadcast(r, realtime.JSON(map[string]any{"type": "state", "frame": r.Run}))
	}
}
func (l *Lobby) Connect(*realtime.Client) {}

func (l *Lobby) Disconnect(c *realtime.Client) { l.disconnect(c, false) }
func (l *Lobby) disconnect(c *realtime.Client, leave bool) {
	v := l.links[c.ID]
	if v == nil {
		return
	}
	delete(l.links, c.ID)
	r, m := v.room, v.member
	m.Online = false
	if s := r.Run; s != nil {
		p := s.player(m.ID)
		p.Input, p.Online = 0, false
		label := " 暂时掉线"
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
	if len(r.Crew) == 0 {
		delete(l.rooms, r.Code)
	}
	next := slices.IndexFunc(r.Crew, func(p *member) bool { return p.Online })
	if next < 0 {
		r.IdleSince = time.Now()
	} else if r.Host == m.ID {
		r.Host = r.Crew[next].ID
		r.Crew[next].Ready = true
	}
	l.publish(r)
	l.save()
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
	if a.Type == "create" {
		if len(l.rooms) >= l.config.MaxRooms {
			fail("房间已满，请稍后再试")
			return
		}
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
	l.links[c.ID] = &link{c: c, room: r, member: m}
	c.Send(map[string]any{"type": "welcome", "code": r.Code, "id": m.ID})
	l.publish(r)
	l.sync(r)
	l.save()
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
	case "leave":
		l.disconnect(c, true)
		return
	case "ready":
		if r.Run == nil && m.ID != r.Host {
			m.Ready = a.Ready
		}
	case "hero":
		if r.Run == nil {
			m.Hero, m.Alt, m.Ready = a.Hero, a.Alt, m.ID == r.Host
		}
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
	l.save()
}

func (l *Lobby) Tick(now time.Time) {
	l.remaining += min(250*time.Millisecond, now.Sub(l.last))
	l.last = now
	const frame = time.Second / 60
	for l.remaining >= frame {
		l.remaining -= frame
		for code, r := range l.rooms {
			if !r.IdleSince.IsZero() {
				if now.Sub(r.IdleSince) >= l.config.TTL {
					delete(l.rooms, code)
					l.dirty = true
				}
				continue
			}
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
			l.dirty = true
			if (s.T+s.Waiting)%3 == 0 || s.finished() {
				l.sync(r)
			}
		}
	}
	if now.After(l.nextSave) {
		l.save()
	}
}
