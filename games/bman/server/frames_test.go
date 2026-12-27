package bman

import (
	"encoding/json"
	"maps"
	"reflect"
	"slices"
	"testing"
	"time"

	"github.com/kkqy/vibegame/internal/realtime"
)

func TestInputFrameTiming(t *testing.T) {
	l := New(nil)
	client := &realtime.Client{}
	client.ID = 1
	room := &table{Host: 1, Solo: true, Seats: []*seat{{member: member{ID: 1}, Online: true}}}
	room.game = newGame("tutorial", room.Seats, 8, 1, true)
	l.tables["123456"], l.playing[1] = room, room
	room.gameFrame()
	step := func(want int) {
		t.Helper()
		l.Tick(time.Now())
		if room.previous.Now != want {
			t.Fatalf("第 %d 帧最近一次广播应为 %d，实际为 %d", room.game.Now, want, room.previous.Now)
		}
	}
	l.Receive(client, []byte(`{"op":"input","dir":1,"seq":1}`), false)
	step(1)
	step(1)
	step(3)
	l.Receive(client, []byte(`{"op":"input","dir":-1,"seq":2}`), false)
	step(4)
	l.Receive(client, []byte(`{"op":"input","dir":-1,"seq":3,"action":"bomb"}`), false)
	step(5)
	if p := room.previous.players[0]; p.Ack != 3 || p.AckTick != 4 || p.Planted != 1 {
		t.Fatal("连续松键和放弹时，下一帧应同时带回输入序号和实际放弹结果")
	}
	step(5)
	for room.game.Now < ticks-1 {
		l.Tick(time.Now())
	}
	step(ticks)
}

func TestPickupFrameTiming(t *testing.T) {
	room := &table{game: newGame("story", []*seat{{member: member{ID: 1}}}, 709, 5, true)}
	g := room.game
	p := g.Players[0]
	g.Phase, g.Now = "play", 90
	p.walk(g.Now, p.Cell+1, 7)
	g.Vehicles = []drop{{Cell: p.To, Kind: "skiff"}}
	g.Now += 3
	room.gameFrame()
	g.Now++
	g.collect()
	if p.Vehicle != "skiff" || !room.frameDue() {
		t.Fatal("走过半格拾艇的当帧应立即同步，即使上一帧刚广播过")
	}
	room.gameFrame()
	g.Now++
	if room.frameDue() {
		t.Fatal("拾艇后一帧没有新输入时，应恢复常规广播间隔")
	}
}

func TestGameFrames(t *testing.T) {
	room := &table{game: newGame("story", []*seat{{member: member{ID: 1, Cat: 1}}}, 8, 1, true)}
	g := room.game
	var view map[string]json.RawMessage
	check := func(full bool) {
		t.Helper()
		var msg struct {
			Type  string
			State map[string]json.RawMessage
		}
		if err := json.Unmarshal(realtime.JSON(room.gameFrame()), &msg); err != nil {
			t.Fatal(err)
		}
		if full {
			if msg.Type != "game" {
				t.Fatalf("第 %d 帧原应重发完整画面", g.Now)
			}
			view = msg.State
		} else {
			if msg.Type != "frame" || msg.State["mode"] != nil || msg.State["grid"] != nil {
				t.Fatalf("第 %d 帧重复发送了未变的模式或地图", g.Now)
			}
			if patch := msg.State["players"]; patch != nil {
				// 这里是单人局，在上次完整玩家上应用本次移动或输入回执。
				var players [1]player
				if err := json.Unmarshal(view["players"], &players); err != nil {
					t.Fatal(err)
				}
				if err := json.Unmarshal(patch, &players); err != nil {
					t.Fatal(err)
				}
				msg.State["players"] = realtime.JSON(players)
			}
			maps.Copy(view, msg.State)
		}
		var want map[string]json.RawMessage
		if err := json.Unmarshal(realtime.JSON(g), &want); err != nil {
			t.Fatal(err)
		}
		if !reflect.DeepEqual(view, want) {
			t.Fatalf("第 %d 帧还原后与完整画面不一致", g.Now)
		}
	}
	check(true)
	for g.Now < g.Started {
		g.step()
		if g.Now%2 == 0 {
			check(g.Now%ticks == 0 || g.Phase == "play")
		}
	}
	// 前一帧的玩家和炸弹会原地变化，触发时间归零时省略字段，爆炸后整个数组清空。
	p := g.Players[0]
	g.input(p, 1, "bomb")
	g.Bombs[0].Trigger = g.Now + 8
	p.Ack = 1
	check(false)
	g.Bombs[0].Trigger, p.Ack = 0, 0
	check(false)
	// 消耗复活卡、刷新选项、改变爆炸范围和点灯都可能沿用原来的切片。
	p.Cards, p.Options = []string{"revive", "frost"}, []string{"milk", "sprint"}
	g.Bombs[0].Cells = []int{16, 17}
	g.Bombs[0].Secondary = []int{32, 33}
	g.Lamps = []lamp{{Cell: 18}}
	check(false)
	p.Cards[0], p.Options[0] = "bubble", "pack"
	g.Bombs[0].Cells[1], g.Lamps[0].Lit = 18, true
	check(false)
	g.Bombs[0].Secondary = nil
	check(false)
	p.Cards, p.Options = []string{}, []string{}
	g.Bombs = g.Bombs[:0]
	check(false)
	g.Enemies = g.Enemies[:0]
	g.step()
	check(true)
	// 最后一名队员选卡会在两次计时之间换关。
	g.choose(p, 0)
	check(true)
}

func TestFrameActorsAndEvents(t *testing.T) {
	seats := []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}
	room := &table{game: newGame("endless", seats, 19, 13, false)}
	g := room.game
	g.Phase, g.Now = "play", g.Started+2
	type frame struct {
		Type       string
		KeepEvents int
		State      struct {
			Players []*player
			Enemies []*enemy
			Events  []event
		}
	}
	read := func() frame {
		var msg frame
		if err := json.Unmarshal(realtime.JSON(room.gameFrame()), &msg); err != nil {
			t.Fatal(err)
		}
		return msg
	}
	g.emit("plant", 1, "")
	g.emit("warn", 2, "")
	read()
	g.Players[1].HP--
	g.Enemies[0].HP--
	// 旧事件过期时队列会原地挪动，第二个事件仍需保留。
	g.Events = slices.Delete(g.Events, 0, 1)
	g.emit("hit", 3, "")
	m := read()
	if m.Type != "frame" || m.KeepEvents != 1 || len(m.State.Events) != 1 || m.State.Events[0] != g.Events[1] {
		t.Fatal("应复用仍在显示的事件，只补发新事件")
	}
	if len(m.State.Players) != 2 || m.State.Players[0] != nil || !reflect.DeepEqual(m.State.Players[1], g.Players[1]) ||
		len(m.State.Enemies) != len(g.Enemies) || !reflect.DeepEqual(m.State.Enemies[0], g.Enemies[0]) || m.State.Enemies[1] != nil {
		t.Fatal("只有未变的同位置角色才能用 null 复用")
	}
	p := g.Players[1]
	p.Dir, p.Ack, p.Planted, p.Score = 0, 3, 1, 50
	m = read()
	if len(m.State.Players) != 2 || m.State.Players[0] != nil || m.State.Players[1] == nil ||
		m.State.Players[1].ID != 0 || m.State.Players[1].Ack != 3 || m.State.Players[1].Score != 50 {
		t.Fatal("只有移动、放弹、计分或输入回执变化时应省略玩家身份")
	}
	p.Vehicle, p.Dir = "bike", 2
	if m = read(); len(m.State.Players) != 2 || !reflect.DeepEqual(m.State.Players[1], p) {
		t.Fatal("移动时同时拾车应发送包含新方向的完整玩家")
	}
	g.Events = g.Events[1:]
	g.Enemies = g.Enemies[1:]
	m = read()
	if m.KeepEvents != 1 || m.State.Events == nil || len(m.State.Events) != 0 || !reflect.DeepEqual(m.State.Enemies, g.Enemies) {
		t.Fatal("只有事件过期时追加空数组，敌人减少时发完整列表")
	}
	g.Events = g.Events[:0]
	m = read()
	if m.KeepEvents != 0 || m.State.Events == nil || len(m.State.Events) != 0 {
		t.Fatal("最后一个事件过期应清空列表")
	}
	room.game = newGame("pvp", seats, 11, 1, false)
	read()
	room.game.Now = 2
	room.game.Players[0].Dir = 2
	if m = read(); !reflect.DeepEqual(m.State.Players, room.game.Players) {
		t.Fatal("双人竞技不拆玩家列表")
	}
}
