package bman

import (
	"slices"
	"testing"

	"github.com/kkqy/vibegame/internal/realtime"
)

func TestForecastChainAndBarrel(t *testing.T) {
	const c = 5*width + 6
	g := newGame("story", []*seat{{member: member{ID: 1}}}, 8, 1, true)
	p := g.Players[0]
	p.Cards = []string{"bloom", "pulse"}
	g.Now = 100
	for i := c - 5; i <= c+4; i++ {
		g.Grid[i] = "."
	}
	g.Grid[c+2], g.Grid[c-2] = "+", "!"
	g.Bombs = []bomb{
		{Cell: c, Owner: 1, Time: 110, Power: 2},
		{Cell: c + 1, Owner: 1, Time: 150, Power: 3},
		{Cell: c - 5, Owner: 1, Time: 160, Power: 1},
	}
	rng, serial := g.RNG, g.Serial
	g.forecast()
	if g.RNG != rng || g.Serial != serial || p.Score != 0 || len(g.Warnings) != 0 || g.Grid[c+2] != "+" || g.Grid[c-2] != "!" {
		t.Fatal("预警改变了实际战局")
	}
	a, b, d := g.Bombs[0], g.Bombs[1], g.Bombs[2]
	if a.Trigger != 0 || b.Trigger != 110 || d.Trigger != 133 || !slices.Contains(b.Cells, c+4) {
		t.Fatal("未计入同帧拆箱后扩散或延时火药箱引爆")
	}
	g.Now = 110
	first := g.explode()
	if len(first) != 2 || !slices.Equal(a.Cells, first[0].Cells) || !slices.Equal(b.Cells, first[1].Cells) {
		t.Fatal("预警与实际连锁范围不同")
	}
	g.Now = 133
	second := g.explode()
	if len(second) != 1 || !slices.Equal(d.Cells, second[0].Cells) {
		t.Fatal("火药箱连锁与预警范围不同")
	}
}

func TestForecastAfterWarningAndSeal(t *testing.T) {
	g := newGame("pvp", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}, 8, 1, false)
	g.Now, g.Phase = 100, "play"
	p := g.Players[0]
	g.input(p, -1, "bomb")
	g.step()
	g.warn([]int{p.Cell}, 25)
	g.step()
	if g.Bombs[0].Trigger != 126 {
		t.Fatal("新增火焰预警应提前引爆炸弹")
	}
	g.Warnings = append(g.Warnings, warning{[]int{p.Cell}, 126, "seal", -1})
	g.forecast()
	if g.Bombs[0].Cells != nil || g.Bombs[0].Trigger != 0 || p.HP != 2 {
		t.Fatal("同帧封圈应取消炸弹预警，不能提前淘汰玩家")
	}
}

func TestInputAckAndReconnect(t *testing.T) {
	l := New(nil)
	c := &realtime.Client{}
	c.ID = 1
	room := &table{Seats: []*seat{{member: member{ID: c.ID}, Online: true}}}
	l.playing[c.ID] = room
	g := newGame("story", room.Seats, 8, 1, true)
	room.game = g
	p := g.Players[0]
	g.Now = g.Started - 1
	l.Receive(c, []byte(`{"op":"input","dir":1,"seq":7}`), false)
	if p.Ack != 7 || p.AckTick != g.Now || p.Cell != p.To {
		t.Fatal("倒计时末帧应确认方向，下一帧才能移动")
	}
	g.step()
	if p.Start != p.AckTick+1 || p.To != p.Cell+1 {
		t.Fatal("移动应从确认后的第一帧开始")
	}
	l.Receive(c, []byte(`{"op":"input","dir":1,"seq":8,"action":"bomb"}`), false)
	if p.Ack != 8 || p.AckTick != g.Now || len(g.Bombs) != 1 {
		t.Fatal("方向不变的动作也要确认")
	}
	l.Receive(c, []byte(`{"op":"input","dir":-1,"seq":9}`), false)
	l.Receive(c, []byte(`{"op":"input","dir":4,"seq":10}`), false)
	if p.Ack != 9 || p.Dir != -1 {
		t.Fatal("同帧松开应覆盖前一条确认，非法方向不能覆盖确认")
	}

	l.offline(room, c.ID)
	if p.Ack != 0 || p.AckTick != 0 {
		t.Fatal("离线时应清空旧连接的确认")
	}
	room.Seats[0].Online, room.Paused = true, false
	l.Receive(c, []byte(`{"op":"input","dir":2,"seq":1}`), false)
	l.Receive(c, []byte(`{"op":"input","dir":-1,"seq":2}`), false)
	if p.Ack != 2 || p.AckTick != g.Now || p.Dir != -1 || p.Queued != 2 {
		t.Fatal("重连可重新编号，轻按后松开仍应保留已排队的方向")
	}
}

func TestEarlyTurnAtPillar(t *testing.T) {
	g := newGame("pvp", []*seat{{member: member{ID: 1}}}, 8, 1, false)
	g.Now, g.Phase = 100, "play"
	p := g.Players[0]
	start := p.Cell
	g.input(p, 1, "")
	g.movePlayers()
	g.input(p, 2, "")
	g.Now = p.Until
	g.movePlayers()
	if p.To != start+2 {
		t.Fatal("提前按住下方应沿原方向经过石柱")
	}
	g.Now = p.Until
	g.movePlayers()
	if p.To != start+2+width {
		t.Fatal("应在紧邻路口转弯")
	}
	p.stand(start)
	g.input(p, 1, "")
	g.movePlayers()
	g.input(p, 2, "")
	g.input(p, -1, "")
	g.Now = p.Until
	g.movePlayers()
	if p.To != start+1 {
		t.Fatal("松手后不应再自动前进")
	}
}

func TestChainReaction(t *testing.T) {
	const c = 6*width + 7
	g := newGame("story", []*seat{{member: member{ID: 1}}}, 8, 1, true)
	g.Now = 300
	g.Enemies = nil
	for i := range g.Grid {
		if i >= width && i < width*(height-1) && i%width != 0 && i%width != width-1 {
			g.Grid[i] = "."
		}
	}
	p := g.Players[0]
	p.stand(c)
	p.Cards = []string{"echo", "pulse", "frost"}
	g.Grid[c-2], g.Grid[c-5] = "!", "!"
	g.spawn("boss", c+1, 10)
	g.Bombs = []bomb{{Cell: c, Time: g.Now, Owner: p.ID, Power: 2}, {Cell: c + 2, Time: g.Now + 5, Owner: p.ID, Power: 2, Boosted: true}}
	g.explode()
	g.resolveDamage()
	if len(g.Bombs) != 0 || g.Enemies[0].HP != 6 || g.Enemies[0].Frozen != g.Now+15 || p.Score != 60 {
		t.Fatal("连锁爆炸应合并同帧伤害并应用冰冻")
	}
	if g.Grid[c-2] != "." || g.Grid[c-5] != "!" {
		t.Fatal("远处火药箱被提前引爆")
	}
	g.Now += 23
	g.explode()
	if g.Grid[c-5] != "." {
		t.Fatal("火药箱未在延迟后连锁引爆")
	}
}

func TestStoryAndEndlessDivergeAfterFloor12(t *testing.T) {
	for _, mode := range []string{"story", "endless"} {
		g := newGame(mode, []*seat{{member: member{ID: 1}}}, 8, 1, true)
		for floor := 1; floor <= 12; floor++ {
			if g.Floor != floor {
				t.Fatalf("%s 关卡推进到 %d，期望 %d", mode, g.Floor, floor)
			}
			g.Enemies = nil
			for range g.Until - g.Now {
				g.step()
			}
			if mode == "story" && floor == 12 {
				break
			}
			for range ticks * 30 {
				g.step()
			}
			if g.Phase != "draft" {
				t.Fatal("单人选卡不应超时")
			}
			g.choose(g.Players[0], 0)
		}
		if g.Cleared != 12 || mode == "story" && g.Phase != "over" || mode == "endless" && g.Floor != 13 {
			t.Fatalf("%s 第十二关结算错误 %s %d", mode, g.Phase, g.Floor)
		}
	}
}

func TestHumanHost(t *testing.T) {
	l := New(nil)
	a := &seat{member: member{ID: 1}, Online: true, Ready: true}
	b := &seat{member: member{ID: 2, Cat: 1}, Online: true}
	bot := &seat{member: member{ID: -1, Cat: 2, Bot: true}, Online: true, Ready: true}
	room := &table{listing: listing{Code: "123456", Mode: "pvp"}, Seats: []*seat{a, b, bot}, Host: 1}
	l.tables[room.Code] = room
	l.playing[1], l.playing[2] = room, room
	l.leave(1)
	if room.Host != 2 || !b.Ready {
		t.Fatal("下一名真人应接任房主")
	}
	l.leave(2)
	if len(l.tables) != 0 {
		t.Fatal("只剩陪练时房间应结束")
	}
}
