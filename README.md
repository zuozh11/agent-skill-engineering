# Agent Skills Engineering

给 Codex、Claude Code 和 Grok 用的 **7 个日常技能 + 2 个项目工具**。需求清楚就直接用 `impl`。需要追溯设计或核实下游影响时，单独用 `why` 或 `blast-radius`。

改一个上限，就改原来的规则，跑对应测试。已有入口保证输入合法，内部直接使用。新增抽象、重试或依赖要有实际用途。权限、事务和数据完整性检查照常保留。

## 日常按需选一个

| 你想做什么 | 用哪个技能 | 会得到什么 |
| --- | --- | --- |
| 打磨想法或方案 | [sharpen](plugins/agent-skill-engineering/skills/sharpen/SKILL.md) | 用具体场景看清问题、遗漏和改进办法 |
| 设计需求与实现方案 | [design](plugins/agent-skill-engineering/skills/design/SKILL.md) | 分步动效、角色与业务场景、可展开的数据库和接口详情 |
| 读懂代码、改动或系统 | [teach](plugins/agent-skill-engineering/skills/teach/SKILL.md) | 从一次实际操作看懂运行过程和设计原因，复杂流程逐层画出来 |
| 查清当初为什么这样设计 | [why](plugins/agent-skill-engineering/skills/why/SKILL.md) | 找到引入和修改该行为的记录，分清历史依据、推断与未知 |
| 评估改动会影响谁 | [blast-radius](plugins/agent-skill-engineering/skills/blast-radius/SKILL.md) | 沿调用链核实下游风险，给出最小复现与验证范围 |
| 实现、修复或只提交指定改动 | [impl](plugins/agent-skill-engineering/skills/impl/SKILL.md) | 验证过的改动和按业务结果划分的本地提交 |
| 只评审代码 | [code-review](plugins/agent-skill-engineering/skills/code-review/SKILL.md) | 能追到规范或需求原文的具体问题 |

## 两个项目工具，手动调用

- [setup-agent-skills](plugins/agent-skill-engineering/skills/setup-agent-skills/SKILL.md) 接入或更新项目知识。升级插件本身不会改项目文件。
- [setup-verification](plugins/agent-skill-engineering/skills/setup-verification/SKILL.md) 从真实入口生成可复跑的项目验收技能。日常任务直接复用已生成的验收步骤。

例如，先说「用 `setup-verification` 为收货服务建立验收技能，在本地验证正常入库和末行无效时整批拒绝」。下次可以说「修复收货数量校验，用 `verify-receipt` 复测，先不提交」。以生成的技能名为准。没有隔离环境时只核对能安全验证的部分。

## 只读讲解与调查

- `teach` 我刚接手报价模块。用同一笔报价讲讲列表和导出分别怎么拿到金额，为什么有时只有列表能看到？
- `why` 导出为什么每批最多 200 行？查一下最初的限制和后来改为 200 的原因。
- `blast-radius` 把报价响应字段从 `price` 改成 `priceCents` 后，列表和旧版导出分别会拿到什么？用同一笔报价对比改动前后。

只想了解历史取舍时直接用 `why`。`teach` 需要解释设计原因时也会用它。已有 3.0 项目更新插件即可，无需重新初始化。

## 同一个需求，四种用法

- `sharpen` 采购员想一次给多行报价定标。帮我想想，最后一行报价失效时，前面几行该怎么办？
- `design` 给采购员批量定标做一份完整评审方案。演示正常提交、报价错行和审计写入失败，说明哪些记录一起生效或回滚。
- `impl` 定标时校验每份报价是否属于当前行。任一行不匹配，整批不落库。只改后端，先别提交。
- `code-review --spec` 对照已确认的需求方案看这次改动。重点检查一批里只有最后一行不匹配时，前面的结果有没有被写入。

### 设计方案

`design` 从原型、对话和实际调用中确认业务规则。涉及结果的分歧先在对话里解决，再按出稿日期保存一份方案和一份接口清单。

- [HTML 模板](plugins/agent-skill-engineering/skills/design/templates/方案.html) 生成 `YYYY-MM-DD-需求名称-方案.html`。「需求方案」从顶部的无声演示逐步展开，支持拖动、进度条和方向键。正文独立说明术语、角色、场景、功能和验收。「数据与接口」可展开表结构、出入参、对象和异常处理。
- [Markdown 模板](plugins/agent-skill-engineering/skills/design/templates/API清单.md) 生成 `YYYY-MM-DD-需求名称-API清单.md`，列全新增、改造、复用和停用的接口。同一份清单嵌在 HTML 里，单独打开方案也能下载。

没有接口时省去清单。只要需求或只要接口清单时直接说明。重新出稿保留旧版，日常开发不自动更新历史方案。

### 实现和评审

`impl` 默认在当前工作区实现、验证并本地提交。验证前只精简本次引入且可证明多余的逻辑。连续两次修复卡在同一检查时，先验证共同假设。常用验证方式受阻时尝试等效方法，列明未验证部分。完整评审、回写需求文档、改写提交历史和推送均按明确要求执行。需要独立工作树用 `-w`，需要子 Agent 用 `-a`，两者可以组合。

`code-review --std` 逐条核对所有项目 RULE，列出符合、违反和不适用的原因。`--spec` 只看已确认的业务要求。不带参数时分别核对有依据的维度。小改动可在同一会话完成，复杂评审可分开并行。缺少材料时仍交付已证实的问题，标明未核完的范围。评审时会构造反例，检查入口校验和回滚保护。评审测试有效性时，在隔离副本中尝试让错误实现通过已有用例，区分漏测和真实缺陷。

## 从 3.x 升级到 4.0

用 `sharpen` 代替 `ask-me` 打磨想法，用 `design` 代替 `to-prd` 和 `to-api`。只需要一份文档时可直接说「只写需求」或「只出 API 清单」。新增的 `teach` 用于读懂已有代码和改动。

本次升级不改变项目知识的接入方式。已直接读取 Markdown 的项目无需重新 setup。项目仍依赖旧加载脚本时，再运行 `setup-agent-skills`。

## 安装与更新

按宿主选一组。下面的 GitHub 命令安装远端版本。

### Codex

```sh
codex plugin marketplace add zuozh11/agent-skill-engineering
codex plugin add agent-skill-engineering@agent-skill-engineering
```

更新用 `codex plugin marketplace upgrade agent-skill-engineering`。

### Codex 的日常技能提示

全局隐藏技能描述时，仍可让 Codex 按任务选择上面的七个日常技能。安装后在 Codex CLI 输入 `/hooks`，查看并信任本插件的 `SessionStart`，再开新会话。未信任时跳过提示，仍可手动点名技能。

新建、清空会话或压缩上下文后，[Hook](plugins/agent-skill-engineering/.codex-plugin/hooks.json) 用 `awk` 从插件内各个 `SKILL.md` 的文件头提取单行 `name` 和 `description`，按 `技能名: 原始描述` 逐行输出。跳过两个手动工具和技能正文。恢复或分叉会话时沿用已有上下文。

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

已有 Markdown 指令继续有效。要更新重复故障的处理方式，可原位刷新项目指令。项目仍有旧版知识 Hook 或加载器时，运行一次这个技能清理旧入口和模板，保留项目定制、已有术语和规则。

同类错误反复发生时，优先找统一入口、类型、检查或回归测试能否防止复发。已覆盖的约束不重复写入。超出任务范围的工程改动只提建议。

**提炼自动，写入由你决定。** 比如你纠正了“最新价”按哪一天算，Agent 会先完成任务，再对照旧规则给出编号、理由和拟写原文。回复“只把第 1 条写入 RULE”即可。只说“继续”、不回复或拒绝，规则文件都不动。临时条件和已有约定不会反复询问。

- 单领域用 `docs/CONTEXT.md`。多领域用 `docs/CONTEXT-MAP.md` 链接各自根目录的 `CONTEXT.md`。规则统一放在 `docs/rules/`。
- 设计文档默认复用 `docs/scratch/NN-中文需求名/`，也可指定路径。

## 维护

三个宿主共享 [同一个插件目录](plugins/agent-skill-engineering/skills/)。维护者可用 `node --test tests/*.test.mjs` 检查安装包、内部链接、验收用例和盲评工具，用[行为样例](evals/skill-behavior/README.md)核对实际交付。用 `--natural` 测试日常说法能否选对技能，或用 `--compare` 比较无插件、旧版和新版的表现。测试工具不随插件分发。

基于 [Matt Pocock 的 skills](https://github.com/mattpocock/skills) 改造，简化原则参考 [Dietrich Gebert 的 Ponytail](https://github.com/DietrichGebert/ponytail)。设计溯源、影响分析、需求澄清、假设检验、项目验收和盲评思路参考 [Lauren Tan 的 pstack](https://github.com/cursor/plugins/tree/main/pstack)。`teach` 改编自她的 [原版技能](https://github.com/cursor/plugins/blob/ddb8f8d2a0ba1b73f23431b5f03c80a3dfc6a108/pstack/skills/teach/SKILL.md)，随附[原作者许可](plugins/agent-skill-engineering/skills/teach/LICENSE)。本项目采用 [MIT 许可](LICENSE)。
