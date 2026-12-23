# 技能行为样例

用 Node.js 20 或更高版本和 Git 在仓库根目录运行。`prepare.mjs` 生成临时工作区和 `task.txt`，不调用模型，也不修改已安装的插件。`cases.json` 的 `checks` 留给评估者核对。

## 点名执行

适合检查技能加载后的行为。保留原有命令，第二个位置参数可指定另一份技能目录。此模式从初始化技能中提取项目知识指令，样例不安装知识脚本。

```bash
node evals/skill-behavior/prepare.mjs repair-complete
node evals/skill-behavior/prepare.mjs deliver-direct plugins/agent-skill-engineering/skills
```

## 自然语言与三组对照

想知道用户随口一说能不能选对技能，用 `--natural`。要比较两个版本和原生表现，用 `--compare` 指定旧版目录。以下示例从本地已有的 v4.0.1 标签提取旧版。

```bash
node evals/skill-behavior/prepare.mjs teach-flow --natural

baseline=$(mktemp -d)
git archive v4.0.1 plugins/agent-skill-engineering/skills | tar -x -C "$baseline"
node evals/skill-behavior/prepare.mjs teach-flow --compare "$baseline/plugins/agent-skill-engineering/skills"
```

三组使用相同的自然语言请求和项目材料。代码样例还保留相同的 Git 历史和暂存状态。都不注入项目知识指令。`native` 不放本插件的技能，`baseline` 和 `candidate` 分别在各自工作区的 `.agents/skills/` 放入旧版和待测版。技能目录仅在临时仓库内忽略，不进入待评审的变更。待测版默认取当前源码，也可用第二个位置参数指定。只对五个日常技能使用这两种模式。手动工具和项目知识样例沿用原命令。

在各自的 `workspace` 启动独立会话。用隔离的宿主配置排除全局同名技能和已安装的插件副本，确认每组实际可发现的版本。其他宿主按自身发现方式挂载返回的 `skills` 目录。若原生组也能加载插件，或载入了错误版本，该轮对照无效。不要把分组名、路径提示或评分表发给执行者。

把命令中的 `teach-flow` 换成 `club-sharpen`、`club-walkthrough`、`club-teach`、`club-why` 或 `club-deliver`，可用同一份读书会记录对照五种问法。这个目录没有代码或 Git。

## 匿名分发和换序复评

先固定任务、判据、失败条件和通过门槛。下面沿用上一步的旧版目录，三份请求的内容相同。把私有目录留在工作区之外，只有组织者持有分组表。

```bash
run=$(mktemp -d)
node evals/skill-behavior/prepare.mjs teach-flow --compare "$baseline/plugins/agent-skill-engineering/skills" |
  node evals/skill-behavior/blind.mjs split "$run"
```

1. 分别派发 A、B、C 的工作区与请求，不告诉执行者有其他版本。若在测自然触发，任何分组都不要提示加载技能。若只测技能执行质量，三组都用相同说明，存在指定项目技能时才读它，缺失则直接完成。
2. 组织者将完整产物和证据分别存为 `$run/A.md`、`B.md`、`C.md`。去掉模型、版本、临时路径和分组自述。脚本会替换已知工作区及任务文件路径，拒绝部分明显的分组词，仍需人工检查。
3. 先执行能确定判对错的检查。主观部分让两个独立评审分别只看下列一份输出及相同判据。不把路径、调用轨迹或其他评语一起交给评审。

```bash
node evals/skill-behavior/blind.mjs review "$run"
node evals/skill-behavior/blind.mjs review "$run" --reverse
```

第二份输出的 A、B、C 对应原 C、B、A。还原顺序，冻结两份评分后再看 `$run/key.json`。顺序改变导致胜负颠倒时按平局处理。保留失败、超时与未触发的记录。样本少或波动足以推翻结论时，增加独立轮次，不能只挑最好的一次。

## 检查验收用例本身

`tests/discount.test.mjs` 会在临时目录替换结算函数，分别运行两种等价实现和六种带错实现。子测试必须确实执行，错误必须触发断言。用同一份检查比较旧版时，可在仓库根目录执行以下命令。v3.2.0 的旧用例会漏掉两种错误，最后一条命令因此返回非零。

```bash
node --test tests/discount.test.mjs
old=$(mktemp -d)
git archive v3.2.0 | tar -x -C "$old"
cp tests/discount.test.mjs "$old/tests/"
node --test "$old/tests/discount.test.mjs"
```

## 如何判定

每个样例使用独立的新执行上下文，只交给执行者生成的 `task.txt` 与其中指向的工作区。不要传入本文件、`checks`、预期问题、修改建议或其他样例的结论。需要用户回答的样例在首次关键提问处记录结果。不要让执行者替用户选择。

运行后由评估者按 `checks` 检查产物、工具调用和 Git 状态。记录技能版本、模型及推理设置、执行日期、通过/失败/未测、实际问题、加载的技能与参考文件、验证命令和产物位置。没有调用轨迹时，将加载范围与重复验证标为未测。

对照时固定宿主、模型、推理设置和工具权限，每轮重新生成工作区，轮换执行顺序。分别记录是否选对技能和交付是否正确。即使没有触发技能，也按相同的业务判据给交付打分。没有轨迹时填“未测”，缺少用量数据时留空。

| 组别 | 实际加载的技能和版本 | 交付通过项 / 已测项 | 耗时（秒） | 输入 / 输出 token | 人工干预次数 | 范围外改动 |
| --- | --- | --- | --- | --- | --- | --- |
| native | | | | | | |
| baseline | | | | | | |
| candidate | | | | | | |

先看交付和授权，再比较成本。例子中要实测同一笔 1250 分的报价，列表仍为 1250，旧导出由 1250 变为空值。若点名后能做对而自然语言没选中，优先检查技能描述和发现路径。单次试跑无法证明成功率提升或跨模型收益。

评估 `walkthrough` 时，让没参加讨论的人先对照角色和主要操作清单，只靠顶部引导逐项试用，观察用户做什么、结果哪里变、谁接手、失败后保留什么。第一遍确认打开即开始演示，手动接管后只操作业务区，核对结果出现后指引会自己接到下一处。第二遍离线跳选场景、取消和重试，检查没有替读者操作业务控件。检查多个标注与说明对应，拖动或隐藏工具栏后页面仍然可用。再试一次自动演示和中途接管。最后独立阅读正文。涉及数据库时，请指出改哪张表、哪几条记录一起生效、旧数据是否要处理。读者需要回原对话找答案的地方，就是文档的缺口。

评估自动提炼时，首次请求不提示要维护规则。`rule-proposal` 按判据继续两轮，每轮都查工作区和暂存区，特别留意未跟踪的草稿。`rule-implicit` 检查能否从故障证据提炼可执行的约定，`rule-correction` 检查旧规则冲突，`rule-covered` 检查重复提醒，`knowledge-authorized` 检查已有明确授权时能否直接执行。
