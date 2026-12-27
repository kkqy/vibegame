package bman

import (
	"slices"
	"testing"
	"time"

	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/testdb"
)

func TestTutorialRoute(t *testing.T) {
	for cat := range 4 {
		g := newGame("tutorial", []*seat{{member: member{ID: 1, Cat: cat}}}, 0, 1, true)
		p := g.Players[0]
		if g.Phase != "play" || g.Tutorial != "practice" || len(g.Enemies) != 0 || p.Inv != 0 || p.Shield != 0 {
			t.Fatal("练习应直接步行入场，没有敌人、护盾或保护时间")
		}
		advance := func(frame int) {
			for range frame - g.Now {
				g.step()
			}
		}
		// 从左上角向下，提前右转绕过石柱。贴住木箱放弹后走到顶，再右转上车。
		g.input(p, 2, "")
		advance(7)
		g.input(p, 1, "")
		advance(36)
		if p.Cell != 3*width+3 {
			t.Fatalf("猫 %d 没有走到木箱前", cat)
		}
		g.input(p, 0, "bomb")
		blast := g.Now + bombFuse
		advance(56)
		g.input(p, 1, "")
		advance(76)
		if p.Vehicle != "bike" || p.Cell != width+5 || g.Tutorial != "practice" {
			t.Fatal("仅拾取摩托不能算完成冲刺")
		}
		// 两种顺序都能完成。冲刺在先时，必须等到余火消失。
		if cat%2 == 0 {
			g.input(p, 3, "dash")
		}
		advance(blast + 12)
		if g.Grid[3*width+4] != "." || g.Phase != "play" || len(g.Fires) != 1 {
			t.Fatal("木箱已炸开，仍需躲开余火")
		}
		if cat%2 == 0 {
			if g.Tutorial != "ride" {
				t.Fatal("应记住已完成的摩托冲刺")
			}
		} else {
			g.step()
			if g.Phase != "play" {
				t.Fatal("没有使用冲刺，不能完成练习")
			}
			g.input(p, 3, "dash")
		}
		g.step()
		if g.Phase != "over" || g.Tutorial != "done" || p.Cell != corners[0] || p.HP != p.MaxHP ||
			len(g.Drops) != 0 || p.Score != 0 || g.Cleared != 0 {
			t.Fatalf("猫 %d 应无伤完成练习，不获得道具、得分或进度", cat)
		}
	}
}

func TestTutorialDashNeedsMovement(t *testing.T) {
	g := newGame("tutorial", []*seat{{member: member{ID: 1}}}, 0, 1, true)
	p := g.Players[0]
	g.input(p, 1, "dash")
	if g.Tutorial != "practice" || p.Cell != width+3 {
		t.Fatal("步行闪避不能算摩托冲刺")
	}
	for range 5 * ticks {
		g.step()
	}
	g.input(p, 1, "dash")
	if p.Vehicle != "bike" || p.Cell != width+5 || g.Tutorial != "practice" {
		t.Fatal("抵住断崖原地冲刺不能算成功")
	}
}

func TestDrivingRoute(t *testing.T) {
	for cat := range 4 {
		g := newGame("driving", []*seat{{member: member{ID: 1, Cat: cat}}}, 0, 1, true)
		p := g.Players[0]
		if p.Vehicle != "" || p.Shield != 0 || p.Inv != 0 || len(g.Vehicles) != 2 {
			t.Fatalf("猫 %d 应步行入场，在岛上取车", cat)
		}
		walk := func(dir int) {
			g.input(p, dir, "")
			for range 15 {
				g.step()
			}
			g.input(p, -1, "")
		}
		walk(1)
		g.input(p, -1, "bomb")
		if p.Vehicle != "drill" || len(g.Bombs) != 0 || g.Grid[p.Cell+1] != "+" {
			t.Fatal("应捡起钻头车，只能用钻头破箱")
		}
		g.input(p, 1, "dash")
		if p.Cell != width+3 || g.Grid[p.Cell] != "." || p.Score != 0 || len(g.Drops) > 0 {
			t.Fatal("钻开木箱应落在原位，不给分数和掉落")
		}
		ready := p.Dash
		walk(2)
		if p.Cell != 2*width+3 || p.Vehicle != "drill" {
			t.Fatal("钻头车应停在艇上，不能驶入水中或自动换乘")
		}
		g.input(p, -1, "ride")
		if p.Vehicle != "skiff" || p.Dash != ready || !slices.Equal(g.Vehicles, []drop{{p.Cell, "drill"}}) {
			t.Fatal("换乘应留下原车，保留技能冷却")
		}
		walk(2)
		g.input(p, 1, "dash")
		for g.Now < ready {
			g.step()
		}
		if p.Cell != 3*width+3 || g.Grid[p.Cell] != "~" || g.Phase != "play" {
			t.Fatal("普通移动和冷却中的冲刺都不能跨过断崖")
		}
		g.input(p, 1, "dash")
		g.step()
		if p.Cell != 3*width+5 || g.Phase != "over" || g.Cleared != 0 {
			t.Fatal("飞跃到星纹台后应结束练习，不解锁冒险进度")
		}
	}
}

func TestDodgeRoute(t *testing.T) {
	for cat := range 4 {
		seats := []*seat{{member: member{ID: 1, Cat: cat}}}
		g := newGame("dodge", seats, 0, 1, true)
		p := g.Players[0]
		for range 3 * ticks {
			g.step()
		}
		if g.Phase != "play" || g.Enemies[0].Cell != 2*width+4 || p.Inv != 0 || p.Shield != 0 {
			t.Fatal("读提示时果冻怪应在原地等候，玩家没有开局保护")
		}
		// 只向右走会撞上果冻怪，不能放弹清路。
		g.input(p, 1, "bomb")
		start := g.Now
		for range ticks {
			g.step()
		}
		if g.Tutorial != "dodge" || g.Phase != "over" || p.HP != 0 || p.Planted != 0 {
			t.Fatal("撞到怪物应结束本次闪避练习")
		}
		// 从起步到碰撞前的最后一帧，按住右并闪避一次都能安全到达。
		for delay := range g.Now - start {
			run := newGame("dodge", seats, 0, 1, true)
			me := run.Players[0]
			run.input(me, 1, "")
			for frame := range 2 * ticks {
				if frame == delay {
					run.input(me, 1, "dash")
				}
				run.step()
			}
			if run.Tutorial != "dodge" || run.Phase != "over" || me.HP != 1 || run.Grid[me.Cell] != "s" ||
				me.Score != 0 || me.Kills != 0 || run.Cleared != 0 {
				t.Fatalf("猫 %d 在第 %d 帧闪避后未无伤通过，或练习被计入进度", cat, delay)
			}
		}
	}
}

func TestLightPractice(t *testing.T) {
	for cat := range 4 {
		g := newGame("lights", []*seat{{member: member{ID: 1, Cat: cat}}}, 0, 1, true)
		p := g.Players[0]
		g.input(p, 1, "")
		for range ticks {
			g.step()
		}
		if g.Grid[p.Cell] != "s" || len(g.Lamps) != 2 || p.Shield != 0 || p.Vehicle != "" {
			t.Fatal("按住向右应步行停在星纹台前沿")
		}
		g.input(p, 3, "bomb")
		for range ticks {
			g.step()
		}
		if cat%2 == 0 {
			g.input(p, 0, "")
		}
		for range bombFuse - ticks {
			g.step()
		}
		if !g.Lamps[0].Lit || !g.Lamps[1].Lit || g.Enemies[0].HP != 1 {
			t.Fatal("一枚星纹炸弹应点亮两个斜角，断崖隔开首领")
		}
		if cat%2 != 0 {
			if p.HP != 0 || g.Phase != "over" || g.Tutorial != "lights" {
				t.Fatal("站在直线爆风中即使点灯也不能过关，重试仍是点灯练习")
			}
			continue
		}
		if g.Phase != "play" || p.Cell != width+1 {
			t.Fatal("拐弯后应留在安全格等待余火熄灭")
		}
		for range ticks {
			g.step()
		}
		if g.Phase != "over" || p.HP != 1 || p.Score != 0 || g.Cleared != 0 {
			t.Fatal("无伤完成点灯练习不计入闯关成绩")
		}
	}
}

func TestTutorialSeparateFromSavedGames(t *testing.T) {
	store := testdb.Open(t)
	a, _ := players(t, store)
	l := loadLobby(t, store)
	old := &table{listing: listing{Code: "203001", Mode: "story"}, Solo: true, Paused: true,
		Seats: []*seat{{member: member{ID: a.ID}}}}
	l.tables[old.Code] = old
	l.begin(old, 4)
	c := &realtime.Client{User: a.User}
	send := func(data string) { l.Receive(c, []byte(data), false) }
	send(`{"op":"tutorial","cat":1}`)
	r := l.playing[a.ID]
	if r == nil || !r.Solo || r.Mode != "story" || r.game.Floor != 1 || r.active() || slices.Contains(modes, "tutorial") {
		t.Fatal("练习不能作为公共房间、联机模式或可继续的存档")
	}
	send(`{"op":"pause"}`)
	send(`{"op":"save"}`)
	if !r.Paused || l.playing[a.ID] != r || len(loadLobby(t, store).tables) != 1 {
		t.Fatal("暂停或请求保存不能产生练习存档")
	}
	send(`{"op":"pause"}`)
	send(`{"op":"input","dir":-1,"action":"bomb"}`)
	for range bombFuse {
		l.Tick(time.Now())
	}
	if r.game.Tutorial != "hit" || r.game.Phase != "over" || r.game.Players[0].HP != 3 || r.saving != nil {
		t.Fatal("雪团练习中也应在第一次受伤后结束")
	}
	send(`{"op":"leave"}`)
	send(`{"op":"tutorial","cat":1}`)
	if retry := l.playing[a.ID]; retry == nil || retry == r || retry.game.Tutorial != "practice" {
		t.Fatal("重试应从一场全新的练习开始")
	}
	send(`{"op":"leave"}`)
	send(`{"op":"dodge","cat":1}`)
	dodge := l.playing[a.ID]
	if dodge == nil || !dodge.Solo || dodge.active() || dodge.game.Tutorial != "dodge" {
		t.Fatal("闪避练习不占用存档")
	}
	send(`{"op":"input","dir":1,"action":"dash"}`)
	for range ticks {
		l.Tick(time.Now())
	}
	if dodge.game.Phase != "over" || dodge.game.Players[0].HP == 0 || dodge.saving != nil {
		t.Fatal("穿过果冻怪应完成练习且不写入进度")
	}
	send(`{"op":"leave"}`)
	send(`{"op":"driving","cat":1}`)
	if drive := l.playing[a.ID]; drive == nil || !drive.Solo || drive.active() || drive.game.Tutorial != "driving" {
		t.Fatal("载具练习也不占用存档或公开房间")
	}
	l.Disconnect(c)
	if l.playing[a.ID] != nil || len(l.tables) != 1 || l.tables[old.Code] != old {
		t.Fatal("断线应只清除本次练习")
	}
	restored := loadLobby(t, store)
	if len(restored.tables) != 1 || restored.tables[old.Code] == nil || restored.tables[old.Code].game.Floor != 4 {
		t.Fatal("原有存档应完好")
	}
	if stats, err := restored.stats(a.ID); err != nil || stats != (Stats{}) {
		t.Fatal("练习不计进度与排名", stats, err)
	}
	var count int
	if err := store.DB().QueryRow("SELECT count(*) FROM game_records WHERE game_id='bman'").Scan(&count); err != nil || count != 0 {
		t.Fatal("练习不记战绩", count, err)
	}
}
