# Agent Skills Engineering

给 Codex、Claude Code 和 Grok 用的 **7 个日常技能 + 1 个项目初始化工具**。需求清楚就直接用 `impl`。需要追溯设计或核实下游影响时，单独用 `why` 或 `blast-radius`。

## 日常按需选一个

| 你想做什么 | 用哪个技能 | 会得到什么 |
| --- | --- | --- |
| 把方案想透 | [ask-me](plugins/agent-skill-engineering/skills/ask-me/SKILL.md) | 一起讨论相互独立的选择，确认后用设计树展示依赖 |
| 整理讨论或更新需求 | [to-prd](plugins/agent-skill-engineering/skills/to-prd/SKILL.md) | 从一个场景看懂要改什么、何时生效、怎样验收 |
| 看懂准备怎么实现 | [to-api](plugins/agent-skill-engineering/skills/to-api/SKILL.md) | 顺着一次操作看接口、表结构改动和成功或失败后的数据 |
| 查清当初为什么这样设计 | [why](plugins/agent-skill-engineering/skills/why/SKILL.md) | 找到引入和修改该行为的记录，分清历史依据、推断与未知 |
| 评估改动会影响谁 | [blast-radius](plugins/agent-skill-engineering/skills/blast-radius/SKILL.md) | 沿调用链核实下游风险，给出最小复现与验证范围 |
| 实现、修复或只提交指定改动 | [impl](plugins/agent-skill-engineering/skills/impl/SKILL.md) | 验证过的改动和按业务结果划分的本地提交 |
| 只评审代码 | [code-review](plugins/agent-skill-engineering/skills/code-review/SKILL.md) | 能追到规范或需求原文的具体问题 |

另一个入口 [setup-agent-skills](plugins/agent-skill-engineering/skills/setup-agent-skills/SKILL.md) 仅在初始化或更新项目约定时手动调用。

## 两个只读调查示例

- `why` 导出为什么每批最多 200 行？查一下最初的限制和后来改为 200 的原因。
- `blast-radius` 把报价响应字段从 `price` 改成 `priceCents` 后，列表和旧版导出分别会拿到什么？用同一笔报价对比改动前后。

两个调查都可以单独使用。`impl` 不会自动串联它们。已有 3.0 项目更新插件即可，无需重新初始化。

## 同一个需求，三种用法

- `to-api` 采购员从询价详情选报价，再批量定标。用同一批数据展示要改哪些接口和表，审计写入失败时，第一行会留下定标记录吗？
- `impl` 定标时校验每份报价是否属于当前行。任一行不匹配，整批不落库。只改后端，先别提交。
- `code-review --spec` 对照 PRD 看这次改动。重点检查一批里只有最后一行不匹配时，前面的结果有没有被写入。

`impl` 默认在当前工作区实现、验证并本地提交。验证前只精简本次引入且可证明多余的逻辑。常用验证方式受阻时会尝试等效方法，无法验证的部分会列明缺口。完整评审、回写需求文档、改写提交历史和推送均按明确要求执行。需要独立工作树用 `-w`，需要子 Agent 用 `-a`，两者可以组合。

`code-review --std` 逐条核对所有项目 RULE，列出符合、违反和不适用的原因。`--spec` 只看已确认的业务要求。不带参数时分别核对有依据的维度。小改动可在同一会话完成，复杂评审可分开并行。缺少材料时仍交付已证实的问题，标明未核完的范围。评审时会构造反例，再检查入口校验、回滚等保护是否已挡住问题。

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

已经接入纯 Markdown 指令的项目无需重复初始化。项目仍有旧版知识 Hook 或加载器时，运行一次这个技能清理旧入口和模板，保留项目定制、已有术语和规则。

**提炼自动，写入由你决定。** 比如你纠正了“最新价”按哪一天算，Agent 会先完成任务，再对照旧规则给出编号、理由和拟写原文。回复“只把第 1 条写入 RULE”即可。只说“继续”、不回复或拒绝，规则文件都不动。临时条件和已有约定不会反复询问。

- 单领域用 `docs/CONTEXT.md`。多领域用 `docs/CONTEXT-MAP.md` 链接各自根目录的 `CONTEXT.md`。规则统一放在 `docs/rules/`。
- PRD 和接口清单可直接从对话生成。默认复用 `docs/scratch/NN-中文需求名/`，也可指定路径。

## 维护

三个宿主共享 [同一个插件目录](plugins/agent-skill-engineering/skills/)。维护者可用 `node --test tests/*.test.mjs` 检查安装包和内部链接，用[行为样例](evals/skill-behavior/README.md)核对实际交付。用 `--natural` 测试日常说法能否选对技能，或用 `--compare` 比较无插件、旧版和新版的表现。测试工具不随插件分发。

基于 [Matt Pocock 的 skills](https://github.com/mattpocock/skills) 改造，简化原则参考 [Dietrich Gebert 的 Ponytail](https://github.com/DietrichGebert/ponytail)。设计溯源、影响分析、代码精简和反例复核的思路参考 [Lauren Tan 的 pstack](https://github.com/cursor/plugins/tree/main/pstack)。采用 [MIT 许可](LICENSE)。
