# 爆弹喵队

在仓库根目录运行 `npm run dev -- bman`，打开 [localhost:8082](http://localhost:8082/)。目录与公共接口见[项目规范](../../docs/项目规范.md)。

| 改动 | 从这里开始 |
| --- | --- |
| 菜单、组队与对战界面 | [入口](client/main.ts)、[选章和手册](client/panels.ts)、[房间界面](client/rooms.ts)、[战斗](client/battle.ts) |
| 爆风预警 | [服务端推演](server/combat.go)、[危险格判定](shared/combat.ts)、[战场绘制](client/board.ts) |
| 连接和消息 | [客户端连接](client/network.ts)、[协议](shared/protocol.ts)、[房间](server/lobby.go) |
| 关卡、爆炸与陪练 | [关卡](server/game.go)、[战斗](server/combat.go)、[电脑陪练](server/practice.go) |
| 关卡解锁与排行榜 | [结算和查询](server/results.go)、[接入与排行接口](server/module.go) |

单人和联机都由 Go 模拟。章节解锁读取 `bman_stats`，过关更新最高纪录，整局结束累计局数，陪练赛不计入排行。改动协议时同时更新客户端和服务端。

单人闯关每三关构成一章。章节图下方的三格显示各关是否通过。选章会从该章第一关出发，失败后可从刚才挑战的章节重新开始。结算显示止步关卡，账号页保留最高进度。

放弹、怪物施法、天火或封圈预警出现时，服务端用战场副本推演已有炸弹的连锁、拆箱和余震。快照中的 `time` 是原定引爆时刻，`trigger` 仅在提前引爆时出现，`cells` 为预计爆风覆盖的格子。被封圈吞没的炸弹没有爆风。客户端按本人的视角显示预警，橙红色表示危险，青色表示队友的无伤爆风。移动中提前按住转向键或滑动方向盘，角色可沿原方向绕过路口前一格的石柱。

`npm test -- bman` 覆盖爆风预警与连锁结算、转向、闯关与无尽模式、房主转移、重连超时和排行。`npm run test:browser -- bman` 覆盖单人暂停、密码房、双人对战、横屏菜单、键盘与触屏连锁放弹和刷新恢复。

[游戏插画](public/art/)和[五首配乐](public/music/)沿用原项目的图像生成工具与 Sound 素材。菜单背景、结局图与字体由大厅和本游戏[共用](../../web/portal/common/)，许可见[素材说明](../../docs/素材说明.md)。
