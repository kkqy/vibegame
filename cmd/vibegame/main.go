// 同一端口提供游戏大厅、账号接口和实时对局。
package main

import (
	"context"
	"log"
	"os"
	"os/signal"
	"syscall"

	"github.com/kkqy/vibegame/internal/platform"
)

// 每款游戏用独立的 game_<id>.go 接入。单游戏开发只编译本文件和对应的接入文件。
var games = map[string]platform.Open{}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := platform.Serve(ctx, games); err != nil {
		log.Fatal(err)
	}
}
