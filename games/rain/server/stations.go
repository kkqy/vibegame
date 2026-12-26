package rain

import (
	"fmt"
	"math"
	"slices"
)

func (s *run) stationGoal() int {
	if s.Detour != 0 {
		return 0
	}
	if s.Depth == 1 {
		return 1
	}
	return 2
}

func (s *run) beginJob(index int) {
	w := &s.Station
	if w.Active >= 0 {
		s.hint("请先完成当前邮站任务")
		return
	}
	o := s.stage.Sites[index]
	w.Active, w.Signal = index, 0
	s.effect("ring", o.point, "#74ffde", "", 86, 0)
	switch o.Value {
	case 0:
		s.notify("留在信号圈内 10 秒 · 离开时进度保留", "#88ffe6", 245)
	case 1:
		kind := []int{4, 5, 10, 14, 15}[s.RNG.index(5)]
		thief := s.spawn(kind, o.X+126, o.Y-83, false, true)
		thief.Max = math.Ceil(thief.Max * 2.45)
		thief.HP = thief.Max
		thief.Size += 3
		w.Target = thief.ID
		s.notify("追回邮袋 · 击败头顶有信封的精英", "#ffda8a", 226)
	case 2:
		w.Marks = []point{{o.X - 67, o.Y - 18}}
		for _, v := range s.stage.Ground {
			if v.Y < o.Y && math.Abs(v.X+v.W/2-o.X) < 119 && v.Kind != "ground" {
				dx := 33.0
				if v.X > o.X-70 {
					dx = -33
				}
				w.Marks = append(w.Marks, point{v.X + v.W/2 + dx, v.Y - 26})
				if len(w.Marks) == 3 {
					break
				}
			}
		}
		s.notify("收集三枚邮戳 · 看看上方的平台", "#ffda8a", 210)
	}
}

func (s *run) advanceJobs(allies []*player) {
	m := s.stage
	if task := s.Express; task != nil {
		route := m.Express
		ring := route.Rings[task.Next]
		if s.T > task.Until {
			s.Express = nil
			s.notify("专递超时 · 回到萤火旗可重试", "#ffe899", 185)
		} else {
			for _, p := range allies {
				if !p.near(ring, 27, 30) {
					continue
				}
				p.CD = 0
				p.Jumps = max(1, p.Jumps)
				task.Next++
				s.effect("ring", ring, "#ffdf6d", fmt.Sprintf("%d / %d", task.Next, len(route.Rings)), 32, 0)
				if task.Next == len(route.Rings) {
					kind := m.Sites[route.Site].Value
					s.Found = append(s.Found, route.Site)
					s.Stats.Races |= 1 << kind
					s.Express = nil
					s.collect(s.RNG.prize(2, nil))
					s.notify("萤火专递 · "+catalog.ExpressRoutes[kind].Title+"送达", "#ffdd8d", 245)
				}
				break
			}
		}
	}
	if len(allies) == 0 || s.Phase != "roam" {
		return
	}
	if !s.Relay && slices.ContainsFunc(allies, func(p *player) bool { return math.Abs(p.X-m.Goal) < 255 }) {
		s.Relay = true
		s.notify("引路灯已接通 · 高台可往返起点", "#a1eae0", 185)
	}
	for i, v := range m.Patrols {
		if slices.Contains(s.Alerted, i) || !slices.ContainsFunc(allies, func(p *player) bool { return p.near(v.point, 335, 302) }) {
			continue
		}
		s.Alerted = append(s.Alerted, i)
		if flying(v.Kind) {
			v.Y -= 75
		}
		s.spawn(v.Kind, v.X, v.Y, false, false)
	}
	w := &s.Station
	if w.Active < 0 {
		return
	}
	o := m.Sites[w.Active]
	switch o.Value {
	case 0:
		i := slices.IndexFunc(allies, func(p *player) bool { return p.near(o.point, 111, 100) })
		if i < 0 {
			return
		}
		if w.Signal%153 == 0 {
			s.spawnNear(allies[i], false)
			s.spawn(1, o.X+float64(2*(w.Signal%2)-1)*137, o.Y-60, false, false)
		}
		w.Signal++
		if w.Signal < 600 {
			return
		}
	case 1:
		if slices.ContainsFunc(s.Foes, func(e *enemy) bool { return e.ID == w.Target && e.HP > 0 }) {
			return
		}
	case 2:
		w.Marks = slices.DeleteFunc(w.Marks, func(mark point) bool {
			if !slices.ContainsFunc(allies, func(p *player) bool { return mark.near(point{p.X, p.Y - 13}, 21, 25) }) {
				return false
			}
			s.effect("coin", mark, "#ffcf52", "", 0, 0)
			s.effect("ring", mark, "#ffde83", "邮戳", 26, 0)
			return true
		})
		if len(w.Marks) > 0 {
			return
		}
	}
	w.Lit++
	if s.Bag["moss"] > 0 {
		for _, p := range allies {
			s.restore(p, p.Max*.18*float64(s.Bag["moss"]), true)
		}
	}
	s.Found = append(s.Found, w.Active)
	w.Active, w.Target = -1, -1
	s.Gold += s.cost(18)
	text := "邮站点亮 · 再接通一座邮站"
	if w.Lit == 3 {
		s.collect(s.RNG.prize(2, nil))
		text = "全线点亮 · 额外获得史诗以上遗物"
	} else if w.Lit >= s.stationGoal() {
		text = "邮路接通 · 可以去敲响渡口大钟了"
	}
	s.effect("loot", o.point, "#8affe5", "邮路接通", 0, 0)
	s.notify(text, "#98ffdd", 241)
}
