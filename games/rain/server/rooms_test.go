package rain

import (
	"encoding/json"
	"reflect"
	"testing"
	"time"

	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/testdb"
)

func TestDisplayFrameKeepsSimulationPrecision(t *testing.T) {
	shot := bullet{point: point{123.458, 91.121}, ID: 18, Owner: 2, VX: -38.739, VY: 2.334, Style: "disc"}
	s := run{T: 408, Bullets: []*bullet{new(shot)}}
	var frame run
	if err := json.Unmarshal(realtime.JSON(s.displayFrame()), &frame); err != nil {
		t.Fatal(err)
	}
	want := shot
	want.X, want.Y, want.VX, want.VY = 123.46, 91.12, -38.74, 2.33
	if frame.T != s.T || !reflect.DeepEqual(frame.Bullets, []*bullet{&want}) {
		t.Fatal("广播应只修约坐标和速度，保留完整的弹道与战局字段")
	}
	if !reflect.DeepEqual(*s.Bullets[0], shot) {
		t.Fatal("广播改写了战斗和存档使用的弹道")
	}
}

func TestSnapshotResumeAndExpiry(t *testing.T) {
	store := testdb.Open(t)
	a, err := store.Login("港口", "灯塔小岛的密码", true, "")
	if err != nil {
		t.Fatal(err)
	}
	b, err := store.Login("灯塔", "灯塔小岛的密码", true, "")
	if err != nil {
		t.Fatal(err)
	}
	cfg := Config{DB: store.DB(), TTL: 30 * time.Minute, SaveInterval: 5 * time.Second, MaxRooms: 1}
	l, err := New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	config := voyage{Mode: "story", Seed: "灯塔🌅", Difficulty: 1}
	seats := []seat{{ID: 0, Name: "港口", Hero: 0}, {ID: 2, Name: "灯塔", Hero: 3, Alt: true}}
	s := newRun(config, seats)
	// 浏览器通过种子复原地图。包含代理对的种子也要与客户端生成相同的地形。
	if s.stage.Seed != 1516944106 || s.stage.Region != 1 || len(s.stage.Ground) != 41 || len(s.stage.Sites) != 39 || s.stage.Goal != 3008 {
		t.Fatal("与客户端生成的落日航路不符")
	}
	for range 115 {
		s.step([4]int{right, 0, fire}, [4]int{})
	}
	s.offer(0, 0, 0)
	s.Offer.Cursor = 1
	r := &room{Code: "ABCD3", voyage: config, Run: s, Crew: []*member{
		{seat: seats[0], UserID: a.ID, Online: true}, {seat: seats[1], UserID: b.ID, Online: true},
	}}
	l.rooms[r.Code], l.active[r.Code] = r, r
	// 房主断线时另一名队员还在航行。重启后保留席位，并清除上一帧的输入。
	host := &realtime.Client{User: a.User}
	l.links[host.ID] = &link{c: host, room: r, member: r.Crew[0]}
	l.Disconnect(host)
	if r.Host != 2 || !r.Crew[1].Ready {
		t.Fatal("房主离线时没有移交给在线成员")
	}
	restored, err := New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	saved := restored.rooms[r.Code]
	if saved == nil || saved.Run.T != s.T || saved.Run.RNG != s.RNG || !reflect.DeepEqual(saved.Run.stage, s.stage) {
		t.Fatal("重启后进度、随机状态或地图变化")
	}
	if saved.Crew[1].UserID != b.ID || saved.Run.player(2).Online || saved.Run.player(2).Input != 0 {
		t.Fatal("席位归属或离线状态错误")
	}
	// 同一账号的准备室可以到期，已出发的航程离线数日、再重启也不应消失。
	waiting := &room{Code: "WAIT2", Crew: saved.Crew, IdleSince: saved.IdleSince}
	restored.rooms[waiting.Code] = waiting
	restored.save(waiting)
	saved.IdleSince = time.Now().Add(-7 * 24 * time.Hour)
	restored.save(saved)
	restored.Tick(waiting.IdleSince.Add(cfg.TTL))
	if saved.Run.T != s.T || restored.rooms[r.Code] == nil || len(restored.active) != 0 {
		t.Fatal("全员离线时应冻结航程并释放活跃房间名额")
	}
	reopened, err := New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	if reopened.rooms[r.Code] == nil || reopened.rooms[waiting.Code] != nil {
		t.Fatal("重启后应保留航程并清理过期的准备室")
	}
	resumed := reopened.rooms[r.Code].Run
	if !reflect.DeepEqual(resumed.Offer, s.Offer) {
		t.Fatal("全员离线时选项、光标和倒计时都应保留")
	}
	resumed.player(0).Online = true
	resumed.step([4]int{confirm}, [4]int{})
	if resumed.Offer != nil || resumed.Bag[s.Offer.Items[1]] != 1 {
		t.Fatal("归队后应能确认离线前选中的遗物")
	}
}

func TestFinishAndRestoreRecordsOnce(t *testing.T) {
	store := testdb.Open(t)
	cfg := Config{DB: store.DB(), TTL: time.Minute, SaveInterval: time.Hour, MaxRooms: 1}
	l, err := New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	r := &room{Code: "TEST2", voyage: voyage{Mode: "story", Seed: "归航"}}
	var seats []seat
	for i, name := range []string{"船长", "领航员"} {
		person, err := store.Login(name, "归航的灯塔亮了", true, "")
		if err != nil {
			t.Fatal(err)
		}
		s := seat{ID: i, Name: name, Hero: i}
		seats = append(seats, s)
		r.Crew = append(r.Crew, &member{seat: s, UserID: person.ID, Online: true})
	}
	r.Run = newRun(r.voyage, seats)
	for i, p := range r.Run.Players {
		p.Kills, p.HP = i+3, 0
	}
	l.rooms[r.Code], l.active[r.Code] = r, r
	// 结算发生在两次定时存档之间。立即重启也应恢复最终画面。
	l.nextSave = l.last.Add(cfg.SaveInterval)
	l.Tick(l.last.Add(time.Second / 60))
	restored, err := New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	saved := restored.rooms[r.Code]
	if saved == nil || saved.Run.Phase != "lost" {
		t.Fatal("结算后未立即保存最终画面")
	}
	restored.active[r.Code] = saved
	restored.Tick(restored.last.Add(time.Second))
	for i, m := range r.Crew {
		var count, kills int
		err := store.DB().QueryRow(`SELECT count(*), max((result->>'kills')::int)
			FROM game_records WHERE game_id='rain' AND uid=$1`, m.UserID).Scan(&count, &kills)
		if err != nil || count != 1 || kills != i+3 {
			t.Fatalf("玩家 %d 的战绩为 %d 场、%d 次击败，错误 %v", m.UserID, count, kills, err)
		}
	}
}

func TestAcknowledgeInputAfterStep(t *testing.T) {
	now := time.Now()
	c := &realtime.Client{}
	m := &member{seat: seat{ID: 2}, Online: true}
	s := newRun(voyage{Mode: "story", Seed: "穿云"}, []seat{m.seat})
	r := &room{Code: "ABCD3", Crew: []*member{m}, Run: s}
	conn := &link{c: c, member: m, room: r}
	l := &Lobby{last: now, nextSave: now.Add(time.Minute), active: map[string]*room{r.Code: r}, links: map[int]*link{c.ID: conn}}

	// 网络抖动使向左起跳和开火、松开、再向右转均在同一帧内送达。
	for i, mask := range []int{left | jump | fire, 0, right} {
		l.Receive(c, realtime.JSON(packet{Type: "input", Mask: mask, Seq: i + 1}), false)
	}
	if conn.ack != 0 {
		t.Fatal("收到按键时还没有推进战局，不能提前确认")
	}
	l.Tick(now.Add(time.Second / 60))
	p := s.Players[0]
	if conn.ack != 3 || p.Shots != 1 || p.VY >= 0 || p.VX <= 0 {
		t.Fatal("同帧松键不应漏掉开火和起跳，也要保留最后的移动方向")
	}
	l.Tick(now.Add(2 * (time.Second / 60)))
	if p.Input != right || p.Shots != 1 || p.Jumps != 1 {
		t.Fatal("下一帧只能继续移动，不应重复短按")
	}
}

func TestDelayedInputWhilePicking(t *testing.T) {
	now := time.Now()
	c := &realtime.Client{}
	m := &member{seat: seat{ID: 1}, Online: true}
	s := newRun(voyage{Mode: "story", Seed: "海星16"}, []seat{{ID: 0}, m.seat})
	s.offer(1, 0, 0)
	r := &room{Run: s, Crew: []*member{m}}
	conn := &link{c: c, member: m, room: r}
	l := &Lobby{last: now, nextSave: now.Add(time.Minute), active: map[string]*room{"ABCD3": r}, links: map[int]*link{c.ID: conn}}
	send := func(mask int) {
		l.Receive(c, realtime.JSON(packet{Type: "input", Mask: mask}), false)
		now = now.Add(time.Second / 60)
		l.Tick(now)
	}
	send(right | jump | fire | use)
	if s.Offer == nil || s.Offer.Cursor != 0 || len(s.Loot) != 0 {
		t.Fatal("尚未看到选项时按下的方向、跳跃、普攻和交互不能代选")
	}
	item := s.Offer.Items[1]
	// 连续经过第三张、第一张、第二张并松键，再同帧确认。按位合并编号会选成第三张。
	for _, mask := range []int{3 * cursorUnit, 0, cursorUnit, 0, 2 * cursorUnit, 0} {
		l.Receive(c, realtime.JSON(packet{Type: "input", Mask: mask}), false)
	}
	send(confirm)
	if s.Offer != nil || s.Bag[item] != 1 {
		t.Fatal("收到选项后能移动光标并确认")
	}
}

func TestSharedRefine(t *testing.T) {
	now := time.Now()
	c := &realtime.Client{}
	m := &member{seat: seat{ID: 2}, Online: true}
	s := newRun(voyage{Mode: "endless", Seed: "雾松"}, []seat{{ID: 0}, m.seat})
	s.Depth, s.Gold, s.Bag["hammer"] = 6, 1300, 3
	s.offer(2, 1, 1)
	s.step([4]int{0, 0, refine}, [4]int{})
	if s.Gold != 1300 || s.Offer.Rolls != 1 {
		t.Fatal("仍有免费刷新时不能付费精选")
	}
	s.step([4]int{0, 0, reroll}, [4]int{})
	s.step([4]int{refine, 0, reroll}, [4]int{})
	if s.Gold != 1300 || s.Offer.Rolls != 0 || s.Offer.Floor != 1 {
		t.Fatal("同伴按精选或本人续按免费刷新，不应扣款或改变稀有保底")
	}

	// 经过联机输入掩码。这个种子原本只会给出一把已满级的锻潮锤作为保底。
	s.RNG.Seed = 26
	r := &room{Run: s, Crew: []*member{m}}
	conn := &link{c: c, member: m, room: r}
	l := &Lobby{last: now, nextSave: now.Add(time.Minute), active: map[string]*room{"ABCD3": r}, links: map[int]*link{c.ID: conn}}
	l.Receive(c, realtime.JSON(packet{Type: "input", Mask: refine}), false)
	l.Tick(now.Add(time.Second / 60))
	if s.Gold != 670 || s.RefinedDepth != 6 || s.Offer.Player != 2 || !reflect.DeepEqual(s.Offer.Items, []string{"echo", "soda", "oil"}) {
		t.Fatalf("扣款、保底或选取人有误，余额 %d，选项 %+v", s.Gold, s.Offer)
	}
	var after run
	if err := json.Unmarshal(realtime.JSON(s), &after); err != nil {
		t.Fatal(err)
	}
	after.choose(one)
	after.offer(0, 1, 0)
	after.choose(refine)
	if after.Gold != 670 || after.Offer.Floor != 1 || after.Bag["echo"] != 1 {
		t.Fatal("恢复后另一位队员不能在同一段再次扣款")
	}
	after.Depth++
	after.choose(refine)
	if after.Gold != 670 || after.Offer.Floor != 1 {
		t.Fatal("下一段精选应花 696 贝币，余额不够时保留原选项")
	}
}

func TestReconnectHeldActions(t *testing.T) {
	for _, rescued := range []bool{true, false} {
		c := &realtime.Client{}
		m := &member{seat: seat{ID: 2}, Online: true}
		s := newRun(voyage{Mode: "story", Seed: "雾松"}, []seat{{ID: 0}, m.seat})
		a, p := s.Players[0], s.Players[1]
		s.Station.Lit = s.stationGoal()
		for _, o := range s.stage.Sites {
			if o.Kind == "gate" {
				a.point, p.point = o.point, o.point
				break
			}
		}
		if !rescued {
			a.HP = 0
		}
		r := &room{Run: s, Crew: []*member{m}}
		conn := &link{c: c, member: m, room: r, resuming: true}
		now := time.Now()
		l := &Lobby{last: now, nextSave: now.Add(time.Minute), active: map[string]*room{"ABCD3": r}, links: map[int]*link{c.ID: conn}}
		const held = use | jump | dash | ping | fire
		send := func(seq, mask int) {
			l.Receive(c, realtime.JSON(packet{Type: "input", Mask: mask, Held: held | skill, Seq: seq}), false)
		}
		send(1, held)
		l.Tick(now.Add(time.Second / 60))
		if p.CD != 0 || p.VY < 0 || p.Ping != 0 || p.Skill != 0 || p.Shots != 1 || s.Phase != "roam" {
			t.Fatal("归队应继续普攻，不应重复跳跃、冲刺、标记或敲钟，也不能凭空按键")
		}
		if !rescued {
			if a.Revive != 1 {
				t.Fatal("队友仍然待救时，按住交互应继续施救")
			}
			continue
		}
		// 同一帧内松开再按是新的操作。后续输入即便带有 held 也不能抵消按下动作。
		send(2, 0)
		send(3, use)
		l.Tick(now.Add(2 * (time.Second / 60)))
		if s.Phase != "boss" {
			t.Fatal("队友已站起，松开再按交互应能敲钟")
		}
	}
}
