package platform

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/kkqy/vibegame/internal/testdb"
)

func TestSessionForAllGames(t *testing.T) {
	users := testdb.Open(t)

	files := fstest.MapFS{
		"index.html": {Data: []byte("{{range .Games}}{{.Name}}{{end}}")},
		"games.json": {Data: []byte(`[{"id":"chess","name":"棋局"},{"id":"puzzle","name":"拼图"}]`)},
	}
	// 两款游戏都提供同名查询，只有各自的读档函数能决定页面和接口的内容。
	modules := map[string]Open{}
	for _, id := range []string{"chess", "puzzle"} {
		modules[id] = func(Services) (Game, error) {
			return Game{
				Profile: func(uid int) (any, error) { return id, nil },
				Queries: map[string]Query{
					"score": func(uid int, params url.Values) (any, error) {
						return fmt.Sprintf("%s/%d/%s", id, uid, params.Get("mode")), nil
					},
				},
			}, nil
		}
		files[id+"/index.html"] = &fstest.MapFile{Data: []byte(`<script type="application/json">{{.}}</script>`)}
	}
	app := application{users: users, cookieName: "vibe", secure: true}
	if err := app.mount(files, modules, Services{DB: users.DB()}); err != nil {
		t.Fatal(err)
	}
	h, err := app.routes(files)
	if err != nil {
		t.Fatal(err)
	}
	request := func(method, path, body string, cookie *http.Cookie, want int) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequestWithContext(t.Context(), method, path, strings.NewReader(body))
		if cookie != nil {
			r.AddCookie(cookie)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != want {
			t.Fatalf("%s %s 返回 %d，预期 %d，响应 %s", method, path, w.Code, want, w.Body.String())
		}
		return w
	}

	if body := request("GET", "/", "", nil, 200).Body.String(); body != "棋局拼图" {
		t.Fatalf("大厅未按清单展示游戏 %q", body)
	}
	for game := range app.games {
		request("GET", "/api/"+game+"/score", "", nil, 401)
		invite := "/" + game + "/?room=654321"
		w := request("GET", invite, "", nil, 303)
		if href := w.Header().Get("Location"); href != "/?next="+url.QueryEscape(invite) {
			t.Errorf("邀请链接丢失 %s", href)
		}
		request("GET", "/ws/"+game, "", nil, 401)
	}
	request("GET", "/api/unknown/score", "", nil, 404)
	const credentials = `{"name":"灯塔守望者","password":"light-house"}`
	res := request("POST", "/api/register", credentials, nil, 200)
	cookie := res.Result().Cookies()[0]
	if !cookie.HttpOnly || !cookie.Secure || cookie.Path != "/" || cookie.SameSite != http.SameSiteLaxMode {
		t.Fatal("会话 Cookie 的作用域不正确")
	}
	request("POST", "/api/register", credentials, cookie, 409)
	request("POST", "/api/login", `{"name":"灯塔守望者","password":"wrong-password"}`, cookie, 401)
	for game := range app.games {
		w := request("GET", "/"+game+"/", "", cookie, 200)
		body := w.Body.String()
		if !strings.Contains(body, `"profile":"`+game+`"`) || !strings.Contains(body, `"name":"灯塔守望者"`) || strings.Contains(body, cookie.Value) || strings.Contains(body, "light-house") {
			t.Fatalf("%s 的玩家信息不正确", game)
		}
		score := request("GET", "/api/"+game+"/score?mode=solo", "", cookie, 200)
		if got := strings.TrimSpace(score.Body.String()); got != `"`+game+`/1/solo"` {
			t.Fatalf("查询串到了其他游戏或账号 %s", got)
		}
	}
	if got := request("GET", "/api/me", "", cookie, 200).Body.String(); strings.Contains(got, "profile") {
		t.Fatalf("账号接口混入了游戏战绩 %s", got)
	}
	next := request("POST", "/api/login", credentials, cookie, 200).Result().Cookies()[0]
	if old := request("GET", "/api/me", "", cookie, 200); strings.TrimSpace(old.Body.String()) != "null" {
		t.Error("更换会话后，旧凭证仍然有效")
	}
	request("GET", "/api/puzzle/score", "", next, 200)
	request("POST", "/api/logout", "", next, 200)
	request("GET", "/ws/chess", "", next, 401)
	request("GET", "/puzzle/", "", next, 303)
}

func TestBundlesAndAudio(t *testing.T) {
	files := fstest.MapFS{
		"index.html":            {Data: []byte("大厅")},
		"chess/game.js":         {Data: []byte("plain")},
		"chess/game.js.gz":      {Data: []byte("compressed")},
		"puzzle/music/home.mp3": {Data: []byte("0123456789")},
	}
	app := application{}
	h, err := app.routes(files)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct{ encoding, want string }{
		{"br, gzip", "gzip"}, {"gzip;q=0, identity", ""}, {"gzip;q=0.00", ""}, {"gzip;q=0.5", "gzip"},
	} {
		w := httptest.NewRecorder()
		r := httptest.NewRequestWithContext(t.Context(), "GET", "/chess/game.js", nil)
		r.Header.Set("Accept-Encoding", tc.encoding)
		h.ServeHTTP(w, r)
		if got := w.Header().Get("Content-Encoding"); got != tc.want || w.Header().Get("Vary") != "Accept-Encoding" {
			t.Errorf("客户端声明 %q，实际编码 %q", tc.encoding, got)
		}
	}
	r := httptest.NewRequestWithContext(t.Context(), "GET", "/puzzle/music/home.mp3", nil)
	r.Header.Set("Range", "bytes=2-5")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 206 || w.Body.String() != "2345" {
		t.Fatalf("音频区间请求返回 %d，内容 %q", w.Code, w.Body.String())
	}
}

func TestPersonalSavesFollowAccountAndGame(t *testing.T) {
	users := testdb.Open(t)
	files := fstest.MapFS{"index.html": {Data: []byte("大厅")}}
	app := application{users: users, cookieName: "vibe", games: map[string]mountedGame{}}
	for _, id := range []string{"chess", "tiles"} {
		app.games[id] = mountedGame{Game: Game{SaveSlots: []string{"solo", "book"}}}
		files[id+"/index.html"] = &fstest.MapFile{Data: []byte(`<script type="application/json">{{.}}</script>`)}
	}
	h, err := app.routes(files)
	if err != nil {
		t.Fatal(err)
	}
	alice, err := users.Login("山茶", "山茶林的风景", true, "")
	if err != nil {
		t.Fatal(err)
	}
	bob, err := users.Login("小白", "白色的蒲公英", true, "")
	if err != nil {
		t.Fatal(err)
	}
	request := func(method, path, token string, uid int, body string, status int) string {
		t.Helper()
		r := httptest.NewRequestWithContext(t.Context(), method, path, strings.NewReader(body))
		r.AddCookie(&http.Cookie{Name: app.cookieName, Value: token})
		r.Header.Set("X-Player-ID", strconv.Itoa(uid))
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != status {
			t.Fatalf("%s %s 得到 %d，期望 %d %s", method, path, w.Code, status, w.Body)
		}
		return w.Body.String()
	}
	const slot = "/api/chess/saves/solo"
	request("PUT", slot, "", alice.ID, "{}", 401)
	request("PUT", slot, alice.Token, alice.ID, `{"turn":7}`, 204)
	request("PUT", "/api/chess/saves/book", alice.Token, alice.ID, `{"star":5}`, 204)
	request("PUT", slot, bob.Token, alice.ID, "null", 409)
	request("PUT", "/api/chess/saves/room", alice.Token, alice.ID, "{}", 405)
	request("PUT", slot, bob.Token, bob.ID, `{"turn":8}`, 204)
	request("PUT", "/api/tiles/saves/solo", alice.Token, alice.ID, `{"turn":9}`, 204)
	other, err := users.Login(alice.Name, "山茶林的风景", false, "")
	if err != nil {
		t.Fatal(err)
	}
	saved := func(path, token string) string {
		t.Helper()
		return request("GET", path, token, 0, "", 200)
	}
	if body := saved("/chess/", other.Token); !strings.Contains(body, `"turn":7`) || strings.Contains(body, `"turn":8`) {
		t.Fatalf("新设备没能恢复对应玩家的存档 %s", body)
	}
	request("PUT", slot, other.Token, alice.ID, "null", 204)
	if body := saved("/chess/", alice.Token); strings.Contains(body, `"solo"`) || !strings.Contains(body, `"star":5`) {
		t.Fatalf("清空单人进度影响了其他存档 %s", body)
	}
	if !strings.Contains(saved("/chess/", bob.Token), `"turn":8`) || !strings.Contains(saved("/tiles/", alice.Token), `"turn":9`) {
		t.Fatal("清空单人进度影响了其他账号或游戏")
	}
}
