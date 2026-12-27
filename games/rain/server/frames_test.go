package rain

import (
	"encoding/json"
	"maps"
	"reflect"
	"testing"

	"github.com/kkqy/vibegame/internal/realtime"
)

func TestStatePacketRestoresDisplay(t *testing.T) {
	s := newRun(voyage{Mode: "story", Seed: "追光"}, []seat{{ID: 0}, {ID: 2, Hero: 1}})
	r := &room{Run: s}
	var view map[string]json.RawMessage
	check := func(want string) {
		t.Helper()
		ack := [4]int{4, 0, s.T}
		var packet struct {
			Type  string
			Frame map[string]json.RawMessage
			Ack   [4]int
		}
		if err := json.Unmarshal(r.statePacket(ack), &packet); err != nil {
			t.Fatal(err)
		}
		if packet.Type != want || packet.Ack != ack {
			t.Fatalf("第 %d 帧收到 %s 和 %v，期望 %s 和 %v", s.T, packet.Type, packet.Ack, want, ack)
		}
		if packet.Type == "state" {
			view = packet.Frame
		} else {
			maps.Copy(view, packet.Frame)
		}
		var full map[string]json.RawMessage
		if err := json.Unmarshal(realtime.JSON(s.displayFrame()), &full); err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(view, full) {
			t.Fatalf("第 %d 帧与完整战局不符", s.T)
		}
	}
	s.T = 3
	check("state")
	s.T, s.Time, s.Waiting = 6, 6, 3
	s.Offer = &offer{Player: 2, TTL: 120}
	s.player(2).Input = fire
	s.bullet(2, point{12.345, 6}, .5, 170, 5, "shot", "#fff", 30, 0, 3, 0)
	check("delta")
	s.T, s.Waiting, s.Offer, s.Bullets, s.player(2).Input = 9, 0, nil, []*bullet{}, 0
	check("delta")
	// 原地改变切片元素也要触发全量，不能跟着共享的底层数组一起变。
	s.Lens[0]++
	check("state")
	s.Station.Active = 2
	check("state")
	s.Station.Signal += 3
	check("delta")
	s.Station.Active = -1
	check("state")
	// 续战后 pausedTrial 被省略，必须替换整份战局才能清掉暂停标记。
	s.PausedTrial = 1
	check("state")
	s.PausedTrial, s.Trial = 0, 1
	check("state")
	s.T = 60
	check("state")
	s.T, s.Phase = 63, "lost"
	check("state")
}
