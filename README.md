# Vibe Game 游戏大厅

一次注册和登录，任选《余潮信使》《爆弹喵队》《萌岛大亨》。三款游戏共用一个 Go 服务、一套账号和一个 PostgreSQL 数据库。用原账号登录其他设备，也能继续之前的单人游戏或联机对局。登录后点击卡片即可进入，也可以用方向键和回车键选择。各游戏主菜单上的返回箭头可以回到大厅。

![登录后的游戏大厅](docs/lobby.png)

[手机大厅截图](docs/lobby-mobile.png) · [项目规范](docs/项目规范.md) · [协作约定](AGENTS.md) · [素材说明](docs/素材说明.md)

## 用 Docker Compose 启动

在项目根目录执行以下命令。首次启动会下载镜像、编译应用，并在 PostgreSQL 17 就绪后自动建表。部署到服务器前，在根目录的 `.env` 中为 `POSTGRES_PASSWORD` 设置独立密码。

```sh
docker compose up -d --build --wait
```

打开 [游戏大厅](http://localhost:8080/)，第一次使用时点击「注册」。昵称支持 2～12 个汉字、字母、数字、下划线或短横线，密码为 6～72 位。对外只需开放游戏端口，PostgreSQL 仅连接 Compose 内部网络。

```sh
# 查看运行状态和日志
docker compose ps
docker compose logs -f vibegame

# 停止服务，保留数据库卷
docker compose down
```

更新代码后再次执行 `docker compose up -d --build --wait` 即可。构建阶段完成前端打包、类型检查和规则测试。运行镜像只需 Go 可执行文件及网页资源。

## 选择游戏

| 游戏 | 入口 | 玩法 |
| --- | --- | --- |
| 余潮信使 | [进入航程](http://localhost:8080/rain/) | 横版动作冒险，支持单人、本地双人和最多 4 人联机。联机合作中可创建房间、分享邀请链接或输入五位房间码。 |
| 爆弹喵队 | [前往星火群岛](http://localhost:8080/bman/) | 单人闯关和无尽模式，2～4 人合作或竞技。竞技可添加电脑陪练，练习赛不计入排行榜。 |
| 萌岛大亨 | [前往小岛](http://localhost:8080/rich/) | 八张地图，2～4 人同桌，可与电脑单机对战或邀请好友联机。支持文字聊天、语音和房主管理。 |

联机时每位玩家使用自己的账号。好友打开邀请链接后，若还没登录，登录或注册完成会回到对应游戏的入房界面。房间密码要单独告知好友。相同账号再次打开同一款游戏的联机连接，新页面会接手原席位。不同游戏的连接相互独立。

登录状态保留 30 天。点击大厅右上角「退出登录」会结束当前浏览器会话，并断开该会话下三款游戏的联机连接。

## 保存与续玩

单人进度按账号和游戏分开保存。多人共用一份对局，服务器按账号记录每个人的席位。想下次继续，请在游戏中选「保存并离开」。确认放弃会释放自己的席位，最后一名玩家放弃后删除该局。

| 游戏 | 单人进度 | 联机续玩 |
| --- | --- | --- |
| 余潮信使 | 「继续航程」可选择单人或同屏双人进度，航海图鉴共用 | 在「联机合作」选择房间。队友仍在线时航程继续，全员离线后暂停 |
| 爆弹喵队 | 「继续游戏」可选择多场存档，保留关卡、道具和已拾取的载具 | 在「继续游戏」选择原房间。全员离线后暂停，重返时可等队友到齐或先继续 |
| 萌岛大亨 | 「单人游戏 → 继续游戏」恢复当前回合，星章随账号保存 | 在「联机游戏」点「返回对局」。保存离开或全员掉线会暂停，任一归队玩家可继续，暂未归队的角色由电脑代管 |

未完成的对局可跨天、跨设备、跨服务重启恢复。服务意外中断时从最近一次成功保存的进度继续。余潮信使的联机航程默认每 5 秒保存一次，爆弹喵队每秒保存一次，萌岛大亨在行动后保存。画质、按键、音量等设备偏好留在本机。聊天和语音不写入存档。

《余潮信使》和《萌岛大亨》进入游戏时读取单人进度。两个设备同时推进同一个单人存档时，以最后写入的进度为准。换设备前先回到游戏大厅。如果出现「进度尚未同步」，请联网后点提示重试。

## 数据与备份

使用单个 Go 实例负责实时对局。账号、会话、个人进度、联机快照、席位和战绩都保存在 Compose 的 `pgdata` 命名卷中。`docker compose down` 和重建容器保留数据，`docker compose down -v` 会删除数据库卷。此版本从空库初始化，不迁移旧账号或存档。

需要备份时，先让玩家保存进度，再导出数据库。备份文件请放在仓库以外的持久位置。

```sh
docker compose exec -T postgres pg_dump -U vibegame -d vibegame -Fc > ../vibegame.dump
```

恢复到**空数据库**时，先只启动 PostgreSQL，导入后再启动应用。

```sh
docker compose up -d --wait postgres
docker compose exec -T postgres pg_restore -U vibegame -d vibegame --exit-on-error < ../vibegame.dump
docker compose up -d --build --wait
```

## 部署配置

通过项目根目录下的 `.env` 或同名环境变量覆盖 [Compose 配置](compose.yaml)。例如只供同机反向代理访问时可设置 `HOST_PORT=127.0.0.1:8080`。

| 变量 | 默认值 | 作用 |
| --- | --- | --- |
| `HOST_PORT` | `8080` | 对外端口，也可填入主机地址和端口 |
| `POSTGRES_PASSWORD` | `vibegame` | 本地默认密码。首次初始化数据库卷时生效，已有数据库的密码需在 PostgreSQL 中修改 |
| `IMAGE` | `vibegame:local` | 本地构建或远程拉取的镜像名 |
| `COOKIE_SECURE` | `false` | 公网 HTTPS 部署时设为 `true`，登录凭证仅经 HTTPS 发送 |
| `ROOM_TTL_SECONDS` | `1800` | 余潮信使全员离线后，准备室和已结算房间的保留秒数 |
| `SAVE_INTERVAL_SECONDS` | `5` | 余潮信使联机自动保存间隔，单位为秒 |
| `MAX_ROOMS` | `64` | 余潮信使有玩家在线的房间数上限 |
| `TURN_SECONDS` | `45` | 萌岛大亨每步操作的等待秒数，超时由电脑代操作 |
| `RECONNECT_SECONDS` | `90` | 萌岛大亨断线后自动接回原位的秒数，超时可从列表重返未结束的对局 |

反向代理需把站点根路径和各子路径转到同一服务，保留原始 `Host`，为 `/ws/` 转发 WebSocket 升级请求。浏览器语音需要 HTTPS 或本机地址，并需要允许使用麦克风。[健康检查](http://localhost:8080/health) 返回 `{"ok":true}`。

[镜像工作流](.github/workflows/image.yml) 在推送到 `master` 或 `main` 后自动验证代码和 Compose 部署。验证通过后，工作流会将 Linux AMD64 和 ARM64 镜像发布到 GHCR，标签为 `sha-<提交短哈希>`。默认分支还会更新 `latest`。拉取请求只运行验证。手动运行工作流时，勾选 `publish` 即可在验证通过后发布。

已有可拉取的镜像时，在 `.env` 中填写 `IMAGE=ghcr.io/kkqy/vibegame:latest` 或自己的镜像地址，再执行 `docker compose up -d --no-build --pull always --wait`。

## 本地开发

需要 Go 1.26 及以上、Node.js 24.12 及以上和 PostgreSQL。使用 Docker Compose 启动独立的开发数据库时，在根目录执行以下命令。

```sh
npm ci
npm run db:up
npm run dev
```

整站开发地址为 [localhost:8080](http://localhost:8080/)。开发数据库只在本机 `127.0.0.1:55432` 监听，使用独立卷。运行 `npm run db:down` 停止开发数据库并保留数据。

使用现有 PostgreSQL 时，跳过 `npm run db:up`，设置 `DATABASE_URL` 为开发库的 PostgreSQL 连接地址。以下地址对应本项目的开发数据库。

```sh
export DATABASE_URL='postgres://vibegame:vibegame@127.0.0.1:55432/vibegame?sslmode=disable'
export TEST_DATABASE_URL="$DATABASE_URL"
```

`npm run dev` 默认只在本机监听。直接启动 Go 服务时先设置 `DATABASE_URL` 或标准 `PGHOST`、`PGUSER`、`PGPASSWORD`、`PGDATABASE` 等变量，再运行 `npm run build` 和 `go run ./cmd/vibegame`。`HOST`、`PORT`、`DIST_DIR` 默认分别为所有网卡、`8080` 和 `dist`。

### 单独开发一款游戏

| 游戏 | 启动命令 | 本机地址 |
| --- | --- | --- |
| [余潮信使](games/rain/) | `npm run dev -- rain` | [8081](http://localhost:8081/) |
| [爆弹喵队](games/bman/) | `npm run dev -- bman` | [8082](http://localhost:8082/) |
| [萌岛大亨](games/rich/) | `npm run dev -- rich` | [8083](http://localhost:8083/) |

三个命令可以同时运行。每个服务只编译选中的游戏和公共代码，使用自己的 `.tmp/games/<id>/dist/` 网页、按游戏和端口区分的数据库 schema 及独立登录 Cookie。验证同一账号切换游戏请使用整站模式。

```sh
# 修改余潮信使时，按需要选用
npm run check -- rain
npm test -- rain
npm run catalog -- rain
npm run build -- rain
npm run test:browser -- rain
```

省略 `-- rain` 即可处理整站。设置 `TEST_DATABASE_URL` 后，Go 测试会运行 PostgreSQL 集成用例。浏览器测试会自行编译、创建临时 schema、注册临时玩家并启动独立服务。可用 `CHROME_PATH` 指定 Chrome 或 Chromium，设置 `SCREENSHOTS=1` 将截图保存在 `.tmp/`。

### 新增游戏

```sh
npm run new:game -- comet 星河 8091
npm run dev -- comet
```

示例会生成 `games/comet/` 和 `cmd/vibegame/game_comet.go`。修改游戏自己的清单、客户端、服务端和测试即可接入大厅。具体接口、数值导出和验证方法见[项目规范](docs/项目规范.md)。
