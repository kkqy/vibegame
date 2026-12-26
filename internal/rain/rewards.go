package rain

import (
	"fmt"
	"math"
	"slices"
)

func (s *run) collect(item string) {
	s.Bag[item]++
	s.Loot = appendUnique(s.Loot, item)
	if item == "heart" {
		for _, p := range s.Players {
			p.Max += 22
			if p.HP > 0 {
				p.HP += 22
			}
		}
	}
	relic := catalog.Relics[item]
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
func (s *run) offer(id, floor, rolls int) {
	items := []string{s.RNG.prize(floor, nil)}
	for range 2 {
		items = append(items, s.RNG.prize(0, items))
	}
	s.Offer = &offer{Player: id, Floor: floor, Rolls: rolls, Items: items, TTL: 900}
}

func (s *run) choose(pressed int) {
	o := s.Offer
	if o == nil {
		return
	}
	count := len(o.Items)
	if pressed&left != 0 {
		o.Cursor = (o.Cursor + count - 1) % count
	}
	if pressed&right != 0 {
		o.Cursor = (o.Cursor + 1) % count
	}
	if pressed&reroll != 0 && o.Rolls > 0 {
		s.offer(o.Player, o.Floor, o.Rolls-1)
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
	case pressed&(use|fire|jump) != 0 || o.TTL <= 0:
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
			q.HP = math.Ceil(q.Max / 2)
			q.Inv = 120
		}
		s.restore(q, q.Max*.25, true)
	}
	s.collect(s.RNG.prize(2, nil))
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
		p := s.player(e.Credit)
		if p == nil {
			for _, q := range s.Players {
				if q.living() {
					p = q
					break
				}
			}
			if p == nil {
				continue
			}
		}
		color := "#ff9f7b"
		if e.Boss {
			color = "#ffe39b"
		}
		s.effect("blast", e.point, color, "", e.Size*1.65, 0)
		s.Kills++
		p.Kills++
		if k := s.stage.Contract; k == 0 || k == 2 && p.Floor < 0 || k == 5 && e.Elite != 0 {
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
		if b["soda"] > 0 {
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

func (s *run) pickups() {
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
		if a.Age > 9 && (d < float64(108+80*b["magnet"]) || a.Age > 190 || s.Phase == "clear") {
			a.X += (p.X - a.X) * .19
			a.Y += (p.Y - a.Y) * .19
		}
		if d >= 19 {
			continue
		}
		if a.Type == "gold" {
			s.Gold += a.Value + b["stamp"]
			s.effect("coin", p.point, "#ffdb84", "", 0, 0)
			if b["compass"] > 0 && b["magnet"] > 0 {
				p.Skill = max(0, p.Skill-12)
			}
		} else {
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
		s.collect(s.RNG.prize(1, nil))
	}
}
