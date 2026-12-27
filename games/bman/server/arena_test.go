package bman

import (
	"reflect"
	"slices"
	"testing"
	"time"

	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/testdb"
)

func TestArenaBotLevelAndOpening(t *testing.T) {
	store := testdb.Open(t)
	a, b := players(t, store)
	host, guest := &realtime.Client{User: a.User}, &realtime.Client{User: b.User}
	l := loadLobby(t, store)
	r := &table{listing: listing{Code: "611925", Mode: "pvp"}, Host: a.ID, Seats: []*seat{
		{member: member{ID: a.ID}, Online: true, Ready: true},
		{member: member{ID: b.ID, Cat: 1}, Online: true, Ready: true},
	}}
	l.tables[r.Code], l.playing[a.ID], l.playing[b.ID] = r, r, r
	easy := []byte(`{"op":"botLevel","index":-1}`)
	hard := []byte(`{"op":"botLevel","index":1}`)
	l.Receive(host, easy, false)
	l.Receive(host, []byte(`{"op":"bot","index":-1}`), false)
	l.Receive(guest, hard, false)
	l.Receive(host, []byte(`{"op":"botLevel","index":2}`), false)
	if r.BotLevel != 0 {
		t.Fatal("无陪练、非房主或无效档位不应改变强度")
	}
	l.Receive(host, easy, false)
	l.Receive(host, []byte(`{"op":"arena","index":4}`), false)
	l.Receive(guest, []byte(`{"op":"arena","index":2}`), false)
	l.Receive(host, []byte(`{"op":"arena","index":5}`), false)
	l.Receive(host, []byte(`{"op":"start"}`), false)
	l.Receive(host, []byte(`{"op":"arena","index":1}`), false)
	l.Receive(host, hard, false)
	if r.Arena != 4 || r.game.Chapter != 3 || !slices.Contains(r.game.Grid[:], "s") {
		t.Fatal("应按房主指定的月影浮城开场，保留队友的准备状态")
	}
	if r.BotLevel != -1 {
		t.Fatal("开局后不能再修改强度")
	}
	l = loadLobby(t, store)
	r = l.tables[r.Code]
	if r.BotLevel != -1 || r.Arena != 4 || r.game.firstArena != 3 {
		t.Fatal("续局应保留房间的陪练强度和首张地图")
	}
	l.playing[a.ID], l.playing[b.ID] = r, r
	r.seat(a.ID).Online, r.seat(b.ID).Online = true, true
	r.syncPause()
	g := r.game
	g.Now, g.Phase = g.Started, "play"
	bot := g.Players[2]
	l.Tick(time.Now())
	until := bot.Until
	if until != g.Now+7 || bot.Vehicle != "" {
		t.Fatal("应按正常步行速度出发")
	}
	for g.Now < until+2 {
		l.Tick(time.Now())
	}
	if bot.Start != until+2 {
		t.Fatal("入门陪练应在走完一格后多停两帧")
	}
	g.Phase = "over"
	l.Receive(host, []byte(`{"op":"back"}`), false)
	if r.BotLevel != -1 || r.Arena != 4 {
		t.Fatal("返回房间应沿用原强度和地图选择")
	}
	l.Receive(host, hard, false)
	if r.BotLevel != 1 {
		t.Fatal("房主应能改为高手")
	}
	l.Receive(host, []byte(`{"op":"mode","mode":"story"}`), false)
	l.Receive(host, []byte(`{"op":"arena","index":4}`), false)
	if r.BotLevel != 0 || r.Arena != 0 {
		t.Fatal("换到合作模式应清除陪练强度和首图选择")
	}
}

func TestArenaRandomOpening(t *testing.T) {
	seats := []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}
	var seen [4]bool
	for seed := range 4 {
		g := newGame("pvp", seats, uint32(seed)<<30, 0, false)
		first := g.Chapter
		seen[first] = true
		for i := 1; i <= len(arenas); i++ {
			g.Phase, g.Until = "round", g.Now+1
			g.step()
			if g.Chapter != (first+i)%len(arenas) || g.Round != i+1 {
				t.Fatal("随机只决定首图，后续应依次轮换")
			}
		}
	}
	if slices.Contains(seen[:], false) {
		t.Fatal("双人首回合应能抽到全部四张地图")
	}
}

func TestArenaSpectatorSpeed(t *testing.T) {
	store := testdb.Open(t)
	a, _ := players(t, store)
	c := &realtime.Client{User: a.User}
	l := loadLobby(t, store)
	r := &table{listing: listing{Code: "613925", Mode: "pvp"}, Seats: []*seat{
		{member: member{ID: a.ID}, Online: true},
		{member: member{ID: -10, Bot: true}, Online: true},
		{member: member{ID: -11, Bot: true}, Online: true},
	}}
	l.tables[r.Code], l.playing[a.ID] = r, r
	fast := []byte(`{"op":"speed","index":4}`)
	g := newGame("pvp", r.Seats, 128, 1, false)
	r.game = g
	g.Now, g.Phase = g.Started+1, "play"
	l.Receive(c, fast, false)
	if g.Speed != 0 {
		t.Fatal("真人存活时不能加速")
	}
	g.Players[0].HP = 0
	g.Players[1].Bot, g.Players[1].Gone = false, true
	l.Receive(c, fast, false)
	if g.Speed != 0 {
		t.Fatal("多人局不能因其余真人放弃而允许加速")
	}
	g.Players[1].Bot, g.Players[1].Gone = true, false
	l.Receive(c, fast, false)
	// 从奇数帧开始快进，战斗帧号一直是奇数，但每个实际时钟都应广播。
	var savedAt []int
	for i := range 2 * ticks {
		l.Tick(time.Now())
		if g.Speed != 4 || g.Now != g.Started+1+4*(i+1) || r.previous == nil ||
			r.previous.Now != g.Now {
			t.Fatal("快进步数或广播帧号不对", i, g.Now)
		}
		if r.saving != nil {
			r.waitSave()
			savedAt = append(savedAt, g.Now)
			if r.gameFrame()["type"] != "game" {
				t.Fatal("整秒应提供完整画面")
			}
		}
	}
	if len(savedAt) != 2 || savedAt[1]-savedAt[0] != 4*ticks {
		t.Fatal("快进中每秒只应存档一次", savedAt)
	}
	saved := loadLobby(t, store).tables[r.Code].game
	if saved.Now != savedAt[1] || saved.Speed != 0 {
		t.Fatal("续局应保留最后一次例行存档，恢复原速", saved.Now, saved.Speed)
	}
	before := g.Now
	l.Receive(c, []byte(`{"op":"speed","index":1}`), false)
	l.Tick(time.Now())
	if g.Speed != 0 || g.Now != before+1 {
		t.Fatal("主动恢复原速后应只走一帧")
	}
	l.Receive(c, fast, false)
	l.Disconnect(c)
	if !r.Paused || g.Speed != 0 {
		t.Fatal("断线应暂停并结束快进")
	}
	r.seat(a.ID).Online = true
	r.syncPause()
	l.Receive(c, fast, false)
	for g.Phase == "play" {
		l.Tick(time.Now())
	}
	normal := newGame("pvp", r.Seats, 128, 1, false)
	normal.Now, normal.Phase, normal.Players[0].HP = normal.Started+1, "play", 0
	for normal.Phase == "play" {
		normal.practice(0)
		normal.step()
	}
	if !reflect.DeepEqual(g, normal) {
		t.Fatal("快进必须停在回合结算帧，比分、战场和随机状态与原速相同")
	}
}

func TestArenaRotatesHumanSpawns(t *testing.T) {
	for _, lineup := range []struct{ players, humans, cycle int }{
		{3, 2, 2}, {3, 3, 3}, {4, 3, 3},
		{2, 1, 1}, {2, 2, 1}, {3, 1, 1}, {4, 1, 1}, {4, 2, 1}, {4, 4, 1},
	} {
		var seats []*seat
		for i := range lineup.players {
			seats = append(seats, &seat{member: member{ID: i + 1, Cat: i, Bot: i >= lineup.humans}})
		}
		seen := map[int]bool{}
		for _, seed := range []uint32{0, 256, 512} {
			g := newGame("pvp", seats, seed, 1, false)
			first := slices.Index(corners, g.Players[0].Cell)
			seen[first] = true
			for round := 1; round <= 4; round++ {
				if round > 1 {
					g.Round = round
					g.startFloor()
				}
				for i, p := range g.Players {
					spot := i
					if i < lineup.cycle {
						spot = (first + round - 1 + i) % lineup.cycle
					}
					if p.member != seats[i].member || p.Cell != corners[spot] {
						t.Fatalf("阵容 %v 第 %d 轮玩家 %d 身份或位置错误", lineup, round, i)
					}
					if !slices.ContainsFunc(g.Vehicles, func(v drop) bool { return v.Cell == p.Cell+3*offsets[p.Face] }) {
						t.Fatal("轮换后应面朝自己的首车")
					}
				}
			}
		}
		if len(seen) != lineup.cycle {
			t.Fatalf("阵容 %v 的首轮出生点不符", lineup)
		}
	}
}

func TestArenaRotationAfterLeaveAndRestore(t *testing.T) {
	store := testdb.Open(t)
	a, b := players(t, store)
	c, err := store.Login("星云", "等风的水手们", true, "")
	if err != nil {
		t.Fatal(err)
	}
	l := loadLobby(t, store)
	r := &table{listing: listing{Code: "567955", Mode: "pvp"}, Seats: []*seat{
		{member: member{ID: a.ID}, Online: true},
		{member: member{ID: b.ID, Cat: 1}, Online: true},
		{member: member{ID: c.ID, Cat: 2}, Online: true},
		{member: member{ID: -10, Cat: 3, Bot: true}, Online: true},
	}}
	l.tables[r.Code], l.playing[a.ID], l.playing[b.ID], l.playing[c.ID] = r, r, r, r
	r.game = newGame("pvp", r.Seats, 256, 4, false)
	g := r.game
	g.Now, g.Phase = g.Started, "play"
	for _, p := range g.Players[1:] {
		p.HP = 0
	}
	g.step()
	// 首轮甲、乙、丙从角 1、2、0 出发。乙在换场前离开，其余人断线。
	g.Now = g.Until - 1
	l.leave(b.ID)
	l.Disconnect(&realtime.Client{User: a.User})
	l.Disconnect(&realtime.Client{User: c.User})
	l = loadLobby(t, store)
	r = l.tables[r.Code]
	if r.game.Phase != "round" || !r.Paused || r.seat(b.ID) != nil {
		t.Fatal("应保留回合间进度和未放弃的席位")
	}
	r.seat(a.ID).Online, r.seat(c.ID).Online = true, true
	r.syncPause()
	l.Tick(time.Now())
	g = r.game
	if g.Chapter != 0 {
		t.Fatal("月影浮城换场中途读档，下一回合应接风铃草原")
	}
	if g.Round != 2 || g.player(a.ID).Cell != corners[2] || g.player(c.ID).Cell != corners[1] ||
		g.player(-10).Cell != corners[3] || !g.player(b.ID).Gone || g.player(b.ID).HP != 0 {
		t.Fatal("续局换场后，角 0 应留空，陪练不动，甲、丙按开局顺序轮换")
	}
}
