import type { AssetHolding } from "@/ledger/type";

/**
 * 资产价格自动刷新：按持仓代码从公开行情接口批量更新 price/priceAsOf。
 * - 场外基金：天天基金 fundmobapi（确认净值 NAV + 净值日期 PDATE，CORS 开放）
 * - A 股/场内 ETF、美股：新浪行情 script 接口（hq.sinajs.cn，script 标签绕 CORS）
 * - 加密货币：CoinGecko 公开接口（CORS 开放）
 * 现金/银行卡/期货权益/无数量的手动类不刷新，保留手动值。
 */

export type PriceQuote = { price: number; asOf: string };

const CRYPTO_IDS: Record<string, string> = {
    BTC: "bitcoin",
    ETH: "ethereum",
    USDT: "tether",
    USDC: "usd-coin",
    SOL: "solana",
    DOGE: "dogecoin",
    XRP: "ripple",
    ADA: "cardano",
    BNB: "binancecoin",
    LTC: "litecoin",
};

type Target =
    | { kind: "fund"; code: string }
    | { kind: "sina"; symbol: string; market: "cn" | "us" | "hk" }
    | { kind: "crypto"; id: string }
    | null;

/** 判断持仓能否自动定价；不能的返回 null（手动类） */
export const priceTarget = (h: AssetHolding): Target => {
    const code = (h.code ?? "").trim().toUpperCase();
    if (!code || h.quantity == null) return null;
    if (CRYPTO_IDS[code]) return { kind: "crypto", id: CRYPTO_IDS[code] };
    if (h.kind === "fund" && /^\d{6}$/.test(code)) {
        return { kind: "fund", code };
    }
    if ((h.kind === "etf" || h.kind === "stock") && /^\d{6}$/.test(code)) {
        const prefix = /^[569]/.test(code)
            ? "sh"
            : /^[48]/.test(code)
              ? "bj"
              : "sz";
        return { kind: "sina", symbol: `${prefix}${code}`, market: "cn" };
    }
    if (
        (h.kind === "stock" || h.kind === "etf") &&
        /^[A-Z]{1,6}$/.test(code) &&
        (h.currency || "USD").toUpperCase() === "USD"
    ) {
        return {
            kind: "sina",
            symbol: `gb_${code.toLowerCase()}`,
            market: "us",
        };
    }
    if (
        (h.kind === "stock" || h.kind === "etf") &&
        /^\d{5}$/.test(code) &&
        (h.currency || "").toUpperCase() === "HKD"
    ) {
        return { kind: "sina", symbol: `hk${code}`, market: "hk" };
    }
    return null;
};

/** 场外基金确认净值；货币基金的 NAV 是万份收益而非单位净值，跳过返回 null */
const fetchFundNav = async (
    codes: string[],
): Promise<Map<string, PriceQuote | null>> => {
    const out = new Map<string, PriceQuote | null>();
    const url =
        "https://fundmobapi.eastmoney.com/FundMNewApi/FundMNFInfo" +
        `?pageIndex=1&pageSize=${Math.max(codes.length, 1)}&appType=ttjj&product=EFund&plat=Android&deviceid=cent&Version=1&Fcodes=${codes.join(",")}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`基金净值接口 ${res.status}`);
    const json = (await res.json()) as {
        Datas?: {
            FCODE: string;
            NAV: string;
            PDATE: string;
            NAVCHGRT: string;
            SHORTNAME: string;
        }[];
    };
    for (const d of json.Datas ?? []) {
        const nav = Number(d.NAV);
        const isMoneyFund =
            d.NAVCHGRT === "--" || (d.SHORTNAME ?? "").includes("货币");
        out.set(
            d.FCODE,
            !isMoneyFund && nav > 0 && d.PDATE
                ? { price: nav, asOf: d.PDATE }
                : null,
        );
    }
    return out;
};

/** 新浪行情：script 标签加载，读 hq_str_* 全局变量 */
const fetchSina = (symbols: string[]): Promise<Map<string, string[]>> =>
    new Promise((resolve, reject) => {
        const script = document.createElement("script");
        const timer = setTimeout(() => {
            cleanup();
            reject(new Error("行情接口超时"));
        }, 12000);
        const cleanup = () => {
            clearTimeout(timer);
            script.remove();
        };
        script.src = `https://hq.sinajs.cn/list=${symbols.join(",")}`;
        script.charset = "gbk";
        script.onload = () => {
            const out = new Map<string, string[]>();
            const globals = window as unknown as Record<string, unknown>;
            for (const s of symbols) {
                const raw = globals[`hq_str_${s}`];
                if (typeof raw === "string" && raw) {
                    out.set(s, raw.split(","));
                }
            }
            cleanup();
            resolve(out);
        };
        script.onerror = () => {
            cleanup();
            reject(new Error("行情接口加载失败"));
        };
        document.head.appendChild(script);
    });

const parseSina = (
    fields: string[],
    market: "cn" | "us" | "hk",
): PriceQuote | null => {
    if (market === "cn") {
        // 名称,今开,昨收,现价,...,日期,时间
        const price = Number(fields[3]);
        const asOf = fields[30];
        return price > 0 && asOf ? { price, asOf } : null;
    }
    if (market === "us") {
        // 名称,现价,涨跌幅,时间(北京时间),...
        const price = Number(fields[1]);
        const asOf = (fields[3] ?? "").slice(0, 10);
        return price > 0 && asOf ? { price, asOf } : null;
    }
    // 港股：英文名,中文名,今开,昨收,最高,最低,现价,...,日期
    const price = Number(fields[6]);
    const asOf = (fields[17] ?? "").replaceAll("/", "-");
    return price > 0 && asOf ? { price, asOf } : null;
};

/** 加密货币现价（按持仓币种取 usd/cny 报价，其余币种用 usd 近似需汇率折算，故只支持 USD/USDT/CNY） */
const fetchCrypto = async (
    ids: string[],
): Promise<Map<string, { usd?: number; cny?: number }>> => {
    const url =
        "https://api.coingecko.com/api/v3/simple/price" +
        `?ids=${ids.join(",")}&vs_currencies=usd,cny`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`加密货币接口 ${res.status}`);
    return new Map(
        Object.entries(
            (await res.json()) as Record<
                string,
                { usd?: number; cny?: number }
            >,
        ),
    );
};

export type PriceRefreshResult = {
    holdings: AssetHolding[];
    updated: string[];
    failed: string[];
    skipped: number;
};

/**
 * 批量刷新持仓价格。成功的更新 price/priceAsOf 并清除 manualValue
 * （使市值按 quantity×price 计算）；失败保留旧价格；手动类跳过。
 */
export const refreshHoldingPrices = async (
    holdings: AssetHolding[],
    today: string,
): Promise<PriceRefreshResult> => {
    const targets = holdings.map((h) => ({ h, target: priceTarget(h) }));
    const fundCodes = targets
        .filter((t) => t.target?.kind === "fund")
        .map((t) => (t.target as { code: string }).code);
    const sinaSymbols = targets
        .filter((t) => t.target?.kind === "sina")
        .map((t) => (t.target as { symbol: string }).symbol);
    const cryptoIds = targets
        .filter((t) => t.target?.kind === "crypto")
        .map((t) => (t.target as { id: string }).id);

    const [fundNav, sina, crypto] = await Promise.all([
        fundCodes.length
            ? fetchFundNav([...new Set(fundCodes)]).catch(
                  () => new Map<string, PriceQuote | null>(),
              )
            : Promise.resolve(new Map<string, PriceQuote | null>()),
        sinaSymbols.length
            ? fetchSina([...new Set(sinaSymbols)]).catch(
                  () => new Map<string, string[]>(),
              )
            : Promise.resolve(new Map<string, string[]>()),
        cryptoIds.length
            ? fetchCrypto([...new Set(cryptoIds)]).catch(
                  () => new Map<string, { usd?: number; cny?: number }>(),
              )
            : Promise.resolve(
                  new Map<string, { usd?: number; cny?: number }>(),
              ),
    ]);

    const updated: string[] = [];
    const failed: string[] = [];
    let skipped = 0;
    const next = targets.map(({ h, target }) => {
        if (!target) {
            skipped += 1;
            return h;
        }
        let quote: PriceQuote | null = null;
        if (target.kind === "fund") {
            quote = fundNav.get(target.code) ?? null;
        } else if (target.kind === "sina") {
            const fields = sina.get(target.symbol);
            quote = fields ? parseSina(fields, target.market) : null;
        } else {
            const prices = crypto.get(target.id);
            const cur = (h.currency || "USD").toUpperCase();
            const price = cur === "CNY" ? prices?.cny : prices?.usd;
            quote = price && price > 0 ? { price, asOf: today } : null;
        }
        if (!quote) {
            failed.push(h.name);
            return h;
        }
        updated.push(h.name);
        return {
            ...h,
            price: quote.price,
            priceAsOf: quote.asOf,
            manualValue: null,
            updatedAt: new Date().toISOString(),
        };
    });
    return { holdings: next, updated, failed, skipped };
};
