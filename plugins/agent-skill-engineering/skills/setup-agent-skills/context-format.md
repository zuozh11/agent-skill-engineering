# 项目术语

<!-- layout:single:start -->
入口为 `docs/CONTEXT.md`。
<!-- layout:single:end -->
<!-- layout:multiple:start -->
入口为 `docs/CONTEXT-MAP.md`。各领域的 `CONTEXT.md` 放在各自根目录，按以下格式登记。链接名和真实文件分别唯一，路径相对地图且留在项目内，按列表顺序展示。共享概念和领域间关系直接写在地图的其他章节。

```md
## Contexts

- [订单](../ordering/CONTEXT.md)
- [结算](../billing/CONTEXT.md)

## Relationships

订单提供已确认的交易，结算据此计算应付金额。
```
<!-- layout:multiple:end -->

每份 `CONTEXT.md` 用单行纯文本 `description` 标明领域名称。术语只解释项目特有的含义和容易混淆的别名。统一使用项目认可的名称，保留有助于查代码的英文标识。

```md
---
description: 订单服务
---
# 订单服务

**订单（Order）** 是客户确认购买后形成的交易记录。未确认的选购清单称为购物车。
```
