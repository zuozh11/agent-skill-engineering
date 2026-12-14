# Agent Skills Engineering

给 Codex、Claude Code 和 Grok 用的 12 个中文工程技能。**按想拿到的结果选一个就行。** 需求讲清楚了，直接用 `impl`。只想知道哪里有问题，用 `diagnosing-bugs` 或 `code-review`。

## 选一个入口

| 你想做什么 | 用哪个技能 | 会得到什么 |
| --- | --- | --- |
| 把方案想透 | [ask-me](plugins/agent-skill-engineering/skills/ask-me/SKILL.md) | 分轮确认关键选择，最后看一棵设计树 |
| 整理讨论或更新需求 | [to-prd](plugins/agent-skill-engineering/skills/to-prd/SKILL.md) | 从一个场景看懂要改什么、何时生效、怎样验收 |
| 看懂准备怎么实现 | [to-api](plugins/agent-skill-engineering/skills/to-api/SKILL.md) | 顺着一次操作看接口、表结构改动和成功或失败后的数据 |
| 拆成可独立验收的任务 | [to-task](plugins/agent-skill-engineering/skills/to-task/SKILL.md) | 按当前仓库职责编写的中文任务卡 |
| 实现功能、修复或重构 | [impl](plugins/agent-skill-engineering/skills/impl/SKILL.md) | 验证过的改动和按业务结果划分的本地提交 |
| 只排查问题 | [diagnosing-bugs](plugins/agent-skill-engineering/skills/diagnosing-bugs/SKILL.md) | 复现证据、原因和影响范围 |
| 只评审代码 | [code-review](plugins/agent-skill-engineering/skills/code-review/SKILL.md) | 能追到规范或需求原文的具体问题 |
| 提交已有改动 | [atomic-commit](plugins/agent-skill-engineering/skills/atomic-commit/SKILL.md) | 能整笔回滚的本地提交 |
| 判断一条规则该放在哪 | [codebase-design](plugins/agent-skill-engineering/skills/codebase-design/SKILL.md) | 从实际调用出发的模块和接口建议 |
| 找出最值得重构的地方 | [improve-codebase-architecture](plugins/agent-skill-engineering/skills/improve-codebase-architecture/SKILL.md) | 带前后对照图的离线 HTML 报告 |
| 跨会话推进复杂决策 | [wayfinder](plugins/agent-skill-engineering/skills/wayfinder/SKILL.md) | 本地决策地图、已确认答案和剩余阻碍 |
| 让后续会话沿用项目约定 | [setup-agent-skills](plugins/agent-skill-engineering/skills/setup-agent-skills/SKILL.md) | 按需读项目知识，主动提炼候选 RULE，确认后写入 |

## 同一个需求，三种用法

- `to-api` 采购员从询价详情选报价，再批量定标。用同一批数据展示要改哪些接口和表，审计写入失败时，第一行会留下定标记录吗？
- `impl` 定标时校验每份报价是否属于当前行。任一行不匹配，整批不落库。只改后端，先别提交。
- `code-review --spec` 对照 PRD 看这次改动。重点检查一批里只有最后一行不匹配时，前面的结果有没有被写入。

`impl` 默认在当前工作区完成并本地提交，不自动推送。需要独立工作树用 `-w`，需要子 Agent 编排用 `-a`，两者可以组合。

`code-review --std` 逐条核对所有项目 RULE，列出符合、违反和不适用的原因。`--spec` 只看已确认的业务要求。不带参数时分别核对有依据的维度。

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

在目标项目运行一次 `setup-agent-skills`，把一段 Markdown 写入 `AGENTS.md` 和 `CLAUDE.md`。普通开发按文件名选读相关规则，完整规范评审逐条读原文。项目知识不依赖 Node、脚本或 Hook。

从旧版升级时，再运行一次这个技能。它会解除旧版的项目知识 Hook，移除不再使用的加载器、转发入口和格式模板，保留项目定制、已有术语和规则。

**提炼自动，写入由你决定。** 比如你纠正了“最新价”按哪一天算，Agent 会先完成任务，再对照旧规则给出编号、理由和拟写原文。回复“只把第 1 条写入 RULE”即可。只说“继续”、不回复或拒绝，规则文件都不动。临时条件和已有约定不会反复询问。

- 单领域用 `docs/CONTEXT.md`。多领域用 `docs/CONTEXT-MAP.md` 链接各自根目录的 `CONTEXT.md`。规则统一放在 `docs/rules/`。
- PRD、接口清单、任务卡和决策地图都可直接从对话生成。默认复用 `docs/scratch/NN-中文需求名/`，也可指定路径。

## 维护

三个宿主共享 [同一个插件目录](plugins/agent-skill-engineering/skills/)。维护者可用 `node --test tests/*.test.mjs` 检查安装包和内部链接，用[行为样例](evals/skill-behavior/README.md)核对实际交付。测试工具不随插件分发。

基于 [Matt Pocock 的 skills](https://github.com/mattpocock/skills) 改造，简化原则参考 [Dietrich Gebert 的 Ponytail](https://github.com/DietrichGebert/ponytail)。采用 [MIT 许可](LICENSE)。
