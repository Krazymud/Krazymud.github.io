# 四人麻将

## 本机运行

使用 Node.js 24。项目已有依赖时，`npm run dev` 可直接访问开发站的 `/mahjong`。`npm run build` 同时构建主站与四人麻将，`npm run preview` 包含本地房间接口。开发、预览和独立服务各自维护房间。

仅运行四人麻将时，在项目根目录执行以下两条命令。

```sh
npm run build:mahjong
npm run mahjong:server
```

打开 [本机牌桌](http://127.0.0.1:8787/mahjong)。创建房间后可在其他独立标签页用六位房号加入，开局时空位由电脑补齐。单人练习完全在浏览器运行。房间号用于入座，每个标签页只在自己的 sessionStorage 中保存当前房间和座位凭证。邀请链接仅携带房号。不要把座位凭证放入 URL 或日志。

## 部署

前端目录为 `dist/mahjong/`，所有资源 URL 都以 `/mahjong/` 开头。主站不提供导航、账号或同步。两个页面位于同一源，浏览器不会按路径强制隔离存储，隔离依赖各自的代码。构建与房间服务均无需主站凭据。

1. 用单个常驻 Node.js 24 进程运行 `node mahjong-server/main.ts`，设置 `HOST` 和 `PORT` 适配运行环境。默认监听 `127.0.0.1:8787`。仅提供 API 时，只需根目录的 `package.json`、`mahjong-server/{main,http,rooms}.ts` 与 `mahjong/{game,patterns,protocol,rules,strategy}.ts`，保留相对路径。服务端不需要安装第三方依赖。进程也可以直接托管 `dist/mahjong/`。
2. 发布工作流将四人麻将的接口设为 `https://mj-api.erinamae.site/mahjong/api`，可用 GitHub Actions 变量 `VITE_MAHJONG_API_URL` 覆盖。该值会公开打包，不能含凭据。接口接受 JSON POST 和 OPTIONS，禁用缓存和请求正文记录。线上只允许来自 `https://erinamae.site` 的浏览器请求。切换站点时，需同步修改反向代理的来源限制和房间服务的 `MAHJONG_ORIGINS`。
3. COS 发布脚本把同一入口写入 `mahjong`、`mahjong/` 和 `mahjong/index.html` 三个对象，均按 HTML 重新验证。发布后检查这三条路径及带房号的邀请链接，并核对 CDN 没有用主站首页兜底。静态部署本身只能运行单人练习。
4. 从两台设备加入同一房间，确认双方只看到自己的手牌、另两个座位自动补齐，刷新可以继续。上线前避免多实例轮转，所有房间只驻留内存，进程重启会清空房间。无人访问一小时的房间会过期，等待开局时断线 90 秒释放座位。牌局中失联 20 秒后电脑托管，原标签页恢复连接可接手。

## 独立服务器

服务定义位于 `mahjong-server/deploy/`。服务器的 `/opt/mahjong/bin/` 放置经官方校验和验证的 Node.js 24 和 Caddy 2 可执行文件。版本目录 `/opt/mahjong/releases/<版本>/` 包含前述最小文件集和服务定义，软链接 `/opt/mahjong/current` 指向生效版本。两个 systemd 单元使用独立动态用户。房间只监听本机 8787。Caddy 负责 80 和 443，管理证书续期，只代理指定域名和路径。保留其 `/var/lib/mahjong-tls` 状态目录，不将证书或私钥打包。

后端升级前先确认没有进行中的牌局。校验配置后切换版本链接，重启 `mahjong.service`。Caddy 配置变化时再重启 `mahjong-tls.service`。更新单元文件后需要 `systemctl daemon-reload`。如需回退，把链接改回前一生效版本并重启相应服务。前端发布不重启后端。检查健康状态时向接口发 OPTIONS 并携带主站 Origin，预期返回 204。没有来源或路径不匹配的请求返回 404。

## 手机横屏

手机默认横向显示大厅、等待室、牌桌和结算。竖屏锁定时用 CSS 旋转整个界面。设备实际横放后直接使用横向布局。右上角「屏幕」可选反向横屏或跟随系统，偏好仅保留在当前标签页。输入昵称、房号时如系统键盘压缩可视区域，会临时按系统方向显示输入框。

浏览器支持时，在用户点击创建房间、加入房间或单人练习的同一次操作中尝试原生全屏并锁定方向。拒绝请求不会影响开局或重连。浏览器模拟能覆盖布局、点击与方向切换，实际全屏权限、刘海、软键盘与微信内置浏览器仍需真机核对。相关代码见 `mahjong/useDisplay.ts`、`mahjong/landscape.css` 和 `mahjong/wideTable.css`。

## 实战辅助和声音

右上角「对局设置」可分别调整实战辅助、防误触、普通话报牌、牌桌音效和动效，偏好只保存在当前标签页。默认选牌后按「出牌」确认，再点同张取消。已有胡牌机会时，放弃胡牌要在 3.2 秒内再次点击同一操作。关闭防误触后恢复连点出牌。

「听」表示打出后至少有一种未见张数大于零的听牌。点听牌条查看每张牌可自摸还是也能接炮。按四张扣除自己的手牌、牌河和可见副露，包含正要打出的牌。未见张数也包含其他玩家手里的牌。计算只用本地可见快照，红中较多时交给独立 Worker。辅助开关不影响其他玩家和服务器裁决。

语音和碰牌音效为本项目独立制作，位于 `mahjong/sounds/`。两条 MP3 按固定时长切片，报牌每段 1.2 秒，牌桌音效每段 0.5 秒。语音前 34 段按牌面编号，之后为吃、碰、杠、胡了、自摸、抢杠胡、流局、暗杠、补杠。只播放已确认的事件，重连或切回前台不补播。浏览器限制自动播放时先点击页面，再使用「试听」。不提交原始录音工程、声音参考或私有文件。

## 规则与验收

每桌四局，逐局轮庄。自摸由其余三家各付一份，接炮或抢补杠仅由出牌者付一份。每局最多一人胡牌，同级按距出牌者的先后顺序裁决。大牌模式排除鸡胡。红中变的红中在胡牌时可替牌，副露按原牌，保留全部字牌。各番型基础分和叠加表在 `mahjong/patterns.ts`，页面说明和结算共用此表。

```sh
npm test
npm run build
node scripts/mahjong-landscape.mjs
node scripts/mahjong-landscape.mjs --webkit
node scripts/mahjong-play-check.mjs
node scripts/mahjong-play-check.mjs --webkit
node scripts/mahjong-four-check.mjs
node scripts/mahjong-four-check.mjs --webkit
```

浏览器回归需安装对应的 Playwright 浏览器或 Chrome。默认在未设置外部 API 地址的本机构建上运行，只连接临时回环地址。获授权验证线上版本时，可显式加 `--published` 访问正式站点。横屏与实战辅助检查使用单人练习或模拟桌，测试音频使用页面实际加载的文件。联机检查创建专用测试房间，测试两人补位、离桌、刷新重连、四人整局与轮庄，退出时释放座位。
