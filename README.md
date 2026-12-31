# FOGTIDE: Keepers of the Light

**《雾潮守灯人》** · 单机 AI 原生野外生存游戏

> 守住灯火，带所有人回家。<br>
> Keep the light burning. Bring everyone home.

![盐脊营地的黄昏，FOGTIDE 原创概念图，非游戏截图](DesignPlan/assets/FOGTIDE_盐脊营地概念图.png)

潮水每天改写回家的路。你可以亲自操作守灯人老汀，也可以把他交给 AI。其他幸存者不能直接操控，只能通过聊天协作。他们有各自的本领、脾气和承诺，也会拒绝一条来不及完成的命令。

## 设计案 0.1

| 文件 | 用途 |
| --- | --- |
| [交互设计案](DesignPlan/FOGTIDE_开发设计案.html) | 12 章玩法与技术设计，附聊天派工试演 |
| [阅读版 PDF](DesignPlan/FOGTIDE_开发设计案.pdf) | 美术方向、地图、界面、开发任务与验收用例 |
| [策划配置表](DesignPlan/FOGTIDE_策划配置.xlsx) | 首夜备柴试算、四季、参数、角色、配方与聊天命令 |

## 本地试演

1. 克隆仓库，或[下载 main 分支并解压](https://github.com/yyhtc2-ai/FOGTIDE_AIGAME/archive/refs/heads/main.zip)。保留 `DesignPlan` 下的 `assets` 目录。
2. 用浏览器打开 `DesignPlan/FOGTIDE_开发设计案.html`，选择「试演派工」。不需要安装 Node.js 或模型。
3. 发送预填的备柴命令，推进 22 秒，再选「改成 4 捆」并发送。快进至交付，看看节省的时间够不够补上燃料缺口。

目前是设计与验证阶段。试演使用固定规则，不是游戏客户端。计划采用 Three.js + TypeScript，独立模拟器处理生存和角色决策，本地共享语言模型负责理解自由表达。
