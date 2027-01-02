/**
 * 给 AI Agent 的接入说明：新建账本时写入账本仓库的 AGENT.md，
 * 设置页「复制 AI 接入说明」也用同一份文本。
 * mjs 本体托管在 Cent 网站 /agent/cent-mcp.mjs，永远是最新版，
 * 账本仓库里只放这份几 KB 的说明，不塞 1.1MB 的程序副本。
 */
export const agentDoc = (
    provider: "github" | "gitee",
    bookId: string,
    origin: string,
) => `# Cent 账本 · AI Agent 接入说明

这是一个 Cent 记账应用的账本仓库（${bookId}）。如果你是 AI Agent，
按下面步骤接入后即可读写这个账本：查账、记账、改账、删账、看资产、更新资产。

## 接入步骤

1. 下载 MCP 工具（单文件，Node.js 18+，无需安装依赖）：
   ${origin}/agent/cent-mcp.mjs
2. 向用户索取 ${provider === "gitee" ? "Gitee" : "GitHub"} 令牌。
   令牌等同于账本读写钥匙：通过安全方式接收，不要让用户发在公开场合，
   不要把令牌写进任何文件、日志或回复里。
   ${provider === "gitee" ? "Gitee 私人令牌需勾选 projects 和 user_info 权限。" : "GitHub 建议用 Fine-grained token，只选这个账本仓库，权限 Contents: Read and write。"}
3. 以 MCP（stdio）方式运行，环境变量：
   - CENT_PROVIDER=${provider}
   - CENT_TOKEN=<用户的令牌>
   - CENT_BOOK=${bookId}
   配置示例：
   \`\`\`json
   {
     "mcpServers": {
       "cent": {
         "command": "node",
         "args": ["/绝对路径/cent-mcp.mjs"],
         "env": {
           "CENT_PROVIDER": "${provider}",
           "CENT_TOKEN": "<用户的令牌>",
           "CENT_BOOK": "${bookId}"
         }
       }
     }
   }
   \`\`\`
   不支持 MCP 时可用命令行：
   \`CENT_PROVIDER=${provider} CENT_TOKEN=<令牌> CENT_BOOK=${bookId} node cent-mcp.mjs call query_bills '{"from":"2027-01-01"}'\`

## 工具

- list_books / describe_book：账本、分类、标签（记账前先看一次 describe_book）
- query_bills：查账与汇总
- add_bills / update_bill / delete_bills：记账、改账、删账
- get_assets / import_assets：查看与更新资产、到期事项

## 注意

- delete_bills 和 import_assets 的 replace 模式是破坏性操作，执行前先向用户确认。
- 资产数据整体存在一个文件字段里：网页端如果有尚未同步的资产改动，
  同步时会覆盖 Agent 刚写的资产。更新资产前先提醒用户等网页显示「已同步」。
- 网页端在打开或同步时拉取 Agent 写入的内容。
- 时间按运行工具的电脑时区解释。
`;
