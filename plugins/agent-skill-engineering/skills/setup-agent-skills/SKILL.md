---
name: setup-agent-skills
description: 在目标仓库安装或升级项目知识，让 Agent 按需读取约定，主动提出候选 RULE，等用户确认后再写入。
---

# 让项目约定在下次会话仍然可用

从项目 Git 根开始。若外层 `docs/CONTEXT-MAP.md` 已登记当前子项目，在地图所在项目维护。先看项目指令、知识文件和未提交改动。只更新本技能负责的部分，保留项目定制、链接和暂存状态。

## 生成项目指令

沿用已有布局。新项目通常用 `docs/CONTEXT.md`，多个独立领域才用 `docs/CONTEXT-MAP.md` 和各领域根下的 `CONTEXT.md`。两个入口并存或归属不清时先解决冲突。

在项目临时副本的根目录运行，布局参数二选一。

```sh
node <本技能目录>/scripts/render-layout-docs.mjs <single|multiple> docs/agents
node docs/agents/project-knowledge.mjs protocol
```

第一条生成[术语格式](./context-format.md)、[规则格式](./rules-format.md)和[知识脚本](./scripts/project-knowledge.mjs)。合并项目定制。第二条的输出原样放在根 `AGENTS.md` 和 `CLAUDE.md` 的标记块内。已有块原位更新，缺失才追加，保留块外内容。指向同一真实文件时只改一次。

```md
<!-- project-knowledge:start -->
## 项目知识

<protocol 输出>
<!-- project-knowledge:end -->
```

## 从旧版升级

不安装 Hook。检查已有的 `.codex/hooks.json`、`.codex/config.toml` 和 `.claude/settings.json`。移除旧版在 `UserPromptSubmit`、`SessionStart`（compact）和 `SubagentStart` 中调用 `node …/docs/agents/project-knowledge.mjs hook` 的处理器，包括分开传入的 `args`。保留同组其他命令、顺序和设置。TOML 只处理 `# project-knowledge:start` 到 `# project-knowledge:end` 内的自有内容。不要改用户级配置。

先解除旧调用，再替换脚本。配置损坏或旧调用归属不清时，保留相关配置和原脚本，说明冲突。安装和升级不授权修改 RULE，旧规则需要修复时先提出具体改法。

## 验证与应用

在候选根运行 `node docs/agents/project-knowledge.mjs` 的 `validate-context`、`validate-rules`，用 `scope` 选真实参数试一次 `load`，核实术语、规则及引用。用 `maintain` 核对格式文档。

通过后备份受影响的原文件，仅应用差异，失败恢复本次写入。确认指令块各一份，旧调用已清除，重复运行无变化。报告改动、验证结果和未解决的冲突。
