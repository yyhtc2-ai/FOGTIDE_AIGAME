# 雾潮守灯人 · FOGTIDE v0.10.0

[下载 Windows x64](https://github.com/yyhtc2-ai/FOGTIDE_AIGAME/releases/tag/v0.10.0) · [七页手册](docs/guide.pdf) · [物品与制造](docs/ItemSystems.md) · [验收记录](docs/qa/v0.10.0.md)

![小型海岸](docs/images/tide-field.jpg)

## 从一把斧头开始

五位守灯人中选一位独自上岛。老汀带着片石斧和潮叉，第一次出海可以从他开始。缺斧时拾取一根枝条和一块石片，按 B 在工具栏制作。右键装备，按住左键伐木。把干柴带回风箱灯，每捆可燃 20 秒。记得留意天黑前还剩多久。

沿小径寻找杉脂林、铜脊岭、苔果泽与潮壳湾，涨潮时走高路。每三天入夜有雾喙鸦袭来。看到攻击预警，先走出范围，趁敌人收招时反击。到盐洞收齐镜片，回铆钉台研磨三枚潮棱镜，修复副灯。第 28 夜起，主灯整夜不灭且三座副灯都已修好，黎明会发出远航信号。之后仍可继续生存。

## 键鼠

| 操作 | 输入 |
| --- | --- |
| 移动与视角 | WASD，Shift 奔跑，Q / E 旋转，滚轮缩放 |
| 交互与拾取 | 左键寻路或操作，右键副操作，J 交互，G 换目标，按住空格连续拾取或采集，X 中断 |
| 战斗 | 按住 F 追击，Ctrl 加左键定向挥击，R 投饵 |
| 制造 | B 或 Caps Lock，W / S 切分类，A / D 选配方，空格制作。预制后 R 旋转，左键放置，右键保留 |
| 行囊 | I 打开，1–0 使用前十格，左键拿放，右键使用或装备，Ctrl 拆分，Shift 左键转移，Shift 右键放下 |
| 海图与帮助 | Tab 或 M 查看手图，F1 翻手册，Esc 返回。行囊、手图会暂停，制作时仍有危险 |

## 版本和存档

完整解压，双击 FOGTIDE.exe。游戏离线运行，无需账号或模型。Windows 发行包未签名，下载后请核对校验值。本版暂停 NPC、交谈、派工和托管，五名角色均可单独游玩。以前的设计档案和旧版测试报告仅供查阅。

只接受本版格式、地图和内容指纹，不导入或迁移旧存档。普通旅程位于 `%APPDATA%\FOGTIDE\Tidebound-4\Runs`，调试档位于同级的 `Debug`。正常退出后复制相应目录即可备份。

## 本地开发

使用 Node.js 22.18+、Python 3.11+ 和 Chromium。首次运行 `npm ci`，按需安装 Playwright Chromium。游戏直接读取已生成的内容表。

| 命令 | 用途 |
| --- | --- |
| `npm start` / `npm run preview` | 运行桌面版或本地网页预览 |
| `npm run debug:solo` | [单人 Debug](docs/SoloDebug.md)，F2 现场数据、F3 动作和音效 |
| `python tools/import_content.py --check` | 比对内容配置及指纹 |
| `npm run test:unit` | 类型、规则、单人生存、首夜、道具、控制、存储、季节与远航 |
| `npm run test:full` | 上述检查及网页、单人调试、动作、音效、渲染、区域性能和三万张地图 |
| `npm run package` | 输出 Windows x64 文件夹和逐文件校验的 ZIP，默认在 D:\AIgame\out |
| `npm run test:windows -- "--exe=解压目录\FOGTIDE.exe"` | 使用临时档案离线验收普通旅程、调试模式和五人实操 |
| `python tools/release.py 路径.zip` | 核对已经过 Windows 测试的包、手册和校验值 |

要分批压测地图，设置环境变量 `FOG_SIZE` 为 small、medium 或 large，再执行 `npm run test:maps`。设置 `FOG_REPLAY=1` 再运行 `npm run test:voyage` 可复核完整输入回放。
