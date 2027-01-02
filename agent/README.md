# Cent Agent 工具

让你自己的 AI Agent 直接读写账本。数据只在你的 GitHub / Gitee 私人仓库里，本工具用你的 token 直接访问，不经过任何中间服务器。

## 1. 准备

- Node.js 18 或更高
- `cent-mcp.mjs`：单文件，无需安装依赖。最新版托管在 Cent 网站 `/agent/cent-mcp.mjs` 可直接下载；自己构建：`pnpm install && pnpm build:agent`，产物在 `public/agent/`。新建账本时账本仓库会自动带一份 `AGENT.md` 接入说明，设置页也能复制同一份说明粘给 AI。
- 一个 token
  - GitHub：Settings → Developer settings → Fine-grained tokens，仓库只选你的 `cent-journal-*`，权限给 **Contents: Read and write**
  - Gitee：设置 → 私人令牌，勾选 `projects` 和 `user_info`
- 账本要先在网页端建好

## 2. 接入支持 MCP 的 Agent

```json
{
    "mcpServers": {
        "cent": {
            "command": "node",
            "args": ["/绝对路径/cent-mcp.mjs"],
            "env": {
                "CENT_TOKEN": "你的 token",
                "CENT_BOOK": "用户名/cent-journal-账本名"
            }
        }
    }
}
```

| 环境变量 | 说明 |
|---|---|
| `CENT_TOKEN` | 必填 |
| `CENT_PROVIDER` | `github`（默认）或 `gitee` |
| `CENT_BOOK` | 默认账本；只有一个账本时可不填 |

## 3. 不支持 MCP 的 Agent：命令行

```bash
export CENT_TOKEN=...
node cent-mcp.mjs tools
node cent-mcp.mjs call add_bills '{"bills":[{"amount":35,"category":"餐饮","comment":"午饭"}]}'
node cent-mcp.mjs call query_bills '{"from":"2027-01-01","type":"expense"}'
node cent-mcp.mjs call import_assets '{"content":"招商银行 活期 12000\nWise 现金 800 USD"}'
```

## 工具

| 工具 | 作用 |
|---|---|
| `list_books` / `describe_book` | 账本、分类、标签 |
| `query_bills` | 查账与汇总 |
| `add_bills` / `update_bill` / `delete_bills` | 记账、改账、删账 |
| `list_pending_bills` / `organize_bills` | 待整理账单查看与批量归类 |
| `get_assets` / `import_assets` | 查看与更新资产 |
| `get_asset_history` | 资产每日快照历史 |
| `list_reminders` / `upsert_reminder` / `delete_reminder` | 到期/续费事项 |
| `set_targets` | 配置目标（权益/黄金/固收百分比） |
| `post_report` / `get_reports` / `delete_report` | 把 AI 报告写回账本，Cent 记账页/资产页直接展示 |
| `upsert_holding` / `delete_holdings` | 单条持仓增删改 |
| `set_fx_rate` / `upsert_snapshot` | 汇率与资产快照 |
| `upsert_category` / `delete_category` | 分类增删改（删分类时账单自动改到其他） |
| `upsert_tag` / `delete_tag` | 标签增删改 |
| `export_book` / `import_book` | 整本导出（密钥脱敏）与整本导入恢复 |
| `create_book` | 新建账本 |
| `get_book_settings` / `update_book_settings` | 本位币、自定义币种、过滤器、预算等账本设置 |

权限说明：AI 拥有与账本主人相同的全部操作权限。Token 本身就是账本完整钥匙，工具清单是给 AI 划的操作范围。删除类与整本替换类工具应在执行前向用户确认。

报告用法：先用查账/资产工具拿到数据，再根据数据自由写报告，用 `post_report` 写回（page=ledger 显示在记账页，assets 显示在资产页）。Cent 只展示最新一份，不规定报告结构，用户不用打开 AI 软件就能在 Cent 里看到。

## 注意

- 网页端在打开或同步时拉取 Agent 写入的内容。
- 资产数据整体存在一个文件字段里：网页端如果有**尚未同步**的资产改动，同步时会覆盖 Agent 刚写的资产。让 Agent 更新资产前，先等网页显示“已同步”。账单按条记录，一般不受影响。
- 时间按运行本工具的电脑时区解释。
- Token 等同于账本的读写钥匙，只交给你信任的 Agent。
