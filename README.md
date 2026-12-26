# Vibe Game 游戏大厅

一次注册和登录，任选《余潮信使》《爆弹喵队》《萌岛大亨》。三款游戏共用一个 Go 服务、一个端口和一套账号。登录后点击卡片即可进入，也可以用方向键和回车键选择。各游戏主菜单上的返回箭头可以回到大厅。

![登录后的游戏大厅](docs/lobby.png)

[手机大厅截图](docs/lobby-mobile.png)

## 用 Docker Compose 启动

在项目根目录执行以下命令。首次构建会下载基础镜像和编译依赖。

```sh
docker compose up -d --build --wait
```

打开 [游戏大厅](http://localhost:8080/)，第一次使用时点击「注册」。昵称支持 2～12 个汉字、字母、数字、下划线或短横线，密码为 6～72 位。首次启动自动创建数据库。

```sh
# 查看运行状态和日志
docker compose ps
docker compose logs -f vibegame

# 停止服务。挂载在主机上的 data 目录会保留
docker compose down
```

更新代码后再次执行 `docker compose up -d --build --wait` 即可。构建阶段完成前端打包、类型检查和两端测试。运行镜像只需 Go 可执行文件及网页资源。

## 选择游戏

| 游戏 | 入口 | 玩法 |
| --- | --- | --- |
| 余潮信使 | [进入航程](http://localhost:8080/rain/) | 横版动作冒险，支持单人、本地双人和最多 4 人联机。联机合作中可创建房间、分享邀请链接或输入五位房间码。 |
| 爆弹喵队 | [前往星火群岛](http://localhost:8080/bman/) | 单人闯关和无尽模式，2～4 人合作或竞技。竞技可添加电脑陪练，练习赛不计入排行榜。 |
| 萌岛大亨 | [前往小岛](http://localhost:8080/rich/) | 八张地图，2～4 人同桌，可与电脑单机对战或邀请好友联机。支持文字聊天、语音和房主管理。 |

联机时每位玩家使用自己的账号。好友打开邀请链接后，若还没登录，登录或注册完成会回到对应游戏的入房界面。房间密码要单独告知好友。相同账号再次打开同一款游戏的联机连接，新页面会接手原席位。不同游戏的连接相互独立。

登录状态保留 30 天。点击大厅右上角「退出登录」会结束当前浏览器会话，并断开该会话下三款游戏的联机连接。

## 数据保存与重启

单实例部署。主机的 `./data` 默认挂载到容器的 `/app/data`。需要备份时先停止服务，再复制整个目录。

| 数据 | 保存位置与重启行为 |
| --- | --- |
| 账号和会话 | `data/vibegame.db`，密码以加盐 scrypt 摘要保存。 |
| 余潮信使 | 联机航程保存在 `data/rain.json`。全员离线时暂停计时，默认保留 30 分钟。重启后可用原账号回到房间。主动退出会释放席位。 |
| 爆弹喵队 | 章节解锁、最高分和三种排行存入账号数据库。断线保留席位 45 秒，单人战局暂停。服务重启会结束进行中的战局。 |
| 萌岛大亨 | 联机战绩存入账号数据库，可查看最近 10 场。断线后电脑代管，默认 90 秒内可重连。房间、消息和进行中的联机对局会在服务重启时结束，语音只在房间内转发。 |
| 本机进度 | 余潮信使的本地航程和航海图鉴、萌岛大亨的单人存档和星章、游戏偏好等在当前浏览器按账号分开保存。更换浏览器或设备后，这些数据不会自动同步。 |

## 部署配置

通过项目根目录下的 `.env` 或同名环境变量覆盖 [Compose 配置](compose.yaml)。例如只供同机反向代理访问时可设置 `HOST_PORT=127.0.0.1:8080`。

| 变量 | 默认值 | 作用 |
| --- | --- | --- |
| `HOST_PORT` | `8080` | 对外端口，也可填入主机地址和端口 |
| `DATA_PATH` | `./data` | 主机数据目录 |
| `IMAGE` | `vibegame:local` | 本地构建或远程拉取的镜像名 |
| `COOKIE_SECURE` | `false` | 公网 HTTPS 部署时设为 `true`，登录凭证仅经 HTTPS 发送 |
| `ROOM_TTL_SECONDS` | `1800` | 余潮信使全员离线后保留房间的秒数 |
| `SAVE_INTERVAL_SECONDS` | `5` | 余潮信使联机自动保存间隔，单位为秒 |
| `MAX_ROOMS` | `64` | 余潮信使的房间上限，含待重连的房间 |
| `TURN_SECONDS` | `45` | 萌岛大亨每步操作的等待秒数，超时由电脑代操作 |
| `RECONNECT_SECONDS` | `90` | 萌岛大亨断线保留席位的秒数 |

反向代理需把站点根路径和各子路径转到同一服务，保留原始 `Host`，为 `/ws/` 转发 WebSocket 升级请求。浏览器语音需要 HTTPS 或本机地址，并需要允许使用麦克风。[健康检查](http://localhost:8080/health) 返回 `{"ok":true}`。

[镜像工作流](.github/workflows/image.yml) 在推送和拉取请求时自动检查代码及部署。需要发布时，在 GitHub Actions 手动运行并勾选 `publish`。验证通过后会构建 Linux AMD64 和 ARM64 镜像，并推送到当前仓库的 GHCR。默认分支的手动发布会更新 `latest`。

已有可拉取的镜像时，在 `.env` 中填写 `IMAGE=ghcr.io/kkqy/vibegame:latest` 或自己的镜像地址，再执行 `docker compose up -d --no-build --pull always --wait`。

## 本地开发

使用 Go 1.26 或更高版本、Node.js 24.12 或更高版本。Node.js 用于构建网页和执行测试。

```sh
npm ci
npm run build
go run ./cmd/vibegame
```

直接启动时，`HOST` 默认为所有网卡，`PORT` 默认为 `8080`，`DATA_DIR` 默认为 `./data`。仅在本机访问可执行 `HOST=127.0.0.1 go run ./cmd/vibegame`。修改网页后重新构建，修改 HTML 模板后重启 Go 服务。

- [服务入口](cmd/vibegame) 负责页面、登录、注册、退出和各游戏接口。
- [账号](internal/account) 管理 SQLite 会话和战绩。[实时连接](internal/realtime) 管理 WebSocket、连接接替与计时。
- [余潮信使](internal/rain)、[爆弹喵队](internal/bman)、[萌岛大亨](internal/rich) 分别实现 Go 房间和对局规则。爆弹喵队的单人模拟也在 Go 中运行。
- [客户端](web) 负责界面、输入、画面、声音，以及余潮信使和萌岛大亨的本地玩法。改动地图和数值表后运行 `npm run catalog`，将生成的两份 `catalog.json` 与代码一起提交，供 Go 编译时嵌入。
- [素材说明](docs/素材说明.md) 记录随项目提供的画面、音频和字体许可。

### 验证

```sh
mkdir -p .tmp
export TMPDIR="$PWD/.tmp"
npm run check
npm test
go test -race ./...
go vet ./...
docker compose config -q
npm run build
CHROME_PATH="$(command -v google-chrome)" npm run test:browser
```

`CHROME_PATH` 指向本机 Chrome 或 Chromium 可执行文件。浏览器测试会临时编译并启动 Go 服务，在独立目录创建账号和存档，使用两套浏览器会话和模拟麦克风验证登录、切换游戏、联机、重启续局以及退出登录。设 `SCREENSHOTS=1` 可把截图保留在 `.tmp/`。
