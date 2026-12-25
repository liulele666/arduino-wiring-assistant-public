# Arduino 智能接线检查助手

[阅读实验报告（PDF，14 页）](report.pdf) · [需求规格](docs/spec.md) · [测试与截图](evidence/personal/README.md) · [AI 协作日志](docs/ai-log.md) · [开发记录](docs/git-history.md)

蜂鸣器和 LED 都接到了 D7，怎样找出冲突并选择空闲引脚？本项目检查 Arduino Uno 的 D2–D13 信号线，支持手动录入和可选的 DeepSeek 文字提取。模型给出草稿，使用者核对后再替换接线表。

![D7 冲突与空闲引脚建议](evidence/trial/suggestion.png)

**快速试用**　下载并解压项目，用浏览器打开 [evidence/trial/index.html](evidence/trial/index.html)。依次点击“载入示例”“检查接线”“将 LED 改为 D2”，再点击“检查接线”。离线试用无需安装依赖或配置密钥。

**公开范围**　此仓库供免登录查阅。原项目中的署名、学号、个人邮箱、用户照片和聊天截图已省略。开发记录按原顺序匿名导出，提交编号与原仓库不同。

## 本机版运行

在仓库根目录用 Python 3.10 或兼容版本执行以下命令。可在虚拟环境内安装。

~~~text
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
python app.py
~~~

打开 http://127.0.0.1:5062 ，用 Ctrl+C 停止。端口可通过 WIRING_PORT 指定。点击“载入示例”会替换表格。检查 D7 冲突，再把 LED 的 D7 改成 D8 复查。刷新会清空表格。

## 试用与空闲引脚建议

手填版仅在浏览器里检查接线。文字提取功能由本机 Flask 版提供。

点击“载入示例”和“检查接线”。蜂鸣器和 LED 同用 D7，程序会保留表中先出现的蜂鸣器，给出“将 LED 改为 D2”的选项。点击这个按钮只改接线表，需要再次点击“检查接线”。也可以直接手填其他编号。

程序按 D2 至 D13 的顺序从当前表中挑选空闲引脚，不核实具体硬件功能。若存在多处冲突，每次只调整一组中的一个模块，复查后再处理剩余冲突。缺项、引脚越界或无候选时，先核对表格。采用建议前须自行核对实物和程序。

## 模型与数据
手填可离线运行。真实提取前在本机设置 DEEPSEEK_API_KEY，重新打开终端并启动服务。DEEPSEEK_MODEL 默认 deepseek-flash。.env.example 供参考，应用只读取环境变量。点击“用 DeepSeek 提取”会发送本次文字并产生 API 用量，请使用自拟样例。核对引文后再确认替换。[官方说明](https://api-docs.deepseek.com/zh-cn/)

## 项目材料

| 内容 | 文件或目录 |
| --- | --- |
| 需求与验收条件 | [最终规格](docs/spec.md)、[首次提交的规格初稿](docs/history/spec.md)、[审查八问](docs/review.md) |
| AI 协作与个人反思 | [项目规则](AGENTS.md)、[协作日志](docs/ai-log.md)、[接线澄清 Skill](.agents/skills/pincheck-clarify/SKILL.md) |
| 安装与配置 | [依赖清单](requirements.txt)、[环境变量模板](.env.example)、[忽略规则](.gitignore) |
| 实现与测试 | [入口](app.py)、[业务与模型接口](pincheck/)、[网页](templates/)、[前端脚本与样式](static/)、[自动化测试](tests/) |
| 过程与实测 | [开发记录](docs/git-history.md)、[对比实验](experiments/)、[实测证据](evidence/) |

使用 Git 克隆项目后，在项目根目录执行 `git log --oneline` 可查看公开版历史，执行 `git show 6394419` 可查阅根据试用反馈增加引脚建议的改动。

规格初稿原样取自首次提交 `cff5a43`，其中的交付说明反映当时的安排。最终验收按课件的仓库交付要求执行，取消现场答辩。试用反馈促成了新增的 F5 空闲引脚建议，详见最终规格。

## 验证与复现
- pincheck/wiring.py 负责规则，pincheck/extractor.py 负责 API 与草稿校验，app.py 提供本地网页接口。
- 默认测试使用本地数据、模拟回复和真实响应回放。初版 11 项测试，当前报告包含复查时增加的 3 项，开发复测见 evidence/review/unittest.txt，个人复跑截图见 evidence/personal/。
- 可选页面回归测试需 Node.js 与 Playwright。以无密钥的手动模式启动应用，在另一终端执行 npm install --no-save --no-package-lock playwright、npx playwright install chromium 和 node tests/browser.cjs。使用本机 Edge 时可通过 EDGE_PATH 指定浏览器程序。两个终端端口设置应一致。
- docs/spec.md 列出验收标准，docs/ai-log.md 记录协作过程，docs/review.md 对应课件审查八问。查看历史用 git log --oneline。evidence 目录收录截图与真实接口记录，根目录的 [report.pdf](report.pdf) 为公开版实验报告。
- 试用过程、匿名反馈与新版浏览器验证见 [evidence/trial](evidence/trial/README.md)。实验报告第 8 页是同学在旧版手动改用 D2 的记录，第 9 页是改进后的开发复测。
- 报告第 4 页的本人单元测试截图和第 12–13 页的接线检查、文字提取记录见 [个人实测](evidence/personal/README.md)。开发阶段的浏览器测试、单元测试与第 5 页的草稿回放见 [开发复测](evidence/review/)。
- 第 10–11 页收录核心算法和八项审查，第 14 页记录协作过程、个人反思和改进建议。排版源文件为 [docs/report.html](docs/report.html)，图片取自相邻的 evidence 目录。

## 离线复现提取流程

安装 Python 依赖和上文所述的浏览器测试依赖后，在项目根目录运行 `python tests/replay_ui.py`。它临时启动只监听本机的 Flask 服务，替换模型请求，模拟断网、超时和无效 JSON，再回放已保存的真实回复。无需设置实际密钥或另行启动服务。脚本检查草稿、确认替换、补填 GND 和采用 D2 建议后的复查结果，重新写入 evidence/review/replay-ui.txt 与 replayed-draft.png，完成后关闭服务。

## 拓展实验
- 从根目录运行 `python -m experiments.compare`，从 evidence/comparison 下的十二份真实记录离线复算 summary.json。标准答案见 experiments/cases.json。仅在要采集缺失记录且已同意产生费用时使用 `--live`。统计按模块名与引脚的完整多重集判分，忽略顺序、引脚大小写和首尾空白。中位耗时只统计返回可解析表格的请求。
- 在 Codex 打开项目，显式指定 `.agents/skills/pincheck-clarify/SKILL.md`，输入原句和待核对草稿。两个独立验证的请求保存在 evidence/skill/inputs.json，对应输出与截图也在该目录。项目 Skill 在 Codex 中使用，网页原有规则独立运行。
