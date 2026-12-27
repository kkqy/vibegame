package bman

import (
	"slices"
	"testing"
)

func TestEndlessRush(t *testing.T) {
	for _, tc := range []struct {
		floor int
		kind  string
		mod   string
		steps int
	}{{9, "bat", "rush", 8}, {12, "bat", "rush", 7}, {60, "boss", "rush", 7}, {60, "boss", "rain", 8}} {
		g := newGame("endless", []*seat{{member: member{ID: 1}}}, 8, tc.floor, true)
		g.Now, g.Modifier = g.Started, tc.mod
		g.Enemies = nil
		g.spawn(tc.kind, 6*width+7, 6)
		e := g.Enemies[0]
		e.Move = g.Now
		g.monsters()
		if e.Until-g.Now != tc.steps {
			t.Fatalf("第 %d 关 %s 的 %s 移动用时 %d 帧", tc.floor, tc.mod, tc.kind, e.Until-g.Now)
		}
		if tc.kind == "boss" {
			g.Now, e.Attack = e.Until, e.Until
			g.monsters()
			if e.Attack != g.Now+130 {
				t.Fatal("疾行不应改变首领施法间隔")
			}
		}
	}
}

func TestEndlessTreasure(t *testing.T) {
	g := newGame("endless", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}}, 8, 10, false)
	p, teammate := g.Players[0], g.Players[1]
	p.Cards = []string{"greed"}
	const c = 6*width + 7
	teammate.stand(c)
	for _, tc := range []struct {
		mod   string
		owner *player
	}{{"rush", p}, {"rich", teammate}, {"rich", nil}, {"rich", p}} {
		// 同一次约 79% 的判定，仅同时拥有幸运金鱼与星屑宝藏时必掉。
		g.Modifier, g.RNG, g.Grid[c] = tc.mod, 1420, "+"
		g.reveal([]int{c}, tc.owner)
		if len(g.Drops) != bonus(tc.mod == "rich" && tc.owner == p) {
			t.Fatalf("%s 拆箱掉落异常：%v", tc.mod, g.Drops)
		}
	}
	before := teammate.Score
	g.collect()
	if len(g.Drops) != 0 || teammate.Score-before != 25 {
		t.Fatal("拆箱的金鱼加成不应抢走队友脚下的道具")
	}
}

func TestEndlessSky(t *testing.T) {
	for _, level := range []struct {
		floor int
		seed  uint32
	}{{9, 8}, {10, 520}, {40, 2000}} { // 依次抽到坠星雨、星屑宝藏和疾行怪群。
		g := newGame("endless", []*seat{{member: member{ID: 1}}}, level.seed, level.floor, true)
		g.Now = g.Started + 8*ticks
		if g.NextSky != g.Now {
			t.Fatalf("第 %d 关 %s 的单格落星仍应在第 8 秒预警", level.floor, g.Modifier)
		}
		g.hazards()
		if len(g.Warnings) != 1 || g.Warnings[0].Time != g.Now+40 || !slices.Equal(g.Warnings[0].Cells, []int{corners[0]}) {
			t.Fatalf("第 %d 关 %s 应保留单格落星", level.floor, g.Modifier)
		}
	}

	// 两名队员同格，第三人在右侧，倒下的第四人不会引来落星。
	g := newGame("endless", []*seat{{member: member{ID: 1}}, {member: member{ID: 2}}, {member: member{ID: 3}}, {member: member{ID: 4}}}, 8, 10, false)
	g.Now = g.Started + 4*ticks - 1
	g.hazards()
	if len(g.Warnings) != 0 {
		t.Fatal("十字落星不应早于第 4 秒预警")
	}
	g.Now++
	const c = 6*width + 6
	g.Grid[c], g.Grid[c+1], g.Grid[c-width], g.Grid[c+width+1] = ".", "=", "g", "."
	g.Grid[c-1], g.Grid[c+2], g.Grid[c+width], g.Grid[c-width+1] = "#", "_", "~", "+"
	g.Players[0].stand(c)
	g.Players[1].stand(c)
	g.Players[2].stand(c + 1)
	g.Players[3].HP = 0
	g.Bombs = []bomb{{Cell: c + width + 1, Owner: 3, Time: g.Now + 60, Power: 2}}
	g.hazards()
	want := []int{c, c - width, c + 1, c + width + 1}
	if len(g.Warnings) != 1 || !slices.Equal(g.Warnings[0].Cells, want) || g.Warnings[0].Time != g.Now+48 || g.NextSky != g.Now+190 {
		t.Fatalf("十字落星应合并重叠区域、避开障碍并保持原间隔：%v", g.Warnings)
	}
	g.forecast()
	if g.Bombs[0].Trigger != g.Now+48 {
		t.Fatal("十字边缘的炸弹应提前显示连锁时间")
	}
	g.Now += 47
	g.explode()
	if len(g.Fires) != 0 {
		t.Fatal("预警结束前不应起火")
	}
	g.Now++
	g.explode()
	if len(g.Bombs) != 0 || len(g.Fires) != 2 || g.Fires[0].Owner != -1 || !slices.Equal(g.Fires[0].Cells, want) || g.Fires[1].Owner != 3 {
		t.Fatal("落星应按预警范围引爆炸弹，连锁爆风仍归放弹队员")
	}
}
