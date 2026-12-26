package platform

import (
	"cmp"
	"context"
	"encoding/json"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"sync"

	"github.com/kkqy/vibegame/internal/account"
	"github.com/kkqy/vibegame/internal/realtime"
)

func PositiveEnv(key string, fallback int) int {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil || n < 1 {
		log.Fatalf("%s 应为正整数", key)
	}
	return n
}

// card 来自各游戏的 game.json，大厅按构建时的顺序显示。
type card struct {
	ID, Name, Description, Cover, Accent, Base string
	Focus                                      int
}

type mountedGame struct {
	Game
	hub *realtime.Hub
}

type application struct {
	users      *account.Store
	cards      []card
	games      map[string]mountedGame
	cookieName string
	secure     bool
}

func (a *application) mount(files fs.FS, modules map[string]Open, services Services) error {
	data, err := fs.ReadFile(files, "games.json")
	if err != nil {
		return fmt.Errorf("读取大厅游戏清单失败，请先执行 npm run build。%w", err)
	}
	if err := json.Unmarshal(data, &a.cards); err != nil {
		return err
	}
	a.games = make(map[string]mountedGame, len(a.cards))
	for _, card := range a.cards {
		open, ok := modules[card.ID]
		if !ok {
			return fmt.Errorf("游戏 %s 缺少 Go 入口 cmd/vibegame/game_%s.go", card.ID, card.ID)
		}
		g, err := open(services)
		if err != nil {
			return fmt.Errorf("启动%s失败 %w", card.Name, err)
		}
		a.games[card.ID] = mountedGame{g, realtime.New(g.Lobby)}
	}
	return nil
}

func Serve(ctx context.Context, modules map[string]Open) error {
	dir := cmp.Or(os.Getenv("DATA_DIR"), "data")
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	users, err := account.Open(filepath.Join(dir, "vibegame.db"))
	if err != nil {
		return err
	}
	defer users.Close()
	files := os.DirFS(cmp.Or(os.Getenv("DIST_DIR"), "dist"))
	app := application{
		users:      users,
		secure:     os.Getenv("COOKIE_SECURE") == "true",
		cookieName: cmp.Or(os.Getenv("COOKIE_NAME"), "vibe"),
	}
	if err := app.mount(files, modules, Services{DB: users.DB(), DataDir: dir}); err != nil {
		return err
	}
	handler, err := app.routes(files)
	if err != nil {
		return fmt.Errorf("读取前端页面失败，请先执行 npm run build。%w", err)
	}
	ln, err := net.Listen("tcp", net.JoinHostPort(os.Getenv("HOST"), cmp.Or(os.Getenv("PORT"), "8080")))
	if err != nil {
		return err
	}
	server := http.Server{Handler: handler}
	var loops sync.WaitGroup
	run, cancel := context.WithCancel(ctx)
	for _, g := range app.games {
		loops.Go(func() { g.hub.Run(run, g.Interval) })
	}
	done := make(chan error, 1)
	go func() { done <- server.Serve(ln) }()
	log.Printf("游戏大厅已启动 http://localhost:%d/", ln.Addr().(*net.TCPAddr).Port)
	select {
	case <-ctx.Done():
		err = server.Shutdown(context.Background())
	case err = <-done:
	}
	cancel()
	loops.Wait()
	return err
}
