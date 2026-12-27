package rain

import (
	"fmt"
	"math"
	"slices"
)

func (s *run) collect(item string) {
	s.Bag[item]++
	// 图鉴记录拿过的种类，背包按最近一次拾取的顺序排列。
	if previous := slices.Index(s.Loot, item); previous >= 0 {
		s.Loot = slices.Delete(s.Loot, previous, previous+1)
	}
	s.Loot = append(s.Loot, item)
	if item == "heart" {
		for _, p := range s.Players {
			p.Max += 22
			if p.HP > 0 {
				p.HP += 22
			}
		}
	}
	relic := catalog.Relics[item]
	switch item {
	case "leech":
		relic.Description = fmt.Sprintf("伤害的 %d%% 转为生命", 2*s.Bag[item])
		if s.leechLimited() {
			relic.Description += "，每击最多按基础威力的 1.5 倍计算"
		}
	case "frost":
		relic.Description = fmt.Sprintf("弹道或双刃使潮兽减速 %d 秒，守卫免疫", s.Bag[item])
	case "ember":
		relic.Description = fmt.Sprintf("弹道或双刃点燃敌人，每秒造成 %d 点伤害", 12*s.Bag[item])
	case "storm":
		interval := 4
		if s.Bag["battery"] > 0 {
			interval = 2
		}
		relic.Description = fmt.Sprintf("弹道或双刃每命中 %d 次，电击附近其他敌人，基础伤害 %d", interval, 36*s.Bag[item])
	case "harpoon":
		relic.Description = fmt.Sprintf("弹道或双刃每命中 7 次，射出穿透长矛，基础伤害 %d", 53*s.Bag[item])
	case "hammer":
		if s.Bag[item] > 1 {
			relic.Description = fmt.Sprintf("命中后生命低于 %d%% 时直接击破", min(25, 10*s.Bag[item]))
		}
	case "glass":
		if s.Bag[item] == catalog.RewardCaps[item] {
			relic.Description = "暴击率达到 100%"
		}
	case "pearl":
		if amount := s.pearlCharge(); amount == 60 {
			relic.Description = "每 8 秒补足 60 点护盾"
		} else {
			relic.Description = fmt.Sprintf("每 8 秒补充 %d 点护盾，上限 60", amount)
		}
		if s.Bag["plate"] > 0 {
			relic.Description += "（含铁壁）"
		}
	}
	if limit := s.relicLimit(item); limit > 0 && s.Bag[item] > limit {
		relic.Description = "已达上限，效果不再叠加"
	}
	color := catalog.Gems[relic.Grade]
	s.notify("获得「"+relic.Name+"」 · "+relic.Description, color, 243)
	for _, p := range s.living() {
		s.effect("loot", p.point, color, relic.Name, 0, 0)
	}
	for _, pair := range catalog.Combos {
		if s.Bag[pair[1]] == 0 || s.Bag[pair[2]] == 0 || slices.Contains(s.Stats.Combos, pair[0]) {
			continue
		}
		s.Stats.Combos = append(s.Stats.Combos, pair[0])
		s.notify("组合「"+pair[0]+"」 · "+pair[3], "#ffd273", 310)
	}
}

func (s *run) relicLimit(item string) int {
	if item == "pearl" && s.Bag["plate"] > 0 {
		return 2
	}
	return catalog.RewardCaps[item]
}

// 只筛选新抽取的奖励。商店、隐秘邮袋和已经展示的选项保留原物品。
func (s *run) reward(floor int, avoid ...string) string {
	for item := range catalog.RewardCaps {
		if s.Bag[item] >= s.relicLimit(item) {
			avoid = append(avoid, item)
		}
	}
	return s.RNG.prize(floor, avoid)
}

func (s *run) offer(id, floor, rolls int) {
	items := []string{s.reward(floor)}
	for range 2 {
		items = append(items, s.reward(0, items...))
	}
	s.Offer = &offer{Player: id, Floor: floor, Rolls: rolls, Items: items, TTL: 900}
}

func (s *run) choose(pressed int) {
	o := s.Offer
	if o == nil {
		return
	}
	count := len(o.Items)
	// 只响应看见选项后发出的指令。开箱前后的跑跳和射击可能在选项出现后才送达。
	if position := (pressed & cursorMask) / cursorUnit; position != 0 && position <= count {
		o.Cursor = position - 1
	}
	if pressed&reroll != 0 && o.Rolls > 0 {
		s.offer(o.Player, o.Floor, o.Rolls-1)
		return
	}
	if pressed&refine != 0 {
		price := 630 + 66*(s.Depth-6)
		if s.Mode != "endless" || s.Depth < 6 || s.RefinedDepth == s.Depth || o.Floor != 1 || o.Rolls != 0 || s.Gold < price {
			return
		}
		s.Gold -= price
		s.RefinedDepth = s.Depth
		s.offer(o.Player, 2, 0)
		if len(s.Players) > 1 {
			s.hint(fmt.Sprintf("%dP 精选重抽 · 全队花费 %d 贝币", o.Player+1, price))
		}
		return
	}
	index := -1
	switch {
	case pressed&one != 0:
		index = 0
	case pressed&two != 0:
		index = 1
	case pressed&three != 0:
		index = 2
	case pressed&confirm != 0 || o.TTL <= 0:
		index = o.Cursor
	}
	if index < 0 || index >= count {
		return
	}
	s.collect(o.Items[index])
	if o.Tide {
		s.Tide = o.Items[index]
		t := catalog.Tides[s.Tide]
		s.notify("转入"+t[0]+" · "+t[1], "#ffdd8d", 360)
	}
	if o.Letter != nil {
		s.Replies = appendUnique(s.Replies, *o.Letter*2+index)
		s.notify(catalog.Replies[*o.Letter][index].Text, "#fff2bd", 480)
	}
	s.Offer = nil
}

func (s *run) clearBoss(e *enemy, p *player) {
	s.Foes, s.Bullets, s.Dangers = []*enemy{}, []*bullet{}, []*danger{}
	s.Phase = "clear"
	for _, q := range s.Players {
		if q.Online {
			s.Stats.Mastery = appendUnique(s.Stats.Mastery, q.Hero)
		}
	}
	if s.Black {
		s.Stats.Sails++
	}
	message := "再次敲钟即可启程"
	if slices.ContainsFunc(s.stage.Sites, func(o site) bool { return o.Kind == "sail" }) {
		message = "敲钟启程，或到左侧高台选择黑帆航线"
	}
	s.notify(catalog.Regions[e.Kind].Boss+" 已击败 · "+message, "#86ffdf", 350)
	for _, q := range s.Players {
		if q.HP == 0 {
			s.revive(q, math.Ceil(q.Max/2), 120)
		}
		s.restore(q, q.Max*.25, true)
	}
	s.collect(s.reward(2))
	if s.Mode == "endless" && s.stage.Region == 8 {
		pool := slices.DeleteFunc(slices.Clone(catalog.TideKeys), func(k string) bool { return k == s.Tide })
		var items []string
		for range 3 {
			i := s.RNG.index(len(pool))
			items = append(items, pool[i])
			pool = slices.Delete(pool, i, i+1)
		}
		if !p.living() {
			p = s.living()[0]
		}
		s.Offer = &offer{Player: p.ID, Tide: true, Items: items, TTL: 1500}
	}
}
func (s *run) reap() {
	var dead []*enemy
	guardians := 0
	for _, e := range s.Foes {
		if e.HP <= 0 {
			dead = append(dead, e)
		}
		if e.Boss {
			guardians++
		}
	}
	if len(dead) == 0 {
		return
	}
	s.Foes = slices.DeleteFunc(s.Foes, func(e *enemy) bool { return e.HP <= 0 })
	b := s.Bag
	for _, e := range dead {
		// 没人命中的引信鱼自爆只计入全队。击破连锁仍由离它最近的队员施放。
		personal := e.Credit >= 0
		p := s.player(e.Credit)
		if p == nil {
			allies := s.living()
			if len(allies) == 0 {
				continue
			}
			p = allies[0]
			if !personal {
				p = closest(e.point, allies)
			}
		}
		color := "#ff9f7b"
		if e.Boss {
			color = "#ffe39b"
		}
		s.effect("blast", e.point, color, "", e.Size*1.65, 0)
		s.Kills++
		if personal {
			p.Kills++
			if s.stage.Contract == 2 && p.Floor < 0 {
				s.Quest++
			}
		}
		if k := s.stage.Contract; k == 0 || k == 5 && e.Elite != 0 {
			s.Quest++
		}
		if e.Elite != 0 {
			s.Stats.Elite++
			if b["moss"] > 0 {
				for _, ally := range s.Players {
					s.restore(ally, ally.Max*.18*float64(b["moss"]), true)
				}
			}
		}
		interval := 6
		if b["stamp"] != 0 {
			interval = 3
		}
		if b["bounty"] != 0 && s.Kills%interval == 0 {
			s.Gold += 8 * b["bounty"]
			s.effect("coin", p.point, "#ffda72", fmt.Sprintf("悬赏 +%d", 8*b["bounty"]), 0, 0)
		}
		if b["shoal"] > 0 {
			if target := s.nearest(e.point, 330, 0); target != nil {
				for i := -1; i <= 1; i++ {
					s.bullet(p.ID, e.point, aim(e.point, target, 1)+float64(i)*.54, 278, float64(24*b["shoal"]), "feather", "#c9ffff", 80, 0, 4, .095)
				}
			}
		}
		if !e.Boss {
			s.Bestiary = appendUnique(s.Bestiary, e.Kind)
		}
		xp, gold, hp := 10.0, 0, 13
		switch {
		case e.Boss:
			xp, gold, hp = 72, 45, 40
		case e.Elite != 0:
			xp, gold = 24, 12
			if s.stage.Weather == 6 {
				gold = 24
			}
		default:
			gold = 4 + s.RNG.index(3)
		}
		s.XP += int(round(xp * (1 + .15*float64(b["note"]))))
		amount := float64(s.cost(gold))
		if s.stage.Weather == 3 {
			amount *= 1.5
		}
		if e.Elite != 0 && s.Tide == "map" {
			amount *= 2
		}
		s.Drops = append(s.Drops, pickup{point: point{e.X, e.Y - 8}, ID: s.nextID(), Type: "gold", Value: int(round(amount))})
		if s.RNG.roll() < .16 || e.Elite != 0 || e.Boss {
			s.Drops = append(s.Drops, pickup{point: point{e.X + 11, e.Y - 7}, ID: s.nextID(), Type: "hp", Value: hp})
		}
		if personal && b["soda"] > 0 {
			s.restore(p, float64(b["soda"]), false)
		}
		if b["fuse"] > 0 {
			mult := 1.0
			if b["prism"] > 0 {
				mult = 1.5
			}
			s.burst(p, e.point, 58*mult, float64(30*b["fuse"])*mult, "#ffa56a", 0)
		}
		if s.Rule == 3 && !e.Boss && s.Phase != "clear" {
			s.burst(p, e.point, 59, 34, "#ffcf71", 0)
			s.danger("pulse", e.point, 53, 51, 15, 6, -1)
		}
		if !e.Boss && e.Kind == 9 && s.Phase != "clear" {
			s.spawn(0, e.X-13, e.Y, false, false)
			s.spawn(0, e.X+13, e.Y, false, false)
		}
		if e.Boss {
			s.Bosses++
			guardians--
			if guardians > 0 {
				s.notify(catalog.Regions[e.Kind].Boss+" 已击败 · 还有一名守卫", "#a3f5ef", 185)
				continue
			}
			s.clearBoss(e, p)
		}
	}
	for s.XP >= 32+s.Level*14 {
		s.XP -= 32 + s.Level*14
		s.Level++
		for _, p := range s.Players {
			p.Max += 6
			s.restore(p, 12+float64(b["cross"])*p.Max*.25, true)
			s.effect("ring", p.point, catalog.Heroes[p.Hero].Light, "", 46, 0)
		}
		s.notify(fmt.Sprintf("全队升至 %d 级 · 生命上限 +6 · 基础伤害 +11%%", s.Level), "#94ffdb", 185)
	}
}

func (s *run) pickups(departing bool) {
	const reach = 19.0
	allies := s.living()
	if len(allies) == 0 {
		return
	}
	b := s.Bag
	for i := range s.Drops {
		a := &s.Drops[i]
		a.Age++
		p := closest(a.point, allies)
		d := a.distance(p.point)
		if !departing && d >= reach {
			if a.Age > 9 && (d < float64(108+80*b["magnet"]) || a.Age > 190 || s.Phase == "clear") {
				a.X += (p.X - a.X) * .19
				a.Y += (p.Y - a.Y) * .19
			}
			continue
		}
		if a.Type == "gold" {
			s.Gold += a.Value + b["stamp"]
			s.effect("coin", p.point, "#ffdb84", "", 0, 0)
			if b["compass"] > 0 && b["magnet"] > 0 {
				p.Skill = max(0, p.Skill-12)
			}
		} else {
			// 最近的人用不上生命球时，才让给同样伸手可及的伤员。
			canShield := s.Tide == "vial" && p.Shield < 80 || b["compass"] > 0 && p.Shield < 60
			if d < reach && p.HP == p.Max && !canShield {
				best := reach
				for _, q := range allies {
					if q.HP == q.Max {
						continue
					}
					if gap := a.distance(q.point); gap < best {
						best, p = gap, q
					}
				}
			}
			s.restore(p, float64(a.Value), true)
			if b["compass"] > 0 {
				p.shield(float64(5*b["compass"]), 60)
			}
		}
		a.Age = 999
	}
	s.Drops = slices.DeleteFunc(s.Drops, func(a pickup) bool { return a.Age >= 999 })
	c := catalog.Contracts[s.stage.Contract]
	if s.Quest >= c.Goal && s.Charge == 0 {
		s.Charge = 1
		s.Gold += s.cost(30)
		s.notify(fmt.Sprintf("委托完成 · %s · 获得 %d 枚贝币", c.Name, s.cost(30)), "#99ffeb", 247)
		s.collect(s.reward(1))
	}
}
