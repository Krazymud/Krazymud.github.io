# 双人麻将实时牌桌

## 先在这台电脑试玩

在项目根目录执行 `npm run mahjong:demo`，在同一台电脑分别打开输出的女生席和男生席链接。两席使用不同的本机端口，任选一方开桌，另一方入座。服务仅监听本机，关闭进程后清空本次联机对局，不连接正式站点、腾讯云或相册。两个窗口都开声音会听到双份，可用右上角喇叭关闭其中一席的声音。

`node scripts/mahjong-demo.mjs` 生成的 `scripts/.cache/mahjong/index.html` 另供离线陪练与同机轮打，包含音频。

## 没有常驻主机时

可以使用[腾讯云托管](https://docs.cloudbase.net/run/introduction)运行单实例容器。云托管支持 WebSocket，空闲时可缩到零实例。牌局另存到[腾讯云文件存储 CFS](https://docs.cloudbase.net/run/deploy/configuring/storage/cfs)，即使容器重建也可续局。创建资源前确认可用地域、网络、挂载支持和费用，存储及网络可以单独计费。

1. 在项目根目录运行 `npm run mahjong:build`。仅使用 `scripts/.cache/mahjong/service/` 作为构建上下文，内含 Dockerfile、.dockerignore、mahjong.cjs、ws-LICENSE.txt 和本说明。切勿上传整个项目。镜像使用非 root 的 node 用户。
2. 准备独立的私有 CFS 子目录。将云托管与文件系统接入可互通的 VPC 和子网，按产品说明将该目录读写挂载至容器的 `/data`，只授予运行账号访问权限。确认容器中 UID 1000 可写，且 Linux 挂载信息中该目录为 nfs 或 nfs4。缺失或只读挂载会阻止启动。
3. 使用单版本、最小 0、最大 1 个实例，确保单实例能同时接收至少两个 WebSocket 连接。端口为 8080，健康检查路径为 `/healthz`。Dockerfile 已设置 `MAHJONG_RUNTIME=cloudbase`，牌局文件固定在 `/data/mahjong.bin`。不要把 COS 相册目录用作存储。
4. 按下文准备两串独立密钥和 `MAHJONG_ORIGINS`，通过平台的私密配置注入。先验证 HTTPS 健康检查和 WSS 的 `/mahjong` 路径，再按部署顺序第 4–6 步更新签发函数、网站配置和双端验证。只有开通 HTTPS 的正式域名可作为云托管模式的网页来源。
5. 升级服务前收桌，确保上一版本已停止且没有流量，再将新版本切到全量。存档写入时检查上一版本并独占暂存路径。发现残留 `mahjong.bin.next` 时先停用全部写入进程，保留两份文件，在隔离目录用原密钥分别验证可恢复的版本。不要直接删除或覆盖任一份。

未设置 `VITE_MAHJONG_WS_URL` 时主站继续使用 COS。网站的普通发布不会自动开通云托管、更新 SCF 或改动现有对局。

## 使用已有主机上线

- 一个能常驻运行 Node.js 24 的主机，一个能接收 WSS 的 HTTPS 域名或反向代理路径，以及一个可写、可持久保留的私有目录。服务仅支持一对玩家、一份文件、单个进程。请勿开启多副本或在同一目录上同时启动两套服务。
- 现有的腾讯云 STS 签发函数。它额外为已解锁的设备签发一次性短票。实时服务只接收短票和设备标识，仅在首次连接和重连时申请票据。无需给实时服务配置库口令、主站密钥或腾讯云凭据。
- 在本机安装项目依赖后运行 `npm run mahjong:build`，得到 `scripts/.cache/mahjong/service/mahjong.cjs` 和 ws 许可证。签发函数按[云函数打包说明](qinglu-cos-cdn.md#10-scf-sts-issuer-scfsts-issuer)单独打包，入口为 `index.main_handler`。普通网站发布不会上传这两个服务。

## 部署顺序

1. 在私有环境里分别生成两串独立的随机密钥。可以执行两次 `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`。保存到私有配置，不写入仓库、前端和日志。
2. 在 Node 主机设置下表环境变量。启动 `node mahjong.cjs`，配置进程管理器自动重启。访问 `http://127.0.0.1:8787/healthz` 应得到 `{"ok":true,"protocol":1}`。
3. 让 HTTPS 反向代理把 `/mahjong` 通过 WebSocket 转给本机，保留浏览器发送的 Origin。示例见下文。线上只用受信任证书的 WSS。
4. 在腾讯云函数中保留所有现有变量，新增同一个 `MAHJONG_TICKET_KEY`，更新签发函数代码并确认线上地址指向新版本。保留现有 CORS 配置，允许主站的 POST。原有 STS、推送请求仍可用。
5. 在 GitHub Actions 的仓库变量添加 `VITE_MAHJONG_WS_URL`，例如 `wss://play.example.com/mahjong`，再构建和发布网站。该变量只存公开地址。不要在地址内添加密钥、凭据或查询参数。
6. 两人先保存其他编辑，再在「陪伴设置」刷新到新版。分别从「今天」或像素小屋打开麻将，顶部显示「实时」后开桌。实测两端互相出牌、切后台再回来、断网重连、服务重启后恢复，以及关闭牌桌。

| 主机变量 | 用途 |
| --- | --- |
| `MAHJONG_TICKET_KEY` | 第一串 64 位十六进制密钥，与签发函数共享 |
| `MAHJONG_DATA_KEY` | 第二串 64 位十六进制密钥，只给牌桌服务。保留原密钥才能恢复旧局 |
| `MAHJONG_ORIGINS` | 精确允许的网页来源，例如 `https://erinamae.site`，多项用逗号分隔，不含末尾斜杠 |
| `MAHJONG_FILE` | 私有绝对路径，例如 `/var/lib/shiguang/mahjong.bin`，父目录须已存在且只对服务账户可写 |
| `PORT` | 可选，默认 8787，仅绑定 127.0.0.1 |

Nginx 的 HTTPS 站点可加入以下配置。

```nginx
location = /mahjong {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 75s;
    proxy_send_timeout 75s;
}
```

## 存档和故障处理

- 服务洗牌、校验轮次和出牌、判胡算分。活跃牌局只发各自可见的信息，对局结算后双方才拿到该局复盘。主机处理完整牌局，适用于两人共用一张私密牌桌。对战记录加密保存最近一场和最多 12 条战报，独立于相册及 COS 自动备份。进程重启后未完成对局可续打。数据密钥不匹配或文件损坏时服务拒绝启动，保留文件排查。
- 双方使用原浏览器续打。若更换设备且原座位已丢失，搭档可以显式收桌。席位绑定浏览器设备标识，沿用双方共享的解锁权限。
- 未配置实时地址时网站沿用原有 COS 联机。配置后，「查看原牌桌」可续打旧局、查看旧战报。新牌局和原牌桌独立保存，不做自动迁移。实时服务断开后暂停联机并重连，避免把同一局写到两处。本机陪练和同机轮打仍可用。
- 如需退回旧联机方式，先结束双方正在进行的实时对局，删除公开地址变量，再重新构建发布前端。保留服务存档和两串密钥。启用后的再次发布不需要更改密钥。

## 回归

- `npm test` 和 `npm run build`。
- `node --import tsx scripts/mahjong-check.mjs --realtime` 使用两个隔离上下文、测试签发函数和本机 WebSocket 裁判跑四局。加 `--webkit` 复验，去掉 `--realtime` 可测试原 COS 通道。
- 加 `--native-audio` 可在 Chrome 里验证原生播放器。验收用触控抬手启音，检查共享穿搭、抢杠等待期间的反馈，以及两套声线各 8 段报牌。Web Audio 路径检查实际信号，原生路径检查起播位置和播放进度。
- 手机实测时检查 Safari 和安卓浏览器。第一次打开「牌桌声音」应能听到配乐，两套报牌应能直接试听。逐一切换配乐、报牌、音效，再切后台、锁屏、恢复。确认配乐恢复后没有重播刚才的动作，离线冷启动也能直接跳到「自摸」和「补杠」。记录机型、系统和浏览器版本，记录中不包含口令或局面。
- 分别查看 `GAMEPLAY_STATUS` 和 `AUDIO_STATUS`。如果对局通过、原生媒体环境未能起播，默认退出码为 2，音频结果为 `unverified-media-env`。只验对局时可以显式加 `--allow-unverified-audio`，此时退出码 0 也不能代表声音通过。验收播放器应在支持音频的浏览器中取得 `AUDIO_STATUS=verified`，并在目标设备上试听。
- `node --import tsx scripts/offline-app.mjs` 检查离线更新、音频缓存与分段读取。加 `--webkit` 复验。单文件试玩依赖浏览器支持内嵌音频，若无法播放，可使用 Chrome、Edge 或运行 `npm run mahjong:demo` 通过本机 HTTP 试听。
