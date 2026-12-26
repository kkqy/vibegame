// 同一端口提供游戏大厅、账号接口、三款游戏和实时对局。
package main

import (
	"cmp"
	"context"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"sync"
	"syscall"
	"time"

	"github.com/kkqy/vibegame/internal/account"
	"github.com/kkqy/vibegame/internal/bman"
	"github.com/kkqy/vibegame/internal/rain"
	"github.com/kkqy/vibegame/internal/realtime"
	"github.com/kkqy/vibegame/internal/rich"
)

func positive(key string, fallback int) int {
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

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := serve(ctx); err != nil {
		log.Fatal(err)
	}
}

func serve(ctx context.Context) error {
	dir := cmp.Or(os.Getenv("DATA_DIR"), "data")
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	users, err := account.Open(filepath.Join(dir, "vibegame.db"))
	if err != nil {
		return err
	}
	defer users.Close()
	voyage, err := rain.New(rain.Config{
		DataDir:      dir,
		TTL:          time.Duration(positive("ROOM_TTL_SECONDS", 1800)) * time.Second,
		SaveInterval: time.Duration(positive("SAVE_INTERVAL_SECONDS", 5)) * time.Second,
		MaxRooms:     positive("MAX_ROOMS", 64),
	})
	if err != nil {
		return fmt.Errorf("载入余潮信使房间失败 %w", err)
	}
	island := rich.New(users, time.Duration(positive("TURN_SECONDS", 45))*time.Second, time.Duration(positive("RECONNECT_SECONDS", 90))*time.Second)
	app := application{
		users:  users,
		secure: os.Getenv("COOKIE_SECURE") == "true",
		games: map[string]*realtime.Hub{
			"rain": realtime.New(voyage),
			"bman": realtime.New(bman.New(users)),
			"rich": realtime.New(island),
		},
	}
	handler, err := app.routes(os.DirFS("dist"))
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
	for name, hub := range app.games {
		interval := time.Second / 30
		if name == "rain" {
			interval = time.Second / 60
		}
		loops.Go(func() { hub.Run(run, interval) })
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
