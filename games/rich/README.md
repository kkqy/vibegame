# 萌岛大亨

在仓库根目录运行 `npm run dev -- rich`，打开 [localhost:8083](http://localhost:8083/)。目录与公共接口见[项目规范](../../docs/项目规范.md)。

| 改动 | 从这里开始 |
| --- | --- |
| 主菜单、棋盘与操作 | [入口](client/main.tsx)、[对局](client/Match.tsx)、[棋盘](client/Board.tsx) |
| 地图、卡牌与单人规则 | [地图](shared/world.ts)、[事件](shared/encounters.ts)、[本地对局](shared/game.ts) |
| 联机、消息和语音 | [客户端](client/multiplayer.tsx)、[消息类型](shared/net.ts)、[房间](server/lobby.go) |
| 联机行动、电脑代管和战绩 | [操作](server/action.go)、[电脑行动](server/auto.go)、[近十场战绩](server/results.go) |

单人存档在浏览器，联机由 Go 结算并写入 `rich_results`。改动共用数值后运行 `npm run catalog -- rich` 并提交 `server/catalog.json`。交易、移动、回合与胜负逻辑需要同时核对本地和联机实现。

`npm test -- rich` 覆盖棋盘回放、私有手牌、行动顺序与战绩。`npm run test:browser -- rich` 覆盖账号存档、密码房、聊天、双向语音、闭麦、交易和重连。

[岛屿与角色插画](public/art/)和[配乐、音效与配音](public/sound/)来自原项目。棋盘、人物与特效由客户端绘制。
