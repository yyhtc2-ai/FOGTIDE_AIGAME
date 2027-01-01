# 雾潮守灯人 · FOGTIDE

**Windows x64 单人离线生存试玩 · 0.7.0 首夜与同伴**

[最新策划案](SPEC.md) · [视听与交互设计 PDF](DesignPlan/FOGTIDE_首夜视听与技术设计.pdf) · [设计网页版](DesignPlan/FOGTIDE_首夜视听与技术设计.html) · [原交互评审稿](DesignPlan/FOGTIDE_首夜与同伴评审.html)

![引火束照亮脚下的营地](docs/images/night07.jpg)

右键点阿岑，说「去砍柴」，再请禾青「维持灯不要灭」。看右上潮钟，等五捆柴入箱。你也可以让同伴去找吃的。入夜后留在光里，离开光圈 **5 秒受击、11 秒倒地、17 秒死亡**（满血且未受其他伤害）。初始按 **4** 举火，只有 45 秒燃时。白天进洞也要备光。

旧版 0.6 的旅程会另建分支。照常先备份整个存档目录。以下还保留了手动加柴的玩法。

阿岑在北林砍柴，潮水很快会截断浅滩。你可以跟上去，把六捆改成四捆，给他留足回程时间；也可以留守灯旁，等他真正把柴送回来。等人走出画面，再喊就来不及了。

[下载 0.7.0 Windows x64](https://github.com/yyhtc2-ai/FOGTIDE_AIGAME/releases/download/v0.7.0/FOGTIDE-v0.7.0-win-x64.zip)　·　[设计资料 ZIP](https://github.com/yyhtc2-ai/FOGTIDE_AIGAME/releases/download/v0.7.0/FOGTIDE-v0.7.0-Design.zip)　·　[发布记录与校验](https://github.com/yyhtc2-ai/FOGTIDE_AIGAME/releases/tag/v0.7.0)　·　[本地总目录](打开这里.html)　·　[实现与验收手记](docs/fieldbook.html)　·　[图解手册 PDF](docs/guide.pdf)　·　[文字说明](docs/windows.txt)　·　[实测记录](docs/QA.md)　·　[实现索引](docs/Implementation.md)　·　[技术详细设计](DesignPlan/FOGTIDE_技术详细设计.md)

![首夜的盐脊营地，Windows 客户端实机画面](docs/images/shore.jpg)

## 玩第一夜

1. 从发布页下载 **win-x64.zip**，不是源代码包。用 PowerShell 的 `Get-FileHash` 核对发布页的 `SHA256SUMS.txt`，把**整个文件夹**解压到本地，双击 `FOGTIDE.exe`。这是未签名的测试版本。无需安装 Node、OpenGame、模型或登录游戏。
2. 选「新的旅程 → 中型 → 教学首夜」，保留 `FOG-01`。05:00 按 **Enter**，点「备柴 5 捆」写入草稿，再按 Enter 发送，Esc 离开交谈。聊天时世界仍以四分之一速运行。
3. 同伴必须听见并答应。离屏后，约好的工作仍继续，新话不送达，之后也不补发。想改单就跟到北林。先练守灯则留在营地；营箱没收货前，不能透支在路上的柴。
4. **入箱不是点灯。** 06:20–06:30 靠近风箱灯，按 E 选营箱，投入 5 捆。每捆提供 20 秒燃时。08:00 看第一夜的结果。错过也能继续，只有老汀真正死亡才结束。
5. 次日试着去贝滩找潮菜和贝肉，或做个木桶交给阿岑，请他去风井打水。入夜前留足燃料。之后可去白牙盐洞找镜片，为三座副灯续火。每 28 天轮过四季，日期不重置。

**别让坏掉的食物占满行囊。** 每个清晨按 Tab 检查格子。有坏食物时，回到场景按 R，每次把一份投作诱饵；没有坏食物时会用掉响壳饵。投饵或被救起后会切到手动，想继续托管再按 T。托管不会让角色免于饥饿。

**想把营地住满？** 当面问砚九「砚九，汇报进度。」保证背包里有两卷苔布，到风井交一卷，再在营地附近搭两张空草铺。当面邀请并按短码确认后，砚九和砚宁会各自走回住处。两个人各占一张床，各自有十格行囊，不是跟在身后的装饰。

| 想做什么 | 操作 |
|---|---|
| 移动与接管 | WASD / 方向键、右键寻路、Shift 跑。T 托管老汀，再移动即可接管 |
| 查看或工作 | Q 切目标，E 交互，X 停手。F1 看手册，M 查潮路和旧海图 |
| 战斗或救人 | 左键出手，空格闪步，R 投饵。倒地后 45 秒内，带苔布近身连续按住 E 三秒 |
| 整理物品 | 数字 1–0 用物，Tab 行囊，B 制作。每人固定十格和七个装备位。别人能收礼，但你不能翻他们的包 |
| 离开游戏 | Esc 逐层返回或暂停，保存后退出。正常退出期间世界不推进。备份整个 `%APPDATA%\FOGTIDE\Voyages` |

小 / 中 / 大地图分别为 256、384、512 米见方，初始 12、18、24 名 NPC，不含老汀。伴随者、旅人和东堤居民使用相同的人类规则。游戏自带自主行动、托管和 16 类本机指令。[可选语意辅助](docs/language.txt)只给有限的问答或可编辑的建议，并不是开放式对话。权重和推理程序不随发行包分发。

![走近同伴再发言](docs/images/talk.jpg)
![换装前查看主手、副手和十个背包格](docs/images/pack.jpg)

## 开发和验证

本仓库的可执行工程在 `apps`、`packages` 和 `content`。TypeScript 模拟器是世界状态的唯一写者，20 步 / 秒。Windows 版由 Electron 启动独立模拟进程，Three.js 显示纸片角色和海岸地形。浏览器预览用于检查输入、规则和画面，不读写桌面版存档。请见 [OpenGame 本机部署与复测](OpenGame/README.md)。

在 Windows x64 的全新目录使用 Node.js 24、npm 和 Python 3.11 或更新版；开发依赖锁定在 `package-lock.json`。首次装依赖需要访问软件源和 Electron 发行文件。

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd run test:unit
npm.cmd start
# 从完整仓库打包；若目标目录已存在，先另行保存，不会直接覆盖
npm.cmd run package
npm.cmd run test:windows -- --run=acceptance-01 --offline
# 快速复验另一份解压包：--run 必须换新名字，路径可包含空格
# npm.cmd run test:windows -- --run=unpacked-01 --quick --offline "--exe=D:\试玩 01\FOGTIDE-win32-x64\FOGTIDE.exe"
```

- 改表后用 `python tools/import_content.py` 重编内容，检查 `content/catalog.json` 的差异；旧档依赖原来的配置指纹，先复制整个存档目录。设计图稿和 PDF 不会自动随表变化。
- Windows 验收需要可交互的桌面，运行中不要抢焦点。脚本用真实按键和鼠标，档案隔离在 `build/proof`；命令、画面与结果保存在相应的标签目录。读取外部目录时，只传入自己已核对过的同版游戏。`--offline` 只让验收窗口离线并从本地重新加载，不改电脑网络。完整验收会实时守一夜、在三档地图各走一趟改令，并在大图切换 F11 全屏。仅检查启动与继续请加 `--quick`。
- 想从头复现长线流程，运行 `npm.cmd run test:voyage`。PowerShell 设 `$env:FOG_REPLAY='1'` 会用同一组输入再走一次并核对世界散列；`$env:FOG_PACT='1'` 改走东堤两张铺位的流程。测试另存到 `build/tests`，不会改玩家旅程。
- `npm.cmd run test:chronicle` 跑固定种子下的一次托管，默认上限为 56 夜，死亡就停止。设置 `$env:FOG_TIDY='1'` 会在清晨投掉坏食物，并在需要时重新开启托管。这里走的是加速逻辑，不是让窗口挂 56 夜。
- 已装依赖后可运行 `npm.cmd run preview` 或在本机工作室打开项目。`npm.cmd run test:maps` 对三档各测一万张地图，耗时较长。其他用例、限制和复现方法在[实测记录](docs/QA.md)。
- 阅读手记只需本机浏览器。维护者如需重建离线手记，先用 `npm.cmd install --prefix build/reader --no-save --ignore-scripts marked@17.0.5` 独立装排版工具，不改游戏锁文件。`node tools/fieldbook.mjs --check` 比对现有页面；仅在更新 Markdown 或观测数据并另存原件后使用 `--update` 重新排版。
- 正式发行要求[已实测的同一份程序及配套记录](docs/QA.md)。先将报告和源码一并提交，从干净工作区运行 `python tools/release.py`。本地只想玩时直接使用 `npm.cmd run package` 的目录，无需做发行压缩。发布物在 `dist/v0.7.0`。从发布页取得两个 ZIP、清单和散列后，可用 `python tools/release.py --verify 下载目录` 对文件逐项回读。开发目录、用户存档、模型、调试钩子均不属于游戏发行包。

## 从方案到客户端

[技术详细设计 0.6 · 30 页 PDF](DesignPlan/FOGTIDE_技术详细设计.pdf) · [本地交互阅读版](DesignPlan/FOGTIDE_技术详细设计.html) · [0.6 历史方案下载](https://github.com/yyhtc2-ai/FOGTIDE_AIGAME/releases/download/v0.6.0/FOGTIDE-v0.6.0-Design.zip)

解压 **Design.zip** 后，双击根目录里的 [打开这里.html](打开这里.html)。可按顺序查看同屏改令、离屏未送达和营箱实收的三张实机图，再从目录进入各版设计。打开[实现与验收手记](docs/fieldbook.html)，在[逐日读数](docs/fieldbook.html#diary)中选一天，核对实机开局到第 29 日的饱食、幸存人数、守夜结果和内存。

以下为历史设计和评审入口。保存整个 DesignPlan 目录，在本地浏览器打开 HTML。**概念图与早期界面样机不等于实机画面；实现范围看版本说明和测试记录。**

## 系统数值、美术与 UI · 0.5

当时的数值试算和九个 UI 情境仍然可以离线打开，不会操作当前旅程。

| 入口 | 阅读与试演 |
| --- | --- |
| [系统功能与数值设计 · 22 页](DesignPlan/FOGTIDE_系统功能与数值设计.html) · [PDF](DesignPlan/FOGTIDE_系统功能与数值设计.pdf) | 第 8 页试一趟北林，第 10 页改人数与劳动量看 28 日缺粮；第 13–16 页核对战斗与救援 |
| [策划配置 · 16 表](DesignPlan/FOGTIDE_策划配置.xlsx) · [战斗与生态参数](DesignPlan/FOGTIDE_战斗与生态参数.json) | 72 个生存参数、47 条物品规格；8 种威胁的范围、动作、反制、掉落与回巢。JSON 为设计快照，不是运行代码 |
| [美术与 UI 细化 · 15 页](DesignPlan/FOGTIDE_美术与UI细化.html) · [PDF](DesignPlan/FOGTIDE_美术与UI细化.pdf) | 空景、透明图集、16 个图标、地图与 HUD、同屏、背包、添柴、危险提示和结算 |
| [界面交互样机](DesignPlan/FOGTIDE_界面交互样机.html) · [设计素材](DesignPlan/assets/Review05) | 9 个独立情境，支持 100% / 125% 文字。上方情境栏只用于评审，切换时重置，不连续模拟存档 |

## 专项方案 0.4

两份评审稿与总案使用同一套规则。**先看视觉案第 2 页，再试技术案第 6 页**：把阿岑的订单从六捆改成四捆，观察他什么时候能回来、灯还差多久。

| 方案 | 离线网页版 | 阅读版 | 评审重点 |
| --- | --- | --- | --- |
| 游戏视觉效果 · 19 页 | [暮光与入夜对照](DesignPlan/FOGTIDE_游戏视觉效果方案.html) | [PDF](DesignPlan/FOGTIDE_游戏视觉效果方案.pdf) | A13–19：装备分层与试穿、角色和怪物图鉴、资源图标、地图与无尽状态 |
| 技术开发 · 23 页 | [订单时间线](DesignPlan/FOGTIDE_技术开发方案.html) | [PDF](DesignPlan/FOGTIDE_技术开发方案.pdf) | T18–23：同构角色、换装事务、三档世界、长期存档与扩展验收 |

下载网页时保留 [assets](DesignPlan/assets) 整个目录，包括 [首夜概念图](DesignPlan/assets/Review02) 和 [新增角色、怪物、换装图](DesignPlan/assets/Review04)，或直接打开 PDF。图稿为 AI 辅助概念设计，网页只演示文档中的情境，均非游戏实机。实测结果请看本版测试记录。

## 设计案 0.4

| 文件 | 用途 |
| --- | --- |
| [交互设计案](DesignPlan/FOGTIDE_开发设计案.html) | 12 章和 0.4 专项，含同屏派工、逐件换装、地图选择和日期试演 |
| [阅读版 PDF](DesignPlan/FOGTIDE_开发设计案.pdf) | 33 页总案，含扩展规则、开发任务与验收用例 |
| [策划配置表](DesignPlan/FOGTIDE_策划配置.xlsx) | 16 张表，保留 0.4 全部页签，新增守夜预算、队伍口粮、生存参数和物品规格 |

![盐脊营地的黄昏 · 早期概念图，非实机截图](DesignPlan/assets/FOGTIDE_盐脊营地概念图.png)
