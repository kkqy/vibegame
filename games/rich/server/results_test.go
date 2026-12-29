package rich

import (
	"bytes"
	"encoding/json"
	"testing"
	"time"

	"github.com/kkqy/vibegame/internal/account"
	"github.com/kkqy/vibegame/internal/platform"
	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/saves"
	"github.com/kkqy/vibegame/internal/testdb"
)

func openLobby(t *testing.T, store *account.Store) *Lobby {
	t.Helper()
	game, err := Open(platform.Services{DB: store.DB()})
	if err != nil {
		t.Fatal(err)
	}
	return game.Lobby.(*Lobby)
}

func players(t *testing.T, store *account.Store) (*realtime.Client, *realtime.Client) {
	t.Helper()
	p, err := store.Login("白帆", "落日的栈桥灯光", true, "")
	if err != nil {
		t.Fatal(err)
	}
	q, err := store.Login("小岛", "小岛密码六个字", true, "")
	if err != nil {
		t.Fatal(err)
	}

	return &realtime.Client{User: p.User}, &realtime.Client{User: q.User}
}

func TestRecordAndHistory(t *testing.T) {
	store := testdb.Open(t)
	p, q := players(t, store)
	lobby := openLobby(t, store)
	for i := range 12 {
		err := lobby.saveResults("123456", []Result{{UID: p.ID, Place: 1, Total: 2, Wealth: 4200, Ended: int64(i)}, {UID: q.ID, Place: 2, Total: 2, Wealth: 2600, Ended: int64(i)}})
		if err != nil {
			t.Fatal(err)
		}
	}
	lobby = openLobby(t, store)
	if got, err := lobby.history(p.ID); err != nil || got.Games != 12 || got.Wins != 12 {
		t.Fatalf("重开数据库后战绩不符 %+v %v", got, err)
	}
	record, err := lobby.history(q.ID)
	history := record.Recent
	if err != nil || record.Games != 12 || record.Wins != 0 || len(history) != 10 || history[0].Ended != 11 || history[9].Ended != 2 {
		t.Fatalf("总数或最近十场记录不符 %+v %v", record, err)
	}
	for _, r := range history {
		if r.Place != 2 || r.Wealth != 2600 {
			t.Fatalf("混入了另一位玩家的成绩 %+v", r)
		}
	}
}

func TestShopWithoutAffordableCards(t *testing.T) {
	l := Lobby{turn: 45 * time.Second}
	seats := []seat{{ID: 1}, {ID: 2}}
	r := &room{Game: newGame(0, 12, seats, 0, nil),
		Members: []*member{{seat: seats[0], Online: true}, {seat: seats[1], Online: true}}}
	g := r.Game
	g.Phase, g.Sale = "shop", []string{"build", "mine", "steer"}
	g.current().Cash, g.current().Shares[0] = 150, 2
	g.Lots[1] = lot{Owner: 0, Level: 1}
	if g.act(action{Type: "trade", Index: 0, Target: -1}) || g.act(action{Type: "sell", Index: 1}) {
		t.Fatal("进店后不能通过卖房或卖股补足现金")
	}
	l.schedule(r)
	if r.Deadline == 0 || time.Until(r.due) > 3*time.Second || g.auto().Type != "pass" {
		t.Fatal("买不起任何一张卡时应短暂停留后离开")
	}
	if len(r.view(2).Game.Sale) != 0 || len(r.view(1).Game.Sale) != 3 {
		t.Fatal("商店选项仍应只发给本人")
	}
	l.turn = time.Second
	l.schedule(r)
	if time.Until(r.due) > l.turn || !g.act(action{Type: "pass"}) {
		t.Fatal("不能延长更短的时限或阻止手动离开")
	}
	g.Phase, g.Round, g.current().Cash = "shop", g.Limit, 240
	l.turn = 45 * time.Second
	full := time.Now().Add(l.turn)
	l.schedule(r)
	if r.due.Before(full) || !g.act(action{Type: "shop", Index: 1}) || g.current().Cash != 0 {
		t.Fatal("末轮现金刚好够买一张卡，也应留足时间并允许购买")
	}
}

func TestTimedOutCardContinuesRoll(t *testing.T) {
	store := testdb.Open(t)
	a, b := players(t, store)
	l := openLobby(t, store)
	l.turn = 45 * time.Second
	seats := []seat{{ID: a.ID}, {ID: b.ID}}
	r := &room{summary: summary{ID: "123456"}, Game: newGame(0, 12, seats, 0, func() float64 { return 0 }),
		Members: []*member{{seat: seats[0], Online: true}, {seat: seats[1], Online: true}}}
	l.rooms[r.ID], l.membership[a.ID] = r, r
	g := r.Game
	g.current().Hand = []string{"shield"}
	l.schedule(r)
	l.Tick(r.due)
	if !g.Used || g.Phase != "roll" || r.Deadline != r.due.UnixMilli() || time.Until(r.due) > time.Second {
		t.Fatal("超时自动用盾后应短暂停留，不能再等一个完整回合")
	}
	roll := r.due
	r.Members[0].Online = false
	l.syncDecision(r, a.ID)
	r.Members[0].Online = true
	l.syncDecision(r, a.ID)
	if r.due != roll {
		t.Fatal("短暂重连不能延长自动掷骰的等待")
	}
	full := time.Now().Add(l.turn)
	if err := l.handle(a, request{Op: "play", Seq: g.Seq, Action: &action{Type: "trade", Index: 0, Target: 1}}); err != "" {
		t.Fatal(err)
	}
	l.Tick(roll)
	if !g.Traded || g.Phase != "roll" || r.due.Before(full) {
		t.Fatal("玩家抢先交易后应接管掷骰，旧计时失效")
	}
	l.Tick(r.due)
	l.Tick(r.due)
	if g.Phase != "land" || r.due.Before(full) {
		t.Fatal("到达地皮后应有完整的购地时间")
	}
}

func TestPauseAndRestore(t *testing.T) {
	store := testdb.Open(t)
	a, b := players(t, store)
	l := openLobby(t, store)
	send := func(c *realtime.Client, req request) {
		t.Helper()
		if err := l.handle(c, req); err != "" {
			t.Fatal(req.Op, err)
		}
	}
	send(a, request{Op: "create", Settings: &settings{Rounds: 12}, Password: new("海风")})
	r := l.membership[a.ID]
	code := json.Number(r.ID)
	send(b, request{Op: "join", ID: code, Password: new("海风")})
	send(b, request{Op: "ready"})
	send(a, request{Op: "start"})
	send(a, request{Op: "play", Action: &action{Type: "trade", Index: 0, Target: 2}})
	l.Disconnect(a)
	if r.Paused || r.due.IsZero() {
		t.Fatal("好友还在线时应由电脑代管")
	}
	l.Disconnect(b)
	l.Tick(time.Now().Add(30 * 24 * time.Hour))
	if !r.Paused || !r.due.IsZero() || r.Game.Seq != 1 || len(r.Members) != 2 || len(l.membership) != 0 {
		t.Fatal("全员离线应暂停并长期保留原席位")
	}

	before := r.Game
	l = openLobby(t, store)
	r = l.rooms[code.String()]
	if r == nil || !r.Paused || r.member(a.ID).Online || r.Game.Players[0].Shares[0] != 2 || r.password != "海风" {
		t.Fatal("服务重启后房间和操作未恢复")
	}
	if r.Game.random() != before.random() || r.Game.cost(1) != before.cost(1) || r.view(a.ID).Game.Players[1].Hand[0] != "back" {
		t.Fatal("读档后随机序列、地图或手牌可见性不符")
	}
	back := request{Op: "return", ID: code}
	if l.handle(&realtime.Client{User: account.User{ID: 99}}, back) == "" {
		t.Fatal("非原玩家不能接管席位")
	}
	send(a, back)
	if l.handle(a, request{Op: "play", Seq: 1, Action: &action{Type: "roll"}}) == "" {
		t.Fatal("暂停时不应能操作")
	}
	send(b, back)
	send(a, request{Op: "save"})
	send(b, request{Op: "resume"})
	send(a, back)
	// 选择灯塔栈桥后在移动途中重启，读档时仍应在同一条支路上购地。
	send(a, request{Op: "play", Seq: r.Game.Seq, Action: &action{Type: "card", Index: 0, Target: 5}})
	l.Tick(r.due)
	if r.Game.Phase != "fork" || r.Game.current().Pos != 4 || r.Game.Remaining != 1 {
		t.Fatal("应在第一个路口留下最后一步")
	}
	pier := r.Game.board[4].Next[1]
	send(a, request{Op: "play", Seq: r.Game.Seq, Action: &action{Type: "fork", Index: 1}})
	l = openLobby(t, store)
	r = l.rooms[code.String()]
	send(a, back)
	send(b, back)
	send(a, request{Op: "resume"})
	l.Tick(r.due)
	if r.Game.Phase != "land" || r.Game.current().Pos != pier {
		t.Fatal("读档后未能落在灯塔栈桥首格")
	}
	send(a, request{Op: "play", Seq: r.Game.Seq, Action: &action{Type: "buy"}})
	if r.Game.Lots[pier] != (lot{Owner: 0, Level: 1}) {
		t.Fatal("支路地皮未归购买者所有")
	}
	r.Game.Round, r.Game.Turn, r.Game.Phase = r.Game.Limit, 1, "next"
	l.Tick(r.due)
	l = openLobby(t, store)
	if len(l.rooms) != 0 {
		t.Fatal("对局已结束，存档应已移除")
	}
	for _, c := range []*realtime.Client{a, b} {
		if v, err := l.history(c.ID); err != nil || v.Games != 1 {
			t.Fatalf("原玩家战绩不符 %+v %v", v, err)
		}
	}
}

func TestRestoreSkipsOldBoards(t *testing.T) {
	store := testdb.Open(t)
	a, b := players(t, store)
	l := openLobby(t, store)
	if err := l.saveResults("123456", []Result{{UID: a.ID, Place: 1, Total: 2, Wealth: 4200}}); err != nil {
		t.Fatal(err)
	}
	seats := []seat{{ID: a.ID}, {ID: b.ID}}
	for _, code := range []string{"111111", "222222"} {
		g := newGame(0, 24, seats, 0, nil)
		if code == "111111" {
			g.BoardVersion = 0 // 旧地图没有版本号，格数即便相同，地皮也已换位。
		}
		r := &room{summary: summary{ID: code}, Game: g, Members: []*member{{seat: seats[0]}, {seat: seats[1]}}}
		if err := l.save(r); err != nil {
			t.Fatal(err)
		}
	}
	l = openLobby(t, store)
	_, listed := l.roomLists()
	if len(l.rooms) != 1 || len(listed[a.ID]) != 1 || listed[a.ID][0].ID != "222222" {
		t.Fatal("重启后应只列出使用新地图的房间")
	}
	if snapshots, err := saves.Load(store.DB(), "rich"); err != nil || len(snapshots) != 2 {
		t.Fatalf("跳过旧房间时不应删除存档，读到 %d 份：%v", len(snapshots), err)
	}
	if record, err := l.history(a.ID); err != nil || record.Wins != 1 || len(record.Recent) != 1 || record.Recent[0].Wealth != 4200 {
		t.Fatalf("扩图后应保留原战绩，得到 %+v %v", record, err)
	}
}

func TestRestoreCardEvents(t *testing.T) {
	store := testdb.Open(t)
	a, b := players(t, store)
	l := openLobby(t, store)
	seats := []seat{{ID: a.ID, Name: a.Name}, {ID: b.ID, Name: b.Name, Hero: 1}}
	r := &room{summary: summary{ID: "123456"}, Game: newGame(0, 12, seats, 0, nil),
		Members: []*member{{seat: seats[0]}, {seat: seats[1]}}}
	r.Game.Events = []event{
		{Kind: "card", Text: "白帆 获得 建造锤、火箭背包"},
		{Kind: "card", Text: "白帆 买了免租盾"},
		{Kind: "coin", Text: "白帆 选择了准备远航，获得 遥控骰子 · 160 金币"},
		{Kind: "card", Text: "白帆 使用了免租盾", Played: &played{Key: "shield"}},
	}
	r.Game.draw(1)
	if err := l.save(r); err != nil {
		t.Fatal(err)
	}
	restored := openLobby(t, store).rooms[r.ID]
	other, owner := restored.view(b.ID).Game, restored.view(a.ID).Game
	for i, want := range []string{"白帆 获得 1 张卡片", "白帆 获得了卡片", "白帆 买了 1 张卡片", "白帆 领取了活动奖励", "白帆 使用了免租盾"} {
		e := other.Events[i]
		if e.Text != want || owner.Events[i].Text != r.Game.Events[i].Text {
			t.Fatalf("重启后第 %d 条领牌或出牌记录错误 %+v", i, e)
		}
	}
}

func TestFinishAfterBankruptcy(t *testing.T) {
	store := testdb.Open(t)
	a, b := players(t, store)
	l := openLobby(t, store)
	seats := []seat{{ID: a.ID, Name: a.Name}, {ID: b.ID, Name: b.Name, Hero: 1}}
	r := &room{summary: summary{ID: "123456", Host: a.ID}, Game: newGame(3, 12, seats, 1, nil),
		Members: []*member{{seat: seats[0], Online: true}, {seat: seats[1], Online: true}}}
	l.rooms[r.ID], l.membership[a.ID], l.membership[b.ID] = r, r, r
	g := r.Game
	finish := request{Op: "finish"}
	g.Turn, g.Phase = 1, "next"
	g.current().Cash, g.current().Out = 0, true
	g.Players[0].Out = true
	if l.handle(b, finish) == "" {
		t.Fatal("还有其他真人观战时不能代替对方结束比赛")
	}
	g.Players[0].Out = false
	l.Disconnect(a)
	if l.handle(b, finish) == "" || g.Seq != 0 {
		t.Fatal("其他真人掉线时仍应保留席位，不能直接结算")
	}
	// 房主确认放弃席位后，第二个座位才是唯一留下的真人。
	l.leave(a.ID)
	g.current().Out = false
	if l.handle(b, finish) == "" {
		t.Fatal("本人未破产时不能直接结算")
	}
	g.current().Out, r.Paused = true, true
	if l.handle(b, finish) == "" {
		t.Fatal("暂停时不能结束对局")
	}
	r.Paused = false
	l.schedule(r)
	l.Tick(r.due)
	if g.Phase != "roll" || !g.current().Bot {
		t.Fatal("不点结算时应继续观看电脑行动")
	}
	// 从同一存档逐步走完，核对收盘、分红、手牌、资产和完整事件记录。
	want := openLobby(t, store).rooms[r.ID].Game
	for want.Phase != "over" {
		if !want.act(want.auto()) {
			t.Fatal("电脑未能继续行动")
		}
	}
	if err := l.handle(b, finish); err != "" {
		t.Fatal(err)
	}
	actual, err1 := json.Marshal(g)
	expected, err2 := json.Marshal(want)
	if err1 != nil || err2 != nil || !bytes.Equal(actual, expected) || !r.due.IsZero() {
		t.Fatal("直接结算必须与逐步观战结果相同，并停止计时")
	}
	if l.handle(b, finish) == "" {
		t.Fatal("不能重复结算")
	}
	l = openLobby(t, store)
	record, err := l.history(b.ID)
	rows := record.Recent
	if err != nil || len(l.rooms) != 0 || len(rows) != 1 || rows[0].Place != 3 || rows[0].Wealth != 0 {
		t.Fatalf("应清除存档并只记录一次战绩 %+v %v", rows, err)
	}
}

func TestAwaitingScore(t *testing.T) {
	g := newGame(0, 12, []seat{{ID: 1}, {ID: 2, Hero: 1}}, 0, nil)
	g.Round, g.Turn = g.Limit, 1
	for _, phase := range []string{"roll", "move", "fork", "land", "shop", "visit"} {
		g.Phase = phase
		if g.awaitingScore() {
			t.Fatalf("%s 阶段仍有操作或落地事件，不能提前结算", phase)
		}
	}
	g.Phase, g.Turn = "next", 0
	if g.awaitingScore() {
		t.Fatal("最后一轮仍有玩家等待行动")
	}
	g.Round, g.Players[0].Out = 3, true
	if !g.awaitingScore() {
		t.Fatal("只剩一名玩家时胜负已定")
	}
}

func TestLeaveAfterFinalMove(t *testing.T) {
	store := testdb.Open(t)
	a, b := players(t, store)
	l := openLobby(t, store)
	seats := []seat{{ID: a.ID, Name: a.Name}, {ID: b.ID, Name: b.Name, Hero: 1}}
	r := &room{summary: summary{ID: "123456", Host: a.ID}, Game: newGame(0, 12, seats, 1, nil),
		Members: []*member{{seat: seats[0]}, {seat: seats[1]}}}
	// 最后一位电脑已破产，乙完成操作后只剩收盘、分红和结算。
	g := r.Game
	g.Round, g.Turn, g.Phase = g.Limit, 1, "next"
	g.Players[0].Cash, g.Players[0].Shares[0] = 500, 1
	g.Players[2].Cash, g.Players[2].Out = 0, true
	if err := l.save(r); err != nil {
		t.Fatal(err)
	}
	l = openLobby(t, store)
	r = l.rooms[r.ID]
	for _, c := range []*realtime.Client{a, b} {
		if err := l.handle(c, request{Op: "return", ID: json.Number(r.ID)}); err != "" {
			t.Fatal(err)
		}
	}
	if err := l.handle(a, request{Op: "leave"}); err != "" {
		t.Fatal(err)
	}
	if r.Game.Phase != "over" || r.Paused || !r.due.IsZero() || r.Host != b.ID {
		t.Fatal("应按原名单结算，留下的玩家可以查看结果并重新开局")
	}
	l.Tick(time.Now().Add(time.Minute))
	l = openLobby(t, store)
	if len(l.rooms) != 0 || r.Game.Players[0].Report.Dividends != 5 {
		t.Fatal("最后一回合应正常分红并移除存档")
	}
	for i, c := range []*realtime.Client{a, b} {
		record, err := l.history(c.ID)
		rows := record.Recent
		if err != nil || len(rows) != 1 || rows[0].Place != 2-i || rows[0].Wealth != r.Game.assets(i) {
			t.Fatalf("%s 的战绩不符 %+v %v", c.Name, rows, err)
		}
	}
}
