# Agent Skills Engineering

给 Codex、Claude Code 和 Grok 用的 **5 个日常技能 + 1 个项目工具**。按眼前的问题选一个就行。打磨想法、演示方案、讲清问题和追溯决策都能直接从一段对话或一份材料开始，无需代码仓库。

## 一场读书会，五种问法

假设读书会空出一个座位。小林排第一，18:00 收到通知，十分钟内没回复。小周排第二，18:10 收到通知，18:11 确认。小林在 18:12 回复。

| 我的请求 | 用哪个技能 | 回答里最有用的部分 |
| --- | --- | --- |
| 能不能同时通知所有人，谁先回就给谁？ | [sharpen](plugins/agent-skill-engineering/skills/sharpen/SKILL.md) | 如果第一位还在承诺的十分钟内，第二位先回复怎么办？先分清要缩短空等，还是改变排队顺序。 |
| 把候补交接方案讲给下一班志愿者看。 | [walkthrough](plugins/agent-skill-engineering/skills/walkthrough/SKILL.md) | 跟着引导查队列、通知候补、登记确认、处理超时，看看下一班接手时能查到什么。 |
| 小林明明排第一，怎么没轮到？ | [teach](plugins/agent-skill-engineering/skills/teach/SKILL.md) | 沿同一席位画出时间线，指出小林的保留期何时结束、小周何时确认。 |
| 为什么定十分钟？ | [why](plugins/agent-skill-engineering/skills/why/SKILL.md) | 查提案和定稿。记录如果只解释了为何限时，就保留“为何恰好十分钟”这个未知。 |
| 把今晚的结果写进交接文件。 | [deliver](plugins/agent-skill-engineering/skills/deliver/SKILL.md) | 写好并核对交接记录，明确小周已确认、小林超时、无需再通知下一位。 |

## 手动接入项目知识

- [setup-knowledge](plugins/agent-skill-engineering/skills/setup-knowledge/SKILL.md) 接入或更新项目知识。升级插件本身不会改项目文件。

## 只读讲解与调查

- `teach` 我刚接手报价模块。用同一笔报价讲讲列表和导出分别怎么拿到金额，为什么有时只有列表能看到？
- `why` 导出为什么每批最多 200 行？查一下最初的限制和后来改为 200 的原因。

只想了解历史取舍时直接用 `why`。`teach` 需要解释设计原因时也会用它。已有 3.0 项目更新插件即可，无需重新初始化。

## 同一个需求，三种用法

- `sharpen` 采购员想一次给多行报价定标。帮我想想，最后一行报价失效时，前面几行该怎么办？
- `walkthrough` 给采购员讲清批量定标方案。带我查报价、勾选定标行、提交和查结果，说明报价错行时哪些记录一起回滚。
- `deliver` 定标时校验每份报价是否属于当前行。任一行不匹配，整批不落库。只改后端，先别提交。

### 先看懂方案，再按需查细节

`walkthrough` 给使用者和评审人讲清方案。按角色和主要操作组织引导，每个场景都能单独试，也能连起来演示。只要口头解释或一张表时，按需直接回答。

- `YYYY-MM-DD-需求名称-方案.html` 顶部是[带引导的交互原型](plugins/agent-skill-engineering/skills/walkthrough/PROTOTYPE.md)。打开即自动演示，原型按内容撑高。可随时接管，也可从左上角浮动工具栏暂停、选场景或隐藏引导。正文按角色列出操作和结果，数据设计、API 清单和前端联调说明可分别选用。
- `YYYY-MM-DD-需求名称-API清单.md` 和页面来自同一份 [MDX](plugins/agent-skill-engineering/skills/walkthrough/templates/方案.mdx)。只在需要清单时生成。
- 数据库设计和前端联调说明可分别下载 Markdown。设计说明与逐列字段表分开。联调按改动选用字段映射、请求示例或调用图。可单独交付 `YYYY-MM-DD-需求名称-前端联调说明.html`。只出联调说明或 API 清单时无需制作原型。

用 Node.js 18+ 从可运行样例起步。把 `方案.mdx`、`原型.html` 和 `引导.json` 换成自己的内容，工具栏、高亮和动效直接复用。成稿离线可用，无需安装依赖。

```sh
WALK="$PWD/plugins/agent-skill-engineering/skills/walkthrough"
WORK="$(mktemp -d)"
node "$WALK/scripts/render.mjs" --init "$WORK"
node "$WALK/scripts/render.mjs" "$WORK/方案.mdx" "$WORK/成稿"
```

只要原型时给最后一条命令加 `--prototype-only`。改稿时用 `--unpack 方案.html 新目录` 取回源文件，重出保留旧版。

### 交付与维护

`deliver` 从接手人的角度核验实际成果，普通文件不默认提交 Git。交付代码时兼顾可读性和维护成本，值得时主动重构。适合精确描述的关键逻辑优先做形式化证明，默认不新增单元测试。

代码在 Git 仓库验收通过后默认本地提交。可指定不提交，或只提交已有改动。推送和改写历史需要明确授权。

## 升级到 7.0

完整方案默认嵌入可操作的引导原型。移除了 `--video`、`--extract-video` 和 `Chapter`。已有 HTML 仍能离线播放。改稿时用 `--extract` 提取旧 MDX，移除章节时间标记，在同目录补上 `原型.html` 和 `引导.json`。只需正文时用 `--text-only`。

### 从 6.0 以前升级

`design` 改名为 `walkthrough`。脚本和快捷指令请改用新名称。已有离线方案仍可阅读。重出旧版时，可提取内嵌的 MDX，移除 `Step`、`Chapter`，按实际操作场景补做原型和引导。命令见[出稿说明](plugins/agent-skill-engineering/skills/walkthrough/SOFTWARE.md)。

### 从 4.x 升级

| 原入口 | 现在怎么用 |
| --- | --- |
| `impl` | 改用 `deliver`。不再提供 `-a`、`-w` 参数。 |
| `setup-agent-skills` | 改用 `setup-knowledge`。原有项目知识继续有效。 |
| `code-review`、`blast-radius` | 直接说明要检查的改动、业务依据和影响范围。 |
| `setup-verification` | 不再随插件提供。项目内已经生成的验收技能可以继续使用。 |

升级插件不会改动项目文件。脚本或快捷指令如果引用了旧入口，需要换成新名称。

### 从 3.x 升级

用 `sharpen` 代替 `ask-me` 打磨想法，用 `walkthrough` 代替 `to-prd` 和 `to-api`。只需要一份文档时可直接说「只写需求」或「只出 API 清单」。新增的 `teach` 用于读懂已有代码和改动。

## 安装与更新

按宿主选一组。下面的 GitHub 命令安装远端版本。

### Codex

```sh
codex plugin marketplace add zuozh11/agent-skill-engineering
codex plugin add agent-skill-engineering@agent-skill-engineering
```

更新用 `codex plugin marketplace upgrade agent-skill-engineering`。

### Claude Code

```sh
claude plugin marketplace add zuozh11/agent-skill-engineering --scope user
claude plugin install agent-skill-engineering@agent-skill-engineering --scope user
```

更新时依次运行 `claude plugin marketplace update agent-skill-engineering` 和 `claude plugin update agent-skill-engineering@agent-skill-engineering --scope user`。

### Grok

```sh
grok plugin install zuozh11/agent-skill-engineering#plugins/agent-skill-engineering --trust
grok plugin enable agent-skill-engineering
```

更新用 `grok plugin update agent-skill-engineering`。

没有插件管理器时，可用 `npx skills@latest add zuozh11/agent-skill-engineering --global` 安装，更新用 `npx skills@latest update --global`。

## 项目约定按需接入

在目标文件夹运行一次 `setup-knowledge`，把一段 Markdown 写入 `AGENTS.md` 和 `CLAUDE.md`。按任务选读相关约定。项目知识不依赖 Node、脚本或 Hook。

已有 Markdown 指令继续有效。如需同步新版指令，重新运行 `setup-knowledge` 即可。项目仍有旧版知识 Hook 或加载器时，运行一次这个技能清理旧入口和模板，保留项目定制、已有术语和规则。

**提炼自动，写入由你决定。** 比如你纠正了“最新价”按哪一天算，Agent 会先完成任务，再对照旧规则给出编号、理由和拟写原文。回复“只把第 1 条写入 RULE”即可。只说“继续”、不回复或拒绝，规则文件都不动。临时条件和已有约定不会反复询问。

- 单领域用 `docs/CONTEXT.md`。多领域用 `docs/CONTEXT-MAP.md` 链接各自根目录的 `CONTEXT.md`。规则统一放在 `docs/rules/`。
- 软件开发方案默认复用 `docs/scratch/NN-中文需求名/`，也可指定路径。

## 维护

三个宿主共享 [同一个插件目录](plugins/agent-skill-engineering/skills/)。维护者可用 `node --test tests/*.test.mjs` 检查安装包、内部链接、验收用例和盲评工具，用[行为样例](evals/skill-behavior/README.md)核对实际交付。用 `--natural` 测试日常说法能否选对技能，或用 `--compare` 比较无插件、旧版和新版的表现。测试工具不随插件分发。

基于 [Matt Pocock 的 skills](https://github.com/mattpocock/skills) 改造，简化原则参考 [Dietrich Gebert 的 Ponytail](https://github.com/DietrichGebert/ponytail)。设计溯源、需求澄清、假设检验和盲评思路参考 [Lauren Tan 的 pstack](https://github.com/cursor/plugins/tree/main/pstack)。`teach` 改编自她的 [原版技能](https://github.com/cursor/plugins/blob/ddb8f8d2a0ba1b73f23431b5f03c80a3dfc6a108/pstack/skills/teach/SKILL.md)，随附[原作者许可](plugins/agent-skill-engineering/skills/teach/LICENSE)。本项目采用 [MIT 许可](LICENSE)。
