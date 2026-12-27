package rain

import (
	"fmt"
	"math"
	"slices"
	"unicode/utf16"
)

type platform struct {
	point
	W    float64 `json:"w"`
	Kind string  `json:"kind"`
}

type site struct {
	point
	Kind  string `json:"kind"`
	Item  string `json:"item,omitempty"`
	Value int    `json:"value"`
}

type vault struct {
	point
	Lights int `json:"lights"`
}

type patrol struct {
	point
	Kind int `json:"kind"`
}

type route struct {
	Site  int     `json:"site"`
	Rings []point `json:"rings"`
}

type stage struct {
	Seed     uint32     `json:"seed"`
	Region   int        `json:"region"`
	Weather  int        `json:"weather"`
	Contract int        `json:"contract"`
	Hidden   int        `json:"hidden"`
	Layout   int        `json:"layout"`
	Partner  int        `json:"partner"`
	Width    float64    `json:"width"`
	Goal     float64    `json:"goal"`
	Entrance float64    `json:"entrance"`
	Ground   []platform `json:"ground"`
	Sites    []site     `json:"sites"`
	Puzzle   []int      `json:"puzzle"`
	Track    [2]point   `json:"track"`
	Parcels  []float64  `json:"parcels"`
	Express  *route     `json:"express,omitzero"`
	Vault    *vault     `json:"vault"`
	Hazard   []point    `json:"hazard"`
	Patrols  []patrol   `json:"patrols"`
}

func (s *stage) trackHeight(x float64) float64 {
	a, b := s.Track[0], s.Track[1]
	t := (x - a.X) / (b.X - a.X)
	return (1-t)*(1-t)*a.Y + 2*t*(1-t)*48 + t*t*b.Y
}

// 浏览器按码点遍历字符串，取每个码点的首个 UTF-16 码元。
func hashSeed(value string) uint32 {
	n := uint32(2166136261)
	for _, c := range value {
		if c > 0xffff {
			c, _ = utf16.EncodeRune(c)
		}
		n = (n ^ uint32(c)) * 16777619
	}
	return n
}
func (r *rng) roll() float64 {
	r.Seed = r.Seed*1664525 + 1013904223
	return float64(r.Seed) / 4294967296
}
func (r *rng) index(n int) int { return int(r.roll() * float64(n)) }
func (r *rng) region(chapter int) int {
	if chapter == 4 {
		return 8
	}
	return chapter*2 + r.index(2)
}
func shuffle[T any](r *rng, list []T) []T {
	for i := len(list) - 1; i > 0; i-- {
		j := r.index(i + 1)
		list[i], list[j] = list[j], list[i]
	}
	return list
}
func (r *rng) prize(floor int, avoid []string) string {
	chance := r.roll()
	grade := 0
	switch {
	case chance < .022:
		grade = 3
	case chance < .15:
		grade = 2
	case chance < .48:
		grade = 1
	}
	var options []string
	for _, k := range catalog.Pools[max(floor, grade)] {
		if !slices.Contains(avoid, k) {
			options = append(options, k)
		}
	}
	return options[r.index(len(options))]
}

func makeStage(key, mode string, depth, detour int, black bool) *stage {
	prefix := key + ":" + mode + ":"
	title := fmt.Sprintf("%s%d:%d", prefix, depth, detour)
	seed := hashSeed(title)
	if black {
		seed = hashSeed(title + ":黑帆")
	}
	r := rng{seed}
	chapter := (depth - 1) % 5
	region := detour
	if detour == 0 {
		if black {
			base := rng{hashSeed(title)}
			region = base.region(chapter) ^ 1
		} else {
			region = r.region(chapter)
		}
	}
	m := &stage{Seed: seed, Region: region, Layout: r.index(5), Entrance: 372, Partner: -1, Hazard: []point{}}
	var roofs []point
	var decks [][3]platform
	put := func(kind string, x, y float64, value int, item string) {
		m.Sites = append(m.Sites, site{point{x, y}, kind, item, value})
	}
	add := func(x, y, w float64, kind string) platform {
		p := platform{point{x, y}, w, kind}
		m.Ground = append(m.Ground, p)
		return p
	}
	count := 6
	if detour == 0 {
		count = 8 + r.index(3)
		if chapter == 4 {
			count++
		}
	}
	cave := 1 + r.index(count-2)
	order := shuffle(&r, []int{0, 1, 2})
	m.Puzzle = shuffle(&r, []int{0, 1, 2})
	if depth > 1 && r.index(2) != 0 {
		m.Puzzle = append(m.Puzzle, r.index(3))
	}
	m.Hidden = 9 + r.index(2)
	x, y := 368.0, m.Entrance
	add(0, y, x, "ground")
	add(228, y-74, 128, "ledge")
	add(38, y-145, 134, "ruin")
	put("chest", 177, y, 0, "")
	put("diary", 270, y-74, 0, "")
	if detour == 0 {
		put("note", 310, y, 0, "")
	} else {
		put("lens", 310, y, 0, "")
	}
	put("relay", 92, y-145, 0, "")
	shops := shuffle(&r, []string{"well", "shrine", "chest", "shop", "chest", "trial", "shop", "shrine", "chest", "well", "chest"})
	stops := []int{1, count / 2, count - 3}
	missions := shuffle(&r, []int{0, 1, 2})
	bells := []int{0, count/2 - 1, count - 2}
	for i := range count {
		gapMax := 43
		if m.Layout == 3 {
			gapMax = 59
		}
		gap := float64(20 + r.index(gapMax))
		w := float64(158 + r.index(101))
		var rise float64
		switch m.Layout {
		case 0:
			rise = 30
			if 2*i < count {
				rise = -31
			}
		case 1:
			rise = 38
			if i%2 != 0 {
				rise = -38
			}
		case 2:
			rise = -28
			if 2*i < count {
				rise = 24
			}
		default:
			rise = float64(r.index(85) - 42)
		}
		y = clamp(y+rise, 262, 406)
		x += gap
		center := x + math.Floor(w/2)
		upper := y - 62 - float64(r.index(25))
		high := upper - 62 - float64(r.index(28))
		ledge, ruin, store, roof := w-124, -6.0, w-58, 55.0
		if r.index(2) == 1 {
			ledge, ruin, store, roof = -9, w-112, 57, w-53
		}
		kind := "bridge"
		if r.index(2) != 0 {
			kind = "ledge"
		}
		decks = append(decks, [3]platform{add(x, y, w, "ground"), add(x+ledge, upper, 132, kind), add(x+ruin, high, 118, "ruin")})
		if m.Layout == 4 || r.index(3) == 0 {
			add(x-gap-18, high-47, 92+gap, "bridge")
		}
		bell, stop := slices.Index(bells, i), slices.Index(stops, i)
		switch {
		case bell >= 0:
			if detour != 0 {
				put("lens", center, y, bell+1, "")
			} else {
				put("bell", center, y, order[bell], "")
			}
		case detour == 0 && stop >= 0:
			put("station", center, y, missions[stop], "")
		case i == count-1:
			put("well", center, y, 0, "")
		case r.index(2) != 0:
			put("spring", x+45, y, 0, "")
		default:
			m.Hazard = append(m.Hazard, point{center, y})
		}
		val, item := 0, ""
		if shops[i] == "chest" {
			val = 1
		}
		if shops[i] == "shop" {
			item = r.prize(1, nil)
		}
		put(shops[i], x+store, upper, val, item)
		if i == cave {
			add(x+8, y+62, w-16, "cave")
			put("cache", center, y+62, 0, r.prize(2, nil))
		}
		switch {
		case i%3 == 1:
			put("chest", x+roof, high, 2, "")
		case i == 0:
			put("well", x+roof, high, 0, "")
		default:
			roofs = append(roofs, point{x + roof, high})
		}
		x += w
	}
	goal := x + 294
	m.Goal, m.Width = goal, x+556
	dock := add(x, y, 556, "ground")
	ledge := add(x+10, y-69, 152, "ledge")
	add(x+388, y-69, 136, "ledge")
	decks = append(decks, [3]platform{dock, ledge, add(goal-88, y-143, 176, "ruin")})
	nextSeed := rng{hashSeed(fmt.Sprintf("%s%d:0", prefix, depth+1))}
	next := nextSeed.region(depth % 5)
	put("gate", goal, y, next, "")
	if next != 8 && !(mode == "story" && depth == 5) {
		put("sail", goal-207, y-69, next^1, "")
	}
	if detour != 0 {
		put("altar", goal+146, y, 0, "")
	} else {
		put("secret", goal+146, y, 0, "")
	}
	put("relay", goal, y-143, 0, "")
	types := catalog.Regions[region].Foes
	for _, o := range m.Ground {
		if o.Kind == "ground" && o.X > 0 && o.X < goal-300 {
			m.Patrols = append(m.Patrols, patrol{point{o.X + math.Floor(o.W*.74), o.Y}, types[r.index(len(types))]})
		}
	}
	if depth == 1 && detour == 0 {
		m.Weather = r.index(2) * 3
	} else {
		m.Weather = r.index(len(catalog.Weather))
	}
	if black {
		m.Weather = 6
	}
	m.Contract = r.index(len(catalog.Contracts))
	if detour == 0 {
		var choices []platform
		for i, deck := range decks[:count] {
			o := deck[0]
			if i != cave && !slices.ContainsFunc(m.Sites, func(v site) bool { return v.Kind == "spring" && v.X > o.X && v.X < o.X+o.W }) {
				choices = append(choices, o)
			}
		}
		island := choices[r.index(len(choices))]
		center := island.X + math.Floor(island.W/2)
		switches := shuffle(&r, []int{0, 1, 2, 3})
		lights := 15
		for _, i := range switches[:2+r.index(2)] {
			lights ^= catalog.Wiring[i]
		}
		m.Vault = &vault{point{center, island.Y + 76}, lights}
		add(center-78, m.Vault.Y, 156, "cave")
		for i := range 4 {
			put("lamp", center-66+44*float64(i), m.Vault.Y, i, "")
		}
	}
	first := 0
	if len(roofs) > 4 {
		first = r.index(2)
	}
	a, b := roofs[first], roofs[len(roofs)-1]
	m.Track = [2]point{a, b}
	put("tram", a.X, a.Y, 1, "")
	put("tram", b.X, b.Y, -1, "")
	for _, u := range []float64{.22, .5, .78} {
		m.Parcels = append(m.Parcels, round(a.X+(b.X-a.X)*(u+float64(r.index(5)-2)*.01)))
	}
	if mode == "endless" && region == 8 && depth >= 10 {
		m.Partner = []int{0, 1, 2, 3, 4, 5, 6, 7, 9, 10}[r.index(10)]
	}
	if detour == 0 {
		post := roofs[1-first]
		base := 3 - first
		index := r.index(len(catalog.ExpressRoutes))
		m.Express = &route{Site: len(m.Sites)}
		for _, step := range catalog.ExpressRoutes[index].Path {
			tile := decks[base+step[0]][step[1]]
			dx := 34.0
			if step[1] == 0 {
				dx = 43
			}
			m.Express.Rings = append(m.Express.Rings, point{tile.X + math.Floor(tile.W/2) + dx, tile.Y})
		}
		put("express", post.X, post.Y, index, "")
	}
	// 猎潮行动不必原地等精英。倒数第二个空高台避开滑索和萤火旗，追加到末尾保留存档里的设施编号。
	if m.Contract == 5 && !slices.ContainsFunc(m.Sites, func(o site) bool { return o.Kind == "trial" }) {
		roof := roofs[len(roofs)-2]
		put("trial", roof.X, roof.Y, 0, "")
	}
	return m
}
