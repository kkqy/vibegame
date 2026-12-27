# 余潮信使

依照[项目规范](../../docs/项目规范.md)配置 PostgreSQL 后，在仓库根目录运行 `npm run dev -- rain`，打开 [localhost:8081](http://localhost:8081/)。

| 改动 | 从这里开始 |
| --- | --- |
| 菜单、地图与画面 | [入口](client/main.ts)、[标题](client/ui.ts)、[出发设置](client/screens.ts)、[地图与暂停](client/logbook.ts)、[渲染](client/render.ts) |
| 战斗指引与协作 | [交互与方位](client/guidance.ts)、[状态与救援](client/hud.ts)、[邮站目标](shared/stations.ts) |
| 本地单人与同屏 | [航程](shared/run.ts)、[状态](shared/state.ts)、[存档和图鉴](client/profile.ts) |
| 联机与断线恢复 | [客户端连接](client/network.ts)、[房间与存档](server/rooms.go)、[联机航程](server/voyage.go) |
| 关卡、角色和遗物 | [数值导出](catalog.mjs)、[本地规则](shared/)、[Go 模拟](server/) |

本地航程由浏览器推进，联机航程由 Go 推进。改动共用数值后运行 `npm run catalog -- rain` 并提交 `server/catalog.json`。动作、武器和结算的逻辑改动还需要核对两端对应实现。

## 保存和继续

- 单人、同屏双人各保留一份未完成的航程，航海图鉴由两种模式和联机共用。它们分别存入当前账号的 `single`、`duo`、`log`，换设备登录后点「继续航程」。开启新航程只会覆盖相同人数的存档。演练不占航程存档，按键、音量和画面偏好留在当前设备。
- 联机时可在菜单复制邀请链接。「保存并离开」保留席位，队友可以继续战斗。全员离线后未结束的航程暂停，长期保留且不占活跃房间名额。下次用原账号进入「联机合作」，选择对应房间即可回到原位。选择「放弃席位」并确认后才会释放席位，最后一人放弃后房间删除。
- 服务器按房间保存 PostgreSQL 快照和账号席位。进入、离开和准备状态变化时立即保存，战斗中默认每 5 秒保存有变化的房间。主动离开时，客户端收到服务器写入成功的回执后才返回标题。联机结束时，最终画面和各玩家的 `game_records` 战绩一起写入。全员离线的准备室和已结算房间默认 30 分钟后清理。服务重启时恢复航程和地图，清空上一次的按键输入。

`npm test -- rain` 覆盖玩法、目标指引、联机快照与过期清理。`npm run test:browser -- rain` 覆盖横屏保存、账号隔离、单人和同屏分开续玩、图鉴、邀请、队友标记、触屏开箱、地图更新、重启和跨设备重返房间。

[插画](public/art/)沿用原项目提供的 OpenAI 图像生成素材，四首[器乐配乐](public/music/)由 Sound 生成。分片字体的复制和许可见 [prepare.mjs](prepare.mjs) 与[素材说明](../../docs/素材说明.md)。
