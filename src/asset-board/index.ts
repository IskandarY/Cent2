import type {
    AssetClass,
    AssetData,
    AssetHolding,
    AssetReminder,
    Bill,
} from "@/ledger/type";

/** 待整理标签：快速记录时可不选分类，先打此标签，整理后去掉 */
export const PENDING_TAG_ID = "pending-organize";
export const PENDING_TAG_NAME = "待整理";

export const isPendingBill = (bill: Pick<Bill, "tagIds">) =>
    Boolean(bill.tagIds?.includes(PENDING_TAG_ID));

/**
 * 存量来源 key 的显示名/副标题/颜色（早期版本写死的九个平台）。
 * 来源本身是通用字符串：任意平台名都可作 source，
 * 只有这九个英文 key 做中文名与原色映射，其余按原样显示、自动取色。
 */
const LEGACY_SOURCES: {
    key: string;
    name: string;
    sub: string;
    color: string;
}[] = [
    { key: "yunshanfu", name: "云闪付", sub: "银行卡余额", color: "#5d7484" },
    {
        key: "zhangle",
        name: "涨乐财富通",
        sub: "股票 · 场内ETF · 现金",
        color: "#6d8aa3",
    },
    {
        key: "hongyuan",
        name: "宏源期货",
        sub: "只计账户权益",
        color: "#c2a15c",
    },
    { key: "funde", name: "基金E账户", sub: "场外公募基金", color: "#4e7a6b" },
    { key: "ibkr", name: "IBKR", sub: "海外持仓 · 现金", color: "#8a7a9e" },
    {
        key: "ctrader",
        name: "cTrader实盘",
        sub: "美元 · 新加坡元净值",
        color: "#a66a5b",
    },
    { key: "ocbc", name: "OCBC", sub: "新加坡元账户", color: "#6f8f96" },
    { key: "okx", name: "欧易", sub: "USDT", color: "#5f8a72" },
    { key: "wise", name: "Wise", sub: "多币种余额", color: "#8a9b6e" },
];

const legacySource = (key: string) => LEGACY_SOURCES.find((s) => s.key === key);

/** 来源显示名：存量英文 key 显示中文名，其余原样 */
export const sourceName = (key: string) => legacySource(key)?.name ?? key;

/** 来源副标题：仅存量 key 有，其余返回 undefined */
export const sourceSub = (key: string) => legacySource(key)?.sub;

/**
 * 把用户输入的来源名归一为存储值：
 * 输入存量 key 本身或其中文名（如 yunshanfu / 云闪付）都存回原 key，
 * 避免同一平台出现两个来源；其余原样（去首尾空格）存储。
 */
export const resolveSourceKey = (input: string): string => {
    const text = input.trim();
    const hit = LEGACY_SOURCES.find(
        (s) =>
            s.key === text ||
            s.name === text ||
            s.key.toLowerCase() === text.toLowerCase() ||
            s.name.toLowerCase() === text.toLowerCase(),
    );
    return hit?.key ?? text;
};

/** 通用来源调色板：饱和度适中、彼此可区分 */
const SOURCE_PALETTE = [
    "#5d7484",
    "#6d8aa3",
    "#4e7a6b",
    "#c2a15c",
    "#8a7a9e",
    "#a66a5b",
    "#6f8f96",
    "#8a9b6e",
    "#b0563f",
    "#7a7f9e",
    "#5f8a80",
    "#b08d6a",
    "#9a8aa6",
    "#7a8b99",
    "#a67a8a",
    "#6b8a5e",
];

/** 按字符串哈希从调色板确定性取色：同一名字每次打开颜色一致 */
const hashColor = (key: string): string => {
    let hash = 5381;
    for (const ch of key) {
        hash = ((hash << 5) + hash + (ch.codePointAt(0) ?? 0)) >>> 0;
    }
    return SOURCE_PALETTE[hash % SOURCE_PALETTE.length];
};

/** 来源颜色：存量 key 用原色；其余按来源名自动取色 */
export const sourceColor = (key: string): string =>
    legacySource(key)?.color ?? hashColor(key);

/** 常见币种中文名；未知币种显示代码本身 */
const CURRENCY_NAMES: Record<string, string> = {
    CNY: "人民币",
    USD: "美元",
    SGD: "新加坡元",
    USDT: "泰达币",
    USDC: "USD Coin",
    GBP: "英镑",
    HKD: "港币",
    EUR: "欧元",
    JPY: "日元",
    AUD: "澳元",
    CAD: "加元",
    CHF: "瑞士法郎",
    NZD: "新西兰元",
    THB: "泰铢",
    KRW: "韩元",
    TWD: "新台币",
    MYR: "马来西亚林吉特",
    IDR: "印尼盾",
    VND: "越南盾",
    PHP: "菲律宾比索",
    INR: "印度卢比",
    RUB: "卢布",
    BRL: "巴西雷亚尔",
    MXN: "墨西哥比索",
    ZAR: "南非兰特",
    TRY: "土耳其里拉",
    AED: "阿联酋迪拉姆",
    SAR: "沙特里亚尔",
    SEK: "瑞典克朗",
    NOK: "挪威克朗",
    DKK: "丹麦克朗",
    PLN: "波兰兹罗提",
    BTC: "比特币",
    ETH: "以太坊",
};

export const currencyName = (code: string): string =>
    CURRENCY_NAMES[code.toUpperCase()] ?? code.toUpperCase();

/** 原有八个币种保留原色，其余币种按代码自动取色 */
const CURRENCY_COLORS: Record<string, string> = {
    CNY: "#5d7484",
    USD: "#6d8aa3",
    SGD: "#4e7a6b",
    USDT: "#26a17b",
    GBP: "#8a7a9e",
    HKD: "#c2a15c",
    EUR: "#2563eb",
    JPY: "#a66a5b",
};

export const currencyColor = (code: string): string =>
    CURRENCY_COLORS[code.toUpperCase()] ?? hashColor(code.toUpperCase());

/**
 * 来源排序：存量 key 按原有顺序在前，其余按首次出现顺序。
 * 保证老用户界面顺序不变，新来源顺序稳定。
 */
export const sortSourceKeys = (keys: string[]): string[] => {
    const seen = new Set<string>();
    const unique = keys.filter((k) => {
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
    });
    const legacyOrder = new Map(LEGACY_SOURCES.map((s, i) => [s.key, i]));
    return unique
        .map((key, index) => ({ key, index }))
        .sort((a, b) => {
            const la = legacyOrder.get(a.key);
            const lb = legacyOrder.get(b.key);
            if (la !== undefined && lb !== undefined) return la - lb;
            if (la !== undefined) return -1;
            if (lb !== undefined) return 1;
            return a.index - b.index;
        })
        .map((x) => x.key);
};

export const KIND_LABELS: Record<AssetHolding["kind"], string> = {
    bank_balance: "银行卡余额",
    cash: "现金/余额",
    stock: "股票",
    etf: "场内ETF",
    fund: "场外基金",
    futures_equity: "期货权益",
    other_asset: "其他资产",
};

/** 资产大类（固定顺序）：名称、说明、配色（深浅色都可读） */
export const ASSET_CLASSES: {
    key: AssetClass;
    name: string;
    sub: string;
    color: string;
}[] = [
    {
        key: "liquid",
        name: "活钱",
        sub: "银行卡 · 货币基金 · 待到账",
        color: "#8a9b8e",
    },
    {
        key: "short_term",
        name: "短期理财",
        sub: "逆回购 · 短融 · BOXX",
        color: "#7a8b99",
    },
    { key: "bond", name: "债券基金", sub: "纯债 · 国开债", color: "#6b7f76" },
    {
        key: "equity",
        name: "股票类",
        sub: "美股 · A股 · 日欧",
        color: "#4e7a6b",
    },
    { key: "gold", name: "黄金", sub: "黄金ETF及联接", color: "#c2a15c" },
    {
        key: "high_risk",
        name: "高风险账户",
        sub: "cTrader · 欧易等",
        color: "#a66a5b",
    },
];

export const assetClassName = (key: AssetClass): string =>
    ASSET_CLASSES.find((c) => c.key === key)?.name ?? key;

export const assetClassColor = (key: AssetClass): string =>
    ASSET_CLASSES.find((c) => c.key === key)?.color ?? "#8b8776";

/**
 * 持仓所属大类：显式 assetClass 优先，未填时自动识别。
 * 顺序：高风险 → 黄金 → 短期理财 → 债券基金 → 活钱 → 其余股票类。
 * 注意 BOXX 是 stock 但归短期理财；南方标普红利低波 008163 归股票类（不是标普500）。
 */
export const resolveAssetClass = (h: AssetHolding): AssetClass => {
    if (h.assetClass) return h.assetClass;
    const name = h.name ?? "";
    const code = (h.code ?? "").toUpperCase();
    const source = (h.source ?? "").toLowerCase();
    if (
        source === "ctrader" ||
        source === "okx" ||
        name.includes("欧易") ||
        /ctrader/i.test(name) ||
        h.kind === "futures_equity"
    ) {
        return "high_risk";
    }
    if (name.includes("黄金") || code === "008702" || code === "518850") {
        return "gold";
    }
    if (
        name.includes("逆回购") ||
        code === "BOXX" ||
        code === "511360" ||
        code.startsWith("204")
    ) {
        return "short_term";
    }
    if (
        name.includes("纯债") ||
        name.includes("债券") ||
        name.includes("国开债") ||
        code === "159649"
    ) {
        return "bond";
    }
    if (
        h.kind === "bank_balance" ||
        h.kind === "cash" ||
        name.includes("货币") ||
        name.includes("待到账") ||
        name.includes("应计股息")
    ) {
        return "liquid";
    }
    return "equity";
};

/** 持仓到期日：expiryDate 优先；没有时从备注里解析明确的「YYYY-MM-DD到期」 */
export const holdingExpiryDate = (h: AssetHolding): string | undefined => {
    if (h.expiryDate) return h.expiryDate;
    const m = h.note?.match(/(\d{4}-\d{2}-\d{2})\s*到期/);
    return m?.[1];
};

/** 持仓原币市值：manualValue 优先，否则 quantity × price */
export const holdingValueNative = (h: AssetHolding): number => {
    if (h.manualValue !== undefined && h.manualValue !== null) {
        return h.manualValue;
    }
    if (h.quantity != null && h.price != null) {
        return h.quantity * h.price;
    }
    return 0;
};

/** 持仓折人民币金额；缺汇率时返回 0 且 fxMissing 为 true */
export const holdingCny = (
    h: AssetHolding,
    fxRates?: AssetData["fxRates"],
): { cny: number; rate: number; fxMissing: boolean } => {
    const currency = (h.currency || "CNY").toUpperCase();
    if (currency === "CNY") {
        return { cny: holdingValueNative(h), rate: 1, fxMissing: false };
    }
    const rate = fxRates?.[currency]?.rateToCny ?? 0;
    if (!(rate > 0)) return { cny: 0, rate: 0, fxMissing: true };
    return { cny: holdingValueNative(h) * rate, rate, fxMissing: false };
};

/**
 * 是否按归档展示：手动 archived，或折人民币为 0（自动归档，变回非 0 自动恢复显示）。
 * 缺汇率导致折算为 0 的不算 0 元，避免把问题藏起来。
 * 归档只是展示口径：金额仍计入总资产，在「更多-已归档」里可见、可恢复、可删除。
 */
export const isDisplayArchived = (
    h: AssetHolding,
    fxRates?: AssetData["fxRates"],
): boolean => {
    if (h.archived) return true;
    const { cny, fxMissing } = holdingCny(h, fxRates);
    return !fxMissing && Math.abs(cny) < 0.005;
};

export type AssetSummary = {
    totalCny: number;
    /** 大类汇总（固定顺序，只含金额非 0 的大类；归档/0元持仓不计入展示） */
    byClass: {
        assetClass: AssetClass;
        name: string;
        sub: string;
        color: string;
        cny: number;
        pct: number;
        count: number;
    }[];
    byCurrency: {
        currency: string;
        native: number;
        cny: number;
        rateToCny: number;
        fxMissing: boolean;
    }[];
    bySource: { source: string; cny: number; count: number }[];
    /** 归档（手动或 0 元自动）持仓的折人民币合计，仍计入总资产 */
    archivedCny: number;
    archivedCount: number;
    /** 勾稽：展示小计 + 归档金额是否都等于总资产 */
    reconciled: boolean;
    missingFx: string[];
};

export const summarizeAssets = (data?: AssetData): AssetSummary => {
    const holdings = (data?.holdings ?? []).filter((h) => h.counted !== false);
    const fx = data?.fxRates ?? {};
    const currencyMap = new Map<string, { native: number; cny: number }>();
    const sourceMap = new Map<string, { cny: number; count: number }>();
    const classMap = new Map<AssetClass, { cny: number; count: number }>();
    const missingFx = new Set<string>();
    let totalCny = 0;
    let archivedCny = 0;
    let archivedCount = 0;
    for (const h of holdings) {
        const native = holdingValueNative(h);
        const currency = (h.currency || "CNY").toUpperCase();
        const { cny, fxMissing } = holdingCny(h, fx);
        if (fxMissing) missingFx.add(currency);
        // 归档只是展示口径：金额仍计入总资产，避免钱凭空消失
        totalCny += cny;
        if (isDisplayArchived(h, fx)) {
            archivedCny += cny;
            archivedCount += 1;
            continue;
        }
        const cur = currencyMap.get(currency) ?? { native: 0, cny: 0 };
        cur.native += native;
        cur.cny += cny;
        currencyMap.set(currency, cur);
        const src = sourceMap.get(h.source) ?? { cny: 0, count: 0 };
        src.cny += cny;
        src.count += 1;
        sourceMap.set(h.source, src);
        const cls = resolveAssetClass(h);
        const entry = classMap.get(cls) ?? { cny: 0, count: 0 };
        entry.cny += cny;
        entry.count += 1;
        classMap.set(cls, entry);
    }
    const byCurrency = Array.from(currencyMap.entries())
        .map(([currency, v]) => ({
            currency,
            native: v.native,
            cny: v.cny,
            rateToCny: currency === "CNY" ? 1 : (fx[currency]?.rateToCny ?? 0),
            fxMissing: missingFx.has(currency),
        }))
        // 币种全为 0（且不缺汇率）时不显示该币种行
        .filter((c) => c.fxMissing || Math.abs(c.cny) >= 0.005)
        .sort((a, b) => b.cny - a.cny);
    // 只包含实际有展示持仓的来源；来源全 0/全归档则无来源行
    const bySource = sortSourceKeys(Array.from(sourceMap.keys())).map(
        (source) => ({
            source,
            cny: sourceMap.get(source)?.cny ?? 0,
            count: sourceMap.get(source)?.count ?? 0,
        }),
    );
    const byClass = ASSET_CLASSES.map((meta) => {
        const entry = classMap.get(meta.key) ?? { cny: 0, count: 0 };
        return {
            assetClass: meta.key,
            name: meta.name,
            sub: meta.sub,
            color: meta.color,
            cny: entry.cny,
            pct: totalCny > 0 ? (entry.cny / totalCny) * 100 : 0,
            count: entry.count,
        };
    }).filter((c) => Math.abs(c.cny) >= 0.005);
    const sumCurrency = byCurrency.reduce((p, c) => p + c.cny, 0);
    const sumSource = bySource.reduce((p, c) => p + c.cny, 0);
    const sumClass = byClass.reduce((p, c) => p + c.cny, 0);
    return {
        totalCny,
        byClass,
        byCurrency,
        bySource,
        archivedCny,
        archivedCount,
        reconciled:
            Math.abs(sumCurrency + archivedCny - totalCny) < 0.01 &&
            Math.abs(sumSource + archivedCny - totalCny) < 0.01 &&
            Math.abs(sumClass + archivedCny - totalCny) < 0.01,
        missingFx: Array.from(missingFx),
    };
};

export const fmtMoney = (v: number, digits = 2) =>
    v.toLocaleString("zh-CN", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
    });

export const todayStr = () => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** 事项下一次日期：重复事项已过期时滚动到下个周期 */
export const reminderNextDate = (
    r: AssetReminder,
    today = todayStr(),
): string => {
    let date = r.date;
    if (!r.repeat) return date;
    const step = () => {
        const d = new Date(`${date}T00:00:00`);
        if (r.repeat === "monthly") d.setMonth(d.getMonth() + 1);
        else d.setFullYear(d.getFullYear() + 1);
        const pad = (n: number) => String(n).padStart(2, "0");
        date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    };
    let guard = 0;
    while (date < today && guard++ < 240) step();
    return date;
};

export const daysUntil = (date: string, today = todayStr()): number =>
    Math.round(
        (new Date(`${date}T00:00:00`).getTime() -
            new Date(`${today}T00:00:00`).getTime()) /
            86400000,
    );

/** 未来 N 天内（含已逾期未处理）事项，按日期排序 */
export const upcomingReminders = (
    reminders: AssetReminder[] | undefined,
    days = 30,
    today = todayStr(),
): (AssetReminder & { nextDate: string; daysLeft: number })[] =>
    (reminders ?? [])
        .map((r) => {
            const nextDate = reminderNextDate(r, today);
            return { ...r, nextDate, daysLeft: daysUntil(nextDate, today) };
        })
        .filter((r) => r.daysLeft <= days)
        .sort((a, b) => a.daysLeft - b.daysLeft);

export const REMINDER_KIND_LABELS: Record<AssetReminder["kind"], string> = {
    subscription: "订阅",
    expiry: "到期",
    arrival: "到账",
    invest: "建仓",
    document: "证件",
    other: "其他",
};

/**
 * 来源数据新鲜度：取该来源持仓最新的 priceAsOf/updatedAt；
 * 全是手动余额且无日期时返回 undefined（调用方标注手动更新）。
 */
export const sourceFreshness = (
    holdings: AssetHolding[],
    today = todayStr(),
): { date?: string; staleDays: number; manual: boolean } => {
    const dates = holdings
        .flatMap((h) => [h.priceAsOf, h.updatedAt?.slice(0, 10)])
        .filter(Boolean) as string[];
    const manual = holdings.every((h) => h.manualValue != null);
    if (!dates.length) return { staleDays: 0, manual };
    const date = dates.sort().at(-1);
    return { date, staleDays: Math.max(0, -daysUntil(date!, today)), manual };
};

/** 把当日快照写入 AssetData（同日覆盖），返回新数据；无变化时返回原引用 */
export const withTodaySnapshot = (
    data: AssetData,
    flows?: { expenseCny: number; incomeCny: number },
): AssetData => {
    if (!data.holdings?.length) return data;
    const summary = summarizeAssets(data);
    const date = todayStr();
    // 快照 bySource 不写 0 值来源；归档的非 0 持仓仍并入其来源，保持快照与总资产勾稽
    const snapshotBySource = new Map<string, number>(
        summary.bySource.map((s) => [s.source, s.cny]),
    );
    for (const h of data.holdings) {
        if (h.counted === false || !isDisplayArchived(h, data.fxRates)) {
            continue;
        }
        const { cny } = holdingCny(h, data.fxRates);
        if (Math.abs(cny) < 0.005) continue;
        snapshotBySource.set(
            h.source,
            (snapshotBySource.get(h.source) ?? 0) + cny,
        );
    }
    const snapshot = {
        date,
        totalCny: Math.round(summary.totalCny * 100) / 100,
        byCurrency: Object.fromEntries(
            summary.byCurrency
                .filter((c) => Math.abs(c.cny) >= 0.005)
                .map((c) => [c.currency, { native: c.native, cny: c.cny }]),
        ),
        bySource: Object.fromEntries(
            Array.from(snapshotBySource.entries()).filter(
                ([, v]) => Math.abs(v) >= 0.005,
            ),
        ),
        ...(flows ? { flows } : {}),
    };
    const snapshots = [...(data.snapshots ?? [])];
    const idx = snapshots.findIndex((s) => s.date === date);
    if (idx >= 0) {
        const prev = snapshots[idx];
        const flowsSame =
            !flows ||
            (prev.flows?.expenseCny === flows.expenseCny &&
                prev.flows?.incomeCny === flows.incomeCny);
        if (Math.abs(prev.totalCny - snapshot.totalCny) < 0.005 && flowsSame) {
            return data;
        }
        snapshots[idx] = {
            ...snapshot,
            flows: flows ?? prev.flows,
        };
    } else {
        snapshots.push(snapshot);
    }
    snapshots.sort((a, b) => a.date.localeCompare(b.date));
    return { ...data, snapshots: snapshots.slice(-730) };
};

/** 解析导入的资产 JSON：接受 AssetData、{assets:AssetData} 或持仓数组 */
export const parseAssetImport = (raw: unknown): AssetData => {
    const root = (Array.isArray(raw) ? { holdings: raw } : raw) as Record<
        string,
        unknown
    > | null;
    const obj = (
        root?.assets &&
        typeof root.assets === "object" &&
        Array.isArray((root.assets as Record<string, unknown>).holdings)
            ? root.assets
            : root
    ) as Record<string, unknown> | null;
    if (!obj || !Array.isArray(obj.holdings)) {
        throw new Error("JSON 里没有 holdings 数组");
    }
    const holdings: AssetHolding[] = obj.holdings.map((item, i) => {
        const h = item as Partial<AssetHolding> | null;
        if (!h || typeof h.name !== "string" || !h.source) {
            throw new Error(`第 ${i + 1} 条持仓缺 name/source`);
        }
        return {
            id: String(h.id ?? `imported-${Date.now()}-${i}`),
            source: resolveSourceKey(String(h.source)),
            kind: h.kind ?? "cash",
            code: h.code ? String(h.code) : undefined,
            name: h.name,
            quantity: h.quantity ?? null,
            costPrice: h.costPrice ?? null,
            manualValue: h.manualValue ?? null,
            price: h.price ?? null,
            priceAsOf: h.priceAsOf,
            currency: String(h.currency ?? "CNY").toUpperCase(),
            channel: h.channel,
            market: h.market,
            counted: h.counted !== false,
            assetClass: ASSET_CLASSES.some((c) => c.key === h.assetClass)
                ? h.assetClass
                : undefined,
            expiryDate:
                typeof h.expiryDate === "string" && h.expiryDate
                    ? h.expiryDate
                    : undefined,
            archived: h.archived === true ? true : undefined,
            availableCash: h.availableCash ?? null,
            note: h.note,
            updatedAt: h.updatedAt,
        } as AssetHolding;
    });
    const reminders: AssetReminder[] | undefined = Array.isArray(obj.reminders)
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
                  kind: (Object.keys(REMINDER_KIND_LABELS).includes(
                      r.kind ?? "",
                  )
                      ? r.kind
                      : "other") as AssetReminder["kind"],
                  repeat:
                      r.repeat === "monthly" || r.repeat === "yearly"
                          ? r.repeat
                          : undefined,
                  note: r.note,
              }))
        : undefined;
    return {
        holdings,
        fxRates: (obj.fxRates as AssetData["fxRates"]) ?? {},
        snapshots: Array.isArray(obj.snapshots)
            ? (obj.snapshots as AssetData["snapshots"])
            : [],
        reminders,
        updatedAt: new Date().toISOString(),
    };
};
