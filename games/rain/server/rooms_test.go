package rain

import (
	"reflect"
	"testing"
	"time"

	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/testdb"
)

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
