package main

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/kkqy/vibegame/internal/account"
	"github.com/kkqy/vibegame/internal/realtime"
)

func TestSessionForAllGames(t *testing.T) {
	users, err := account.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer users.Close()

	files := fstest.MapFS{"index.html": {Data: []byte("大厅")}}
	app := application{users: users, secure: true, games: map[string]*realtime.Hub{}}
	for _, game := range []string{"rain", "bman", "rich"} {
		app.games[game] = realtime.New(nil)
		files[game+"/index.html"] = &fstest.MapFile{Data: []byte(`<script type="application/json">{{.}}</script>`)}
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

	for game := range app.games {
		invite := "/" + game + "/?room=654321"
		w := request("GET", invite, "", nil, 303)
		if href := w.Header().Get("Location"); href != "/?next="+url.QueryEscape(invite) {
			t.Errorf("邀请链接丢失 %s", href)
		}
		request("GET", "/ws/"+game, "", nil, 401)
	}
	request("GET", "/api/rich/history", "", nil, 401)
	request("GET", "/api/bman/ranking", "", nil, 401)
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
		if !strings.Contains(body, `"name":"灯塔守望者"`) || strings.Contains(body, cookie.Value) || strings.Contains(body, "light-house") {
			t.Fatalf("%s 的玩家信息不正确", game)
		}
	}
	next := request("POST", "/api/login", credentials, cookie, 200).Result().Cookies()[0]
	if old := request("GET", "/api/me", "", cookie, 200); strings.TrimSpace(old.Body.String()) != "null" {
		t.Error("更换会话后，旧凭证仍然有效")
	}
	request("GET", "/api/rich/history", "", next, 200)
	request("POST", "/api/logout", "", next, 200)
	request("GET", "/ws/rain", "", next, 401)
	request("GET", "/bman/", "", next, 303)
}

func TestBundlesAndAudio(t *testing.T) {
	files := fstest.MapFS{
		"index.html":          {Data: []byte("大厅")},
		"rich/game.js":        {Data: []byte("plain")},
		"rich/game.js.gz":     {Data: []byte("compressed")},
		"rain/music/home.mp3": {Data: []byte("0123456789")},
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
		r := httptest.NewRequestWithContext(t.Context(), "GET", "/rich/game.js", nil)
		r.Header.Set("Accept-Encoding", tc.encoding)
		h.ServeHTTP(w, r)
		if got := w.Header().Get("Content-Encoding"); got != tc.want || w.Header().Get("Vary") != "Accept-Encoding" {
			t.Errorf("客户端声明 %q，实际编码 %q", tc.encoding, got)
		}
	}
	r := httptest.NewRequestWithContext(t.Context(), "GET", "/rain/music/home.mp3", nil)
	r.Header.Set("Range", "bytes=2-5")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 206 || w.Body.String() != "2345" {
		t.Fatalf("音频区间请求返回 %d，内容 %q", w.Code, w.Body.String())
	}
}
