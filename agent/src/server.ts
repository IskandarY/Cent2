/**
 * Cent Agent 工具
 *   node cent-mcp.mjs                       以 MCP (stdio) 方式运行
 *   node cent-mcp.mjs tools                 列出工具
 *   node cent-mcp.mjs call <工具> '<JSON>'  直接在命令行调用
 * 环境变量见 agent/README.md
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import * as ledger from "./ledger";
import { giteeRepo, githubRepo, type Repo } from "./repo";

const env = process.env;

let cached: Repo | undefined;
const getRepo = () => {
    if (!env.CENT_TOKEN) throw new Error("请设置环境变量 CENT_TOKEN");
    cached ??=
        env.CENT_PROVIDER === "gitee"
            ? giteeRepo(env.CENT_TOKEN, env.CENT_API_BASE)
            : githubRepo(env.CENT_TOKEN, env.CENT_API_BASE);
    return cached;
};

const resolveBook = async (book?: string) => {
    const explicit = book ?? env.CENT_BOOK;
    if (explicit) return explicit;
    const books = await getRepo().listBooks();
    if (books.length === 1) return books[0];
    throw new Error(
        books.length
            ? `有多个账本，请用 book 参数指定其一：${books.join("、")}`
            : "没有找到账本，请先在网页端新建一个",
    );
};

const book = z
    .string()
    .optional()
    .describe("账本仓库 owner/repo；只有一个账本时可省略");
const billFields = {
    amount: z.number().describe("金额（正数，单位为元）"),
    type: z.enum(["expense", "income"]).optional().describe("默认 expense"),
    category: z
        .string()
        .optional()
        .describe("分类名称或 id，见 describe_book；省略则记为「其他」"),
    comment: z.string().optional(),
    time: z
        .string()
        .optional()
        .describe("YYYY-MM-DD 或 YYYY-MM-DD HH:mm，默认现在"),
    currency: z
        .string()
        .optional()
        .describe("外币代码，如 USD；按当日汇率折算为本位币"),
};

type Tool = {
    description: string;
    shape: z.ZodRawShape;
    readOnly?: boolean;
    destructive?: boolean;
    run: (args: any) => Promise<unknown>;
};

const tools: Record<string, Tool> = {
    list_books: {
        description: "列出当前账号能访问的账本",
        shape: {},
        readOnly: true,
        run: async () => ({ books: await getRepo().listBooks() }),
    },
    describe_book: {
        description: "查看账本的本位币、收支分类和标签。记账前先看一次",
        shape: { book },
        readOnly: true,
        run: async (a) =>
            ledger.describeBook(getRepo(), await resolveBook(a.book)),
    },
    query_bills: {
        description: "查询账单，返回合计、按分类/月份汇总和明细（新的在前）",
        shape: {
            book,
            from: z.string().optional().describe("起始日期 YYYY-MM-DD"),
            to: z.string().optional().describe("结束日期 YYYY-MM-DD（含当天）"),
            type: z.enum(["expense", "income"]).optional(),
            category: z.string().optional(),
            keyword: z.string().optional().describe("匹配备注、分类、标签"),
            limit: z
                .number()
                .int()
                .min(0)
                .max(500)
                .optional()
                .describe("明细条数，默认 50"),
        },
        readOnly: true,
        run: async ({ book: b, ...query }) =>
            ledger.queryBills(getRepo(), await resolveBook(b), query),
    },
    add_bills: {
        description: "记账，可一次多笔",
        shape: {
            book,
            bills: z
                .array(
                    z.object({
                        ...billFields,
                        tags: z.array(z.string()).optional(),
                        pending: z
                            .boolean()
                            .optional()
                            .describe("信息不全时标为待整理，暂不计入统计"),
                    }),
                )
                .min(1)
                .max(200),
        },
        run: async (a) =>
            ledger.addBills(getRepo(), await resolveBook(a.book), a.bills),
    },
    update_bill: {
        description: "修改一笔账单，只传要改的字段。id 来自 query_bills",
        shape: {
            book,
            id: z.string(),
            ...billFields,
            amount: billFields.amount.optional(),
        },
        destructive: true,
        run: async ({ book: b, id, ...patch }) =>
            ledger.updateBill(getRepo(), await resolveBook(b), id, patch),
    },
    delete_bills: {
        description: "删除账单。执行前应向用户确认",
        shape: { book, ids: z.array(z.string()).min(1) },
        destructive: true,
        run: async (a) =>
            ledger.deleteBills(getRepo(), await resolveBook(a.book), a.ids),
    },
    get_assets: {
        description: "查看资产总额、大类与来源分布、持仓和未来 30 天事项",
        shape: { book },
        readOnly: true,
        run: async (a) =>
            ledger.getAssets(getRepo(), await resolveBook(a.book)),
    },
    import_assets: {
        description:
            "更新资产持仓。content 支持：每行「平台 名称 金额 [币种]」、带表头的 CSV/表格、或 JSON {holdings:[{source,name,manualValue,currency,code,quantity,price,kind}], reminders:[{title,date,kind}]}",
        shape: {
            book,
            content: z.string(),
            mode: z
                .enum(["merge", "replace"])
                .optional()
                .describe(
                    "merge（默认）只更新/新增提到的持仓；replace 会清掉没提到的，需用户明确要求",
                ),
        },
        destructive: true,
        run: async (a) =>
            ledger.importAssets(
                getRepo(),
                await resolveBook(a.book),
                a.content,
                a.mode,
            ),
    },
    list_pending_bills: {
        description: "列出待整理账单（用户随手记、还没定分类的）",
        shape: { book },
        readOnly: true,
        run: async (a) =>
            ledger.listPendingBills(getRepo(), await resolveBook(a.book)),
    },
    organize_bills: {
        description:
            "批量整理待整理账单：定分类/备注/标签并去掉待整理标记。id 来自 list_pending_bills",
        shape: {
            book,
            items: z
                .array(
                    z.object({
                        id: z.string(),
                        category: z.string().optional(),
                        comment: z.string().optional(),
                        type: z.enum(["expense", "income"]).optional(),
                        amount: z.number().optional(),
                        time: z.string().optional(),
                        tags: z.array(z.string()).optional(),
                    }),
                )
                .min(1)
                .max(200),
        },
        run: async (a) =>
            ledger.organizeBills(getRepo(), await resolveBook(a.book), a.items),
    },
    get_asset_history: {
        description: "资产每日快照历史：总资产与来源分布随时间变化",
        shape: {
            book,
            from: z.string().optional().describe("起始日期 YYYY-MM-DD"),
            to: z.string().optional().describe("结束日期 YYYY-MM-DD"),
            limit: z
                .number()
                .int()
                .min(1)
                .max(1000)
                .optional()
                .describe("最多返回最近多少天，默认 90"),
        },
        readOnly: true,
        run: async ({ book: b, ...query }) =>
            ledger.getAssetHistory(getRepo(), await resolveBook(b), query),
    },
    list_reminders: {
        description: "列出全部到期/续费事项",
        shape: { book },
        readOnly: true,
        run: async (a) =>
            ledger.listReminders(getRepo(), await resolveBook(a.book)),
    },
    upsert_reminder: {
        description: "新增或修改到期/续费事项（带 id 为修改）",
        shape: {
            book,
            id: z.string().optional(),
            title: z.string(),
            date: z.string().describe("下一次日期 YYYY-MM-DD"),
            amount: z.number().nullable().optional(),
            currency: z.string().optional(),
            kind: z.enum([
                "subscription",
                "expiry",
                "arrival",
                "invest",
                "document",
                "other",
            ]),
            repeat: z.enum(["monthly", "yearly"]).optional(),
            note: z.string().optional(),
        },
        run: async ({ book: b, ...input }) =>
            ledger.upsertReminder(getRepo(), await resolveBook(b), input),
    },
    delete_reminder: {
        description: "删除到期/续费事项。执行前应向用户确认",
        shape: { book, id: z.string() },
        destructive: true,
        run: async (a) =>
            ledger.deleteReminder(getRepo(), await resolveBook(a.book), a.id),
    },
    set_targets: {
        description:
            "设置配置目标（占总资产百分比）：equity 权益、gold 黄金、fixed 固收，传 null 清除",
        shape: {
            book,
            equity: z.number().nullable().optional(),
            gold: z.number().nullable().optional(),
            fixed: z.number().nullable().optional(),
        },
        run: async ({ book: b, ...targets }) =>
            ledger.setTargets(getRepo(), await resolveBook(b), targets),
    },
    post_report: {
        description:
            "把 AI 报告写回账本，Cent 记账页/资产页直接展示最新一份。先用 query_bills/get_assets 等工具拿到数据，再根据数据自由写报告，不要套固定模板；正文支持换行与 **加粗**",
        shape: {
            book,
            page: z
                .enum(["ledger", "assets"])
                .describe("ledger 显示在记账页，assets 显示在资产页"),
            title: z.string(),
            body: z.string(),
            author: z
                .string()
                .optional()
                .describe("报告作者名，如你的名字"),
        },
        run: async ({ book: b, ...input }) =>
            ledger.postReport(getRepo(), await resolveBook(b), input),
    },
    get_reports: {
        description: "查看已写回账本的 AI 报告",
        shape: {
            book,
            page: z.enum(["ledger", "assets"]).optional(),
            limit: z.number().int().min(1).max(30).optional(),
        },
        readOnly: true,
        run: async (a) =>
            ledger.getReports(
                getRepo(),
                await resolveBook(a.book),
                a.page,
                a.limit,
            ),
    },
};

const [command, name, json] = process.argv.slice(2);

if (command === "tools") {
    for (const [key, tool] of Object.entries(tools)) {
        console.log(`${key}\t${tool.description}`);
        console.log(`\t参数：${Object.keys(tool.shape).join(", ") || "无"}`);
    }
} else if (command === "call") {
    try {
        const tool = tools[name];
        if (!tool) throw new Error(`没有这个工具：${name}`);
        const args = z
            .object(tool.shape)
            .strict()
            .parse(JSON.parse(json ?? "{}"));
        console.log(JSON.stringify(await tool.run(args), null, 2));
    } catch (e) {
        console.error((e as Error).message);
        process.exitCode = 1;
    }
} else {
    const server = new McpServer({ name: "cent", version: "1.0.0" });
    for (const [key, tool] of Object.entries(tools)) {
        server.registerTool(
            key,
            {
                description: tool.description,
                inputSchema: tool.shape,
                annotations: {
                    readOnlyHint: Boolean(tool.readOnly),
                    destructiveHint: Boolean(tool.destructive),
                },
            },
            async (args: unknown) => {
                try {
                    const result = await tool.run(args);
                    return {
                        content: [
                            {
                                type: "text" as const,
                                text: JSON.stringify(result),
                            },
                        ],
                    };
                } catch (e) {
                    return {
                        isError: true,
                        content: [
                            {
                                type: "text" as const,
                                text: (e as Error).message,
                            },
                        ],
                    };
                }
            },
        );
    }
    await server.connect(new StdioServerTransport());
}
