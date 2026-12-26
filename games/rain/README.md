# 余潮信使

在仓库根目录运行 `npm run dev -- rain`，打开 [localhost:8081](http://localhost:8081/)。目录与公共接口见[项目规范](../../docs/项目规范.md)。

| 改动 | 从这里开始 |
| --- | --- |
| 菜单、地图与画面 | [入口](client/main.ts)、[标题](client/ui.ts)、[出发设置](client/screens.ts)、[地图与暂停](client/logbook.ts)、[渲染](client/render.ts) |
| 战斗指引与协作 | [交互与方位](client/guidance.ts)、[状态与救援](client/hud.ts)、[邮站目标](shared/stations.ts) |
| 本地单人与同屏 | [航程](shared/run.ts)、[状态](shared/state.ts)、[存档和图鉴](client/profile.ts) |
| 联机与断线恢复 | [客户端连接](client/network.ts)、[房间与存档](server/rooms.go)、[联机航程](server/voyage.go) |
| 关卡、角色和遗物 | [数值导出](catalog.mjs)、[本地规则](shared/)、[Go 模拟](server/) |

本地航程由浏览器推进，联机航程由 Go 推进。改动共用数值后运行 `npm run catalog -- rain` 并提交 `server/catalog.json`。动作、武器和结算的逻辑改动还需要核对两端对应实现。

本地「继续航程」按账号读取人数和所在区域。联机菜单可以复制邀请链接，打开菜单或地图时战斗仍在继续。地图沿用实战的任务目标和队员编号，随房间快照刷新委托进度、位置和共享遗物。

`npm test -- rain` 覆盖玩法、目标指引、联机快照与过期恢复。`npm run test:browser -- rain` 覆盖横屏保存、双人续玩、切换账号、邀请、队友标记、触屏开箱、地图更新和重启续局。

[插画](public/art/)沿用原项目提供的 OpenAI 图像生成素材，四首[器乐配乐](public/music/)由 Sound 生成。分片字体的复制和许可见 [prepare.mjs](prepare.mjs) 与[素材说明](../../docs/素材说明.md)。
