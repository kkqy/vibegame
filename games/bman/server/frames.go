package bman

import (
	"bytes"
	"slices"

	"github.com/kkqy/vibegame/internal/realtime"
)

// 只保存上次广播时的值。角色、物品和事件都会在原有位置修改。
type frameBase struct {
	game
	players                []player
	enemies                []enemy
	bombs, fires, warnings []byte
}

func (t *table) frameDue() bool {
	g := t.game
	if g.Speed > 0 || t.previous == nil || g.Now%ticks == 0 {
		return true
	}
	if g.Phase == "draft" {
		return g.Now%6 == 0
	}
	// 拾车会立刻改变下一格的速度和通行条件，和输入确认一样提前广播。
	return g.Now-t.previous.Now >= 2 || len(g.Vehicles) < len(t.previous.Vehicles) || g.Phase == "play" && slices.ContainsFunc(g.Players, func(p *player) bool {
		return p.Ack > 0 && p.AckTick == g.Now-1
	})
}

func frameValue[T comparable](d map[string]any, key string, prev *T, value T) {
	if *prev != value {
		*prev = value
		d[key] = value
	}
}

func updateList[T comparable](prev *[]T, value []T) bool {
	if (*prev == nil) == (value == nil) && slices.Equal(*prev, value) {
		return false
	}
	*prev = slices.Clone(value)
	return true
}

func frameList[T comparable](d map[string]any, key string, prev *[]T, value []T) {
	if updateList(prev, value) {
		d[key] = value
	}
}

// 炸弹、火焰和预警包含嵌套的范围列表，按实际发出的字段比较。
func frameArea(d map[string]any, key string, old *[]byte, value any) {
	data := realtime.JSON(value)
	if !bytes.Equal(*old, data) {
		*old = data
		d[key] = value
	}
}

func frameActors[T any](items []*T, prev *[]T, update func(*T, *T) any) any {
	if len(items) != len(*prev) {
		*prev = make([]T, len(items))
		for i, item := range items {
			update(&(*prev)[i], item)
		}
		return items
	}
	var changed []any
	for i, item := range items {
		patch := update(&(*prev)[i], item)
		if patch == nil {
			continue
		}
		if changed == nil {
			// 同位置且内容未变的角色用 null 占位。
			changed = make([]any, len(items))
		}
		changed[i] = patch
	}
	if changed == nil {
		return nil
	}
	return changed
}

func updatePlayer(old, p *player) any {
	cards := updateList(&old.Cards, p.Cards)
	options := updateList(&old.Options, p.Options)
	if !cards && !options && old.member == p.member && old.Chosen == p.Chosen && len(old.Skipped) == len(p.Skipped) {
		if old.actor == p.actor && old.playerState == p.playerState {
			return nil
		}
		// 只拆高频变化的字段。其余状态有变就发带 id 的完整玩家，按位置整体替换。
		d := make(map[string]any)
		frameValue(d, "cell", &old.Cell, p.Cell)
		frameValue(d, "to", &old.To, p.To)
		frameValue(d, "start", &old.Start, p.Start)
		frameValue(d, "until", &old.Until, p.Until)
		frameValue(d, "face", &old.Face, p.Face)
		frameValue(d, "dir", &old.Dir, p.Dir)
		frameValue(d, "queued", &old.Queued, p.Queued)
		frameValue(d, "ack", &old.Ack, p.Ack)
		frameValue(d, "ackTick", &old.AckTick, p.AckTick)
		frameValue(d, "score", &old.Score, p.Score)
		frameValue(d, "stars", &old.Stars, p.Stars)
		frameValue(d, "kills", &old.Kills, p.Kills)
		frameValue(d, "planted", &old.Planted, p.Planted)
		frameValue(d, "boost", &old.Boost, p.Boost)

		if old.actor == p.actor && old.playerState == p.playerState {
			return d
		}
	}
	old.actor, old.member, old.playerState = p.actor, p.member, p.playerState
	old.Chosen, old.Skipped = p.Chosen, p.Skipped
	return p
}

func updateEnemy(old, e *enemy) any {
	if *old == *e {
		return nil
	}
	*old = *e
	return e
}

func (t *table) gameFrame() map[string]any {
	g := t.game
	full := t.previous == nil || g.realTick()%ticks == 0
	if t.previous == nil {
		t.previous = &frameBase{}
	}
	s := t.previous
	d := make(map[string]any)
	full = full || s.Phase != g.Phase || s.Floor != g.Floor || s.Round != g.Round || s.Tutorial != g.Tutorial || s.Speed != g.Speed
	s.Phase, s.Floor, s.Round, s.Tutorial, s.Speed = g.Phase, g.Floor, g.Round, g.Tutorial, g.Speed
	frameValue(d, "mode", &s.Mode, g.Mode)
	frameValue(d, "rng", &s.RNG, g.RNG)
	frameValue(d, "cleared", &s.Cleared, g.Cleared)
	frameValue(d, "chapter", &s.Chapter, g.Chapter)
	frameValue(d, "modifier", &s.Modifier, g.Modifier)
	frameValue(d, "now", &s.Now, g.Now)
	frameValue(d, "until", &s.Until, g.Until)
	frameValue(d, "started", &s.Started, g.Started)
	frameValue(d, "elapsed", &s.Elapsed, g.Elapsed)
	frameValue(d, "winner", &s.Winner, g.Winner)
	frameValue(d, "draws", &s.Draws, g.Draws)
	frameValue(d, "ring", &s.Ring, g.Ring)
	frameValue(d, "nextRing", &s.NextRing, g.NextRing)
	frameValue(d, "nextSky", &s.NextSky, g.NextSky)
	frameValue(d, "solo", &s.Solo, g.Solo)
	frameValue(d, "grid", &s.Grid, g.Grid)
	frameValue(d, "serial", &s.Serial, g.Serial)
	frameList(d, "gates", &s.Gates, g.Gates)
	frameList(d, "lamps", &s.Lamps, g.Lamps)
	frameList(d, "drops", &s.Drops, g.Drops)
	frameList(d, "vehicles", &s.Vehicles, g.Vehicles)
	frameArea(d, "bombs", &s.bombs, g.Bombs)
	frameArea(d, "fires", &s.fires, g.Fires)
	frameArea(d, "warnings", &s.warnings, g.Warnings)

	if players := frameActors(g.Players, &s.players, updatePlayer); players != nil {
		if g.Mode == "pvp" && len(g.Players) <= 2 {
			players = g.Players
		}
		d["players"] = players
	}
	if enemies := frameActors(g.Enemies, &s.enemies, updateEnemy); enemies != nil {
		d["enemies"] = enemies
	}
	packet := map[string]any{"type": "frame", "state": d}
	if !slices.Equal(s.Events, g.Events) {
		// 事件只从队首过期。保留上一帧仍有效的末尾，哪怕本帧没有新事件。
		added := g.Events
		if len(added) > 0 {
			if i := slices.Index(s.Events, added[0]); i >= 0 {
				keep := len(s.Events) - i
				packet["keepEvents"] = keep
				added = added[keep:]
			}
		}
		d["events"] = added
		s.Events = append(s.Events[:0], g.Events...)
	}
	if full {
		return map[string]any{"type": "game", "state": g}
	}
	return packet
}
