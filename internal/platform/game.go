// Package platform 组装大厅和各游戏，统一处理会话、页面、接口和实时服务。
package platform

import (
	"database/sql"
	"net/url"
	"time"

	"github.com/kkqy/vibegame/internal/realtime"
)

// Services 由平台创建并关闭，游戏在启动时用它初始化自己的表或存档。
type Services struct {
	DB      *sql.DB
	DataDir string
}

type Open func(Services) (Game, error)

// Query 只收到当前登录玩家的编号和请求参数，结果由平台编码为 JSON。
type Query func(uid int, params url.Values) (any, error)

type Game struct {
	Lobby    realtime.Game
	Interval time.Duration
	// Profile 仅在进入本游戏时读取。没有个人战绩或额外接口的游戏可省略后两项。
	Profile func(uid int) (any, error)
	Queries map[string]Query
}
