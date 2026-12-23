import type { AssetData, AssetHolding, Bill } from "@/ledger/type";

/** 待整理标签：快速记录时可不选分类，先打此标签，整理后去掉 */
export const PENDING_TAG_ID = "pending-organize";
export const PENDING_TAG_NAME = "待整理";

export const isPendingBill = (bill: Pick<Bill, "tagIds">) =>
    Boolean(bill.tagIds?.includes(PENDING_TAG_ID));

export const ASSET_SOURCES: { key: string; name: string; sub: string }[] = [
    { key: "yunshanfu", name: "云闪付", sub: "银行卡余额" },
    { key: "zhangle", name: "涨乐财富通", sub: "股票 · 场内ETF · 现金" },
    { key: "hongyuan", name: "宏源期货", sub: "只计账户权益" },
    { key: "funde", name: "基金E账户", sub: "场外公募基金" },
    { key: "ibkr", name: "IBKR", sub: "海外持仓 · 现金" },
    { key: "ctrader", name: "cTrader实盘", sub: "美元 · 新加坡元净值" },
    { key: "ocbc", name: "OCBC", sub: "新加坡元账户" },
    { key: "okx", name: "欧易", sub: "USDT" },
    { key: "wise", name: "Wise", sub: "多币种余额" },
];

export const sourceName = (key: string) =>
    ASSET_SOURCES.find((s) => s.key === key)?.name ?? key;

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
    const bySource = ASSET_SOURCES.map((s) => ({
        source: s.key,
        cny: sourceMap.get(s.key) ?? 0,
    })).concat(
        Array.from(sourceMap.entries())
            .filter(([k]) => !ASSET_SOURCES.some((s) => s.key === k))
            .map(([source, cny]) => ({ source, cny })),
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
            source: String(h.source),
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
