# 私人主站与四人麻将的独立域名切换

此方案已对接新版四人麻将的手动摇骰、赢家接庄、流局连庄、3D 资源与分段音频。独立开发和本机验收不需要修改 DNS、云服务器或线上牌局。

## 边界

| 用途 | 浏览器入口 | 应发布的目录 |
|---|---|---|
| 拾光与双人麻将 | `https://erinamae.site/` 及独立 Pages 备用站 | `dist/site/` |
| 竹间雀馆四人麻将 | `https://mj.erinamae.site/` | `dist/mahjong/` |
| 新版房间请求 | `https://mj.erinamae.site/mahjong/api` | 由 Caddy 转到原房间进程 |
| 老客户端兼容入口 | `https://mj-api.erinamae.site/mahjong/api` | 暂时保留原主站来源限制 |

两个站点分别使用自己的浏览器存储。新麻将站只允许访问同源 API，Caddy 转发前移除 Cookie 和 Authorization。房间认证仍由房间服务处理。主站口令、同步凭证、主站 Service Worker 和资料库均无需交给麻将站。两个子域仍属于同一站点，未来不要创建父域共享登录 Cookie 或向麻将来源放宽主站资料接口。

新版邀请、二维码和系统分享统一使用 `https://mj.erinamae.site/?room=六位房号`，战报只展示域名。房间和语音使用固定的同源路径，构建环境中遗留的旧接口变量无效。

主站旧入口 `/mahjong`、`/mahjong/` 和 `/mahjong/index.html` 只分发固定目标的跳转页。仅传一个由六个 ASCII 数字组成的 room 参数，保留前导零。其他参数与片段不转发。托管服务把失效书签交给主站 404 页面时，主站也应先离开该路径，再考虑是否加载私人内容。

## 使用与验收

- 不勾选「记住此设备」时，刷新或新开标签页须重新解锁。勾选后才保留不可导出的设备密钥和加密后的同步口令。旧版自动登录记录首次升级时失效，保留离线内容和待同步编辑。
- 「锁上」立即隐藏当前内容，通知同浏览器资料、同源的其他已更新标签页，并清除设备解锁授权。其他浏览器、设备、主站与备用站之间各自独立。上线后先更新应用并关闭仍运行旧脚本的标签页。
- 切换域名后，旧房号可继续使用。原站的座位凭证、战绩与头像偏好不会跨域复制。不要把凭证附到邀请链接。切换时不要让未结束牌局依赖页面刷新。
- 开发主站使用 `npm run dev`，四人麻将另开 `npx vite --config vite.table-dev.config.ts`，访问 `http://127.0.0.1:5174/mahjong/`。开发端口也分源。原有 `npm run build:mahjong` 和 `npm run mahjong:server` 保留。

在独立工作区使用 Node 24 执行以下检查。浏览器测试只使用模拟资料和本机房间，不传线上测试开关。

```sh
npm ci --ignore-scripts
npm test
npm run build
node scripts/verify-site-package.ts site
node scripts/verify-site-package.ts table
node --import tsx scripts/mahjong-isolation-check.mjs
node --import tsx scripts/mahjong-isolation-check.mjs --webkit
node scripts/mahjong-four-check.mjs
node scripts/mahjong-four-check.mjs --webkit
node --import tsx scripts/mobile-layout.mjs
node --import tsx scripts/offline-app.mjs
node --import tsx scripts/site-failover.mjs
```

如已安装 Caddy 2 和 OpenSSL，可用环境变量 `CADDY_BIN`、`OPENSSL_BIN` 指向可执行文件，再运行 `node scripts/mahjong-proxy-check.mjs --browser` 及附加 `--webkit` 的版本。测试只在回环地址启动临时代理，使用独立测试证书与私有目录，不修改系统信任链。

## 加载与缓存

四人麻将构建时用 Sharp 优化 WebP，保留原图和精灵图布局。FFmpeg 为网页输出 112 kbps 的配乐和 96 kbps 的环境声，分段报牌及音效保持原文件。优先用 ffmpeg-static，其次用系统 FFmpeg。如构建提示缺少 FFmpeg，本次包会保留原音频。体积优化发生在 Vite 命名之前，旧哈希文件仍应保留供未关闭的页面使用。

大厅填写昵称和房号时不加载音乐，点按其他控件后按设置启动声音。支持 Web Audio 的浏览器入座后才预取报牌和机械音效，主动试听可提前加载。检查首屏时应使用新浏览器资料，并分别记录首次进入、填写昵称、入座时的请求。

## 获准后的切换顺序

1. 对照届时的最新主线和四人麻将协议，保留后续主站数据备份。先确认牌桌空闲。记录原域名、原服务定义、当前发布链接及回退版本。核查备案接入状态、机器可用期限、80/443 端口和 Caddy 配置。此部署无需公开 8787。
2. 在隔离的构建环境运行 `npm run build:mahjong` 和 `node scripts/verify-site-package.ts table`。房间地址为同源的 `/mahjong/api`。也可在新工作流可用后手动运行 Build four-player mahjong，取得单独的静态包。该工作流只构建与归档。
3. 只把 `dist/mahjong/` 内的文件放到 `/opt/mahjong/web/releases/<版本>/`。核对目录只有 index.html 和 assets，再切换 `/opt/mahjong/web/current` 指向该目录，确保 Caddy 只读可达。保留上一版和旧页面可能仍引用的哈希资源。
4. 在现有 DNS 解析区新增主机记录 `mj`，指向经确认的广州 CVM。保留 `@`、`www`、`mj-api` 和既有 CDN 设置。若已有记录则先核对用途。
5. 验证并安装 `mahjong-server/deploy/Caddyfile`，保留原证书状态目录。检查房间服务允许的来源和转发的 Host。现有服务按同源 Host 接受新站请求，无需为静态分域重启牌局进程。若后续更换后端，须保留 `mahjong/dealer.ts` 等[完整模块](mahjong.md#部署)并使用配套的 `mahjong.service`。不要为切换静态站替换正在使用的游戏版本。若需重启房间进程或变更协议，先核实没有玩家，重启会清空内存中的房间。
6. 验证新站公开证书、入口、资源、语音和已授权的测试房间。检查新域名访问主站资料路径返回 404。新站确认正常后才发布主站的 `dist/site/`。旧链接在 COS 上有三个对象，需逐项确认缓存已刷新，分别核验带房号邀请和主站口令页。Pages 使用同一主站产物。
7. 仅四人麻将代码变化时独立构建，不触发主站 Pages/COS 发布。部署主站前运行 site 包检查。不要将整个 dist 或四人麻将构建目录上传到主站。

## 回退

主站切换之前，新站故障可恢复原 Caddy 配置和静态目录指向，旧入口继续服务。主站切换后优先回退新站独立静态版本，保留主站锁定保护。如果无法恢复，先让旧入口临时展示维护说明。撤下新域名前要先停止旧入口跳转，并核对域名记录没有指向即将释放的资源。
