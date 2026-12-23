import type { AssetData, AssetHolding, Bill } from "@/ledger/type";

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
    { key: "yunshanfu", name: "云闪付", sub: "银行卡余额", color: "#315b7d" },
    {
        key: "zhangle",
        name: "涨乐财富通",
        sub: "股票 · 场内ETF · 现金",
        color: "#2f7fc1",
    },
    {
        key: "hongyuan",
        name: "宏源期货",
        sub: "只计账户权益",
        color: "#d97706",
    },
    { key: "funde", name: "基金E账户", sub: "场外公募基金", color: "#0e9f6e" },
    { key: "ibkr", name: "IBKR", sub: "海外持仓 · 现金", color: "#7c5cbf" },
    {
        key: "ctrader",
        name: "cTrader实盘",
        sub: "美元 · 新加坡元净值",
        color: "#db2777",
    },
    { key: "ocbc", name: "OCBC", sub: "新加坡元账户", color: "#0891b2" },
    { key: "okx", name: "欧易", sub: "USDT", color: "#26a17b" },
    { key: "wise", name: "Wise", sub: "多币种余额", color: "#65a30d" },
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
    "#315b7d",
    "#2f7fc1",
    "#0e9f6e",
    "#d97706",
    "#7c5cbf",
    "#db2777",
    "#0891b2",
    "#65a30d",
    "#dc2626",
    "#4f46e5",
    "#0d9488",
    "#b45309",
    "#9333ea",
    "#0284c7",
    "#be185d",
    "#15803d",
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
    CNY: "#315b7d",
    USD: "#2f7fc1",
    SGD: "#0e9f6e",
    USDT: "#26a17b",
    GBP: "#7c5cbf",
    HKD: "#d97706",
    EUR: "#2563eb",
    JPY: "#db2777",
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

export type AssetSummary = {
    totalCny: number;
    byCurrency: {
        currency: string;
        native: number;
        cny: number;
        rateToCny: number;
        fxMissing: boolean;
    }[];
    bySource: { source: string; cny: number }[];
    /** 勾稽：币种小计与来源小计是否都等于总资产 */
    reconciled: boolean;
    missingFx: string[];
};

export const summarizeAssets = (data?: AssetData): AssetSummary => {
    const holdings = (data?.holdings ?? []).filter((h) => h.counted !== false);
    const fx = data?.fxRates ?? {};
    const currencyMap = new Map<string, { native: number; cny: number }>();
    const sourceMap = new Map<string, number>();
    const missingFx = new Set<string>();
    let totalCny = 0;
    for (const h of holdings) {
        const native = holdingValueNative(h);
        const currency = (h.currency || "CNY").toUpperCase();
        let rate = 1;
        if (currency !== "CNY") {
            const r = fx[currency]?.rateToCny;
            if (r && r > 0) {
                rate = r;
            } else {
                missingFx.add(currency);
                rate = 0;
            }
        }
        const cny = native * rate;
        totalCny += cny;
        const cur = currencyMap.get(currency) ?? { native: 0, cny: 0 };
        cur.native += native;
        cur.cny += cny;
        currencyMap.set(currency, cur);
        sourceMap.set(h.source, (sourceMap.get(h.source) ?? 0) + cny);
    }
    const byCurrency = Array.from(currencyMap.entries())
        .map(([currency, v]) => ({
            currency,
            native: v.native,
            cny: v.cny,
            rateToCny: currency === "CNY" ? 1 : (fx[currency]?.rateToCny ?? 0),
            fxMissing: missingFx.has(currency),
        }))
        .sort((a, b) => b.cny - a.cny);
    // 只包含实际有持仓的来源，不再补预置空来源
    const bySource = sortSourceKeys(holdings.map((h) => h.source)).map(
        (source) => ({ source, cny: sourceMap.get(source) ?? 0 }),
    );
    const sumCurrency = byCurrency.reduce((p, c) => p + c.cny, 0);
    const sumSource = bySource.reduce((p, c) => p + c.cny, 0);
    return {
        totalCny,
        byCurrency,
        bySource,
        reconciled:
            Math.abs(sumCurrency - totalCny) < 0.01 &&
            Math.abs(sumSource - totalCny) < 0.01,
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

/** 把当日快照写入 AssetData（同日覆盖），返回新数据；无变化时返回原引用 */
export const withTodaySnapshot = (data: AssetData): AssetData => {
    if (!data.holdings?.length) return data;
    const summary = summarizeAssets(data);
    const date = todayStr();
    const snapshot = {
        date,
        totalCny: Math.round(summary.totalCny * 100) / 100,
        byCurrency: Object.fromEntries(
            summary.byCurrency.map((c) => [
                c.currency,
                { native: c.native, cny: c.cny },
            ]),
        ),
        bySource: Object.fromEntries(
            summary.bySource.map((s) => [s.source, s.cny]),
        ),
    };
    const snapshots = [...(data.snapshots ?? [])];
    const idx = snapshots.findIndex((s) => s.date === date);
    if (idx >= 0) {
        if (Math.abs(snapshots[idx].totalCny - snapshot.totalCny) < 0.005) {
            return data;
        }
        snapshots[idx] = snapshot;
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
            availableCash: h.availableCash ?? null,
            note: h.note,
            updatedAt: h.updatedAt,
        } as AssetHolding;
    });
    return {
        holdings,
        fxRates: (obj.fxRates as AssetData["fxRates"]) ?? {},
        snapshots: Array.isArray(obj.snapshots)
            ? (obj.snapshots as AssetData["snapshots"])
            : [],
        updatedAt: new Date().toISOString(),
    };
};
