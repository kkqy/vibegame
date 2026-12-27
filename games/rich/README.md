# 萌岛大亨

在仓库根目录运行 `npm run dev -- rich`，打开 [localhost:8083](http://localhost:8083/)。目录与公共接口见[项目规范](../../docs/项目规范.md)。

| 改动 | 从这里开始 |
| --- | --- |
| 主菜单、棋盘与操作 | [入口](client/main.tsx)、[对局](client/Match.tsx)、[棋盘](client/Board.tsx) |
| 落点、卡牌与房产预览 | [收支试算](client/forecast.ts)、[引导路线](client/itinerary.ts)、[路线图](client/RouteMap.tsx) |
| 岛屿、路口与地皮 | [八座岛的路网](shared/routes.ts)、[街区与棋格](shared/world.ts)、[地标和水道](client/geography.ts) |
| 棋盘场景 | [地形](client/terrain.ts)、[建筑和桥梁](client/islands.ts)、[路面和站牌](client/road.ts) |
| 卡牌与单人规则 | [事件](shared/encounters.ts)、[本地对局](shared/game.ts) |
| 联机、消息和语音 | [客户端](client/multiplayer.tsx)、[消息类型](shared/net.ts)、[房间](server/lobby.go) |
| 联机行动、电脑代管和战绩 | [操作](server/action.go)、[电脑行动](server/auto.go)、[近十场战绩](server/results.go) |

单人存档在浏览器，联机由 Go 结算并写入 `rich_results`。改动共用数值后运行 `npm run catalog -- rich` 并提交 `server/catalog.json`。交易、移动、回合与胜负逻辑需要同时核对本地和联机实现。

## 编辑岛屿

每座岛有四个街区，每区 4 至 5 块地皮。`start` 给出起点，`path` 沿主路走一圈回到起点，`R5 D1` 表示向右走五格再向下走一格。`blocks` 的四段文字从起点开始，每个字对应一格。东、南、西、北表示房屋在道路的哪一侧，其余字对应设施或路口。

`streets` 按铺路顺序记录岔路坐标、走法、两条路名和支路上的格子。支路的终点要落在已有道路上，格子串不含两端。两条路并排时留出空隙，房屋不要连成三栋。移动路口后同步检查地标、河道和桥面。棋盘和路线图共用 `geography.ts` 中的位置，横竖屏分别检查一次，避免树冠挡住格子。

## 对局和验证

单人游戏入口会显示可继续的回合。续玩面板用存档里的角色、回合和资产展示当前局面，恢复后继续之前的操作，包括选路、购地和升级。

掷骰前的「看落点」只标记路线。遥控骰子沿用已选的可达支路，确认点数后才消耗卡片，经过岔路口仍能改道。多个点数因同一障碍停在同一格时合并展示，仍可分别指定点数。落点预览按当前棋盘计算，现金不足时在对局副本里按正式扣款顺序试算。随机奖励只显示范围。

`npm test -- rich` 覆盖路网连通、地皮间隔、地图挑战、棋盘回放、收支预览、私有手牌、行动顺序与战绩。`npm run test:browser -- rich` 覆盖账号存档、密码房、聊天、双向语音、闭麦、交易、重连和触屏选路。

[岛屿与角色插画](public/art/)和[配乐、音效与配音](public/sound/)来自原项目。棋盘、人物与特效由客户端绘制。
