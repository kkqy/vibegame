package bman

import (
	"testing"
	"time"

	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/testdb"
)

func TestRegroupAfterReconnect(t *testing.T) {
	store := testdb.Open(t)
	a, b := players(t, store)
	l := loadLobby(t, store)
	r := &table{listing: listing{Code: "436712", Mode: "story"}, Seats: []*seat{
		{member: member{ID: a.ID}, Online: true},
		{member: member{ID: b.ID, Cat: 2}, Online: true},
	}}
	l.tables[r.Code], l.playing[a.ID], l.playing[b.ID] = r, r, r
	g := newGame(r.Mode, r.Seats, 14, 1, false)
	r.game = g
	g.Now, g.Phase = g.Started+ticks, "play"
	p := g.player(a.ID)
	p.HP, p.Vehicle, p.Dir, p.Queued = 1, "bike", 1, 1
	g.Fires = []fire{{Cells: []int{p.Cell}, Owner: p.ID, Start: g.Now, End: g.Now + 2, Damage: 1}}
	g.step()
	if p.HP != 0 || p.RegroupAt != g.Now+8*ticks || p.Dir != -1 || p.Queued != -1 {
		t.Fatal("倒下时应清空方向并按游戏帧计时")
	}
	ask := []byte(`{"op":"regroup"}`)
	client := &realtime.Client{User: a.User}
	g.Now = p.RegroupAt - 1
	l.Receive(client, ask, false)
	if p.HP != 0 {
		t.Fatal("计时结束前不可归队")
	}
	g.Now++
	l.Disconnect(client)
	l = loadLobby(t, store)
	r = l.tables[r.Code]
	g = r.game
	p = g.player(a.ID)
	client = &realtime.Client{User: a.User}
	r.seat(a.ID).Online, l.playing[a.ID] = true, r
	r.syncPause()
	l.Receive(client, ask, false)
	l.Tick(time.Now())
	if p.HP != 0 || !r.WaitingForPlayer || p.RegroupAt != g.Now || p.DownCause != "bomb" {
		t.Fatal("换设备回来只有观战者在线，应暂停并保留归队机会")
	}
	r.seat(b.ID).Online, l.playing[b.ID] = true, r
	r.syncPause()
	l.Receive(client, ask, false)
	if p.HP != 2 || p.RegroupAt != -1 || p.Vehicle != "bike" || p.Inv != g.Now+ticks || p.Score != 0 || p.Stars != 0 || p.DownCause != "" {
		t.Fatalf("归队时的保护、载具或奖励不符：%+v", p)
	}
	if saved := loadLobby(t, store).tables[r.Code].game.player(a.ID); saved.RegroupAt != -1 || saved.HP != 2 || saved.Inv != p.Inv {
		t.Fatal("归队后立即重连应保留已用状态和剩余保护")
	}
	g.Now = p.Inv
	p.HP = 1
	g.Fires = []fire{{Cells: []int{p.Cell}, Owner: p.ID, Start: g.Now, End: g.Now + 2, Damage: 1}}
	g.resolveDamage()
	g.Now += 8 * ticks
	l.Receive(client, ask, false)
	if p.HP != 0 || p.RegroupAt != -1 {
		t.Fatal("再次倒下不能重复归队")
	}
	l.leave(b.ID)
	l.Tick(time.Now())
	if g.Phase != "over" || len(loadLobby(t, store).tables) != 0 {
		t.Fatal("最后一位存活队员离开时应结算")
	}
}

func TestRegroupCell(t *testing.T) {
	const c = 6*width + 7
	r := &table{Seats: []*seat{{member: member{ID: 1}, Online: true}}}
	g := &game{Players: []*player{{member: member{ID: 1}, actor: actor{Cell: c, To: c, HP: 2}}}}
	r.game = g
	g.Grid[c], g.Grid[c-1], g.Grid[c+1], g.Grid[c-width], g.Grid[c+width] = ".", ".", ".", ".", "."
	g.Vehicles = []drop{{c - 1, "bike"}}
	g.Enemies = []*enemy{{actor: actor{Cell: c + 2, To: c + 2, HP: 1}}}
	g.Fires = []fire{{Cells: []int{c - width}}}
	g.Warnings = []warning{{Cells: []int{c + width}}}
	if r.regroupCell() != -1 {
		t.Fatal("没有安全落点时应允许稍后再试")
	}
	g.Warnings = nil
	if r.regroupCell() != c+width {
		t.Fatal("危险消退后应能归队，不捡走旁边的载具")
	}
}

func TestRegroupNextFloor(t *testing.T) {
	g := newGame("endless", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}, 8, 3, false)
	p, other := g.Players[0], g.Players[1]
	p.HP, other.HP, p.RegroupAt = 1, 1, -1
	g.Enemies = nil
	g.finishStep()
	if p.HP != 2 || other.HP != 1 {
		t.Fatal("选遗物前只将归队过的队员补到两颗心")
	}
	for _, q := range g.Players {
		q.Options = []string{"charge"}
		g.choose(q, 0)
	}
	if p.HP != 2 || p.RegroupAt != 0 || g.Floor != 4 {
		t.Fatal("下一关重置归队次数，不重复补血")
	}
}

func TestStoryTeamRecovery(t *testing.T) {
	seats := []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}, {member: member{ID: 3}}, {member: member{ID: 4}}}
	g := newGame("story", seats, 8, 11, false)
	a, b, c, d := g.Players[0], g.Players[1], g.Players[2], g.Players[3]
	a.HP, b.HP, c.HP, d.HP = 1, 1, 1, 1
	b.Cards = []string{"bubble"}
	d.RegroupAt = -1
	g.Drops = []drop{{c.Cell, "shield"}, {d.Cell, "heart"}}
	g.Enemies = nil
	g.finishStep()
	if a.HP != 2 || b.HP != 1 || c.HP != 1 || c.Shield != 1 || d.HP != 3 {
		t.Fatal("选卡前应计入铃铛和拾盾，只补给无盾队员，已归队的队员照常先补血再拾取爱心")
	}
	for _, p := range g.Players {
		p.Options = []string{"charge"}
		g.choose(p, 0)
	}
	if g.Floor != 12 || a.HP != 2 || b.HP != 1 || b.Shield != 1 || c.HP != 1 || c.Shield != 1 || d.HP != 3 {
		t.Fatal("下一关生命和护盾应与选卡预览一致")
	}
	g.Enemies, a.HP = nil, 1
	g.finishStep()
	if a.HP != 1 {
		t.Fatal("通过最终关没有下一关补给")
	}
}

func TestStoryLastSurvivorRecovery(t *testing.T) {
	seats := []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}
	for _, tc := range []struct {
		size   int
		gone   bool
		wantHP int
	}{{2, false, 2}, {2, true, 1}, {1, false, 1}} {
		g := newGame("story", seats[:tc.size], 8, 3, tc.size == 1)
		if tc.size == 2 {
			g.Players[1].HP, g.Players[1].Gone = 0, tc.gone
		}
		g.Enemies, g.Players[0].HP = nil, 1
		g.finishStep()
		if g.Players[0].HP != tc.wantHP {
			t.Fatalf("倒下的队友能继续闯关，单人和队友退出后不再提供多人补给：%+v", tc)
		}
	}
}
