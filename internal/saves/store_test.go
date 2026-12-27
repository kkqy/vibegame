package saves_test

import (
	"encoding/json"
	"slices"
	"testing"

	"github.com/kkqy/vibegame/internal/saves"
	"github.com/kkqy/vibegame/internal/testdb"
)

func TestSameCodeDifferentGamesAndChangingSeats(t *testing.T) {
	store := testdb.Open(t)
	db := store.DB()
	users := []int{}
	for _, name := range []string{"船长", "水手", "岛主"} {
		p, err := store.Login(name, "并肩作战的伙伴", true, "")
		if err != nil {
			t.Fatal(err)
		}
		users = append(users, p.ID)
	}
	first, second, third := users[0], users[1], users[2]
	save := func(game, code string, turn int, seats map[int]int) {
		t.Helper()
		if err := saves.Save(db, game, code, map[string]int{"turn": turn}, seats); err != nil {
			t.Fatal(err)
		}
	}
	check := func(game string, uid int, want ...string) {
		t.Helper()
		got, err := saves.Read(db, game, uid)
		if err != nil {
			t.Fatal(err)
		}
		var codes []string
		if err := json.Unmarshal(got.Matches, &codes); err != nil || codes == nil || !slices.Equal(codes, want) {
			t.Fatalf("%s 玩家 %d 的对局是 %s，应为 %v", game, uid, got.Matches, want)
		}
	}
	save("chess", "313", 1, map[int]int{first: 0, second: 1})
	save("tiles", "313", 2, map[int]int{first: 0, third: 1})
	save("chess", "314", 3, map[int]int{second: 0, third: 1})
	save("chess", "313", 4, map[int]int{second: 0, third: 1})
	check("chess", first)
	check("chess", second, "313", "314")
	check("tiles", second)
	check("tiles", first, "313")

	// 成员写入失败时，旧的快照和两名成员都必须继续有效。
	if err := saves.Save(db, "chess", "313", 5, map[int]int{-1: 0}); err == nil {
		t.Fatal("保存了不存在的玩家")
	}
	rooms, err := saves.Load(db, "chess")
	if err != nil {
		t.Fatal(err)
	}
	var state struct{ Turn int }
	if err := json.Unmarshal(rooms["313"], &state); err != nil || state.Turn != 4 {
		t.Fatalf("快照与席位不一致 %s", rooms["313"])
	}
	check("chess", third, "313", "314")
	var seat int
	if err := db.QueryRow("SELECT seat FROM game_match_players WHERE game_id='chess' AND code='313' AND uid=$1", second).Scan(&seat); err != nil || seat != 0 {
		t.Fatalf("换座后座位错误 %d %v", seat, err)
	}
	if err := saves.Delete(db, "chess", "313"); err != nil {
		t.Fatal(err)
	}
	check("chess", second, "314")
	check("tiles", third, "313")
}
