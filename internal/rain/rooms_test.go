package rain

import (
	"reflect"
	"testing"
	"time"

	"github.com/kkqy/vibegame/internal/account"
	"github.com/kkqy/vibegame/internal/realtime"
)

func TestSnapshotResumeAndExpiry(t *testing.T) {
	cfg := Config{DataDir: t.TempDir(), TTL: 30 * time.Minute, SaveInterval: 5 * time.Second, MaxRooms: 4}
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
		{seat: seats[0], UserID: 34, Online: true}, {seat: seats[1], UserID: 52, Online: true},
	}}
	l.rooms[r.Code] = r
	// 房主断线时另一名队员还在航行。重启后保留席位，并清除上一帧的输入。
	host := &realtime.Client{User: account.User{ID: 34, Name: "港口"}}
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
	if saved.Crew[1].UserID != 52 || saved.Run.player(2).Online || saved.Run.player(2).Input != 0 {
		t.Fatal("席位归属或离线状态错误")
	}
	restored.Tick(saved.IdleSince.Add(cfg.TTL - time.Second))
	if saved.Run.T != s.T || len(restored.rooms) != 1 {
		t.Fatal("全员离线时应冻结航程")
	}
	restored.Tick(saved.IdleSince.Add(cfg.TTL))
	if len(restored.rooms) != 0 {
		t.Fatal("到期房间仍占用名额")
	}
}
