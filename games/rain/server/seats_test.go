package rain

import (
	"slices"
	"testing"
	"time"

	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/testdb"
)

func crewForTest(t *testing.T) (*Lobby, *room) {
	t.Helper()
	store := testdb.Open(t)
	l, err := New(Config{DB: store.DB(), TTL: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	r := &room{Code: "QAD24", voyage: voyage{Mode: "story", Seed: "漂流00:09", Difficulty: 2}}
	for i, name := range []string{"晨光", "晚风"} {
		u, err := store.Login(name, "航路上的风和浪", true, "")
		if err != nil {
			t.Fatal(err)
		}
		r.Crew = append(r.Crew, &member{seat: seat{ID: i, Name: name, Hero: i * 2}, UserID: u.ID, Ready: true, Online: true})
	}
	return l, r
}

func TestWellAfterResume(t *testing.T) {
	l, r := crewForTest(t)
	r.start()
	s := r.Run
	i := slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "well" })
	s.player(0).point = s.stage.Sites[i].point
	s.step([4]int{use}, [4]int{})
	if slices.Contains(s.Found, i) {
		t.Fatal("全队满血不应消耗疗养泉")
	}
	if err := l.save(r); err != nil {
		t.Fatal(err)
	}
	resumed, err := New(l.config)
	if err != nil {
		t.Fatal(err)
	}
	s = resumed.rooms[r.Code].Run
	p, q := s.player(0), s.player(1)
	p.Online = true
	q.HP -= 30
	s.step([4]int{use}, [4]int{})
	if q.HP != q.Max || !slices.Contains(s.Found, i) {
		t.Fatal("读档后应能用保留的泉水治疗暂时离线的队友")
	}

	j := slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "well" && o.X != s.stage.Sites[i].X })
	s.Tide, p.Shield, q.Shield = "vial", 110, 80
	p.point = s.stage.Sites[j].point
	s.step([4]int{}, [4]int{})
	s.step([4]int{use}, [4]int{})
	if slices.Contains(s.Found, j) {
		t.Fatal("护盾已满不应消耗疗养泉")
	}
	q.Shield = 79
	s.step([4]int{}, [4]int{})
	s.step([4]int{use}, [4]int{})
	if !slices.Contains(s.Found, j) || q.Shield != 80 || p.Shield != 110 {
		t.Fatal("春雨航线应补满队友的护盾并保留更高的护盾")
	}
}

func TestAlignedDialsAfterResume(t *testing.T) {
	l, r := crewForTest(t)
	r.start()
	s := r.Run
	s.sail(9, false)
	s.Phase = "clear"
	target := slices.Clone(s.stage.Puzzle[:3])
	slices.Reverse(target)
	s.Lens = slices.Clone(target)
	s.Lens[0] = (s.Lens[0] + 2) % 3
	dial := slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "lens" && o.Value == 1 })
	for _, p := range s.Players {
		p.point = s.stage.Sites[dial].point
	}
	s.step([4]int{use, use}, [4]int{})
	if !s.Solved || !slices.Equal(s.Lens, target) {
		t.Fatal("两人一起转动最后一座星盘时，应在对齐后停住")
	}
	if err := l.save(r); err != nil {
		t.Fatal(err)
	}
	resumed, err := New(l.config)
	if err != nil {
		t.Fatal(err)
	}
	s = resumed.rooms[r.Code].Run
	s.player(0).Online, s.player(1).Online = true, true
	s.step([4]int{0, use}, [4]int{})
	s.step([4]int{}, [4]int{})
	altar := slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "altar" })
	for _, p := range s.Players {
		p.point = s.stage.Sites[altar].point
	}
	s.step([4]int{use, use}, [4]int{})
	if !s.Solved || !slices.Equal(s.Lens, target) || s.Letters != 1 || s.Bag["letter"] != 1 {
		t.Fatal("读档后再次转动星盘不能关上回信匣，两人一起取信只收一封")
	}
}

func TestTrialAfterBellAndResume(t *testing.T) {
	l, r := crewForTest(t)
	r.Seed, r.Difficulty = "钟声6", 1
	r.start()
	s := r.Run
	gate := slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "gate" })
	trial := slices.IndexFunc(s.stage.Sites, func(o site) bool { return o.Kind == "trial" })
	s.Station.Lit = 1
	s.player(0).point = s.stage.Sites[gate].point
	s.player(1).point = s.stage.Sites[trial].point
	s.step([4]int{0, use}, [4]int{})
	s.Foes[0].HP = 0
	s.step([4]int{}, [4]int{})
	s.step([4]int{use}, [4]int{})
	if s.Phase != "boss" || s.Trial != 0 || s.PausedTrial != 1 {
		t.Fatal("同伴敲钟时应暂停剩余一名精英的黑潮挑战")
	}
	if err := l.save(r); err != nil {
		t.Fatal(err)
	}
	resumed, err := New(l.config)
	if err != nil {
		t.Fatal(err)
	}
	s = resumed.rooms[r.Code].Run
	s.player(0).Online, s.player(1).Online = true, true
	s.Foes[0].HP = 0
	s.step([4]int{}, [4]int{})
	if s.Phase != "clear" || slices.Contains(s.Found, trial) {
		t.Fatal("读档击败守卫后应能继续挑战")
	}
	s.player(1).point = s.stage.Sites[trial].point
	s.step([4]int{0, use}, [4]int{})
	if s.PausedTrial != 0 || s.Trial != 1 || len(s.Foes) != 1 {
		t.Fatal("继续挑战应只补未结算的一名精英")
	}
	s.Foes[0].HP = 0
	s.step([4]int{}, [4]int{})
	s.step([4]int{0, use}, [4]int{})
	if s.Trial != 0 || s.Stats.Elite != 2 || !slices.Contains(s.Found, trial) {
		t.Fatal("打完两名精英后挑战点应关闭")
	}
}

func TestReservedSeatAcrossRounds(t *testing.T) {
	l, r := crewForTest(t)
	away, host := r.Crew[0], r.Crew[1]
	r.Host, r.Round, away.Online, away.Ready = host.ID, 1, false, false
	if !r.start() || len(r.Run.Players) != 1 || r.Run.Players[0].ID != host.ID {
		t.Fatal("上一局的离线席位不应自动参加下一局")
	}
	r.Run.player(host.ID).HP = 0
	r.Run.step([4]int{}, [4]int{})
	if r.Run.Phase != "lost" || r.Run.Waiting != 0 {
		t.Fatal("全灭时不应等待本轮从未参加的队员")
	}
	if err := l.finish(r, time.Now()); err != nil {
		t.Fatal(err)
	}
	var count int
	if err := l.config.DB.QueryRow("SELECT count(*) FROM game_records WHERE game_id='rain' AND uid=$1", away.UserID).Scan(&count); err != nil || count != 0 {
		t.Fatalf("没有参加本轮却记入战绩 %d 次，错误 %v", count, err)
	}
	for _, m := range r.Crew {
		entries, err := l.voyages(m.UserID)
		if err != nil || len(entries) != 1 || entries[0].Seat != m.ID || entries[0].Played != (m == host) {
			t.Fatal("房间列表应保留两个席位，只有实际参加的房主有本轮战绩", entries, err)
		}
	}

	r.Run = nil
	r.start()
	s := r.Run
	s.collect("heart")
	s.joinPlayer(away.seat)
	p := s.player(away.ID)
	if p == nil || !p.living() || p.Max != catalog.Heroes[p.Hero].HP+22 || p.point != s.player(host.ID).point {
		t.Fatal("保留席位本轮首次加入应跟随队友并享受共享遗物")
	}
	p.HP, p.Online = 17, false
	s.joinPlayer(away.seat)
	if len(s.Players) != 2 || p.HP != 17 || !p.Online {
		t.Fatal("本轮重连应回到原信使，不能再次满血加入")
	}
}

func TestPoisonAfterGivingUpSeat(t *testing.T) {
	l, r := crewForTest(t)
	for _, leave := range []bool{false, true} {
		r.Crew[1].Online = true
		r.start()
		s, m := r.Run, r.Crew[1]
		c := &realtime.Client{}
		c.ID = m.UserID
		l.links[c.ID] = &link{room: r, member: m, c: c}
		// 2P 的毒雨命中后离席，剩余毒伤足以击败敌人。
		for range 300 {
			s.step([4]int{}, [4]int{})
		}
		s.step([4]int{0, skill}, [4]int{})
		for range 65 {
			s.step([4]int{}, [4]int{})
		}
		owner := s.player(m.ID)
		before, kills := owner.Damage, owner.Kills
		if err := l.disconnect(c, leave); err != nil {
			t.Fatal(err)
		}
		if leave {
			s.joinPlayer(seat{ID: m.ID, Name: "替补"})
		}
		for range 153 {
			s.step([4]int{}, [4]int{})
		}
		p := s.player(m.ID)
		if s.Kills != 2 || s.player(0).Kills != 0 {
			t.Fatal("持续伤害应完成全队击败，不能算给旁观队友")
		}
		if leave && (p.Damage != 0 || p.Kills != 0) {
			t.Fatal("替补不能继承原队员的伤害和击败")
		}
		if !leave && (p.Damage != before+14 || p.Kills != kills+1) {
			t.Fatal("暂离时毒伤仍应记给原信使")
		}
	}
}
