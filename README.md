# 雾潮守灯人 · FOGTIDE

**Windows x64 离线生存试玩 · 0.9.0 五人启程**

[下载 Windows 游戏包](https://github.com/yyhtc2-ai/FOGTIDE_AIGAME/releases/download/v0.9.0/FOGTIDE-v0.9.0-win-x64.zip) · [发布记录和校验文件](https://github.com/yyhtc2-ai/FOGTIDE_AIGAME/releases/tag/v0.9.0) · [图解手册](docs/guide.pdf)

进入 **新的旅程**，点击人物或按 **1–5** 选角。每张立绘下面都有职业、性格、开局物资、体能和心智。选择海岸与时间，点 **进入营地**。游戏也支持用左右键切换角色。

![五名角色的选角界面](docs/images/characters.jpg)

| 按键 | 人物与职业 | 开局特点 |
| --- | --- | --- |
| 1 | 老汀 · 守灯人 | 身披蓑衣，随身带斧和潮叉，能砍树也能战斗 |
| 2 | 阿岑 · 伐木工 | 手持片石斧，体能 80，五秒砍一棵树 |
| 3 | 禾青 · 药师 | 带两卷苔布和两份潮菜，适合救援、备餐 |
| 4 | 陆栖 · 斥候 | 手持潮叉，带盐渍果、引火束和兽皮，适合远行 |
| 5 | 砚九 · 修械师 | 自带三份废铜和两根草绳，可用来制作工具 |

普通旅程始终有五人。你在盐脊营地起步，其余四人各自行动。选阿岑时，老汀会帮忙备柴。选砚九时，老汀在东堤等你。按 **F1** 查当前队伍的口令。换人请新开旅程，旧分支可从 **旅程记录** 按角色和种子找回。

本版采用 **15 格主栏和 8 格可卸挎包**。数字 1–0 对应前十格。主手、头和衣槽常驻，Tab 可管理全部七个装备位。挎包与蓑衣共用衣槽，卸下保留包内物品。玩家按格数和堆叠上限收纳，背架仍限六捆柴，同伴仍有搬运重量限制。

开局在营地附近拾取一根枝条和一块石片，制作片石斧，空手时自动装备。再用四根枝条、两块石片和一根草绳搭铆钉台。台边研制后可随身制作已学配方，潮棱镜仍需回台。普通制作约一秒，四格慢煮单独计时。

开发阶段只读取当前存档格式、地图版本和内容配置，升级后请新开旅程。游戏保留旧档，不会自动转换。

## 海岸与同伴

**角色资料**　[0.9.0 五人实机验收](docs/qa/五人开局与动作验收.html) · [交互评审](docs/qa/五人动作与音效交互评审.html) · [逐人测试和自检](docs/qa/五人角色与键鼠交互验收.md) · [单人 Debug](docs/SoloDebug.md)。

[物品系统与验收](docs/ItemSystems.md) · [最新策划案](SPEC.md) · [地图美术与技术设计](DesignPlan/潮滩与手图-美术与技术设计.md) · [240 项对照 PDF](docs/qa/地图美术优化回归报告.pdf) · [实测记录](docs/QA.md) · [开发修订](docs/Implementation.md)

![退潮时的盐脊营地与沙脊](docs/images/shore.jpg)

**从北林回营时先看沙脊。** 潮道上的踏石已经换成连片浅沙。沙面变深、积水汇入浅沟时，右上角开始倒数 30 秒。潮水盖过沙脊后走西岸高路，已建栈桥仍可走。海面和浅滩不再保留装饰符号。

按 **M** 打开海岸手图。周边页用深绿实线表示西岸高路，可走的天然潮道画棕色虚线。点地名或右侧列表即可标记方向。全岛页查看已探索的地形，远航页查看灯塔与盐洞的线索。

![手图上选中北林并查看两条路](docs/images/chart.jpg)

以老汀开局为例，左键点阿岑，说「去砍树」，再请禾青「维持灯不要灭」。看右上潮钟，等五捆柴入箱。你也可以让同伴去找吃的。入夜后留在光里，离开光圈 **5 秒受击、11 秒倒地、17 秒死亡**（满血且未受其他伤害）。老汀开局按 **4** 举火，只有 45 秒燃时。白天进洞也要备光。

**开发版存档**　当前开发版只读取存档格式、地图版本和内容配置一致的旅程。版本不符时请新开旅程，原文件会保留。同版本支持自动存档、备份恢复和晨档重试。

阿岑在北林砍树，潮水很快会截断浅滩。你可以跟上去，把六捆改成四捆，给他留足回程时间；也可以留守灯旁，等他真正把柴送回来。等人走出画面，再喊就来不及了。

[下载 0.9.0 Windows x64](https://github.com/yyhtc2-ai/FOGTIDE_AIGAME/releases/download/v0.9.0/FOGTIDE-v0.9.0-win-x64.zip)　·　[设计资料 ZIP](https://github.com/yyhtc2-ai/FOGTIDE_AIGAME/releases/download/v0.9.0/FOGTIDE-v0.9.0-Design.zip)　·　[发布记录与校验](https://github.com/yyhtc2-ai/FOGTIDE_AIGAME/releases/tag/v0.9.0)　·　[本地总目录](打开这里.html)　·　[实现与验收手记](docs/fieldbook.html)　·　[图解手册 PDF](docs/guide.pdf)　·　[文字说明](docs/windows.txt)　·　[实测记录](docs/QA.md)　·　[实现索引](docs/Implementation.md)　·　[技术详细设计](DesignPlan/FOGTIDE_技术详细设计.md)

![第一夜，灯火附近的营地](docs/qa/night.jpg)

## 玩第一夜

1. 从发布页下载 **win-x64.zip**，不是源代码包。用 PowerShell 的 `Get-FileHash` 核对发布页的 `SHA256SUMS.txt`，把**整个文件夹**解压到本地，双击 `FOGTIDE.exe`。这是未签名的测试版本。无需安装 Node、OpenGame、模型或登录游戏。
2. 选「新的旅程 → 老汀 → 中型 → 教学首夜」，保留 `FOG-01`。05:00 按 **Enter**，点「备柴 5 捆」写入草稿，再按 Enter 发送，Esc 离开交谈。聊天时世界仍以四分之一速运行。
3. 同伴必须听见并答应。离屏后，约好的工作仍继续，新话不送达，之后也不补发。想改单就跟到北林。先练守灯则留在营地；营箱没收货前，不能透支在路上的柴。
4. **入箱不是点灯。** 06:20–06:30 靠近风箱灯，按 E 选营箱，投入 5 捆。每捆提供 20 秒燃时。08:00 看第一夜的结果。错过也能继续，只有你选择的角色真正死亡才结束。
5. 次日试着去贝滩找潮菜和贝肉，或做个木桶交给阿岑，请他去风井打水。入夜前留足燃料。之后可去白牙盐洞找镜片，为三座副灯续火。每 28 天轮过四季，日期不重置。

**别让坏掉的食物占满行囊。** 每个清晨按 Tab 检查格子。有坏食物时，回到场景按 R，每次把一份投作诱饵；没有坏食物时会用掉响壳饵。投饵或被救起后会切到手动，想继续托管再按 T。托管不会让角色免于饥饿。

**想邀请东堤的居民守灯？** 如果你选择砚九，把下文的名字换成老汀。 当面问「砚九，汇报进度。」带两卷苔布去风井，向急救箱交一卷。在营地搭好两张草铺，一张休息，一张应急。再邀请他并按短码确认。砚九会从东堤步行回营。

| 想做什么 | 操作 |
|---|---|
| 移动与接管 | WASD 或方向键移动，Shift 跑。左键点地寻路，按住拖行。T 托管当前角色，移动接管 |
| 查看或工作 | Q 切目标，E 交互，空格找物资或工作，Alt + 左键查看，X 停手。F1 看手册 |
| 砍树与留根 | 装备片石斧，点击树干或靠近按 E。按住 E 可继续砍附近的树。最后一棵倒下后可以保留树桩，或按 E 挖根再补栽 |
| 战斗或救人 | 装备潮叉或碎岩锤后点敌人或按 F 找敌。Ctrl + F 扩大选敌范围，Ctrl + 左键指定目标。R 投饵。倒地后 45 秒内，带苔布近身连续按住 E 三秒 |
| 整理物品 | Tab 行囊，左键拿放，右键或数字 1–0 使用。Ctrl 拆分，Shift + 左键转移到已开容器，Shift + 右键放下 |
| 储物与烹饪 | 苇编挎包扩展八格。先开箱或餐盘，再按 B 优先取用其中的材料。石臼锅可选四格慢煮，填满后开锅，到时回来盛取。 |
| 制作 | 点左侧分类或按 B、Caps Lock 打开，世界继续计时。悬停看配方，点材料查做法或标记采集点。点击配方制作，随即再按住连做。W/S 换分类，A/D 选配方，松开空格或 Enter 确认。建筑预制后用 R 旋转，左键放置，右键保留预制件并收起 |
| 镜头和手图 | Z/C 转视角，滚轮缩放。M 打开地图，WASD 或拖动平移，Q/E 旋转。设置可切换到 Q/E 转视角、Tab 地图、I 行囊、J 交互、G 切目标 |
| 离开游戏 | Esc 逐层返回或暂停，保存后退出。正常退出期间世界不推进。备份整个 `%APPDATA%\FOGTIDE\Voyages` |

小 / 中 / 大地图分别为 256、384、512 米见方，普通旅程固定五人，含老汀、阿岑、禾青、陆栖、砚九。单人 Debug 只生成所选一人。游戏自带自主行动、托管和 16 类本机指令。[可选语意辅助](docs/language.txt)只给有限的问答或可编辑的建议，并不是开放式对话。权重和推理程序不随发行包分发。

![走近同伴再发言](docs/images/talk.jpg)
![换装前查看主手、副手和十个背包格](docs/images/pack.jpg)

## 单人 Debug

[五人动作与音效交互评审](docs/qa/五人动作与音效交互评审.html) 支持逐人逐帧回放、分层试听和导出意见。每人有 35 个单人模拟场景和 3 个多人动作预览。运行 `npm.cmd run test:cast` 验证五人评审，`npm.cmd run test:controls` 和 `npm.cmd run test:controls:window` 分别验证模拟与游戏窗口。

标题右上角切换到单人 Debug，选择一个角色进入独立旅程。F2 查看现场数值，F3 暂停后检查动作、装备和音效。该模式不生成其他人，也不启用本地语言模型。每个角色开发完成后都要执行 `npm.cmd run test:solo` 并复核现场表现。Windows 下运行 `npm.cmd run test:solo:field` 从隔离存档逐人测试实际键鼠操作。启动方式、测试范围和读档规则见[单人 Debug 与角色验收](docs/SoloDebug.md)。

## 开发和验证

本仓库的可执行工程在 `apps`、`packages` 和 `content`。TypeScript 模拟器是世界状态的唯一写者，20 步 / 秒。Windows 版由 Electron 启动独立模拟进程，Three.js 显示纸片角色和海岸地形。浏览器预览用于检查输入、规则和画面，不读写桌面版存档。请见 [OpenGame 本机部署与复测](OpenGame/README.md)。

在 Windows x64 的全新目录使用 Node.js 24、npm 和 Python 3.11 或更新版；开发依赖锁定在 `package-lock.json`。首次装依赖需要访问软件源和 Electron 发行文件。

```powershell
npm.cmd ci
npm.cmd run check
npm.cmd run test:unit
npm.cmd run test:map-art
npm.cmd start
# 本机打包到 D:\AIgame\out，生成带时间戳的目录及逐文件校验过的 ZIP，保留旧包
npm.cmd run package
npm.cmd run test:windows -- --run=acceptance-01 --offline
# 快速复验另一份解压包：--run 必须换新名字，路径可包含空格
# npm.cmd run test:windows -- --run=unpacked-01 --quick --offline "--exe=D:\试玩 01\FOGTIDE-win32-x64\FOGTIDE.exe"
```

- 地图专项使用本机 Microsoft Edge 和项目的 Playwright 依赖。`npm.cmd run test:map-art` 检查 104 个地图场景、11 个补充场景、36 组手图和 4,140 帧角色动作，另做 96 次边角地名排布检查。两种绘制路径还各检查 12 种季节与潮位组合，逐像素比对 220 块地表。测试生成 `build/proof/map-art/evidence.json`。新图必须遵守[地表美术约束](DesignPlan/潮滩与手图-美术与技术设计.md)。[本版记录](docs/qa/map-art.json)与[逐项决议](docs/qa/map-review.json)随包保留。发行校验会核对 240 个编号、16 项退役记录、126 项待改意见的处理结果和报告所用数据的散列。
- 改表后用 `python tools/import_content.py` 重编内容，检查 `content/catalog.json` 的差异。内容指纹发生变化后请新开旅程。设计图稿和 PDF 不会自动随表变化。
- 运行 `npm.cmd run test:journeys` 复核五人的开局、派工、救援、死亡重试和东堤招募。运行 `npm.cmd run test:journeys:desktop` 检查普通选角和存档列表。测试成品时用 `node tools/journey-window.mjs --offline --mute-audio --scale --run=journeys-01 --exe=游戏目录/FOGTIDE.exe`。
- Windows 验收需要可交互的桌面，运行中不要抢焦点。脚本用真实按键和鼠标，档案隔离在 `build/proof`；命令、画面与结果保存在相应的标签目录。读取外部目录时，只传入自己已核对过的同版游戏。`--offline` 只让验收窗口离线并从本地重新加载，不改电脑网络。完整验收会实时守一夜、在三档地图各走一趟改令，并在大图切换 F11 全屏。仅检查启动与继续请加 `--quick`。
- 28 夜实机复测使用 `node tools/season-check.mjs --offline --scale --run=season-01 --nights=28 --exe=dist/FOGTIDE-win32-x64/FOGTIDE.exe`，途中出现暂停就停止。另开一个目录，把参数换成 `--run=chart-focus-01 --nights=1 --chart-focus` 可单独检查切出窗口的表现。测试在手图和场景里各打开一次临时对话框，切回后检查游戏保持暂停，手动继续并重开地图，核对北林标记、画布尺寸和像素散列。
- 小地图窗口复测使用 `node tools/chart-window.mjs --web --run=chart-web-01`。打包后运行 `node tools/chart-window.mjs --offline --run=chart-win-01 --exe=dist/FOGTIDE-win32-x64/FOGTIDE.exe`。每次指定新的目录名。脚本按 M 开图，实际点击营地名称，再检查选中北林时图纸上的文字，覆盖缩放、改窗口大小、大字号和兼容绘制。
- 用 `npm.cmd run test:storage` 验证同版恢复及版本不符时拒绝载入。用 `node tools/item-version.mjs --offline --mute-audio --scale --run=item-version-01 --exe=游戏目录/FOGTIDE.exe` 复核桌面提示、新旅程写入与再次读取。脚本只使用独立测试档。
- 想从头复现长线流程，运行 `npm.cmd run test:voyage`。PowerShell 设 `$env:FOG_REPLAY='1'` 会用同一组输入再走一次并核对世界散列；`$env:FOG_PACT='1'` 改走东堤两张铺位的流程。测试另存到 `build/tests`，不会改玩家旅程。
- `npm.cmd run test:chronicle` 跑固定种子下的一次托管，默认上限为 56 夜，死亡就停止。设置 `$env:FOG_TIDY='1'` 会在清晨投掉坏食物，并在需要时重新开启托管。这里走的是加速逻辑，不是让窗口挂 56 夜。
- 已装依赖后可运行 `npm.cmd run preview` 或在本机工作室打开项目。`npm.cmd run test:maps` 对三档各测一万张地图，耗时较长。其他用例、限制和复现方法在[实测记录](docs/QA.md)。
- 阅读手记只需本机浏览器。维护者如需重建离线手记，先用 `npm.cmd install --prefix build/reader --no-save --ignore-scripts marked@17.0.5` 独立装排版工具，不改游戏锁文件。`node tools/fieldbook.mjs --check` 比对现有页面；仅在更新 Markdown 或观测数据并另存原件后使用 `--update` 重新排版。
- 本机打包可用 `FOGTIDE_OUT` 显式覆盖输出目录。`npm.cmd run package -- --candidate=名称` 只生成本地测试目录。`npm.cmd run package -- --dist` 保留原有正式发行前的程序目录，供下方带 dist 路径的工具使用。
- 正式发行要求[已实测的同一份程序及配套记录](docs/QA.md)。先将报告和源码一并提交，从干净工作区运行 `python tools/release.py`。本地游玩直接使用默认打包命令生成的目录或 ZIP。发布物在 `dist/v0.9.0`。从发布页取得两个 ZIP、清单和散列后，可用 `python tools/release.py --verify 下载目录` 对文件逐项回读。开发目录、用户存档、模型、调试钩子均不属于游戏发行包。

## 从方案到客户端

[地图设计 · 可切换三种潮位](DesignPlan/潮滩与手图-美术与技术设计.html) · [逐项对照 · 离线网页版](docs/qa/地图美术优化回归报告.html) · [0.7 原始评审 PDF](docs/qa/地图美术素材评审.pdf) · [0.7 首夜与同伴设计](DesignPlan/FOGTIDE_首夜视听与技术设计.pdf) · [0.7 交互评审](DesignPlan/FOGTIDE_首夜与同伴评审.html)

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
