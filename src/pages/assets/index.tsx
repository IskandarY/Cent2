import {
    ChevronRight,
    Download,
    Eye,
    EyeOff,
    Plus,
    Trash2,
    Upload,
    X,
} from "lucide-react";
import {
    useCallback,
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
} from "react";
import { createPortal } from "react-dom";
import { useShallow } from "zustand/shallow";
import { fetchCurrency } from "@/api/currency";
import {
    currencyColor,
    currencyName,
    fmtMoney,
    holdingValueNative,
    isPendingBill,
    KIND_LABELS,
    PENDING_TAG_ID,
    parseAssetImport,
    resolveSourceKey,
    sortSourceKeys,
    sourceColor,
    sourceName,
    sourceSub,
    summarizeAssets,
    todayStr,
    withTodaySnapshot,
} from "@/asset-board";
import { refreshHoldingPrices } from "@/asset-board/price-refresh";
import { amountToNumber } from "@/ledger/bill";
import type { AssetData, AssetHolding } from "@/ledger/type";
import { useCurrencyStore } from "@/store/currency";
import { useLedgerStore } from "@/store/ledger";
import { cn } from "@/utils";
import "./assets.css";

const FIAT_SUGGEST = [
    "USD",
    "SGD",
    "GBP",
    "HKD",
    "EUR",
    "JPY",
    "AUD",
    "CAD",
    "CHF",
    "NZD",
    "THB",
    "KRW",
    "MYR",
    "IDR",
    "PHP",
    "INR",
];
/** 币种输入建议；也可自由输入任意币种代码 */
const CURRENCY_SUGGEST = [
    "CNY",
    "USD",
    "HKD",
    "EUR",
    "JPY",
    "GBP",
    "SGD",
    "AUD",
    "CAD",
    "CHF",
    "NZD",
    "THB",
    "KRW",
    "TWD",
    "USDT",
    "BTC",
    "ETH",
];

const HIDE_AMOUNTS_KEY = "cent-assets-hide-amounts";

type Draft = Partial<AssetHolding> & { name: string; source: string };

const emptyDraft = (source = ""): Draft => ({
    name: "",
    source,
    kind: "cash",
    currency: "CNY",
    counted: true,
});

export default function AssetsPage() {
    const meta = useLedgerStore(useShallow((state) => state.infos?.meta));
    const bills = useLedgerStore((state) => state.bills);
    const data: AssetData = meta?.assets ?? { holdings: [] };
    const summary = useMemo(() => summarizeAssets(data), [data]);
    const pending = useMemo(() => bills.filter(isPendingBill), [bills]);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [importText, setImportText] = useState("");
    const [showImport, setShowImport] = useState(false);
    const [message, setMessage] = useState("");
    const [fxRefreshing, setFxRefreshing] = useState(false);
    const [fxMessage, setFxMessage] = useState("");
    const [priceRefreshing, setPriceRefreshing] = useState(false);
    const [priceMessage, setPriceMessage] = useState("");
    const [hideAmounts, setHideAmounts] = useState(
        () => localStorage.getItem(HIDE_AMOUNTS_KEY) === "1",
    );
    const [snapshotRange, setSnapshotRange] = useState<30 | 90 | 0>(90);
    const [snapshotMode, setSnapshotMode] = useState<"total" | "source">(
        "total",
    );
    const fileRef = useRef<HTMLInputElement>(null);
    const sourceListId = useId();
    const currencyListId = useId();
    const snapshotGuard = useRef("");

    const saveData = useCallback(async (next: AssetData) => {
        await useLedgerStore.getState().updateGlobalMeta((prev) => ({
            ...prev,
            assets: { ...next, updatedAt: new Date().toISOString() },
        }));
    }, []);

    // 打开资产页时记录当日快照（同日同额不重复写）
    useEffect(() => {
        useLedgerStore.getState().refreshBillList();
    }, []);
    useEffect(() => {
        if (!data.holdings?.length) return;
        const next = withTodaySnapshot(data);
        const key = `${todayStr()}-${summary.totalCny.toFixed(2)}`;
        if (next !== data && snapshotGuard.current !== key) {
            snapshotGuard.current = key;
            saveData(next);
        }
    }, [data, summary.totalCny, saveData]);

    const saveHolding = async () => {
        if (!draft?.name.trim() || !draft.source.trim()) return;
        const holding: AssetHolding = {
            id: draft.id ?? `h-${Date.now()}`,
            source: resolveSourceKey(draft.source),
            kind: draft.kind ?? "cash",
            code: draft.code || undefined,
            name: draft.name.trim(),
            quantity: draft.quantity ?? null,
            costPrice: draft.costPrice ?? null,
            manualValue: draft.manualValue ?? null,
            price: draft.price ?? null,
            priceAsOf: draft.priceAsOf || undefined,
            currency: (draft.currency || "CNY").toUpperCase(),
            channel: draft.channel || undefined,
            market: draft.market || undefined,
            counted: draft.counted !== false,
            availableCash: draft.availableCash ?? null,
            note: draft.note || undefined,
            updatedAt: new Date().toISOString(),
        };
        const holdings = draft.id
            ? data.holdings.map((h) => (h.id === draft.id ? holding : h))
            : [...data.holdings, holding];
        await saveData(withTodaySnapshot({ ...data, holdings }));
        setDraft(null);
        setMessage("持仓已保存，随账本同步");
    };

    const deleteHolding = async (id: string) => {
        await saveData(
            withTodaySnapshot({
                ...data,
                holdings: data.holdings.filter((h) => h.id !== id),
            }),
        );
    };

    const doImport = async (text: string) => {
        try {
            const imported = parseAssetImport(JSON.parse(text));
            const merged: AssetData = {
                holdings: imported.holdings,
                fxRates: {
                    ...(data.fxRates ?? {}),
                    ...(imported.fxRates ?? {}),
                },
                snapshots: imported.snapshots?.length
                    ? imported.snapshots
                    : (data.snapshots ?? []),
            };
            await saveData(withTodaySnapshot(merged));
            setShowImport(false);
            setImportText("");
            setMessage(
                `已导入 ${imported.holdings.length} 条持仓（替换现有持仓），随账本同步`,
            );
        } catch (e) {
            setMessage(`导入失败：${(e as Error).message}`);
        }
    };

    const doExport = () => {
        const blob = new Blob([JSON.stringify(data, null, 2)], {
            type: "application/json",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `assets-${todayStr()}.json`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const setFx = async (currency: string, rate: number) => {
        if (!(rate > 0)) return;
        await saveData(
            withTodaySnapshot({
                ...data,
                fxRates: {
                    ...(data.fxRates ?? {}),
                    [currency]: { rateToCny: rate, asOf: todayStr() },
                },
            }),
        );
    };

    const suggestFx = (currency: string) => {
        if (!FIAT_SUGGEST.includes(currency)) return;
        const { predict } = useCurrencyStore
            .getState()
            .convert(1, currency, "CNY");
        if (predict > 0 && predict !== 1) setFx(currency, predict);
    };

    /**
     * 刷新汇率：复用设置页同一数据源（kurrency 汇率表），
     * 把持仓实际涉及的外币写入资产 fxRates；数据源不支持的币种
     * （USDT/BTC 等）保留手动值并提示，失败不覆盖旧汇率。
     */
    const refreshFx = async () => {
        const targets = summary.byCurrency
            .map((c) => c.currency)
            .filter((c) => c !== "CNY");
        if (!targets.length || fxRefreshing) return;
        setFxRefreshing(true);
        setFxMessage("");
        try {
            // rates[X] 表示 1 CNY = rates[X] 单位 X，折人民币取倒数
            const rates = await fetchCurrency("CNY");
            // 同步刷新设置页的汇率缓存，保持两处一致（失败不影响资产）
            useCurrencyStore
                .getState()
                .refresh()
                .catch(() => {});
            const nextFx = { ...(data.fxRates ?? {}) };
            const updated: string[] = [];
            const missing: string[] = [];
            for (const cur of targets) {
                const r = rates[cur];
                if (r && r > 0) {
                    nextFx[cur] = {
                        rateToCny: Number((1 / r).toPrecision(6)),
                        asOf: todayStr(),
                    };
                    updated.push(cur);
                } else {
                    missing.push(cur);
                }
            }
            if (updated.length) {
                await saveData(withTodaySnapshot({ ...data, fxRates: nextFx }));
            }
            setFxMessage(
                [
                    updated.length
                        ? `已刷新 ${updated.join("、")} 汇率`
                        : "没有可刷新的币种",
                    missing.length
                        ? `${missing.join("、")} 数据源不支持，保留手动汇率`
                        : "",
                ]
                    .filter(Boolean)
                    .join("；"),
            );
        } catch (e) {
            setFxMessage(`汇率刷新失败：${(e as Error).message}，旧汇率保留`);
        } finally {
            setFxRefreshing(false);
        }
    };

    /**
     * 刷新净值：基金确认净值、场内 ETF/A 股、美股、加密货币按代码自动更新；
     * 现金/银行卡/期货权益等手动类跳过，失败保留旧价格。
     */
    const refreshPrices = async () => {
        if (priceRefreshing || !data.holdings.length) return;
        setPriceRefreshing(true);
        setPriceMessage("");
        try {
            const result = await refreshHoldingPrices(
                data.holdings,
                todayStr(),
            );
            if (result.updated.length) {
                await saveData(
                    withTodaySnapshot({ ...data, holdings: result.holdings }),
                );
            }
            setPriceMessage(
                [
                    result.updated.length
                        ? `已更新 ${result.updated.length} 条净值/价格`
                        : "没有可自动更新的持仓",
                    result.failed.length
                        ? `失败 ${result.failed.length} 条（${result.failed.join("、")}），保留旧价格`
                        : "",
                    result.skipped
                        ? `跳过 ${result.skipped} 条手动类（现金/银行卡/账户净值等）`
                        : "",
                ]
                    .filter(Boolean)
                    .join("；"),
            );
        } catch (e) {
            setPriceMessage(
                `净值刷新失败：${(e as Error).message}，旧价格保留`,
            );
        } finally {
            setPriceRefreshing(false);
        }
    };

    const organizeBill = async (billId: string) => {
        const bill = bills.find((b) => b.id === billId);
        if (!bill) return;
        const {
            id: _id,
            creatorId: _c,
            ...rest
        } = bill as typeof bill & {
            creatorId?: string | number;
        };
        await useLedgerStore.getState().updateBill(billId, {
            ...rest,
            tagIds: (bill.tagIds ?? []).filter((t) => t !== PENDING_TAG_ID),
        });
    };

    const snapshots = data.snapshots ?? [];
    const maxSnap = Math.max(...snapshots.map((s) => s.totalCny), 1);
    const minSnap = Math.min(...snapshots.map((s) => s.totalCny), maxSnap);
    // 汇率区只显示实际持仓涉及的外币
    const fxCurrencies = summary.byCurrency
        .map((c) => c.currency)
        .filter((c) => c !== "CNY");

    const sortedSnapshots = [...snapshots].sort((a, b) =>
        a.date.localeCompare(b.date),
    );
    const previousSnapshot =
        [...sortedSnapshots].reverse().find((s) => s.date < todayStr()) ??
        (sortedSnapshots.length > 1
            ? sortedSnapshots[sortedSnapshots.length - 2]
            : undefined);
    const snapshotChange = previousSnapshot
        ? summary.totalCny - previousSnapshot.totalCny
        : null;
    const snapshotChangePct =
        previousSnapshot && previousSnapshot.totalCny !== 0
            ? ((snapshotChange ?? 0) / previousSnapshot.totalCny) * 100
            : null;
    const visibleSnapshots =
        snapshotRange === 0
            ? sortedSnapshots
            : sortedSnapshots.slice(-snapshotRange);
    const valuationDates = [
        data.updatedAt?.slice(0, 10),
        ...data.holdings.map((h) => h.priceAsOf),
        ...Object.values(data.fxRates ?? {}).map((r) => r.asOf),
    ].filter(Boolean) as string[];
    const valuationAsOf = valuationDates.sort().at(-1);
    // 来源只来自实际持仓：有持仓才有卡片，无预置空卡
    const sourceGroups = sortSourceKeys(data.holdings.map((h) => h.source)).map(
        (key) => ({
            key,
            name: sourceName(key),
            sub:
                sourceSub(key) ??
                `${data.holdings.filter((h) => h.source === key).length} 条持仓`,
        }),
    );
    const existingSourceNames = sourceGroups.map((s) => s.name);
    const money = (value: number, digits = 2) =>
        hideAmounts ? "••••••" : fmtMoney(value, digits);
    const signedMoney = (value: number) =>
        hideAmounts
            ? "••••••"
            : `${value > 0 ? "+" : value < 0 ? "−" : ""}¥${fmtMoney(Math.abs(value))}`;

    const numField = (
        label: string,
        value: number | null | undefined,
        onChange: (v: number | null) => void,
    ) => (
        <label className="flex flex-col gap-1 text-xs opacity-80">
            {label}
            <input
                type="number"
                inputMode="decimal"
                className="asset-board-input rounded-lg px-2.5 py-2 text-sm"
                value={value ?? ""}
                onChange={(e) =>
                    onChange(
                        e.target.value === "" ? null : Number(e.target.value),
                    )
                }
            />
        </label>
    );

    return (
        <div className="asset-board-page w-full h-full overflow-y-auto page-show">
            <div className="max-w-[680px] mx-auto px-4 pt-5 pb-32 flex flex-col gap-3.5">
                {/* 总资产 Hero：账本式排版，不做卡片 */}
                <header className="px-1 pt-1 pb-1">
                    <div className="flex items-center justify-between gap-3">
                        <div className="text-[13px] asset-board-muted">
                            总资产
                            <span className="mx-1.5 asset-board-faint">·</span>
                            人民币
                            <span className="mx-1.5 asset-board-faint">·</span>
                            {todayStr()} 快照
                        </div>
                        <button
                            type="button"
                            aria-label={hideAmounts ? "显示金额" : "隐藏金额"}
                            className="asset-board-chip h-8 w-8 shrink-0 rounded-full grid place-items-center cursor-pointer"
                            onClick={() => {
                                const next = !hideAmounts;
                                setHideAmounts(next);
                                localStorage.setItem(
                                    HIDE_AMOUNTS_KEY,
                                    next ? "1" : "0",
                                );
                            }}
                        >
                            {hideAmounts ? (
                                <EyeOff size={16} />
                            ) : (
                                <Eye size={16} />
                            )}
                        </button>
                    </div>

                    <div className="asset-board-num asset-board-ink mt-1 text-[42px] leading-[1.08] font-semibold whitespace-nowrap overflow-hidden text-ellipsis">
                        <span className="text-[25px] align-[3px] mr-1">¥</span>
                        {money(summary.totalCny)}
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px]">
                        {snapshotChange !== null && previousSnapshot ? (
                            <>
                                <span className="asset-board-muted">
                                    较 {previousSnapshot.date.slice(5)} 快照
                                </span>
                                <span
                                    className={cn(
                                        "asset-board-num font-medium",
                                        snapshotChange > 0 && "asset-board-up",
                                        snapshotChange < 0 &&
                                            "asset-board-down",
                                    )}
                                >
                                    {signedMoney(snapshotChange)}
                                    {snapshotChangePct !== null &&
                                        ` (${snapshotChangePct > 0 ? "+" : ""}${snapshotChangePct.toFixed(2)}%)`}
                                </span>
                            </>
                        ) : (
                            <span className="asset-board-muted">
                                已记录第一天快照，明天开始显示变化
                            </span>
                        )}
                    </div>

                    <div className="mt-1.5 text-xs asset-board-faint">
                        {valuationAsOf
                            ? `估值与汇率更新至 ${valuationAsOf}`
                            : "估值与汇率尚未更新"}
                        <span className="mx-1.5">·</span>
                        {summary.reconciled
                            ? "币种、来源与总资产勾稽一致"
                            : "勾稽不一致，请检查持仓与汇率"}
                        {summary.missingFx.length > 0 &&
                            ` · 缺汇率：${summary.missingFx.join("、")}`}
                    </div>
                </header>

                {message && (
                    <div className="asset-board-card px-3.5 py-2.5 text-[13px]">
                        {message}
                    </div>
                )}

                {/* 待整理 */}
                {pending.length > 0 && (
                    <section className="asset-board-card p-4">
                        <div className="flex items-baseline justify-between">
                            <h2 className="asset-board-serif asset-board-ink text-[17px] font-semibold">
                                待整理
                            </h2>
                            <span className="text-xs asset-board-muted">
                                {pending.length} 笔未计入收支统计
                            </span>
                        </div>
                        <div className="mt-1 divide-y asset-board-line">
                            {pending.map((b) => (
                                <div
                                    key={b.id}
                                    className="py-2.5 flex items-center gap-2.5 text-sm"
                                >
                                    <span
                                        className={cn(
                                            "asset-board-num w-[82px] shrink-0 font-medium",
                                            b.type === "income"
                                                ? "asset-board-down"
                                                : "asset-board-up",
                                        )}
                                    >
                                        {b.type === "income" ? "+" : "−"}
                                        {money(amountToNumber(b.amount))}
                                    </span>
                                    <span className="flex-1 min-w-0 truncate">
                                        {b.comment || "（无备注）"}
                                    </span>
                                    <button
                                        type="button"
                                        className="asset-board-chip shrink-0 rounded-full px-2.5 py-1 text-xs cursor-pointer"
                                        onClick={() => organizeBill(b.id)}
                                    >
                                        整理完成
                                    </button>
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                {/* 按币种 */}
                <section className="asset-board-card p-4">
                    <div className="flex items-baseline justify-between gap-3">
                        <h2 className="asset-board-serif asset-board-ink text-[17px] font-semibold">
                            按币种
                        </h2>
                        <span className="text-xs asset-board-faint">
                            原币余额 · 折人民币
                        </span>
                    </div>

                    {summary.byCurrency.length > 0 ? (
                        <>
                            <div className="mt-3.5 flex h-2.5 overflow-hidden rounded-full asset-board-soft">
                                {summary.byCurrency.map((c) => (
                                    <div
                                        key={c.currency}
                                        title={`${c.currency} ${summary.totalCny > 0 ? ((c.cny / summary.totalCny) * 100).toFixed(1) : 0}%`}
                                        style={{
                                            width: `${summary.totalCny > 0 ? Math.max(0, (c.cny / summary.totalCny) * 100) : 0}%`,
                                            background: currencyColor(
                                                c.currency,
                                            ),
                                        }}
                                    />
                                ))}
                            </div>
                            <div className="mt-2 divide-y asset-board-line">
                                {summary.byCurrency.map((c) => {
                                    const pct =
                                        summary.totalCny > 0
                                            ? (c.cny / summary.totalCny) * 100
                                            : 0;
                                    return (
                                        <div
                                            key={c.currency}
                                            className="py-2.5 flex items-center gap-2.5"
                                        >
                                            <span
                                                className="h-2.5 w-2.5 shrink-0 rounded-full"
                                                style={{
                                                    background: currencyColor(
                                                        c.currency,
                                                    ),
                                                }}
                                            />
                                            <div className="w-[104px] shrink-0 min-w-0">
                                                <div className="text-sm font-medium truncate">
                                                    {currencyName(c.currency)}
                                                    <span className="ml-1 text-[11px] asset-board-faint">
                                                        {c.currency}
                                                    </span>
                                                </div>
                                                <div className="text-[11px] asset-board-faint">
                                                    占 {pct.toFixed(1)}%
                                                    {c.currency !== "CNY" &&
                                                        !c.fxMissing &&
                                                        ` · 汇率 ${c.rateToCny}`}
                                                </div>
                                            </div>
                                            <div className="flex-1 min-w-0 text-right">
                                                <div className="asset-board-num text-sm font-medium whitespace-nowrap">
                                                    {c.currency}{" "}
                                                    {money(c.native)}
                                                </div>
                                                <div
                                                    className={cn(
                                                        "asset-board-num text-[11px] whitespace-nowrap",
                                                        c.fxMissing
                                                            ? "asset-board-up"
                                                            : "asset-board-faint",
                                                    )}
                                                >
                                                    {c.currency === "CNY"
                                                        ? "本位币"
                                                        : c.fxMissing
                                                          ? "缺汇率，未折算"
                                                          : `≈ ¥${money(c.cny)}`}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    ) : (
                        <p className="py-5 text-center text-sm asset-board-muted">
                            还没有持仓，导入资产 JSON 或手动添加
                        </p>
                    )}
                </section>

                {/* 每日快照 / 资产变化：保留快照区 */}
                <section className="asset-board-card p-4">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <h2 className="asset-board-serif asset-board-ink text-[17px] font-semibold">
                                每日快照
                            </h2>
                            <p className="mt-0.5 text-xs asset-board-faint">
                                资产变化 · 共 {sortedSnapshots.length} 天
                            </p>
                        </div>
                        <div className="flex shrink-0 gap-1">
                            {(
                                [
                                    [30, "30天"],
                                    [90, "90天"],
                                    [0, "全部"],
                                ] as const
                            ).map(([value, label]) => (
                                <button
                                    key={label}
                                    type="button"
                                    data-active={snapshotRange === value}
                                    className="asset-board-chip rounded-full px-2.5 py-1 text-[11px] cursor-pointer"
                                    onClick={() => setSnapshotRange(value)}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="mt-3 flex gap-1">
                        {(
                            [
                                ["total", "总资产"],
                                ["source", "分来源"],
                            ] as const
                        ).map(([value, label]) => (
                            <button
                                key={value}
                                type="button"
                                data-active={snapshotMode === value}
                                className="asset-board-chip rounded-full px-3 py-1 text-xs cursor-pointer"
                                onClick={() => setSnapshotMode(value)}
                            >
                                {label}
                            </button>
                        ))}
                    </div>

                    <SnapshotChart
                        snapshots={visibleSnapshots}
                        mode={snapshotMode}
                        hideAmounts={hideAmounts}
                    />

                    {sortedSnapshots.length > 0 && (
                        <div className="mt-1 grid grid-cols-3 gap-2 border-t asset-board-line pt-3 text-center">
                            <div>
                                <div className="text-[11px] asset-board-faint">
                                    最新
                                </div>
                                <div className="asset-board-num mt-0.5 text-[13px] font-medium whitespace-nowrap">
                                    ¥
                                    {money(
                                        sortedSnapshots.at(-1)?.totalCny ?? 0,
                                        0,
                                    )}
                                </div>
                            </div>
                            <div>
                                <div className="text-[11px] asset-board-faint">
                                    区间最高
                                </div>
                                <div className="asset-board-num mt-0.5 text-[13px] font-medium whitespace-nowrap">
                                    ¥{money(maxSnap, 0)}
                                </div>
                            </div>
                            <div>
                                <div className="text-[11px] asset-board-faint">
                                    区间最低
                                </div>
                                <div className="asset-board-num mt-0.5 text-[13px] font-medium whitespace-nowrap">
                                    ¥{money(minSnap, 0)}
                                </div>
                            </div>
                        </div>
                    )}
                </section>

                {/* 资产来源：只显示有持仓的来源 */}
                <div className="px-1 pt-1 flex items-baseline justify-between">
                    <h2 className="asset-board-serif asset-board-ink text-[17px] font-semibold">
                        资产来源
                    </h2>
                    <span className="text-xs asset-board-faint">
                        点任意持仓可编辑
                    </span>
                </div>

                {sourceGroups.map((src) => {
                    const rows = data.holdings.filter(
                        (h) => h.source === src.key,
                    );
                    const sourceTotal =
                        summary.bySource.find((s) => s.source === src.key)
                            ?.cny ?? 0;
                    const pct =
                        summary.totalCny > 0
                            ? (sourceTotal / summary.totalCny) * 100
                            : 0;
                    const color = sourceColor(src.key);
                    const nativeByCurrency = new Map<string, number>();
                    for (const h of rows) {
                        if (h.counted === false) continue;
                        nativeByCurrency.set(
                            h.currency,
                            (nativeByCurrency.get(h.currency) ?? 0) +
                                holdingValueNative(h),
                        );
                    }
                    return (
                        <section
                            key={src.key}
                            className="asset-board-card overflow-hidden"
                        >
                            <div className="p-4 pb-3">
                                <div className="flex items-start gap-2.5">
                                    <span
                                        className="mt-[7px] h-2.5 w-2.5 shrink-0 rounded-full"
                                        style={{ background: color }}
                                    />
                                    <div className="flex-1 min-w-0">
                                        <h3 className="asset-board-serif asset-board-ink text-[16px] font-semibold leading-tight truncate">
                                            {src.name}
                                        </h3>
                                        <p className="mt-0.5 text-[11px] asset-board-faint truncate">
                                            {src.sub}
                                        </p>
                                    </div>
                                    <div className="shrink-0 text-right">
                                        <div className="asset-board-num text-[15px] font-semibold whitespace-nowrap">
                                            ¥{money(sourceTotal)}
                                        </div>
                                        <div className="text-[11px] asset-board-faint">
                                            占 {pct.toFixed(1)}%
                                        </div>
                                    </div>
                                </div>
                                <div className="mt-3 h-1.5 overflow-hidden rounded-full asset-board-soft">
                                    <div
                                        className="h-full rounded-full"
                                        style={{
                                            width: `${Math.min(100, Math.max(0, pct))}%`,
                                            background: color,
                                        }}
                                    />
                                </div>
                                {nativeByCurrency.size > 0 && (
                                    <div className="mt-2 text-[11px] asset-board-faint truncate">
                                        原币合计{" "}
                                        {Array.from(nativeByCurrency.entries())
                                            .map(
                                                ([currency, value]) =>
                                                    `${currency} ${money(value)}`,
                                            )
                                            .join(" · ")}
                                    </div>
                                )}
                            </div>

                            {rows.length > 0 ? (
                                <div className="border-t asset-board-line divide-y asset-board-line">
                                    {rows.map((h) => {
                                        const native = holdingValueNative(h);
                                        const rate =
                                            h.currency === "CNY"
                                                ? 1
                                                : (data.fxRates?.[h.currency]
                                                      ?.rateToCny ?? 0);
                                        const profitNative =
                                            h.quantity != null &&
                                            h.costPrice != null &&
                                            h.price != null
                                                ? (h.price - h.costPrice) *
                                                  h.quantity
                                                : null;
                                        const profitCny =
                                            profitNative !== null && rate
                                                ? profitNative * rate
                                                : null;
                                        const profitPct =
                                            h.costPrice && h.price != null
                                                ? ((h.price - h.costPrice) /
                                                      h.costPrice) *
                                                  100
                                                : null;
                                        const detail = [
                                            KIND_LABELS[h.kind],
                                            h.code,
                                            h.channel,
                                            h.quantity != null
                                                ? `${fmtMoney(h.quantity, h.quantity % 1 ? 4 : 0)} 份`
                                                : null,
                                            h.costPrice != null
                                                ? `成本 ${h.costPrice}`
                                                : null,
                                            h.price != null
                                                ? `最新 ${h.price}${h.priceAsOf ? ` · ${h.priceAsOf.slice(5)}` : ""}`
                                                : null,
                                            h.availableCash != null
                                                ? `可用 ${h.currency} ${fmtMoney(h.availableCash)}`
                                                : null,
                                            h.note,
                                        ]
                                            .filter(Boolean)
                                            .join(" · ");
                                        return (
                                            <button
                                                key={h.id}
                                                type="button"
                                                className="asset-board-row w-full px-4 py-3 flex items-center gap-3 text-left cursor-pointer"
                                                onClick={() =>
                                                    setDraft({ ...h })
                                                }
                                            >
                                                <div className="flex-1 min-w-0">
                                                    <div className="truncate text-sm font-medium">
                                                        {h.name}
                                                        {h.counted ===
                                                            false && (
                                                            <span className="ml-1 text-[11px] font-normal asset-board-faint">
                                                                备忘 · 不计入
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="mt-0.5 truncate text-[11px] asset-board-faint">
                                                        {detail}
                                                    </div>
                                                </div>
                                                <div className="shrink-0 text-right">
                                                    <div className="asset-board-num text-sm font-medium whitespace-nowrap">
                                                        {rate
                                                            ? `¥${money(native * rate)}`
                                                            : "缺汇率"}
                                                    </div>
                                                    <div className="asset-board-num text-[11px] asset-board-faint whitespace-nowrap">
                                                        {h.currency}{" "}
                                                        {money(native)}
                                                    </div>
                                                    {profitCny !== null &&
                                                        Math.abs(profitCny) >=
                                                            0.01 && (
                                                            <div
                                                                className={cn(
                                                                    "asset-board-num text-[11px] whitespace-nowrap",
                                                                    profitCny >
                                                                        0
                                                                        ? "asset-board-up"
                                                                        : "asset-board-down",
                                                                )}
                                                            >
                                                                浮盈{" "}
                                                                {signedMoney(
                                                                    profitCny,
                                                                )}
                                                                {profitPct !==
                                                                    null &&
                                                                    ` ${profitPct > 0 ? "+" : ""}${profitPct.toFixed(1)}%`}
                                                            </div>
                                                        )}
                                                </div>
                                                <ChevronRight
                                                    size={15}
                                                    className="shrink-0 asset-board-faint"
                                                />
                                            </button>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="border-t asset-board-line px-4 py-3 text-[13px] asset-board-faint">
                                    尚未录入
                                </div>
                            )}
                        </section>
                    );
                })}

                {/* 汇率校准 */}
                <section className="asset-board-card p-4">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <h2 className="asset-board-serif asset-board-ink text-[17px] font-semibold">
                                汇率
                            </h2>
                            <p className="mt-0.5 text-xs asset-board-faint">
                                1 单位外币折合人民币，可刷新或手动校准
                            </p>
                        </div>
                        {fxCurrencies.length > 0 && (
                            <button
                                type="button"
                                disabled={fxRefreshing}
                                className="asset-board-chip shrink-0 rounded-full px-3 py-1.5 text-xs cursor-pointer disabled:opacity-50"
                                onClick={refreshFx}
                            >
                                {fxRefreshing ? "刷新中…" : "刷新汇率"}
                            </button>
                        )}
                    </div>
                    {fxMessage && (
                        <p className="mt-2 text-xs asset-board-muted">
                            {fxMessage}
                        </p>
                    )}
                    <div className="mt-3 flex flex-col gap-2.5">
                        {fxCurrencies.map((cur) => (
                            <FxRow
                                key={cur}
                                currency={cur}
                                rate={data.fxRates?.[cur]?.rateToCny}
                                asOf={data.fxRates?.[cur]?.asOf}
                                onSave={(r) => setFx(cur, r)}
                                onSuggest={
                                    FIAT_SUGGEST.includes(cur)
                                        ? () => suggestFx(cur)
                                        : undefined
                                }
                            />
                        ))}
                    </div>
                </section>

                {/* 底部管理 */}
                <section className="asset-board-card p-4">
                    <div className="flex items-baseline justify-between gap-3">
                        <h2 className="asset-board-serif asset-board-ink text-[17px] font-semibold">
                            持仓管理
                        </h2>
                        <div className="flex items-center gap-2">
                            <span className="text-xs asset-board-faint">
                                共 {data.holdings.length} 条
                            </span>
                            <button
                                type="button"
                                disabled={priceRefreshing}
                                className="asset-board-chip shrink-0 rounded-full px-3 py-1.5 text-xs cursor-pointer disabled:opacity-50"
                                onClick={refreshPrices}
                            >
                                {priceRefreshing ? "刷新中…" : "刷新净值"}
                            </button>
                        </div>
                    </div>
                    {priceMessage && (
                        <p className="mt-2 text-xs asset-board-muted">
                            {priceMessage}
                        </p>
                    )}
                    <div className="mt-3 grid grid-cols-3 gap-2">
                        <button
                            type="button"
                            className="asset-board-chip flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-[13px] cursor-pointer"
                            onClick={() => setShowImport((v) => !v)}
                        >
                            <Upload size={15} /> 导入
                        </button>
                        <button
                            type="button"
                            className="asset-board-chip flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-[13px] cursor-pointer"
                            onClick={doExport}
                        >
                            <Download size={15} /> 导出
                        </button>
                        <button
                            type="button"
                            className="flex items-center justify-center gap-1.5 rounded-xl bg-[#16283f] px-2 py-2.5 text-[13px] text-white cursor-pointer dark:bg-[#e8eef7] dark:text-[#16283f]"
                            onClick={() =>
                                setDraft(emptyDraft(sourceGroups[0]?.key ?? ""))
                            }
                        >
                            <Plus size={15} /> 添加
                        </button>
                    </div>

                    {showImport && (
                        <div className="mt-3 flex flex-col gap-2">
                            <p className="text-xs asset-board-muted">
                                导入会替换现有持仓，汇率合并保留。格式：
                                {"{ holdings: [...], fxRates: {...} }"}
                                ，每条持仓的 source
                                填平台名即可，如招商银行、支付宝。
                            </p>
                            <textarea
                                className="asset-board-input h-24 rounded-xl p-2.5 text-xs"
                                placeholder="粘贴资产 JSON"
                                value={importText}
                                onChange={(e) => setImportText(e.target.value)}
                            />
                            <div className="flex gap-2 text-[13px]">
                                <button
                                    type="button"
                                    className="rounded-xl bg-[#16283f] px-3.5 py-2 text-white cursor-pointer dark:bg-[#e8eef7] dark:text-[#16283f]"
                                    onClick={() => doImport(importText)}
                                >
                                    确认导入
                                </button>
                                <button
                                    type="button"
                                    className="asset-board-chip rounded-xl px-3.5 py-2 cursor-pointer"
                                    onClick={() => fileRef.current?.click()}
                                >
                                    选择文件
                                </button>
                                <input
                                    ref={fileRef}
                                    type="file"
                                    accept=".json,application/json"
                                    className="hidden"
                                    onChange={async (e) => {
                                        const f = e.target.files?.[0];
                                        if (f) doImport(await f.text());
                                    }}
                                />
                            </div>
                        </div>
                    )}
                </section>
            </div>

            {/* 添加 / 编辑持仓：底部抽屉。
                用 Portal 挂到 body：页面根节点的入场动画 scale 会让
                fixed 相对整页定位，滚到底部点添加时弹窗会跑到页面顶部 */}
            {draft &&
                createPortal(
                    <div className="asset-board-modal-backdrop fixed inset-0 z-50 flex items-end justify-center">
                        <div
                            className="asset-board-card max-h-[88dvh] w-full max-w-[680px] overflow-y-auto overscroll-contain rounded-b-none p-4"
                            style={{
                                paddingBottom:
                                    "calc(1.5rem + env(safe-area-inset-bottom))",
                            }}
                        >
                            <div className="mb-3 flex items-center justify-between">
                                <h2 className="asset-board-serif asset-board-ink text-[18px] font-semibold">
                                    {draft.id ? "编辑持仓" : "添加持仓"}
                                </h2>
                                <button
                                    type="button"
                                    aria-label="关闭"
                                    className="asset-board-chip grid h-8 w-8 place-items-center rounded-full cursor-pointer"
                                    onClick={() => setDraft(null)}
                                >
                                    <X size={16} />
                                </button>
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                                <label className="col-span-2 flex flex-col gap-1 text-xs asset-board-muted">
                                    名称
                                    <input
                                        className="asset-board-input rounded-lg px-2.5 py-2 text-sm"
                                        value={draft.name}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                name: e.target.value,
                                            })
                                        }
                                    />
                                </label>
                                <label className="flex flex-col gap-1 text-xs asset-board-muted">
                                    来源（平台名，可输入新的）
                                    <input
                                        className="asset-board-input rounded-lg px-2.5 py-2 text-sm"
                                        list={sourceListId}
                                        placeholder="如 招商银行 / 支付宝"
                                        value={sourceName(draft.source)}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                // 原样存草稿，保存时再归一存量 key
                                                source: e.target.value,
                                            })
                                        }
                                    />
                                    <datalist id={sourceListId}>
                                        {existingSourceNames.map((name) => (
                                            <option key={name} value={name} />
                                        ))}
                                    </datalist>
                                </label>
                                <label className="flex flex-col gap-1 text-xs asset-board-muted">
                                    类型
                                    <select
                                        className="asset-board-input rounded-lg px-2.5 py-2 text-sm"
                                        value={draft.kind}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                kind: e.target
                                                    .value as AssetHolding["kind"],
                                            })
                                        }
                                    >
                                        {Object.entries(KIND_LABELS).map(
                                            ([k, v]) => (
                                                <option key={k} value={k}>
                                                    {v}
                                                </option>
                                            ),
                                        )}
                                    </select>
                                </label>
                                <label className="flex flex-col gap-1 text-xs asset-board-muted">
                                    代码
                                    <input
                                        className="asset-board-input rounded-lg px-2.5 py-2 text-sm"
                                        value={draft.code ?? ""}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                code: e.target.value,
                                            })
                                        }
                                    />
                                </label>
                                <label className="flex flex-col gap-1 text-xs asset-board-muted">
                                    币种（可输入任意代码）
                                    <input
                                        className="asset-board-input rounded-lg px-2.5 py-2 text-sm uppercase"
                                        list={currencyListId}
                                        placeholder="如 CNY / USD / THB"
                                        value={draft.currency ?? "CNY"}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                currency:
                                                    e.target.value.toUpperCase(),
                                            })
                                        }
                                    />
                                    <datalist id={currencyListId}>
                                        {CURRENCY_SUGGEST.map((code) => (
                                            <option key={code} value={code}>
                                                {currencyName(code)}
                                            </option>
                                        ))}
                                    </datalist>
                                </label>
                                {numField(
                                    "手动市值/余额（原币，优先）",
                                    draft.manualValue,
                                    (v) =>
                                        setDraft({ ...draft, manualValue: v }),
                                )}
                                {numField("数量/份额", draft.quantity, (v) =>
                                    setDraft({ ...draft, quantity: v }),
                                )}
                                {numField(
                                    "价格/净值（原币）",
                                    draft.price,
                                    (v) => setDraft({ ...draft, price: v }),
                                )}
                                {numField("成本价", draft.costPrice, (v) =>
                                    setDraft({ ...draft, costPrice: v }),
                                )}
                                <label className="flex flex-col gap-1 text-xs asset-board-muted">
                                    价格日期
                                    <input
                                        type="date"
                                        className="asset-board-input rounded-lg px-2.5 py-2 text-sm"
                                        value={draft.priceAsOf ?? ""}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                priceAsOf: e.target.value,
                                            })
                                        }
                                    />
                                </label>
                                <label className="flex flex-col gap-1 text-xs asset-board-muted">
                                    渠道
                                    <input
                                        className="asset-board-input rounded-lg px-2.5 py-2 text-sm"
                                        value={draft.channel ?? ""}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                channel: e.target.value,
                                            })
                                        }
                                    />
                                </label>
                                <label className="col-span-2 flex flex-col gap-1 text-xs asset-board-muted">
                                    备注
                                    <input
                                        className="asset-board-input rounded-lg px-2.5 py-2 text-sm"
                                        value={draft.note ?? ""}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                note: e.target.value,
                                            })
                                        }
                                    />
                                </label>
                                <label className="col-span-2 flex items-center gap-2 text-[13px]">
                                    <input
                                        type="checkbox"
                                        checked={draft.counted !== false}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                counted: e.target.checked,
                                            })
                                        }
                                    />
                                    计入总资产（期货合约备忘等取消勾选）
                                </label>
                            </div>
                            <div className="mt-4 flex items-center gap-2">
                                <button
                                    type="button"
                                    className="rounded-xl bg-[#16283f] px-4 py-2.5 text-sm text-white cursor-pointer dark:bg-[#e8eef7] dark:text-[#16283f]"
                                    onClick={saveHolding}
                                >
                                    保存
                                </button>
                                <button
                                    type="button"
                                    className="asset-board-chip rounded-xl px-4 py-2.5 text-sm cursor-pointer"
                                    onClick={() => setDraft(null)}
                                >
                                    取消
                                </button>
                                {draft.id && (
                                    <button
                                        type="button"
                                        className="ml-auto flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm asset-board-up cursor-pointer"
                                        onClick={async () => {
                                            await deleteHolding(
                                                draft.id as string,
                                            );
                                            setDraft(null);
                                        }}
                                    >
                                        <Trash2 size={15} /> 删除持仓
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>,
                    document.body,
                )}
        </div>
    );
}

function SnapshotChart({
    snapshots,
    mode,
    hideAmounts,
}: {
    snapshots: NonNullable<AssetData["snapshots"]>;
    mode: "total" | "source";
    hideAmounts: boolean;
}) {
    if (snapshots.length === 0) {
        return (
            <div className="asset-board-soft mt-3 rounded-xl px-4 py-8 text-center">
                <div className="asset-board-serif asset-board-ink text-[15px] font-semibold">
                    还没有每日快照
                </div>
                <p className="mt-1 text-xs asset-board-muted">
                    {mode === "source"
                        ? "打开资产页会自动记录今天的分来源快照，积累两天后这里会形成分来源曲线"
                        : "打开资产页会自动记录今天，之后这里会形成资产变化曲线"}
                </p>
            </div>
        );
    }
    if (snapshots.length === 1) {
        const snap = snapshots[0];
        if (mode === "source") {
            const entries = Object.entries(snap.bySource ?? {})
                .filter(([, value]) => value > 0)
                .sort((a, b) => b[1] - a[1]);
            const sum = entries.reduce((acc, [, value]) => acc + value, 0);
            return (
                <div className="asset-board-soft mt-3 rounded-xl px-4 py-5">
                    <div className="flex items-baseline justify-between gap-3">
                        <span className="text-xs asset-board-muted">
                            {snap.date} · 分来源构成
                        </span>
                        <span className="asset-board-num asset-board-ink text-[15px] font-semibold">
                            ¥{hideAmounts ? "••••••" : fmtMoney(snap.totalCny)}
                        </span>
                    </div>
                    {entries.length > 0 && sum > 0 ? (
                        <>
                            <div className="mt-3 flex h-3 overflow-hidden rounded-full">
                                {entries.map(([key, value]) => (
                                    <div
                                        key={key}
                                        title={`${sourceName(key)} ${((value / sum) * 100).toFixed(1)}%`}
                                        style={{
                                            width: `${(value / sum) * 100}%`,
                                            background: sourceColor(key),
                                        }}
                                    />
                                ))}
                            </div>
                            <div className="mt-3 flex flex-col gap-y-1.5 text-xs asset-board-muted">
                                {entries.map(([key, value]) => (
                                    <span
                                        key={key}
                                        className="flex items-center gap-1.5 min-w-0"
                                    >
                                        <span
                                            className="h-2 w-2 shrink-0 rounded-full"
                                            style={{
                                                background: sourceColor(key),
                                            }}
                                        />
                                        <span className="truncate">
                                            {sourceName(key)}
                                        </span>
                                        <span className="asset-board-num ml-auto shrink-0">
                                            {hideAmounts
                                                ? "••••"
                                                : `¥${fmtMoney(value, 0)}`}
                                            {" · "}
                                            {((value / sum) * 100).toFixed(1)}%
                                        </span>
                                    </span>
                                ))}
                            </div>
                        </>
                    ) : (
                        <p className="mt-3 text-center text-xs asset-board-muted">
                            第一天快照还没有分来源明细
                        </p>
                    )}
                    <p className="mt-3 text-center text-xs asset-board-muted">
                        已记录第一天快照，明天开始形成分来源曲线
                    </p>
                </div>
            );
        }
        return (
            <div className="asset-board-soft mt-3 rounded-xl px-4 py-7 text-center">
                <div className="mx-auto h-2.5 w-2.5 rounded-full bg-[#16283f] dark:bg-[#e8eef7]" />
                <div className="asset-board-num asset-board-ink mt-3 text-xl font-semibold">
                    ¥{hideAmounts ? "••••••" : fmtMoney(snap.totalCny)}
                </div>
                <p className="mt-1 text-xs asset-board-muted">
                    {snap.date} 已记录第一天快照，明天开始形成曲线
                </p>
            </div>
        );
    }

    const width = 640;
    const height = 190;
    const padX = 8;
    const padTop = 14;
    const padBottom = 24;
    const totals = snapshots.map((s) => s.totalCny);
    const rawMin = Math.min(...totals);
    const rawMax = Math.max(...totals);
    const span = Math.max(rawMax - rawMin, rawMax * 0.01, 1);
    const min = mode === "source" ? 0 : rawMin - span * 0.18;
    const max = mode === "source" ? rawMax * 1.04 : rawMax + span * 0.18;
    const x = (i: number) =>
        padX + (i / Math.max(1, snapshots.length - 1)) * (width - padX * 2);
    const y = (value: number) =>
        padTop +
        (1 - (value - min) / Math.max(1, max - min)) *
            (height - padTop - padBottom);
    const line = totals
        .map((value, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(value)}`)
        .join(" ");
    const area = `${line} L${x(snapshots.length - 1)},${height - padBottom} L${x(0)},${height - padBottom} Z`;
    // 只画快照里实际出现且金额大于 0 的来源，历史零值不产生空图例
    const sourceKeys = sortSourceKeys(
        snapshots.flatMap((s) => Object.keys(s.bySource ?? {})),
    ).filter((key) => snapshots.some((s) => (s.bySource?.[key] ?? 0) > 0));

    if (mode === "source" && sourceKeys.length === 0) {
        return (
            <div className="asset-board-soft mt-3 rounded-xl px-4 py-8 text-center">
                <div className="asset-board-serif asset-board-ink text-[15px] font-semibold">
                    快照还没有分来源明细
                </div>
                <p className="mt-1 text-xs asset-board-muted">
                    之后每天记录的快照会带上分来源金额，积累后这里会形成分来源曲线
                </p>
            </div>
        );
    }

    return (
        <div className="mt-2">
            <svg
                viewBox={`0 0 ${width} ${height}`}
                className="h-[190px] w-full"
                role="img"
                aria-label="每日快照资产变化曲线"
                preserveAspectRatio="none"
            >
                {[0.25, 0.5, 0.75].map((ratio) => {
                    const gy = padTop + ratio * (height - padTop - padBottom);
                    return (
                        <line
                            key={ratio}
                            x1={padX}
                            x2={width - padX}
                            y1={gy}
                            y2={gy}
                            stroke="currentColor"
                            strokeOpacity="0.08"
                            strokeDasharray="4 5"
                        />
                    );
                })}
                {mode === "source" &&
                    sourceKeys.map((key, sourceIndex) => {
                        const upper = snapshots.map((s) =>
                            sourceKeys
                                .slice(0, sourceIndex + 1)
                                .reduce(
                                    (sum, k) => sum + (s.bySource?.[k] ?? 0),
                                    0,
                                ),
                        );
                        const lower = snapshots.map((s) =>
                            sourceKeys
                                .slice(0, sourceIndex)
                                .reduce(
                                    (sum, k) => sum + (s.bySource?.[k] ?? 0),
                                    0,
                                ),
                        );
                        const path = [
                            ...upper.map(
                                (value, i) =>
                                    `${i === 0 ? "M" : "L"}${x(i)},${y(value)}`,
                            ),
                            ...lower.map(
                                (_value, i) =>
                                    `L${x(lower.length - 1 - i)},${y(lower[lower.length - 1 - i])}`,
                            ),
                            "Z",
                        ].join(" ");
                        return (
                            <path
                                key={key}
                                d={path}
                                fill={sourceColor(key)}
                                fillOpacity="0.72"
                            />
                        );
                    })}
                {mode === "total" && (
                    <>
                        <path d={area} fill="#16283f" fillOpacity="0.10" />
                        <path
                            d={line}
                            fill="none"
                            stroke="#16283f"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="dark:stroke-[#e8eef7]"
                        />
                    </>
                )}
                <circle
                    cx={x(snapshots.length - 1)}
                    cy={y(totals.at(-1) ?? 0)}
                    r="4"
                    fill="#d92d20"
                    stroke="white"
                    strokeWidth="2"
                />
            </svg>
            <div className="-mt-4 flex justify-between text-[11px] asset-board-faint">
                <span>{snapshots[0].date}</span>
                <span>{mode === "source" ? "分来源堆叠" : "每日总资产"}</span>
                <span>{snapshots.at(-1)?.date}</span>
            </div>
            {mode === "source" && (
                <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5 text-[11px] asset-board-muted">
                    {sourceKeys.map((key) => (
                        <span key={key} className="flex items-center gap-1">
                            <span
                                className="h-2 w-2 rounded-full"
                                style={{
                                    background: sourceColor(key),
                                }}
                            />
                            {sourceName(key)}
                        </span>
                    ))}
                </div>
            )}
        </div>
    );
}
function FxRow({
    currency,
    rate,
    asOf,
    onSave,
    onSuggest,
}: {
    currency: string;
    rate?: number;
    asOf?: string;
    onSave: (r: number) => void;
    onSuggest?: () => void;
}) {
    const [value, setValue] = useState(rate ? String(rate) : "");
    useEffect(() => {
        setValue(rate ? String(rate) : "");
    }, [rate]);
    return (
        <div className="flex items-center gap-2 text-sm">
            <span className="w-12 shrink-0 font-medium">{currency}</span>
            <input
                type="number"
                inputMode="decimal"
                step="any"
                className="asset-board-input asset-board-num rounded-lg px-2.5 py-2 w-28 shrink-0"
                placeholder="未设置"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onBlur={() => {
                    const n = Number(value);
                    if (n > 0 && n !== rate) onSave(n);
                }}
            />
            <span className="flex-1 whitespace-nowrap text-[11px] asset-board-faint">
                {asOf ? `${asOf.slice(5)} 更新` : "尚未设置"}
            </span>
            {onSuggest && (
                <button
                    type="button"
                    className="asset-board-chip shrink-0 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs cursor-pointer"
                    onClick={onSuggest}
                >
                    填参考汇率
                </button>
            )}
        </div>
    );
}
