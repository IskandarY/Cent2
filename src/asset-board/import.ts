import type { AssetData, AssetHolding, AssetReminder } from "@/ledger/type";
import {
    ASSET_CLASSES,
    KIND_LABELS,
    REMINDER_KIND_LABELS,
    resolveSourceKey,
    todayStr,
} from "./index";

/**
 * 资产导入：一个入口吃下三类文本
 * 1. JSON（AssetData / {assets} / 持仓数组，允许带 ``` 代码块、中文字段名）
 * 2. 表格（从 Excel 复制的制表符分隔、CSV、Markdown 表格），首行是表头
 * 3. 逐行文字：「平台 名称 金额 [币种]」
 * 解析结果只保留用户实际给出的字段，合并时不会用默认值覆盖已有数据。
 */

export type ImportedHolding = Partial<AssetHolding> & {
    source: string;
    name: string;
};

export type ParsedImport = {
    format: "json" | "table" | "lines";
    holdings: ImportedHolding[];
    /** 没能识别的行，原样提示给用户 */
    errors: string[];
    reminders?: AssetReminder[];
    fxRates?: AssetData["fxRates"];
    snapshots?: AssetData["snapshots"];
    targets?: AssetData["targets"];
};

/** 表头 / JSON 字段别名 → 标准字段 */
const FIELD_ALIASES: Record<string, string[]> = {
    source: ["source", "平台", "来源", "账户", "机构", "银行", "券商"],
    name: ["name", "名称", "持仓", "产品", "项目", "资产", "标的"],
    manualValue: [
        "manualvalue",
        "金额",
        "余额",
        "市值",
        "现值",
        "总额",
        "value",
        "amount",
        "balance",
    ],
    currency: ["currency", "币种", "货币"],
    code: ["code", "代码", "基金代码", "证券代码", "股票代码", "symbol"],
    quantity: ["quantity", "数量", "份额", "持有份额", "股数", "持仓数量"],
    price: ["price", "价格", "净值", "现价", "最新价"],
    costPrice: ["costprice", "成本", "成本价", "买入价"],
    kind: ["kind", "类型"],
    assetClass: ["assetclass", "大类", "资产大类"],
    expiryDate: ["expirydate", "到期日", "到期"],
    priceAsOf: ["priceasof", "价格日期", "净值日期"],
    channel: ["channel", "渠道"],
    note: ["note", "备注"],
};

const NUMBER_FIELDS = new Set([
    "manualValue",
    "quantity",
    "price",
    "costPrice",
    "availableCash",
]);

const CURRENCY_WORDS: Record<string, string> = {
    人民币: "CNY",
    元: "CNY",
    rmb: "CNY",
    "¥": "CNY",
    "￥": "CNY",
    美元: "USD",
    美金: "USD",
    $: "USD",
    港币: "HKD",
    港元: "HKD",
    欧元: "EUR",
    日元: "JPY",
    英镑: "GBP",
    新币: "SGD",
    新加坡元: "SGD",
};

const toCurrency = (v: string) => {
    const t = v.trim();
    return CURRENCY_WORDS[t.toLowerCase()] ?? t.toUpperCase();
};

/** "1,234.50" / "¥1.2万" / "-300元" → number；认不出返回 null */
export const parseAmount = (v: unknown): number | null => {
    if (typeof v === "number") return Number.isFinite(v) ? v : null;
    if (typeof v !== "string") return null;
    const text = v.replace(/[,，\s¥￥$]/g, "").replace(/元$/, "");
    const m = text.match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(万|亿)?$/);
    if (!m) return null;
    const unit = m[2] === "亿" ? 1e8 : m[2] === "万" ? 1e4 : 1;
    return Math.round(Number(m[1]) * unit * 1e6) / 1e6;
};

const fieldOf = (header: string): string | undefined => {
    const h = header
        .trim()
        .toLowerCase()
        .replace(/[（(].*?[)）]/g, "")
        .trim();
    return Object.keys(FIELD_ALIASES).find((key) =>
        FIELD_ALIASES[key].includes(h),
    );
};

const toKind = (v: string): AssetHolding["kind"] | undefined => {
    if (v in KIND_LABELS) return v as AssetHolding["kind"];
    const hit = Object.entries(KIND_LABELS).find(([, label]) =>
        label.split("/").some((part) => v === part || label === v),
    );
    return hit?.[0] as AssetHolding["kind"] | undefined;
};

const toAssetClass = (v: string) =>
    ASSET_CLASSES.find((c) => c.key === v || c.name === v)?.key;

/** 把任意键值记录归一为持仓；缺平台或名称时抛错 */
const toHolding = (record: Record<string, unknown>): ImportedHolding => {
    const out: Record<string, unknown> = {};
    for (const [rawKey, value] of Object.entries(record)) {
        const key = fieldOf(rawKey) ?? rawKey;
        if (value === undefined || value === "") continue;
        if (NUMBER_FIELDS.has(key)) {
            if (value === null) continue;
            const n = parseAmount(value);
            if (n === null) throw new Error(`「${rawKey}」不是数字：${value}`);
            out[key] = n;
        } else if (key === "currency") {
            out[key] = toCurrency(String(value));
        } else if (key === "kind") {
            const kind = toKind(String(value));
            if (kind) out[key] = kind;
        } else if (key === "assetClass") {
            const cls = toAssetClass(String(value));
            if (cls) out[key] = cls;
        } else if (key === "counted" || key === "archived") {
            out[key] = value === true || value === "true";
        } else if (
            ["source", "name", "code", "note", "channel", "market"].includes(
                key,
            )
        ) {
            out[key] = String(value).trim();
        } else if (
            ["id", "expiryDate", "priceAsOf", "updatedAt"].includes(key)
        ) {
            out[key] = String(value);
        }
    }
    if (!out.name && out.source) out.name = out.source;
    if (!out.source || !out.name) throw new Error("缺少平台或名称");
    out.source = resolveSourceKey(String(out.source));
    return out as ImportedHolding;
};

const collect = (
    rows: { label: string; build: () => ImportedHolding }[],
): Pick<ParsedImport, "holdings" | "errors"> => {
    const holdings: ImportedHolding[] = [];
    const errors: string[] = [];
    for (const row of rows) {
        try {
            holdings.push(row.build());
        } catch (e) {
            errors.push(`${row.label}：${(e as Error).message}`);
        }
    }
    return { holdings, errors };
};

const parseJson = (text: string): ParsedImport => {
    let raw: unknown;
    try {
        raw = JSON.parse(text);
    } catch {
        throw new Error("JSON 格式不完整或有语法错误");
    }
    let obj = (Array.isArray(raw) ? { holdings: raw } : raw) as Record<
        string,
        unknown
    >;
    if (obj?.assets && typeof obj.assets === "object") {
        obj = obj.assets as Record<string, unknown>;
    }
    const list = obj?.holdings;
    const reminders = Array.isArray(obj?.reminders)
        ? (obj.reminders as Partial<AssetReminder>[])
              .filter(
                  (r) =>
                      r &&
                      typeof r.title === "string" &&
                      typeof r.date === "string",
              )
              .map((r, i) => ({
                  id: String(r.id ?? `reminder-imported-${Date.now()}-${i}`),
                  title: r.title as string,
                  date: r.date as string,
                  amount: r.amount ?? null,
                  currency: r.currency,
                  kind: (r.kind && r.kind in REMINDER_KIND_LABELS
                      ? r.kind
                      : "other") as AssetReminder["kind"],
                  repeat:
                      r.repeat === "monthly" || r.repeat === "yearly"
                          ? r.repeat
                          : undefined,
                  note: r.note,
              }))
        : undefined;
    if (!Array.isArray(list) && !reminders) {
        throw new Error("JSON 里没有 holdings 数组");
    }
    return {
        format: "json",
        ...collect(
            (Array.isArray(list) ? list : []).map((item, i) => ({
                label: `第 ${i + 1} 条`,
                build: () => toHolding((item ?? {}) as Record<string, unknown>),
            })),
        ),
        reminders,
        fxRates: obj.fxRates as AssetData["fxRates"],
        snapshots: Array.isArray(obj.snapshots)
            ? (obj.snapshots as AssetData["snapshots"])
            : undefined,
        targets: obj.targets as AssetData["targets"],
    };
};

/** 按分隔符切一行，支持 CSV 双引号 */
const splitRow = (line: string, sep: string): string[] => {
    if (sep === "|") {
        return line
            .replace(/^\s*\||\|\s*$/g, "")
            .split("|")
            .map((c) => c.trim());
    }
    const cells: string[] = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
        const ch = line[i];
        if (quoted) {
            if (ch === '"' && line[i + 1] === '"') {
                cell += '"';
                i += 1;
            } else if (ch === '"') quoted = false;
            else cell += ch;
        } else if (ch === '"' && cell === "") quoted = true;
        else if (ch === sep) {
            cells.push(cell.trim());
            cell = "";
        } else cell += ch;
    }
    cells.push(cell.trim());
    return cells;
};

const detectTable = (header: string) =>
    ["\t", "|", ",", "，"].find((sep) => {
        const fields = splitRow(header, sep).map(fieldOf);
        return fields.includes("source") || fields.includes("name");
    });

const parseTable = (lines: string[], sep: string): ParsedImport => {
    const headers = splitRow(lines[0], sep);
    const rows = lines
        .slice(1)
        // Markdown 表格的分隔行
        .filter((l) => !/^[\s|:-]+$/.test(l));
    return {
        format: "table",
        ...collect(
            rows.map((line) => ({
                label: line,
                build: () => {
                    const cells = splitRow(line, sep);
                    return toHolding(
                        Object.fromEntries(
                            headers
                                .map((h, i) => [h, cells[i] ?? ""])
                                .filter(([h]) => fieldOf(h)),
                        ),
                    );
                },
            })),
        ),
    };
};

const CURRENCY_TOKEN =
    /^(CNY|RMB|USD|HKD|EUR|JPY|GBP|SGD|AUD|CAD|CHF|NZD|THB|KRW|TWD|MYR|USDT|USDC|BTC|ETH|人民币|美元|美金|港币|港元|欧元|日元|英镑|新币|新加坡元)$/i;

const parseLine = (line: string): ImportedHolding => {
    const tokens = line
        .trim()
        // 千分位逗号先去掉，再把其余逗号当分隔符
        .replace(/(\d)[,，](?=\d{3}(\D|$))/g, "$1")
        .split(/[\s,，、:：]+/)
        .filter(Boolean);
    let currency: string | undefined;
    if (tokens.length && CURRENCY_TOKEN.test(tokens[tokens.length - 1])) {
        currency = toCurrency(tokens.pop() as string);
    }
    let amount = parseAmount(tokens[tokens.length - 1]);
    if (amount === null) throw new Error("末尾没有金额");
    tokens.pop();
    if (!currency && tokens.length && CURRENCY_TOKEN.test(tokens.at(-1)!)) {
        currency = toCurrency(tokens.pop() as string);
    }
    const [source, ...rest] = tokens;
    if (!source) throw new Error("缺少平台名");
    amount = Math.round(amount * 100) / 100;
    return {
        source: resolveSourceKey(source),
        name: rest.join(" ") || source,
        manualValue: amount,
        ...(currency ? { currency } : {}),
    };
};

export const parseImportText = (input: string): ParsedImport => {
    let text = input.replace(/^\uFEFF/, "").trim();
    const fenced = text.match(/```[a-zA-Z]*\n([\s\S]*?)```/);
    if (fenced) text = fenced[1].trim();
    if (!text) throw new Error("内容是空的");
    if (text.startsWith("{") || text.startsWith("[")) return parseJson(text);
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    const sep = detectTable(lines[0]);
    if (sep) return parseTable(lines, sep);
    return {
        format: "lines",
        ...collect(
            lines.map((line) => ({
                label: line,
                build: () => parseLine(line),
            })),
        ),
    };
};

const norm = (v?: string) => (v ?? "").trim().toLowerCase();

/** 同一条持仓：id 相同，或同平台且代码/名称相同（币种给了的话也要一致） */
export const findExisting = (
    holdings: AssetHolding[],
    item: ImportedHolding,
): AssetHolding | undefined => {
    if (item.id) {
        const byId = holdings.find((h) => h.id === item.id);
        if (byId) return byId;
    }
    const same = holdings.filter(
        (h) =>
            norm(h.source) === norm(item.source) &&
            (!item.currency || norm(h.currency) === norm(item.currency)),
    );
    if (item.code) {
        const byCode = same.find((h) => norm(h.code) === norm(item.code));
        if (byCode) return byCode;
    }
    return same.find((h) => norm(h.name) === norm(item.name));
};

export type ImportMode = "merge" | "replace";

/**
 * merge：匹配到的持仓只覆盖给出的字段，其余新增，没提到的保持不变。
 * replace：以导入内容为全部持仓。
 */
export const applyImport = (
    data: AssetData,
    parsed: ParsedImport,
    mode: ImportMode,
): { data: AssetData; added: number; updated: number } => {
    const now = new Date().toISOString();
    const holdings = mode === "merge" ? [...data.holdings] : [];
    let added = 0;
    let updated = 0;
    parsed.holdings.forEach((item, i) => {
        const existing = findExisting(holdings, item);
        if (existing) {
            const next: AssetHolding = {
                ...existing,
                ...item,
                id: existing.id,
                updatedAt: item.updatedAt ?? now,
            };
            // 给了新的总金额、没给数量价格时，以总金额为准
            if (
                item.manualValue == null &&
                (item.quantity ?? item.price) != null
            ) {
                next.manualValue = null;
            }
            holdings[holdings.indexOf(existing)] = next;
            updated += 1;
            return;
        }
        holdings.push({
            kind: item.quantity != null ? "fund" : "cash",
            currency: "CNY",
            counted: true,
            updatedAt: now,
            ...item,
            id: item.id ?? `h-${Date.now().toString(36)}-${i}`,
        } as AssetHolding);
        added += 1;
    });
    const reminders = parsed.reminders
        ? mode === "merge"
            ? [
                  ...(data.reminders ?? []).filter(
                      (r) => !parsed.reminders!.some((n) => n.id === r.id),
                  ),
                  ...parsed.reminders,
              ]
            : parsed.reminders
        : data.reminders;
    return {
        data: {
            ...data,
            holdings,
            reminders,
            fxRates: { ...(data.fxRates ?? {}), ...(parsed.fxRates ?? {}) },
            snapshots: parsed.snapshots?.length
                ? parsed.snapshots
                : data.snapshots,
            targets: parsed.targets ?? data.targets,
        },
        added,
        updated,
    };
};

/** 复制给任意 AI：让它把截图/账单整理成可直接粘贴的格式 */
export const importPrompt = (
    sources: string[],
) => `请把我接下来发给你的资产信息（截图、对账单或文字描述）整理成 JSON，只输出一个代码块，不要解释。
格式：
\`\`\`json
{"holdings":[{"source":"平台名","name":"产品名称","manualValue":12000,"currency":"CNY"}]}
\`\`\`
规则：
- 现金、存款这类直接填 manualValue（原币金额）。
- 基金、股票尽量填 code（代码）、quantity（份额/股数）、price（最新价）、costPrice（成本价），并用 kind 标明 fund / etf / stock，这时不要填 manualValue。
- currency 用三位代码（CNY、USD、HKD…）。
- 看不清或没有的字段直接省略，不要编造。
${sources.length ? `- 我已有的平台：${sources.join("、")}。同一平台请沿用这些名字。\n` : ""}今天是 ${todayStr()}。`;
