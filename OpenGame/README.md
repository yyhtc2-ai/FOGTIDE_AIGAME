# OpenGame 本机工作室

Windows 客户端可以脱离本目录运行。这里是 [nexu-io/OpenGame 的本机工作室](https://github.com/nexu-io/opengame/tree/8b497f8fa76efedcfa763bd20bb793b12366e5a9) 与 FOGTIDE 的连接部分，不是另一个数值版本，也不需要把用户的旅程上传到任何网站。

## 这台开发机

1. 双击 `D:\OpenGame\Start-OpenGame.cmd`。这会启动或复用工作室并打开本机浏览器。不要求登录 GitHub 或配置模型。
2. 进 Game 页，选 **雾潮守灯人 · FOGTIDE**，进入试玩。本次地址 `http://localhost:4173/game`，服务启动后以 `D:\OpenGame\logs\local-url.json` 为准。端口被占用时不要假定仍是 4173。
3. 玩一遍教学。进入聊天输入“阿岑，天黑前去北林砍6捆干柴，送回营地木箱。”，等他出屏再改四捆。实际仍应交付六捆。可开 Tab 行囊和 M 海图，观察天气、潮路、负重与队友。
4. **预览的旅程和设置只保存在当前页，刷新即丢弃。** 长期游玩请用 Windows 包。开发机预览只供本机，不要把服务暴露到局域网或公网。

本机项目 ID `f64127ef-80fd-5952-9767-0ce6d3b4e7ca`，数据在 `D:\OpenGame\data\games\<ID>`，不是仓库。其他机器不要复用这个 ID。上游代码、Node 26.11.1、依赖、工作室日志、预览缓存及用户数据都没有纳入 Git。没有添加登录时自启项。

![工作室的实际试玩：盐脊营地、十格行囊、同屏交谈](../docs/qa/studio.jpg)

## 从源工程更新

先保存工作室里的手改内容。命令从本仓库根执行（已完成 `npm ci`）。同步器只接受给定 ID 且标题匹配的 FOGTIDE 项目，默认根为 `D:\OpenGame`。如换目录，仅本次终端设置 `$env:FOG_STUDIO`；运行时非默认布局还需 `$env:FOG_STUDIO_NODE` 指向 node.exe。

```powershell
npm.cmd run build
$id = 'f64127ef-80fd-5952-9767-0ce6d3b4e7ca'
node OpenGame/sync.mjs "--project=$id"
# 检查工作室的三张截图与日志。只检查已有工程时可加 --verify-only。
node OpenGame/sync.mjs "--project=$id" --ready
```

- 本机 Node 通过 stdio 协商 MCP，查询工具和工作流；由 Game 接口写入页面、样式、构建脚本及 [design](design/) 说明。图集和音乐按 Game 适配器的文件布局复制，再比对 SHA-256；它们不出现在 Design Studio 的资产计数中。不要把资产计数为零误报为未加载或成功，需检查网络请求和实际截图。
- Studio 禁止子 Worker。`bridge.ts` 以页内传输运行同一 Runtime 和状态投影。`__PAGE_SESSION__` 仅在 Studio 为真，去掉持久化偏好读写。使用宿主 CSP；不把桌面 preload、Node、文件系统、私有配置、测试档或外部服务带入页面。
- `--ready` 先捕获封面、跑 validate 和 playtest，断言通过才更新状态。不改变 GitHub 可见性，不执行 web_publish。`__omGame` 仅在该预览暴露；读取的是主角 ID 与当前坐标，独立验证会话不写入正在玩的那一局。
- 复核 `logs/fog-studio-{validate,playtest,project}.json`。回读 playtest 的 clients[0].assertions、selfTests、consoleErrors、failedRequests 和截图；不能只看 MCP 调用返回的 ok。单人没有联机房间，测试机上也不把预览的帧率当作 Windows 实机跑分。

## 新机器部署

以下是本次使用的隔离布局。将 `$root` 指向全新目录，已有安装不要重装。Git、浏览器和访问上游软件源的网络需可用。工作室与游戏分别装依赖，不改系统 Node。

```powershell
$root = 'D:\OpenGame'
if (Test-Path -LiteralPath $root) { throw 'Choose a fresh directory' }
New-Item -ItemType Directory -Path $root,"$root\logs","$root\data","$root\src" | Out-Null
Copy-Item -LiteralPath .\OpenGame\start.cjs,.\OpenGame\Start-OpenGame.cmd -Destination $root
$env:GIT_LFS_SKIP_SMUDGE='1'
git -C "$root\src" init
git -C "$root\src" remote add origin https://github.com/nexu-io/opengame.git
git -C "$root\src" fetch --depth=1 origin 8b497f8fa76efedcfa763bd20bb793b12366e5a9
git -C "$root\src" checkout --detach FETCH_HEAD
$node='node-v26.11.1-win-x64'
curl.exe -fSL "https://nodejs.org/dist/v26.11.1/$node.zip" -o "$root\runtime.zip"
$expected='97f36a8a9684ff0d3e35758b4610fef5b628a5880e96f2ccc11240e5daf9934e'
if ((Get-FileHash "$root\runtime.zip").Hash -ne $expected) {throw 'Hash mismatch'}
Expand-Archive -LiteralPath "$root\runtime.zip" -DestinationPath $root
$env:FOG_STUDIO=$root
$env:APP_DATA_DIR="$root\data"
$env:APP_AUTO_UPDATE='0'
$env:PATH="$root\$node;"+$env:PATH
Push-Location "$root\src"
try {
  npm.cmd ci --include=optional --no-fund --no-audit
  if ($LASTEXITCODE) {throw 'Install failed'}
  npm.cmd run build:studio
  if ($LASTEXITCODE) {throw 'Studio build failed'}
} finally { Pop-Location }
node --experimental-strip-types "$root\start.cjs"
node OpenGame/mcp-check.cjs
# 回到 FOGTIDE 源工程，确认已生成 build/runtime。仅首次创建时执行下一句。
node OpenGame/sync.mjs --create
# 记下输出里的新 ID。检查预览，按“从源工程更新”用新 ID 执行 --ready。
```

上游版本见[工作室源码](https://github.com/nexu-io/opengame/blob/8b497f8fa76efedcfa763bd20bb793b12366e5a9/README.zh-CN.md)与 [Node 发布校验清单](https://nodejs.org/dist/v26.11.1/SHASUMS256.txt)。安装脚本 `start.cjs` 和 `Start-OpenGame.cmd` 是复制到工具根后使用的启动器，不要在本仓库原路径双击。

## 保全和恢复

同步前，先关闭编辑中的预览，并单独复制整个本机项目目录。同步还会把其将覆盖的文件和散列放在 `build/studio/previous-<时间戳>`，这不是完整项目备份。恢复时先退出本机工作室、将当前项目另行保留，再把完整副本放回相同 ID 目录，重启后做 `--verify-only`。切换代码版本时优先在独立工作目录重建并创建另一个测试项目。不要将旧的 game.json 混写到新项目，也不要触碰 %APPDATA%\FOGTIDE\Voyages。
