package rain

import (
	"bytes"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"log"
	"math"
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
	saving    <-chan error
	frameBase []byte
}
type link struct {
	c            *realtime.Client
	room         *room
	member       *member
	resuming     bool
	input, edges int
	seq, ack     int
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

// 同房的席位变化、结算和删除必须排在已发起的定时存档之后。
func (r *room) waitSave() {
	if r.saving != nil {
		<-r.saving
		r.saving = nil
	}
}

func (l *Lobby) periodicSave(r *room) {
	if r.saving != nil {
		select {
		case err := <-r.saving:
			r.dirty = r.dirty || err != nil
			r.saving = nil
		default:
			return
		}
	}
	if !r.dirty {
		return
	}
	// 战局和席位都在当前帧固定，后续帧的变化仍会标记为待保存。
	data, err := json.Marshal(r)
	if err != nil {
		log.Print("编码余潮信使房间失败 ", err)
		return
	}
	code, seats := r.Code, r.seats()
	done := make(chan error, 1)
	r.saving, r.dirty = done, false
	go func() {
		err := saves.Save(l.config.DB, "rain", code, json.RawMessage(data), seats)
		if err != nil {
			log.Print("保存余潮信使房间失败 ", err)
		}
		done <- err
	}()
}

func (l *Lobby) save(r *room) error {
	r.waitSave()
	err := saves.Save(l.config.DB, "rain", r.Code, r, r.seats())
	r.dirty = err != nil
	if err != nil {
		log.Print("保存余潮信使房间失败 ", err)
	}
	return err
}

// 结算画面仍可让队伍回到准备室，最终帧和每位信使的战绩一起提交。
func (l *Lobby) finish(r *room, now time.Time) error {
	r.waitSave()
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
		if p == nil {
			continue
		}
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
	r.waitSave()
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
	// 进出房间、重连和新一局都让全队从同一份完整战局开始。
	r.frameBase = nil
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

// 弹幕密集时弹道占据大半下行流量。只在广播时缩短小数，判定和存档沿用原值。
type displayBullet struct {
	*bullet
	X  float64 `json:"x"`
	Y  float64 `json:"y"`
	VX float64 `json:"vx"`
	VY float64 `json:"vy"`
}

type displayFrame struct {
	*run
	Bullets []displayBullet `json:"bullets"`
}

func (s *run) displayFrame() displayFrame {
	round := func(v float64) float64 { return math.Round(v*100) / 100 }
	shots := make([]displayBullet, len(s.Bullets))
	for i, b := range s.Bullets {
		shots[i] = displayBullet{b, round(b.X), round(b.Y), round(b.VX), round(b.VY)}
	}
	return displayFrame{s, shots}
}

func (r *room) statePacket(ack [4]int) []byte {
	s := r.Run
	frame := s.displayFrame()
	// 去掉每次都发送的字段后比较其余战局。保留编码结果，避免共享切片随下一帧改变。
	rest := *s
	rest.T, rest.Time, rest.UID, rest.RNG, rest.Waiting = 0, 0, 0, rng{}, 0
	rest.Players, rest.Foes, rest.Bullets, rest.FX, rest.Dangers, rest.Drops, rest.Offer = nil, nil, nil, nil, nil, nil, nil
	// 信号圈内每帧都有进度，接通和完成邮站仍由 Active 的变化触发全量。
	rest.Station.Signal = 0
	base := realtime.JSON(rest)
	if (s.T+s.Waiting)%60 == 0 || !bytes.Equal(base, r.frameBase) {
		r.frameBase = base
		return realtime.JSON(map[string]any{"type": "state", "frame": frame, "ack": ack})
	}
	// 整字段覆盖，空数组、零值和选完后的空选项也要送达。
	delta := map[string]any{
		"t": s.T, "time": s.Time, "uid": s.UID, "rng": s.RNG, "waiting": s.Waiting,
		"players": s.Players, "foes": s.Foes, "bullets": frame.Bullets, "fx": s.FX,
		"dangers": s.Dangers, "drops": s.Drops, "offer": s.Offer,
	}
	if s.Station.Active >= 0 {
		delta["station"] = s.Station
	}
	return realtime.JSON(map[string]any{"type": "delta", "frame": delta, "ack": ack})
}

func (l *Lobby) sync(r *room) {
	if r.Run != nil {
		var ack [4]int
		for _, m := range r.Crew {
			if v := l.links[m.UserID]; v != nil && v.room == r {
				ack[m.ID] = v.ack
			}
		}
		l.broadcast(r, r.statePacket(ack))
	}
}
func (l *Lobby) Connect(*realtime.Client) {}

func (s *run) notifyPresence(p *player, leave bool) {
	back, away := p.Name+" 已回到队伍", p.Name+" 已离线"
	s.Notices = slices.DeleteFunc(s.Notices, func(n notice) bool { return n.Text == away || n.Text == back })
	if p.Online {
		s.notify(back, "#8cffde", 185)
		return
	}
	s.clearRescueNotices(p)
	if leave {
		away = p.Name + " 离开了队伍"
	}
	s.notify(away, "#ffc6a0", 185)
}

func (l *Lobby) Disconnect(c *realtime.Client) { l.disconnect(c, false) }
func (l *Lobby) disconnect(c *realtime.Client, leave bool) error {
	v := l.links[c.ID]
	if v == nil {
		return nil
	}
	delete(l.links, c.ID)
	r, m := v.room, v.member
	m.Online = false
	if s := r.Run; s != nil && !s.finished() {
		p := s.player(m.ID)
		p.Input, p.Online = 0, false
		s.notifyPresence(p, leave)
		if leave {
			s.Players = slices.DeleteFunc(s.Players, func(p *player) bool { return p.ID == m.ID })
			s.Bullets = slices.DeleteFunc(s.Bullets, func(b *bullet) bool { return b.Owner == m.ID })
			s.Dangers = slices.DeleteFunc(s.Dangers, func(a *danger) bool { return a.Owner == m.ID })
			// 持续伤害仍会生效，但新信使可能复用这个席位，不能继承此前的伤害和击败。
			for _, e := range s.Foes {
				if e.Credit == m.ID {
					e.Credit = -1
				}
				if e.BurnBy != nil && *e.BurnBy == m.ID {
					e.BurnBy = new(-1)
				}
			}
			if s.Offer != nil && s.Offer.Player == m.ID {
				s.Offer.TTL = 0
				s.choose(0)
			}
			if len(s.Players) == 0 {
				r.Run = nil
			}
		}
	}
	if leave {
		r.Crew = slices.DeleteFunc(r.Crew, func(q *member) bool { return q == m })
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
	Type, Code                   string
	Config                       voyage
	Hero, Mask, Held, Stamp, Seq int
	Ready, Alt                   bool
}

// 离线的队员保留回房资格，等实际加入本轮再生成信使。
func (r *room) start() bool {
	var seats []seat
	for _, m := range r.Crew {
		if !m.Online {
			continue
		}
		if !m.Ready {
			return false
		}
		seats = append(seats, m.seat)
	}
	r.Round++
	r.Run = newRun(r.voyage, seats)
	return true
}

func (s *run) joinPlayer(v seat) {
	if p := s.player(v.ID); p != nil {
		p.Online, p.Input, p.Inv = true, 0, max(p.Inv, 90)
		s.notifyPresence(p, false)
		return
	}
	p := newPlayer(v)
	mate := s.Players[0]
	for _, q := range s.Players {
		if q.living() {
			mate = q
			break
		}
	}
	p.point, p.Spawn = mate.point, mate.Spawn
	// 新队员没有同伴跃过海峡时的速度。脚下无处落地时，从最近的主岛岸边加入。
	if s.stage.landing(mate.point, abyss, -1) < 0 {
		best := math.Inf(1)
		for i, tile := range s.stage.Ground {
			if tile.Kind != "ground" {
				continue
			}
			x := clamp(mate.X, tile.X+20, tile.X+tile.W-20)
			if gap := math.Abs(x - mate.X); gap < best {
				best = gap
				p.Floor, p.point = i, point{x, tile.Y}
			}
		}
		p.Spawn = p.point
	}
	p.Max += float64(6*(s.Level-1) + 22*s.Bag["heart"] + s.Growth)
	p.HP = p.Max
	s.Players = append(s.Players, p)
	s.hint(v.Name + " 加入了航程")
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
	if m == nil {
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
	}
	// 上一轮保留的席位也可以中途加入。结算后只看结果，不补入已经结束的航程。
	if s := r.Run; s != nil && !s.finished() {
		s.joinPlayer(m.seat)
	}
	if !slices.ContainsFunc(r.Crew, func(q *member) bool { return q.Online && q.ID == r.Host }) {
		r.Host = m.ID
		m.Ready = true
	}
	m.Online = true
	r.IdleSince = time.Time{}
	l.active[r.Code] = r
	l.links[c.ID] = &link{c: c, room: r, member: m, resuming: a.Type == "resume" && r.Run != nil && !r.Run.finished()}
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
		next := a.Mask & inputMask
		// 光标是编号，不是两个按键。同帧只取最后一次移动，松键时不撤销。
		if position := next & cursorMask; position != 0 {
			v.edges = v.edges&^cursorMask | position
			next &^= cursorMask
		}
		// 重连首包只继承现在仍按住的键。两处按下判定都要跳过它们，按住施救仍然有效。
		if v.resuming && a.Held != 0 && r.Run != nil {
			v.input = next & a.Held
			r.Run.player(m.ID).Input |= v.input
		}
		v.resuming = false
		v.edges |= next &^ v.input
		v.input, v.seq = next, a.Seq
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
		if !r.start() {
			c.Send(map[string]any{"type": "error", "message": "还有队友尚未准备", "fatal": false})
			return
		}
		for _, q := range r.Crew {
			if conn := l.links[q.UserID]; conn != nil && conn.room == r {
				conn.input, conn.edges, conn.ack = 0, 0, conn.seq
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
					// 保留帧间短按，换向时以仍按住的方向为准。
					taps := v.edges
					if v.input&(left|right) != 0 {
						taps &^= left | right
					}
					held[m.ID], edges[m.ID] = v.input|taps, v.edges
					v.edges, v.ack = 0, v.seq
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
			} else {
				l.periodicSave(r)
			}
		}
	}
}
