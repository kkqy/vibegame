// Package rain 模拟余潮信使的联机航程。逻辑时间以每秒 60 帧推进。
package rain

import (
	_ "embed"
	"encoding/json"
	"math"
	"slices"
)

//go:embed catalog.json
var catalogJSON []byte

var catalog struct {
	Heroes []struct {
		HP, Speed, Attack float64
		Color, Light      string
		Skills            []string
		Interval, CD, Ult int
	}
	Sidearms []struct {
		Attack   float64
		Interval int
	}
	Difficulties []struct{ Power, Life float64 }
	Regions      []struct {
		Name, Boss, Log string
		Foes            []int
	}
	Contracts []struct {
		Name string
		Goal int
	}
	Relics map[string]struct {
		Name, Description string
		Grade             int
	}
	Replies                            [][]struct{ Item, Text string }
	TideKeys, Gems, Sounds, Signatures []string
	Weather, Dispatches                [][2]string
	Combos                             [][4]string
	Tides                              map[string][2]string
	Pools                              [][]string
	RewardCaps                         map[string]int
	ExpressRoutes                      []struct {
		Title   string
		Seconds int
		Path    [][2]int
	}
	Wiring    []int
	SiteNames map[string]string
}

func init() {
	if err := json.Unmarshal(catalogJSON, &catalog); err != nil {
		panic(err)
	}
}

const (
	left = 1 << iota
	right
	jump
	down
	fire
	skill
	ult
	dash
	use
	one
	two
	three
	reroll
	cancel
	ping
	refine
	cursorUnit
	_
	confirm
	rescueOnly
	inputMask  = 1<<iota - 1
	cursorMask = cursorUnit * 3 // 第 17、18 位合起来表示光标位置。0 不动，1～3 对应各张卡。
)

type point struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type seat struct {
	ID   int    `json:"id"`
	Hero int    `json:"hero"`
	Name string `json:"name"`
	Alt  bool   `json:"alt"`
}

type voyage struct {
	Mode       string `json:"mode"`
	Seed       string `json:"seed"`
	Difficulty int    `json:"difficulty"`
}

type unit struct {
	point
	VX   float64 `json:"vx"`
	VY   float64 `json:"vy"`
	HP   float64 `json:"hp"`
	Max  float64 `json:"max"`
	Face float64 `json:"face"`
}

type marker struct {
	point
	Title string `json:"title"`
}

type player struct {
	seat
	unit
	Online     bool    `json:"online"`
	Input      int     `json:"input"`
	Jumps      int     `json:"jumps"`
	JumpBuffer int     `json:"jumpBuffer"`
	Floor      int     `json:"floor"`
	Coyote     int     `json:"coyote"`
	Through    int     `json:"through"`
	Inv        int     `json:"inv"`
	Dash       int     `json:"dash"`
	CD         int     `json:"cd"`
	Skill      int     `json:"skill"`
	Ult        int     `json:"ult"`
	Aurora     int     `json:"aurora"`
	Shot       int     `json:"shot"`
	Volley     int     `json:"volley"`
	Hits       int     `json:"hits"`
	Haste      int     `json:"haste"`
	Active     int     `json:"active"`
	Slow       int     `json:"slow"`
	Shots      int     `json:"shots"`
	Boost      int     `json:"boost"`
	Ping       int     `json:"ping"`
	Dead       int     `json:"dead"`
	Kills      int     `json:"kills"`
	Rescues    int     `json:"rescues"`
	Anim       int     `json:"anim"`
	Ride       float64 `json:"ride"`
	Shield     float64 `json:"shield"`
	Revive     float64 `json:"revive"`
	Damage     float64 `json:"damage"`
	Spawn      point   `json:"spawn"`
	Mark       *marker `json:"mark,omitzero"`
}

type enemy struct {
	unit
	ID     int     `json:"id"`
	Kind   int     `json:"kind"`
	Elite  int     `json:"elite"`
	Age    int     `json:"age"`
	CD     int     `json:"cd"`
	Wind   int     `json:"wind"`
	Move   int     `json:"move"`
	Slow   int     `json:"slow"`
	Burn   int     `json:"burn"`
	BurnBy *int    `json:"burnBy,omitzero"`
	Stun   int     `json:"stun"`
	Hit    int     `json:"hit"`
	Credit int     `json:"credit"`
	Action int     `json:"action"`
	Phase  int     `json:"phase"`
	Cycle  int     `json:"cycle"`
	Boss   bool    `json:"boss"`
	TX     float64 `json:"tx"`
	TY     float64 `json:"ty"`
	Size   float64 `json:"size"`
}

type bullet struct {
	point
	ID     int     `json:"id"`
	TTL    int     `json:"ttl"`
	Owner  int     `json:"owner"`
	Pierce int     `json:"pierce"`
	VX     float64 `json:"vx"`
	VY     float64 `json:"vy"`
	Damage float64 `json:"damage"`
	Size   float64 `json:"size"`
	Seek   float64 `json:"seek"`
	Style  string  `json:"style"`
	Color  string  `json:"color"`
	Hits   []int   `json:"hits"`
}

type danger struct {
	point
	ID     int     `json:"id"`
	Time   int     `json:"time"`
	Life   int     `json:"life"`
	Owner  int     `json:"owner"`
	Shape  string  `json:"shape"`
	Radius float64 `json:"radius"`
	Damage float64 `json:"damage"`
}

type pickup struct {
	point
	ID    int    `json:"id"`
	Value int    `json:"value"`
	Age   int    `json:"age"`
	Type  string `json:"type"`
}

type effect struct {
	point
	ID     int     `json:"id"`
	Target int     `json:"target,omitzero"`
	TTL    int     `json:"ttl"`
	Type   string  `json:"type"`
	Color  string  `json:"color"`
	Label  string  `json:"label"`
	DX     float64 `json:"dx"`
	DY     float64 `json:"dy"`
}

type offer struct {
	Tide   bool     `json:"tide,omitzero"`
	Letter *int     `json:"letter,omitzero"`
	Player int      `json:"player"`
	Floor  int      `json:"floor"`
	Rolls  int      `json:"rolls"`
	TTL    int      `json:"ttl"`
	Cursor int      `json:"cursor"`
	Items  []string `json:"items"`
}

type express struct {
	Next  int `json:"next"`
	Until int `json:"until"`
}

type notice struct {
	Text  string `json:"text"`
	Color string `json:"color"`
	Until int    `json:"until"`
}

type station struct {
	Active int     `json:"active"`
	Lit    int     `json:"lit"`
	Signal int     `json:"signal"`
	Target int     `json:"target"`
	Marks  []point `json:"marks"`
}

type stats struct {
	Races   int      `json:"races,omitzero"`
	Chests  int      `json:"chests"`
	Sails   int      `json:"sails"`
	Elite   int      `json:"elite"`
	Mastery []int    `json:"mastery"`
	Combos  []string `json:"combos"`
}

type rng struct {
	Seed uint32 `json:"seed"`
}

type run struct {
	voyage
	stage     *stage
	T         int            `json:"t"`
	Time      int            `json:"time"`
	Rule      int            `json:"rule"`
	UID       int            `json:"uid"`
	Depth     int            `json:"depth"`
	Detour    int            `json:"detour"`
	Gold      int            `json:"gold"`
	XP        int            `json:"xp"`
	Level     int            `json:"level"`
	Growth    int            `json:"growth"`
	Kills     int            `json:"kills"`
	Charts    int            `json:"charts"`
	Lights    int            `json:"lights"`
	Progress  int            `json:"progress"`
	Quest     int            `json:"quest"`
	Letters   int            `json:"letters"`
	NextSpawn int            `json:"nextSpawn"`
	Trial     int            `json:"trial"`
	Secrets   int            `json:"secrets"`
	Bosses    int            `json:"bosses"`
	Waiting   int            `json:"waiting"`
	Charge    int            `json:"charge"`
	Tide      string         `json:"tide,omitempty"`
	Phase     string         `json:"phase"`
	RNG       rng            `json:"rng"`
	Black     bool           `json:"black"`
	VaultSeen bool           `json:"vaultSeen"`
	Solved    bool           `json:"solved"`
	Relay     bool           `json:"relay"`
	ReadNote  bool           `json:"readNote"`
	Players   []*player      `json:"players"`
	Foes      []*enemy       `json:"foes"`
	Bullets   []*bullet      `json:"bullets"`
	Dangers   []*danger      `json:"dangers"`
	Drops     []pickup       `json:"drops"`
	FX        []effect       `json:"fx"`
	Bag       map[string]int `json:"bag"`
	Express   *express       `json:"express,omitzero"`
	Airmail   []int          `json:"airmail"`
	Lens      []int          `json:"lens"`
	Found     []int          `json:"found"`
	Visited   []int          `json:"visited"`
	Diary     []int          `json:"diary"`
	Replies   []int          `json:"replies"`
	Bestiary  []int          `json:"bestiary"`
	Alerted   []int          `json:"alerted"`
	Offer     *offer         `json:"offer"`
	Notices   []notice       `json:"notices"`
	Loot      []string       `json:"loot"`
	Station   station        `json:"station"`
	Stats     stats          `json:"stats"`

	// 同一段的主航线和隐藏海域共用一次精选。
	RefinedDepth int `json:"refinedDepth,omitzero"`
	// 敲钟时剩下的黑潮精英数量。
	PausedTrial int `json:"pausedTrial,omitzero"`
}

func (s *run) nextID() int     { n := s.UID; s.UID++; return n }
func (p *player) living() bool { return p.HP > 0 && p.Online }
func (s *run) living() []*player {
	var people []*player
	for _, p := range s.Players {
		if p.living() {
			people = append(people, p)
		}
	}
	return people
}
func (s *run) player(id int) *player {
	for _, p := range s.Players {
		if p.ID == id {
			return p
		}
	}
	return nil
}
func (p *player) shield(amount, cap float64) {
	if p.HP > 0 && p.Shield < cap {
		p.Shield = min(cap, p.Shield+amount)
	}
}
func (s *run) jumps() int {
	n := 1 + s.Bag["feather"]
	if s.Rule == 2 {
		n++
	}
	if s.Tide == "ribbon" {
		n++
	}
	return n
}
func (p point) near(q point, dx, dy float64) bool {
	return math.Abs(p.X-q.X) <= dx && math.Abs(p.Y-q.Y) <= dy
}
func (p point) distance(q point) float64 { return math.Hypot(p.X-q.X, p.Y-q.Y) }
func (s *run) notify(text, color string, duration int) {
	s.Notices = slices.DeleteFunc(s.Notices, func(n notice) bool { return n.Text == text })
	if len(s.Notices) > 2 {
		s.Notices = s.Notices[len(s.Notices)-2:]
	}
	s.Notices = append(s.Notices, notice{text, color, s.T + duration})
}
func (s *run) hint(text string) { s.notify(text, "#ffe2a4", 185) }
func (s *run) effect(kind string, at point, color, label string, dx, dy float64) {
	ttl := 19
	if label != "" {
		ttl = 42
	}
	s.FX = append(s.FX, effect{point: at, ID: s.nextID(), Type: kind, Color: color, Label: label, DX: dx, DY: dy, TTL: ttl})
}
func (s *run) dangerLevel() float64 {
	duration := 10800.0
	if s.Rule == 6 {
		duration = 5400
	}
	n := float64(s.Depth-1)*.62 + float64(s.T)/duration
	if s.Detour != 0 {
		n += .36
	} else if s.Black {
		n += .5
	}
	return n
}
func (s *run) cost(base int) int {
	return int(math.Floor(float64(base) * (1 + .22*float64(s.Depth-1))))
}
func clamp(n, low, high float64) float64 { return max(low, min(high, n)) }
func round(n float64) float64            { return math.Floor(n + .5) }
func appendUnique[T comparable](values []T, n T) []T {
	if !slices.Contains(values, n) {
		return append(values, n)
	}
	return values
}
