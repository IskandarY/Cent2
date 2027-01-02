import {
    Check,
    ChevronRight,
    Download,
    Eye,
    EyeOff,
    Plus,
    RefreshCw,
    Trash2,
    Upload,
    X,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
    type ReactNode,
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
    ASSET_CLASSES,
    assetClassColor,
    assetClassName,
    currencyColor,
    currencyName,
    fmtMoney,
    holdingCny,
    holdingExpiryDate,
    holdingValueNative,
    isDisplayArchived,
    isPendingBill,
    KIND_LABELS,
    PENDING_TAG_ID,
    REMINDER_KIND_LABELS,
    resolveAssetClass,
    resolveSourceKey,
    sourceColor,
    sourceFreshness,
    sourceName,
    summarizeAssets,
    todayStr,
    upcomingReminders,
    withTodaySnapshot,
} from "@/asset-board";
import { refreshHoldingPrices } from "@/asset-board/price-refresh";
import AiReportCard from "@/components/ai-report-card";
import PageHeader from "@/components/page-header";
import { amountToNumber } from "@/ledger/bill";
import type {
    AssetClass,
    AssetData,
    AssetHolding,
    AssetReminder,
} from "@/ledger/type";
import { useCurrencyStore } from "@/store/currency";
import { useLedgerStore } from "@/store/ledger";
import { cn } from "@/utils";
import "./assets.css";
import ImportSheet from "./import-sheet";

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

/**
 * 总资产逐位滚动：首次渲染直接落在最终数字，只有金额变化时才滚动；
 * 隐藏金额时不滚动。数字列按距小数点的位置对齐，位数变化也不会串位。
 */
function RollingMoney({ value, hidden }: { value: number; hidden: boolean }) {
    const formatted = fmtMoney(value);
    if (hidden) {
        return (
            <span role="img" aria-label="总资产已隐藏">
                ••••••
            </span>
        );
    }
    return (
        <span
            className="asset-roll-money"
            role="img"
            aria-label={`¥${formatted}`}
        >
            {[...formatted].map((char, index) => {
                const key = index - formatted.length;
                if (!/\d/.test(char)) {
                    return (
                        <span key={key} aria-hidden="true">
                            {char}
                        </span>
                    );
                }
                const delay = Math.min(
                    180,
                    Math.max(0, (formatted.length - index - 1) * 18),
                );
                return (
                    <span
                        key={key}
                        className="asset-roll-digit"
                        aria-hidden="true"
                    >
                        <span
                            className="asset-roll-track"
                            style={{
                                transform: `translateY(-${Number(char) * 1.08}em)`,
                                transitionDelay: `${delay}ms`,
                            }}
                        >
                            {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
                                <span key={digit}>{digit}</span>
                            ))}
                        </span>
                    </span>
                );
            })}
        </span>
    );
}

/** 展开/收起只动画高度与透明度，内容本身不做入场位移。 */
function AnimatedExpand({
    open,
    children,
    className,
}: {
    open: boolean;
    children: ReactNode;
    className?: string;
}) {
    const reduceMotion = useReducedMotion();
    return (
        <AnimatePresence initial={false}>
            {open && (
                <motion.div
                    key="content"
                    className={className}
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={
                        reduceMotion
                            ? { duration: 0 }
                            : {
                                  height: {
                                      duration: 0.34,
                                      ease: [0.22, 1, 0.36, 1],
                                  },
                                  opacity: { duration: 0.22 },
                              }
                    }
                    style={{ overflow: "hidden" }}
                >
                    {children}
                </motion.div>
            )}
        </AnimatePresence>
    );
}

function ExpandChevron({ open }: { open: boolean }) {
    return (
        <ChevronRight
            size={15}
            data-open={open}
            className="asset-chevron shrink-0 asset-board-faint"
        />
    );
}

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
    const [showImport, setShowImport] = useState(false);
    const [message, setMessage] = useState("");
    const [fxRefreshing, setFxRefreshing] = useState(false);
    const [fxMessage, setFxMessage] = useState("");
    const [priceRefreshing, setPriceRefreshing] = useState(false);
    const [priceMessage, setPriceMessage] = useState("");
    const [topRefreshing, setTopRefreshing] = useState(false);
    const [topRefreshDone, setTopRefreshDone] = useState(false);
    const [hideAmounts, setHideAmounts] = useState(
        () => localStorage.getItem(HIDE_AMOUNTS_KEY) === "1",
    );
    const [snapshotRange, setSnapshotRange] = useState<30 | 90 | 0>(90);
    const [snapshotMode, setSnapshotMode] = useState<"total" | "source">(
        "total",
    );
    const [expandedClass, setExpandedClass] = useState<AssetClass | null>(null);
    const [expandedSource, setExpandedSource] = useState<string | null>(null);
    const [expandedGroups, setExpandedGroups] = useState<Set<string>>(
        new Set(),
    );
    const [showMore, setShowMore] = useState(false);
    const [editTargets, setEditTargets] = useState(false);
    const [pendingOpen, setPendingOpen] = useState(false);
    const [reminderDraft, setReminderDraft] =
        useState<Partial<AssetReminder> | null>(null);
    const sourceListId = useId();
    const currencyListId = useId();
    const snapshotGuard = useRef("");
    const topRefreshTimer = useRef<number | null>(null);

    useEffect(
        () => () => {
            if (topRefreshTimer.current !== null) {
                window.clearTimeout(topRefreshTimer.current);
            }
        },
        [],
    );

    const saveData = useCallback(async (next: AssetData) => {
        await useLedgerStore.getState().updateGlobalMeta((prev) => ({
            ...prev,
            assets: { ...next, updatedAt: new Date().toISOString() },
        }));
    }, []);

    // 当日已知现金流（不含待整理），随快照存下供资产变化拆因
    const todayFlows = useMemo(() => {
        const today = todayStr();
        let expenseCny = 0;
        let incomeCny = 0;
        for (const b of bills) {
            if (isPendingBill(b)) continue;
            const d = new Date(b.time);
            const pad = (n: number) => String(n).padStart(2, "0");
            const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
            if (date !== today) continue;
            if (b.type === "expense") expenseCny += amountToNumber(b.amount);
            else incomeCny += amountToNumber(b.amount);
        }
        return {
            expenseCny: Math.round(expenseCny * 100) / 100,
            incomeCny: Math.round(incomeCny * 100) / 100,
        };
    }, [bills]);

    // 打开资产页时记录当日快照（同日同额不重复写）
    useEffect(() => {
        useLedgerStore.getState().refreshBillList();
    }, []);
    useEffect(() => {
        if (!data.holdings?.length) return;
        const next = withTodaySnapshot(data, todayFlows);
        const key = `${todayStr()}-${summary.totalCny.toFixed(2)}-${todayFlows.expenseCny}-${todayFlows.incomeCny}`;
        if (next !== data && snapshotGuard.current !== key) {
            snapshotGuard.current = key;
            saveData(next);
        }
    }, [data, summary.totalCny, saveData, todayFlows]);

    const saveReminder = async () => {
        if (!reminderDraft?.title?.trim() || !reminderDraft.date) return;
        const reminder: AssetReminder = {
            id: reminderDraft.id ?? `reminder-${Date.now()}`,
            title: reminderDraft.title.trim(),
            date: reminderDraft.date,
            amount: reminderDraft.amount ?? null,
            currency: reminderDraft.currency || "CNY",
            kind: reminderDraft.kind ?? "other",
            repeat: reminderDraft.repeat,
            note: reminderDraft.note || undefined,
        };
        const reminders = reminderDraft.id
            ? (data.reminders ?? []).map((r) =>
                  r.id === reminder.id ? reminder : r,
              )
            : [...(data.reminders ?? []), reminder];
        await saveData({ ...data, reminders });
        setReminderDraft(null);
        setMessage("到期事项已保存，随账本同步");
    };

    const deleteReminder = async (id: string) => {
        await saveData({
            ...data,
            reminders: (data.reminders ?? []).filter((r) => r.id !== id),
        });
        setReminderDraft(null);
    };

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
            assetClass: draft.assetClass || undefined,
            expiryDate: draft.expiryDate || undefined,
            archived: draft.archived ? true : undefined,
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

    const finishImport = async (next: AssetData, text: string) => {
        await saveData(withTodaySnapshot(next));
        setShowImport(false);
        setMessage(`${text}，随账本同步`);
        // 新导入的外币没有汇率时自动拉取，避免总资产漏算
        if (summarizeAssets(next).missingFx.length) {
            await refreshFxData(next);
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
    const refreshFxData = async (
        baseData: AssetData,
    ): Promise<{ nextData: AssetData; ok: boolean }> => {
        const targets = Array.from(
            new Set(
                baseData.holdings
                    .filter((h) => h.counted !== false)
                    .map((h) => (h.currency || "CNY").toUpperCase())
                    .filter((c) => c !== "CNY"),
            ),
        );
        if (!targets.length) return { nextData: baseData, ok: true };
        if (fxRefreshing) return { nextData: baseData, ok: false };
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
            const nextFx = { ...(baseData.fxRates ?? {}) };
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
            const nextData = updated.length
                ? { ...baseData, fxRates: nextFx }
                : baseData;
            if (updated.length) {
                await saveData(withTodaySnapshot(nextData));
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
            return { nextData, ok: missing.length === 0 };
        } catch (e) {
            setFxMessage(`汇率刷新失败：${(e as Error).message}，旧汇率保留`);
            return { nextData: baseData, ok: false };
        } finally {
            setFxRefreshing(false);
        }
    };

    const refreshFx = async () => {
        await refreshFxData(data);
    };

    /**
     * 刷新净值：基金确认净值、场内 ETF/A 股、美股、加密货币按代码自动更新；
     * 现金/银行卡/期货权益等手动类跳过，失败保留旧价格。
     */
    const refreshPricesData = async (
        baseData: AssetData,
    ): Promise<{ nextData: AssetData; ok: boolean }> => {
        if (!baseData.holdings.length) {
            return { nextData: baseData, ok: true };
        }
        if (priceRefreshing) return { nextData: baseData, ok: false };
        setPriceRefreshing(true);
        setPriceMessage("");
        try {
            const result = await refreshHoldingPrices(
                baseData.holdings,
                todayStr(),
            );
            const nextData = result.updated.length
                ? { ...baseData, holdings: result.holdings }
                : baseData;
            if (result.updated.length) {
                await saveData(withTodaySnapshot(nextData));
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
            return { nextData, ok: result.failed.length === 0 };
        } catch (e) {
            setPriceMessage(
                `净值刷新失败：${(e as Error).message}，旧价格保留`,
            );
            return { nextData: baseData, ok: false };
        } finally {
            setPriceRefreshing(false);
        }
    };

    const refreshPrices = async () => {
        await refreshPricesData(data);
    };

    /** 顶部一键刷新：先净值、后汇率，串行使用最新数据，避免互相覆盖。 */
    const refreshAll = async () => {
        if (
            topRefreshing ||
            priceRefreshing ||
            fxRefreshing ||
            !data.holdings.length
        ) {
            return;
        }
        setTopRefreshing(true);
        setTopRefreshDone(false);
        setMessage("");
        try {
            const priceResult = await refreshPricesData(data);
            const fxResult = await refreshFxData(priceResult.nextData);
            const ok = priceResult.ok && fxResult.ok;
            setTopRefreshDone(true);
            setMessage(
                ok
                    ? "估值与汇率已刷新，随账本同步"
                    : "刷新完成，部分数据保留旧值，可在底部「更多」查看详情",
            );
            if (topRefreshTimer.current !== null) {
                window.clearTimeout(topRefreshTimer.current);
            }
            topRefreshTimer.current = window.setTimeout(() => {
                setTopRefreshDone(false);
            }, 1400);
        } finally {
            setTopRefreshing(false);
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
    // 汇率区显示全部计入持仓涉及的外币（含归档持仓，其金额仍计入总资产）
    const fxCurrencies = Array.from(
        new Set(
            data.holdings
                .filter((h) => h.counted !== false)
                .map((h) => (h.currency || "CNY").toUpperCase())
                .filter((c) => c !== "CNY"),
        ),
    ).sort();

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
    // 资产变化拆因：最新快照 vs 前一快照；支出/收入取账单（或快照已存 flows），
    // 残差归估值变化（估算，含出入金与手动余额调整），三者勾稽等于总变化
    const changeBreakdown = (() => {
        if (sortedSnapshots.length < 2) return null;
        const latest = sortedSnapshots.at(-1)!;
        const prev = sortedSnapshots.at(-2)!;
        const total = latest.totalCny - prev.totalCny;
        let expense = latest.flows?.expenseCny;
        let income = latest.flows?.incomeCny;
        if (expense === undefined || income === undefined) {
            expense = 0;
            income = 0;
            for (const b of bills) {
                if (isPendingBill(b)) continue;
                const d = new Date(b.time);
                const pad = (n: number) => String(n).padStart(2, "0");
                const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
                if (date <= prev.date || date > latest.date) continue;
                if (b.type === "expense") expense += amountToNumber(b.amount);
                else income += amountToNumber(b.amount);
            }
        }
        const valuation = total + expense - income;
        return {
            from: prev.date,
            to: latest.date,
            total,
            expense,
            income,
            valuation,
        };
    })();
    const valuationDates = [
        data.updatedAt?.slice(0, 10),
        ...data.holdings.map((h) => h.priceAsOf),
        ...Object.values(data.fxRates ?? {}).map((r) => r.asOf),
    ].filter(Boolean) as string[];
    const valuationAsOf = valuationDates.sort().at(-1);
    // 来源只显示有展示持仓的平台小计；全 0/全归档的来源不出现
    const sourceGroups = summary.bySource.map((entry) => ({
        key: entry.source,
        name: sourceName(entry.source),
        sub: `${entry.count} 条持仓`,
        cny: entry.cny,
        count: entry.count,
        freshness: sourceFreshness(
            data.holdings.filter((h) => h.source === entry.source),
        ),
    }));
    const existingSourceNames = Array.from(
        new Set(data.holdings.map((h) => sourceName(h.source))),
    );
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

    // 展示持仓：计入总资产且未归档、非 0 元；其余进「更多-已归档」
    const visibleHoldings = data.holdings.filter(
        (h) => h.counted !== false && !isDisplayArchived(h, data.fxRates),
    );
    const archivedHoldings = data.holdings.filter(
        (h) => h.counted === false || isDisplayArchived(h, data.fxRates),
    );
    const holdingCnyOf = (h: AssetHolding) => holdingCny(h, data.fxRates).cny;
    const byAmountDesc = (a: AssetHolding, b: AssetHolding) =>
        holdingCnyOf(b) - holdingCnyOf(a);

    const toggleGroup = (key: string) =>
        setExpandedGroups((prev) => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });

    /** 单条持仓行：点开编辑；带大类小标签与到期日方便核对 */
    const renderHoldingRow = (h: AssetHolding, nested = false) => {
        const native = holdingValueNative(h);
        const { cny, rate, fxMissing } = holdingCny(h, data.fxRates);
        const cls = resolveAssetClass(h);
        const expiry = holdingExpiryDate(h);
        const profitNative =
            h.quantity != null && h.costPrice != null && h.price != null
                ? (h.price - h.costPrice) * h.quantity
                : null;
        const profitCny =
            profitNative !== null && rate ? profitNative * rate : null;
        const profitPct =
            h.costPrice && h.price != null
                ? ((h.price - h.costPrice) / h.costPrice) * 100
                : null;
        const detail = [
            KIND_LABELS[h.kind],
            h.code,
            h.channel,
            h.quantity != null
                ? `${fmtMoney(h.quantity, h.quantity % 1 ? 4 : 0)} 份`
                : null,
            h.costPrice != null ? `成本 ${h.costPrice}` : null,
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
                className={cn(
                    "asset-board-row w-full py-3 flex items-center gap-3 text-left cursor-pointer",
                    nested ? "pl-9 pr-4" : "px-4",
                )}
                onClick={() => setDraft({ ...h })}
            >
                <div className="flex-1 min-w-0">
                    <div className="truncate text-sm font-medium">
                        {h.name}
                        {h.counted === false && (
                            <span className="ml-1 text-[11px] font-normal asset-board-faint">
                                备忘 · 不计入
                            </span>
                        )}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 min-w-0">
                        <span
                            className="shrink-0 rounded-full px-1.5 py-px text-[10px] leading-4 text-white"
                            style={{ background: assetClassColor(cls) }}
                        >
                            {assetClassName(cls)}
                        </span>
                        <span className="truncate text-[11px] asset-board-faint">
                            {detail}
                        </span>
                    </div>
                    {expiry && (
                        <div
                            className="mt-0.5 text-[11px] font-medium"
                            style={{ color: "#c4122f" }}
                        >
                            {expiry}到期
                        </div>
                    )}
                </div>
                <div className="mt-1 shrink-0">
                    <div className="asset-board-num text-sm font-medium whitespace-nowrap">
                        {fxMissing ? "缺汇率" : `¥${money(cny)}`}
                    </div>
                    <div className="asset-board-num text-[11px] asset-board-faint whitespace-nowrap">
                        {h.currency} {money(native)}
                    </div>
                    {profitCny !== null && Math.abs(profitCny) >= 0.01 && (
                        <div
                            className={cn(
                                "asset-board-num text-[11px] whitespace-nowrap",
                                profitCny > 0
                                    ? "asset-board-up"
                                    : "asset-board-down",
                            )}
                        >
                            浮盈 {signedMoney(profitCny)}
                            {profitPct !== null &&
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
    };

    /**
     * 持仓列表渲染：同一指数合并成组（组内 ≥2 只才合并），组与单只统一按金额降序。
     */
    const renderHoldingList = (rows: AssetHolding[], scope: string) => {
        // 跟踪同一指数的多只持仓合并展示
        const groupOf = (h: AssetHolding): string | null => {
            const hit = (
                [
                    ["标普500", /标普500|S&P ?500/i],
                    ["纳指100", /纳斯达克100|纳指100|Nasdaq ?100/i],
                    ["沪深300", /沪深300/],
                    ["中证500", /中证500/],
                ] as const
            ).find(([, pattern]) => pattern.test(h.name));
            return hit?.[0] ?? null;
        };
        const groups = new Map<string, AssetHolding[]>();
        const singles: AssetHolding[] = [];
        for (const h of rows) {
            const g = groupOf(h);
            if (g) {
                const list = groups.get(g) ?? [];
                list.push(h);
                groups.set(g, list);
            } else {
                singles.push(h);
            }
        }
        type Item =
            | { type: "group"; name: string; rows: AssetHolding[]; cny: number }
            | { type: "single"; holding: AssetHolding; cny: number };
        const items: Item[] = [
            ...Array.from(groups.entries()).flatMap(([name, list]): Item[] =>
                list.length >= 2
                    ? [
                          {
                              type: "group",
                              name,
                              rows: [...list].sort(byAmountDesc),
                              cny: list.reduce(
                                  (p, h) => p + holdingCnyOf(h),
                                  0,
                              ),
                          },
                      ]
                    : list.map((holding) => ({
                          type: "single" as const,
                          holding,
                          cny: holdingCnyOf(holding),
                      })),
            ),
            ...singles.map((holding) => ({
                type: "single" as const,
                holding,
                cny: holdingCnyOf(holding),
            })),
        ].sort((a, b) => b.cny - a.cny);
        return (
            <div className="divide-y asset-board-line">
                {items.map((item) => {
                    if (item.type === "single") {
                        return renderHoldingRow(item.holding);
                    }
                    const key = `${scope}:${item.name}`;
                    const open = expandedGroups.has(key);
                    const pct =
                        summary.totalCny > 0
                            ? (item.cny / summary.totalCny) * 100
                            : 0;
                    return (
                        <div key={key}>
                            <button
                                type="button"
                                className="asset-board-row w-full px-4 py-3 flex items-center gap-3 text-left cursor-pointer"
                                onClick={() => toggleGroup(key)}
                            >
                                <div className="flex-1 min-w-0">
                                    <div className="truncate text-sm font-medium">
                                        {item.name}
                                        <span className="ml-1.5 text-[11px] font-normal asset-board-faint">
                                            {item.rows.length} 只合并
                                        </span>
                                    </div>
                                    <div className="mt-0.5 truncate text-[11px] asset-board-faint">
                                        {item.rows
                                            .map((h) => h.code || h.name)
                                            .join(" · ")}
                                    </div>
                                </div>
                                <div className="mt-1 shrink-0">
                                    <div className="asset-board-num text-sm font-medium whitespace-nowrap">
                                        ¥{money(item.cny)}
                                    </div>
                                    <div className="text-[11px] asset-board-faint">
                                        占 {pct.toFixed(1)}%
                                    </div>
                                </div>
                                <ExpandChevron open={open} />
                            </button>
                            <AnimatedExpand open={open}>
                                <div className="divide-y asset-board-line border-t asset-board-line">
                                    {item.rows.map((h) =>
                                        renderHoldingRow(h, true),
                                    )}
                                </div>
                            </AnimatedExpand>
                        </div>
                    );
                })}
            </div>
        );
    };

    const restoreHolding = async (h: AssetHolding) => {
        await saveData(
            withTodaySnapshot({
                ...data,
                holdings: data.holdings.map((x) =>
                    x.id === h.id ? { ...x, archived: undefined } : x,
                ),
            }),
        );
        setMessage(`已恢复「${h.name}」到资产列表`);
    };

    return (
        <div className="asset-board-page w-full h-full overflow-y-auto page-show">
            <div className="mx-auto flex max-w-[680px] flex-col gap-3 px-3 pt-3 pb-[calc(7rem+env(safe-area-inset-bottom))] sm:pb-10">
                <PageHeader title="资产" />
                {/* Vogue 总资产 Hero：纸白、巨字、发丝线 */}
                <header className="px-1 pt-4">
                    <div className="flex items-center justify-between gap-3">
                        <div className="vogue-serif flex items-center gap-2 text-[15px]">
                            <span className="vogue-dot" />
                            总资产 · 人民币 · {todayStr()} 快照
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                            <button
                                type="button"
                                aria-label="刷新估值与汇率"
                                title="刷新估值与汇率"
                                disabled={
                                    topRefreshing ||
                                    priceRefreshing ||
                                    fxRefreshing ||
                                    !data.holdings.length
                                }
                                className="asset-board-chip h-8 w-8 grid place-items-center cursor-pointer transition-transform active:scale-95 disabled:opacity-50"
                                onClick={refreshAll}
                            >
                                {topRefreshDone && !topRefreshing ? (
                                    <Check size={16} />
                                ) : (
                                    <RefreshCw
                                        size={16}
                                        className={
                                            topRefreshing
                                                ? "asset-refresh-spin"
                                                : undefined
                                        }
                                    />
                                )}
                            </button>
                            <button
                                type="button"
                                aria-label={
                                    hideAmounts ? "显示金额" : "隐藏金额"
                                }
                                className="asset-board-chip h-8 w-8 grid place-items-center cursor-pointer transition-transform active:scale-95"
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
                    </div>

                    <div className="asset-board-num asset-board-ink mt-2 overflow-hidden text-[58px] leading-[1.05] font-bold whitespace-nowrap text-ellipsis">
                        <span className="text-[36px] align-[6px] mr-1">¥</span>
                        <RollingMoney
                            value={summary.totalCny}
                            hidden={hideAmounts}
                        />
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
                            ? "大类、来源、币种与总资产勾稽一致"
                            : "勾稽不一致，请检查持仓与汇率"}
                        {summary.missingFx.length > 0 &&
                            ` · 缺汇率：${summary.missingFx.join("、")}`}
                    </div>
                    {data.holdings.length > 0 && (
                        <>
                            <div className="mt-4 grid grid-cols-4 border-y border-foreground">
                                {(() => {
                                    const pctOf = (...keys: string[]) =>
                                        summary.byClass
                                            .filter((c) =>
                                                keys.includes(c.assetClass),
                                            )
                                            .reduce((sum, c) => sum + c.pct, 0);
                                    const fmtPct = (v: number) =>
                                        summary.byClass.length
                                            ? `${v.toFixed(1)}%`
                                            : "—";
                                    const withTarget = (
                                        label: string,
                                        target?: number,
                                    ) =>
                                        target
                                            ? `${label} · 目标 ${target}%`
                                            : label;
                                    const equity = pctOf("equity");
                                    const gold = pctOf("gold");
                                    const fixed = pctOf(
                                        "liquid",
                                        "short_term",
                                        "bond",
                                    );
                                    const risky = pctOf("high_risk");
                                    return (
                                        <>
                                            <div className="col-span-4 flex h-2.5 w-full overflow-hidden">
                                                <span
                                                    style={{
                                                        width: `${equity}%`,
                                                    }}
                                                    className="bg-foreground"
                                                />
                                                <span
                                                    style={{
                                                        width: `${gold}%`,
                                                    }}
                                                    className="bg-[#c4122f]"
                                                />
                                                <span
                                                    style={{
                                                        width: `${fixed}%`,
                                                    }}
                                                    className="bg-[#c9c9c9] dark:bg-[#3d3d3d]"
                                                />
                                                <span
                                                    style={{
                                                        width: `${risky}%`,
                                                    }}
                                                    className="bg-[#6e6e6e]"
                                                />
                                            </div>
                                            {(
                                                [
                                                    [
                                                        withTarget(
                                                            "权益",
                                                            data.targets
                                                                ?.equity,
                                                        ),
                                                        fmtPct(equity),
                                                    ],
                                                    [
                                                        withTarget(
                                                            "黄金",
                                                            data.targets?.gold,
                                                        ),
                                                        fmtPct(gold),
                                                    ],
                                                    [
                                                        withTarget(
                                                            "固收",
                                                            data.targets?.fixed,
                                                        ),
                                                        fmtPct(fixed),
                                                    ],
                                                    ["高风险", fmtPct(risky)],
                                                ] as [string, string][]
                                            ).map(([label, value]) => (
                                                <div
                                                    key={label}
                                                    className="px-2 py-2.5 [&:not(:first-of-type)]:border-l [&:not(:first-of-type)]:border-[var(--border)]"
                                                >
                                                    <div className="text-[11px] asset-board-faint">
                                                        {label}
                                                    </div>
                                                    <div className="asset-board-num mt-0.5 text-[17px] font-bold asset-board-ink">
                                                        {value}
                                                    </div>
                                                </div>
                                            ))}
                                        </>
                                    );
                                })()}
                            </div>
                            <div className="mt-1.5 flex justify-end">
                                <button
                                    type="button"
                                    className="text-[11px] underline asset-board-faint cursor-pointer"
                                    onClick={() => setEditTargets((v) => !v)}
                                >
                                    {editTargets ? "收起" : "设置配置目标"}
                                </button>
                            </div>
                            {editTargets && (
                                <div className="mt-1.5 grid grid-cols-3 gap-2">
                                    {(
                                        [
                                            ["equity", "权益目标 %"],
                                            ["gold", "黄金目标 %"],
                                            ["fixed", "固收目标 %"],
                                        ] as const
                                    ).map(([key, label]) => (
                                        <label
                                            key={key}
                                            className="flex flex-col gap-1 text-[11px] asset-board-muted"
                                        >
                                            {label}
                                            <input
                                                type="number"
                                                inputMode="decimal"
                                                min={0}
                                                max={100}
                                                className="asset-board-input rounded-lg px-2.5 py-1.5 text-sm"
                                                defaultValue={
                                                    data.targets?.[key] ?? ""
                                                }
                                                onBlur={(e) => {
                                                    const v = Number(
                                                        e.target.value,
                                                    );
                                                    const next =
                                                        v > 0 && v <= 100
                                                            ? v
                                                            : undefined;
                                                    if (
                                                        next ===
                                                        data.targets?.[key]
                                                    )
                                                        return;
                                                    saveData({
                                                        ...data,
                                                        targets: {
                                                            ...data.targets,
                                                            [key]: next,
                                                        },
                                                    });
                                                }}
                                            />
                                        </label>
                                    ))}
                                </div>
                            )}
                        </>
                    )}
                </header>

                <AiReportCard page="assets" />

                {message && (
                    <div className="asset-board-card px-3.5 py-2.5 text-[13px]">
                        {message}
                    </div>
                )}

                {/* 待整理：紧凑提示条，点开处理 */}
                {pending.length > 0 && (
                    <section className="asset-board-card px-4 py-2.5">
                        <button
                            type="button"
                            className="w-full flex items-center gap-2.5 text-left cursor-pointer"
                            onClick={() => setPendingOpen((v) => !v)}
                        >
                            <span className="text-sm font-medium">
                                待整理 {pending.length} 笔
                            </span>
                            <span className="flex-1 text-xs asset-board-faint">
                                未计入收支统计
                            </span>
                            <ExpandChevron open={pendingOpen} />
                        </button>
                        <AnimatedExpand open={pendingOpen}>
                            <div className="mt-1 divide-y asset-board-line border-t asset-board-line">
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
                        </AnimatedExpand>
                    </section>
                )}

                {/* 到期/续费雷达：未来30天事项 */}
                <section className="asset-board-card p-4">
                    <div className="flex items-baseline justify-between gap-3">
                        <h2 className="asset-board-serif asset-board-ink text-[15px] font-semibold">
                            未来30天
                        </h2>
                        <button
                            type="button"
                            className="asset-board-chip flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs cursor-pointer"
                            onClick={() =>
                                setReminderDraft({
                                    title: "",
                                    date: todayStr(),
                                    kind: "subscription",
                                    currency: "CNY",
                                })
                            }
                        >
                            <Plus size={13} /> 添加事项
                        </button>
                    </div>
                    {(() => {
                        const upcoming = upcomingReminders(data.reminders, 30);
                        if (!upcoming.length && !reminderDraft) {
                            return (
                                <p className="mt-2 text-[13px] asset-board-muted">
                                    未来30天没有到期事项，订阅、证件、到账都可以加进来
                                </p>
                            );
                        }
                        return (
                            <div className="mt-2 divide-y asset-board-line">
                                {upcoming.map((r) => (
                                    <button
                                        key={r.id}
                                        type="button"
                                        className="flex w-full items-center gap-2.5 py-2.5 text-left cursor-pointer"
                                        onClick={() =>
                                            setReminderDraft({ ...r })
                                        }
                                    >
                                        <span
                                            className={cn(
                                                "h-2 w-2 shrink-0 rounded-full",
                                                r.daysLeft <= 0
                                                    ? "bg-[#c4122f]"
                                                    : r.daysLeft <= 7
                                                      ? "bg-[#c4122f]"
                                                      : "bg-[#a3a3a3]",
                                            )}
                                        />
                                        <span className="flex-1 min-w-0">
                                            <span className="block truncate text-sm font-medium">
                                                {r.title}
                                            </span>
                                            <span className="block text-[11px] asset-board-faint">
                                                {REMINDER_KIND_LABELS[r.kind]} ·{" "}
                                                {r.nextDate}
                                                {r.repeat === "monthly"
                                                    ? " · 每月"
                                                    : r.repeat === "yearly"
                                                      ? " · 每年"
                                                      : ""}
                                                {r.amount != null &&
                                                    ` · ${r.currency ?? "CNY"} ${money(r.amount)}`}
                                            </span>
                                        </span>
                                        <span className="asset-board-num shrink-0 text-xs asset-board-muted">
                                            {r.daysLeft < 0
                                                ? `逾期${-r.daysLeft}天`
                                                : r.daysLeft === 0
                                                  ? "今天"
                                                  : `${r.daysLeft}天后`}
                                        </span>
                                    </button>
                                ))}
                            </div>
                        );
                    })()}
                    {reminderDraft && (
                        <div className="mt-3 flex flex-col gap-2 border-t asset-board-line pt-3">
                            <input
                                className="asset-board-input rounded-lg px-2.5 py-2 text-sm"
                                placeholder="事项名称，如：视频会员续费"
                                value={reminderDraft.title ?? ""}
                                onChange={(e) =>
                                    setReminderDraft({
                                        ...reminderDraft,
                                        title: e.target.value,
                                    })
                                }
                            />
                            <div className="grid grid-cols-2 gap-2">
                                <input
                                    type="date"
                                    className="asset-board-input rounded-lg px-2.5 py-2 text-sm"
                                    value={reminderDraft.date ?? ""}
                                    onChange={(e) =>
                                        setReminderDraft({
                                            ...reminderDraft,
                                            date: e.target.value,
                                        })
                                    }
                                />
                                <input
                                    type="number"
                                    inputMode="decimal"
                                    className="asset-board-input rounded-lg px-2.5 py-2 text-sm"
                                    placeholder="金额（可选）"
                                    value={reminderDraft.amount ?? ""}
                                    onChange={(e) =>
                                        setReminderDraft({
                                            ...reminderDraft,
                                            amount:
                                                e.target.value === ""
                                                    ? null
                                                    : Number(e.target.value),
                                        })
                                    }
                                />
                                <select
                                    className="asset-board-input rounded-lg px-2.5 py-2 text-sm"
                                    value={reminderDraft.kind ?? "other"}
                                    onChange={(e) =>
                                        setReminderDraft({
                                            ...reminderDraft,
                                            kind: e.target
                                                .value as AssetReminder["kind"],
                                        })
                                    }
                                >
                                    {Object.entries(REMINDER_KIND_LABELS).map(
                                        ([k, label]) => (
                                            <option key={k} value={k}>
                                                {label}
                                            </option>
                                        ),
                                    )}
                                </select>
                                <select
                                    className="asset-board-input rounded-lg px-2.5 py-2 text-sm"
                                    value={reminderDraft.repeat ?? ""}
                                    onChange={(e) =>
                                        setReminderDraft({
                                            ...reminderDraft,
                                            repeat:
                                                e.target.value === ""
                                                    ? undefined
                                                    : (e.target
                                                          .value as AssetReminder["repeat"]),
                                        })
                                    }
                                >
                                    <option value="">不重复</option>
                                    <option value="monthly">每月</option>
                                    <option value="yearly">每年</option>
                                </select>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    className="asset-board-chip rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer"
                                    onClick={saveReminder}
                                >
                                    保存
                                </button>
                                <button
                                    type="button"
                                    className="rounded-full px-3 py-1.5 text-xs asset-board-muted cursor-pointer"
                                    onClick={() => setReminderDraft(null)}
                                >
                                    取消
                                </button>
                                {reminderDraft.id && (
                                    <button
                                        type="button"
                                        className="ml-auto flex items-center gap-1 rounded-full px-3 py-1.5 text-xs text-[#c4122f] cursor-pointer"
                                        onClick={() =>
                                            deleteReminder(reminderDraft.id!)
                                        }
                                    >
                                        <Trash2 size={13} /> 删除
                                    </button>
                                )}
                            </div>
                        </div>
                    )}
                </section>

                {data.holdings.length === 0 && (
                    <section className="asset-board-card p-5 text-center">
                        <h2 className="asset-board-serif asset-board-ink text-[16px] font-semibold">
                            还没有持仓
                        </h2>
                        <p className="mt-1 text-[13px] asset-board-muted">
                            把各平台的余额一行一条粘贴进来，或手动添加
                        </p>
                        <div className="mt-3 flex justify-center gap-2 text-[13px]">
                            <button
                                type="button"
                                className="flex items-center gap-1.5 rounded-xl bg-[#0a0a0a] px-4 py-2.5 text-white cursor-pointer dark:bg-[#f4f2ee] dark:text-[#1c2420]"
                                onClick={() => setShowImport(true)}
                            >
                                <Upload size={15} /> 导入资产
                            </button>
                            <button
                                type="button"
                                className="asset-board-chip flex items-center gap-1.5 rounded-xl px-4 py-2.5 cursor-pointer"
                                onClick={() => setDraft(emptyDraft())}
                            >
                                <Plus size={15} /> 手动添加
                            </button>
                        </div>
                    </section>
                )}

                {data.holdings.length > 0 && (
                    <>
                        {/* 资产大类：钱实际投在哪，最显眼 */}
                        <section className="asset-board-card p-4">
                            <div className="flex items-baseline justify-between gap-3">
                                <h2 className="asset-board-serif asset-board-ink text-[15px] font-semibold">
                                    资产大类
                                </h2>
                                <span className="text-xs asset-board-faint">
                                    点大类看持仓
                                </span>
                            </div>
                            {summary.byClass.length > 0 ? (
                                <>
                                    <div className="mt-3.5 flex h-3 overflow-hidden rounded-full asset-board-soft">
                                        {summary.byClass.map((c) => (
                                            <div
                                                key={c.assetClass}
                                                className="asset-stack-segment"
                                                title={`${c.name} ${c.pct.toFixed(1)}%`}
                                                style={{
                                                    width: `${Math.max(0, c.pct)}%`,
                                                    background: c.color,
                                                }}
                                            />
                                        ))}
                                    </div>
                                    <div className="mt-3 grid grid-cols-2 gap-2">
                                        {summary.byClass.map((c) => {
                                            const open =
                                                expandedClass === c.assetClass;
                                            const rows = visibleHoldings.filter(
                                                (h) =>
                                                    resolveAssetClass(h) ===
                                                    c.assetClass,
                                            );
                                            return (
                                                <div
                                                    key={c.assetClass}
                                                    className={
                                                        open
                                                            ? "col-span-2 min-w-0 overflow-hidden rounded-[18px]"
                                                            : "min-w-0"
                                                    }
                                                >
                                                    <button
                                                        type="button"
                                                        className="asset-board-row asset-tile flex min-h-[132px] w-full cursor-pointer flex-col items-start gap-1 rounded-[18px] p-3 text-left"
                                                        style={{
                                                            background: `color-mix(in srgb, ${c.color} 12%, var(--ab-card))`,
                                                            borderTop: `3px solid ${c.color}`,
                                                        }}
                                                        onClick={() =>
                                                            setExpandedClass(
                                                                open
                                                                    ? null
                                                                    : c.assetClass,
                                                            )
                                                        }
                                                    >
                                                        <span
                                                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                                                            style={{
                                                                background:
                                                                    c.color,
                                                            }}
                                                        />
                                                        <div className="flex-1 min-w-0">
                                                            <div className="text-sm font-medium truncate">
                                                                {c.name}
                                                                <span className="ml-1.5 text-[11px] font-normal asset-board-faint">
                                                                    {c.count} 条
                                                                </span>
                                                            </div>
                                                            <div className="text-[11px] asset-board-faint truncate">
                                                                {c.sub}
                                                            </div>
                                                        </div>
                                                        <div className="mt-1 shrink-0">
                                                            <div className="asset-board-num text-sm font-semibold whitespace-nowrap">
                                                                ¥{money(c.cny)}
                                                            </div>
                                                            <div className="text-[11px] asset-board-faint">
                                                                占{" "}
                                                                {c.pct.toFixed(
                                                                    1,
                                                                )}
                                                                %
                                                            </div>
                                                        </div>
                                                        <ExpandChevron
                                                            open={open}
                                                        />
                                                    </button>
                                                    <AnimatedExpand open={open}>
                                                        <div className="border-t asset-board-line">
                                                            {renderHoldingList(
                                                                rows,
                                                                `class:${c.assetClass}`,
                                                            )}
                                                        </div>
                                                    </AnimatedExpand>
                                                </div>
                                            );
                                        })}
                                    </div>
                                    {summary.archivedCount > 0 && (
                                        <p className="mt-2 text-[11px] asset-board-faint">
                                            另有 {summary.archivedCount}{" "}
                                            条已归档/0元持仓
                                            {Math.abs(summary.archivedCny) >=
                                            0.005
                                                ? `（¥${money(summary.archivedCny)}，仍计入总资产）`
                                                : ""}
                                            ，在底部「更多」里查看
                                        </p>
                                    )}
                                </>
                            ) : (
                                <p className="py-5 text-center text-sm asset-board-muted">
                                    还没有持仓，导入资产 JSON 或手动添加
                                </p>
                            )}
                        </section>

                        {/* 每日快照 / 资产变化：保留快照区 */}
                        <section className="asset-board-card p-4">
                            <div>
                                <h2 className="asset-board-serif asset-board-ink text-[15px] font-semibold">
                                    每日快照
                                </h2>
                                <p className="mt-0.5 text-xs asset-board-faint">
                                    资产变化 · 共 {sortedSnapshots.length} 天 ·
                                    点图看当天
                                </p>
                            </div>
                            <div className="mt-3 flex items-center justify-between gap-2">
                                <div className="asset-segmented asset-segmented-range shrink-0">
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
                                            data-active={
                                                snapshotRange === value
                                            }
                                            className="rounded-full px-2 py-1.5 text-[11px]"
                                            onClick={() =>
                                                setSnapshotRange(value)
                                            }
                                        >
                                            {snapshotRange === value && (
                                                <motion.span
                                                    layoutId="asset-snapshot-range-pill"
                                                    className="asset-segmented-pill"
                                                    transition={{
                                                        type: "spring",
                                                        stiffness: 430,
                                                        damping: 36,
                                                        mass: 0.85,
                                                    }}
                                                />
                                            )}
                                            <span className="relative z-10">
                                                {label}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                                <div className="asset-segmented asset-segmented-mode shrink-0">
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
                                            className="rounded-full px-3 py-1.5 text-xs"
                                            onClick={() =>
                                                setSnapshotMode(value)
                                            }
                                        >
                                            {snapshotMode === value && (
                                                <motion.span
                                                    layoutId="asset-snapshot-mode-pill"
                                                    className="asset-segmented-pill"
                                                    transition={{
                                                        type: "spring",
                                                        stiffness: 430,
                                                        damping: 36,
                                                        mass: 0.85,
                                                    }}
                                                />
                                            )}
                                            <span className="relative z-10">
                                                {label}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <SnapshotChart
                                snapshots={visibleSnapshots}
                                mode={snapshotMode}
                                hideAmounts={hideAmounts}
                                resetKey={`${snapshotMode}-${snapshotRange}`}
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
                                                sortedSnapshots.at(-1)
                                                    ?.totalCny ?? 0,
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
                            {changeBreakdown && (
                                <div className="mt-3 border-t asset-board-line pt-3">
                                    <div className="flex items-baseline justify-between">
                                        <span className="text-xs font-medium">
                                            变化拆因
                                        </span>
                                        <span className="text-[11px] asset-board-faint">
                                            {changeBreakdown.from.slice(5)} →{" "}
                                            {changeBreakdown.to.slice(5)} · 合计{" "}
                                            {signedMoney(changeBreakdown.total)}
                                        </span>
                                    </div>
                                    <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                                        <div className="asset-board-soft rounded-[14px] px-2 py-2">
                                            <div className="text-[11px] asset-board-faint">
                                                估值变化（估算）
                                            </div>
                                            <div
                                                className={cn(
                                                    "asset-board-num mt-0.5 text-[13px] font-semibold whitespace-nowrap",
                                                    changeBreakdown.valuation >
                                                        0 && "asset-board-up",
                                                    changeBreakdown.valuation <
                                                        0 && "asset-board-down",
                                                )}
                                            >
                                                {signedMoney(
                                                    changeBreakdown.valuation,
                                                )}
                                            </div>
                                        </div>
                                        <div className="asset-board-soft rounded-[14px] px-2 py-2">
                                            <div className="text-[11px] asset-board-faint">
                                                日常支出
                                            </div>
                                            <div className="asset-board-num mt-0.5 text-[13px] font-semibold whitespace-nowrap">
                                                {changeBreakdown.expense > 0
                                                    ? signedMoney(
                                                          -changeBreakdown.expense,
                                                      )
                                                    : "¥0"}
                                            </div>
                                        </div>
                                        <div className="asset-board-soft rounded-[14px] px-2 py-2">
                                            <div className="text-[11px] asset-board-faint">
                                                收入/转入
                                            </div>
                                            <div className="asset-board-num mt-0.5 text-[13px] font-semibold whitespace-nowrap">
                                                {changeBreakdown.income > 0
                                                    ? signedMoney(
                                                          changeBreakdown.income,
                                                      )
                                                    : "¥0"}
                                            </div>
                                        </div>
                                    </div>
                                    <p className="mt-1.5 text-[11px] asset-board-faint">
                                        估值变化含市场涨跌、出入金与手动余额调整，为残差估算
                                    </p>
                                </div>
                            )}
                        </section>

                        {/* 资产来源：默认只显示各平台小计，点开看明细 */}
                        <section className="asset-board-card p-4">
                            <div className="flex items-baseline justify-between gap-3">
                                <h2 className="asset-board-serif asset-board-ink text-[15px] font-semibold">
                                    资产来源
                                </h2>
                                <div className="flex shrink-0 gap-1.5">
                                    <button
                                        type="button"
                                        className="asset-board-chip flex items-center gap-1 rounded-full px-2.5 py-1 text-xs cursor-pointer"
                                        onClick={() => setShowImport(true)}
                                    >
                                        <Upload size={13} /> 导入
                                    </button>
                                    <button
                                        type="button"
                                        className="asset-board-chip flex items-center gap-1 rounded-full px-2.5 py-1 text-xs cursor-pointer"
                                        onClick={() =>
                                            setDraft(
                                                emptyDraft(
                                                    sourceGroups[0]?.key ?? "",
                                                ),
                                            )
                                        }
                                    >
                                        <Plus size={13} /> 添加持仓
                                    </button>
                                </div>
                            </div>
                            {sourceGroups.length > 0 ? (
                                <div className="mt-3 grid grid-cols-2 gap-2">
                                    {sourceGroups.map((src) => {
                                        const open = expandedSource === src.key;
                                        const rows = visibleHoldings.filter(
                                            (h) => h.source === src.key,
                                        );
                                        const pct =
                                            summary.totalCny > 0
                                                ? (src.cny / summary.totalCny) *
                                                  100
                                                : 0;
                                        const color = sourceColor(src.key);
                                        const nativeByCurrency = new Map<
                                            string,
                                            number
                                        >();
                                        for (const h of rows) {
                                            nativeByCurrency.set(
                                                h.currency,
                                                (nativeByCurrency.get(
                                                    h.currency,
                                                ) ?? 0) + holdingValueNative(h),
                                            );
                                        }
                                        return (
                                            <div
                                                key={src.key}
                                                className={
                                                    open
                                                        ? "col-span-2 min-w-0 overflow-hidden rounded-[18px]"
                                                        : "min-w-0"
                                                }
                                            >
                                                <button
                                                    type="button"
                                                    className="asset-board-row asset-tile flex min-h-[132px] w-full cursor-pointer flex-col items-start gap-1 rounded-[18px] p-3 text-left"
                                                    style={{
                                                        background: `color-mix(in srgb, ${color} 12%, var(--ab-card))`,
                                                        borderTop: `3px solid ${color}`,
                                                    }}
                                                    onClick={() =>
                                                        setExpandedSource(
                                                            open
                                                                ? null
                                                                : src.key,
                                                        )
                                                    }
                                                >
                                                    <span
                                                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                                                        style={{
                                                            background: color,
                                                        }}
                                                    />
                                                    <div className="flex-1 min-w-0">
                                                        <div className="text-sm font-medium truncate">
                                                            {src.name}
                                                            <span className="ml-1.5 text-[11px] font-normal asset-board-faint">
                                                                {src.count} 条
                                                            </span>
                                                        </div>
                                                        <div className="text-[11px] asset-board-faint truncate">
                                                            {src.sub}
                                                            {nativeByCurrency.size >
                                                                0 &&
                                                                ` · 原币 ${Array.from(
                                                                    nativeByCurrency.entries(),
                                                                )
                                                                    .map(
                                                                        ([
                                                                            currency,
                                                                            value,
                                                                        ]) =>
                                                                            `${currency} ${money(value)}`,
                                                                    )
                                                                    .join(
                                                                        " · ",
                                                                    )}`}
                                                        </div>
                                                    </div>
                                                    <div className="mt-1 shrink-0">
                                                        <div className="asset-board-num text-sm font-semibold whitespace-nowrap">
                                                            ¥{money(src.cny)}
                                                        </div>
                                                        <div className="text-[11px] asset-board-faint">
                                                            占 {pct.toFixed(1)}%
                                                        </div>
                                                        <div className="mt-0.5 flex items-center gap-1 text-[11px] asset-board-faint">
                                                            {src.freshness
                                                                .staleDays >
                                                                7 && (
                                                                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#c4122f]" />
                                                            )}
                                                            <span>
                                                                {src.freshness
                                                                    .date
                                                                    ? `${src.freshness.manual ? "手动更新" : "更新"} ${src.freshness.date.slice(5)}${src.freshness.staleDays > 7 ? ` · 已${src.freshness.staleDays}天未更新` : ""}`
                                                                    : "手动更新 · 日期未知"}
                                                            </span>
                                                        </div>
                                                    </div>
                                                    <ExpandChevron
                                                        open={open}
                                                    />
                                                </button>
                                                <AnimatedExpand open={open}>
                                                    <div className="border-t asset-board-line">
                                                        {renderHoldingList(
                                                            rows,
                                                            `source:${src.key}`,
                                                        )}
                                                    </div>
                                                </AnimatedExpand>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <p className="py-5 text-center text-sm asset-board-muted">
                                    还没有持仓，点右上角添加
                                </p>
                            )}
                        </section>

                        {/* 币种分布 */}
                        <section className="asset-board-card p-4">
                            <div className="flex items-baseline justify-between gap-3">
                                <h2 className="asset-board-serif asset-board-ink text-[15px] font-semibold">
                                    币种分布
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
                                                className="asset-stack-segment"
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
                                                    ? (c.cny /
                                                          summary.totalCny) *
                                                      100
                                                    : 0;
                                            return (
                                                <div
                                                    key={c.currency}
                                                    className="py-2.5 flex items-center gap-2.5"
                                                >
                                                    <span
                                                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                                                        style={{
                                                            background:
                                                                currencyColor(
                                                                    c.currency,
                                                                ),
                                                        }}
                                                    />
                                                    <div className="w-[104px] shrink-0 min-w-0">
                                                        <div className="text-sm font-medium truncate">
                                                            {currencyName(
                                                                c.currency,
                                                            )}
                                                            <span className="ml-1 text-[11px] asset-board-faint">
                                                                {c.currency}
                                                            </span>
                                                        </div>
                                                        <div className="text-[11px] asset-board-faint">
                                                            占 {pct.toFixed(1)}%
                                                            {c.currency !==
                                                                "CNY" &&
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
                                                            {c.currency ===
                                                            "CNY"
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
                    </>
                )}

                {/* 更多：汇率、刷新净值、导入导出、已归档，收在页面底部右下角 */}
                <div className="flex justify-end">
                    <button
                        type="button"
                        className="asset-board-chip flex items-center gap-1.5 rounded-full px-4 py-2.5 text-[13px] cursor-pointer"
                        onClick={() => setShowMore((v) => !v)}
                    >
                        更多
                        {archivedHoldings.length > 0 &&
                            ` · 已归档 ${archivedHoldings.length}`}
                        <ExpandChevron open={showMore} />
                    </button>
                </div>

                <AnimatedExpand open={showMore}>
                    <section className="asset-board-card p-4">
                        {/* 汇率校准 */}
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <h2 className="asset-board-serif asset-board-ink text-[15px] font-semibold">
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

                        {/* 持仓管理：刷新净值、导入、导出 */}
                        <div className="mt-5 border-t asset-board-line pt-4">
                            <div className="flex items-baseline justify-between gap-3">
                                <h2 className="asset-board-serif asset-board-ink text-[15px] font-semibold">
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
                                        {priceRefreshing
                                            ? "刷新中…"
                                            : "刷新净值"}
                                    </button>
                                </div>
                            </div>
                            {priceMessage && (
                                <p className="mt-2 text-xs asset-board-muted">
                                    {priceMessage}
                                </p>
                            )}
                            <div className="mt-3 grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    className="asset-board-chip flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-[13px] cursor-pointer"
                                    onClick={() => setShowImport(true)}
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
                            </div>
                        </div>

                        {/* 已归档：0 元自动归档、手动归档、备忘不计入 */}
                        <div className="mt-5 border-t asset-board-line pt-4">
                            <div className="flex items-baseline justify-between gap-3">
                                <h2 className="asset-board-serif asset-board-ink text-[15px] font-semibold">
                                    已归档
                                </h2>
                                <span className="text-xs asset-board-faint">
                                    {archivedHoldings.length} 条 ·
                                    点开可编辑或删除
                                </span>
                            </div>
                            <p className="mt-0.5 text-xs asset-board-faint">
                                0 元持仓自动归档，金额变回非 0
                                自动重新显示；手动归档只是隐藏展示，金额仍计入总资产。
                            </p>
                            {archivedHoldings.length > 0 ? (
                                <div className="-mx-4 mt-1 divide-y asset-board-line">
                                    {[...archivedHoldings]
                                        .sort(byAmountDesc)
                                        .map((h) => (
                                            <div key={h.id}>
                                                {renderHoldingRow(h)}
                                                <div className="flex items-center gap-2 px-4 pb-2.5 -mt-1">
                                                    <span className="text-[11px] asset-board-faint">
                                                        {h.counted === false
                                                            ? "备忘 · 不计入总资产"
                                                            : h.archived
                                                              ? "手动归档 · 仍计入总资产"
                                                              : "0 元自动归档"}
                                                        {` · ${sourceName(h.source)}`}
                                                    </span>
                                                    {h.archived && (
                                                        <button
                                                            type="button"
                                                            className="asset-board-chip shrink-0 rounded-full px-2.5 py-0.5 text-[11px] cursor-pointer"
                                                            onClick={() =>
                                                                restoreHolding(
                                                                    h,
                                                                )
                                                            }
                                                        >
                                                            恢复显示
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                </div>
                            ) : (
                                <p className="py-4 text-center text-sm asset-board-muted">
                                    没有已归档持仓
                                </p>
                            )}
                        </div>
                    </section>
                </AnimatedExpand>
            </div>
            {showImport && (
                <ImportSheet
                    data={data}
                    onImport={finishImport}
                    onClose={() => setShowImport(false)}
                />
            )}
            {draft &&
                createPortal(
                    <div className="asset-board-modal-backdrop fixed inset-0 z-50 flex items-end justify-center">
                        <div
                            className="asset-board-card max-h-[88dvh] w-full max-w-[680px] overflow-y-auto overscroll-contain rounded-b-none p-4 sm:rounded-[28px]"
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
                                    资产大类
                                    <select
                                        className="asset-board-input rounded-lg px-2.5 py-2 text-sm"
                                        value={draft.assetClass ?? ""}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                assetClass: (e.target.value ||
                                                    undefined) as
                                                    | AssetClass
                                                    | undefined,
                                            })
                                        }
                                    >
                                        <option value="">
                                            自动识别（
                                            {assetClassName(
                                                resolveAssetClass({
                                                    ...draft,
                                                    assetClass: undefined,
                                                } as AssetHolding),
                                            )}
                                            ）
                                        </option>
                                        {ASSET_CLASSES.map((c) => (
                                            <option key={c.key} value={c.key}>
                                                {c.name}
                                            </option>
                                        ))}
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
                                    到期日（逆回购/定期等，可选）
                                    <input
                                        type="date"
                                        className="asset-board-input rounded-lg px-2.5 py-2 text-sm"
                                        value={draft.expiryDate ?? ""}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                expiryDate: e.target.value,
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
                                <label className="col-span-2 flex items-center gap-2 text-[13px]">
                                    <input
                                        type="checkbox"
                                        checked={Boolean(draft.archived)}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                archived: e.target.checked,
                                            })
                                        }
                                    />
                                    归档隐藏（不在大类/来源/币种列表显示，金额仍计入总资产，可在「更多-已归档」恢复）
                                </label>
                            </div>
                            <div className="mt-4 flex items-center gap-2">
                                <button
                                    type="button"
                                    className="rounded-xl bg-[#0a0a0a] px-4 py-2.5 text-sm text-white cursor-pointer dark:bg-[#f4f2ee] dark:text-[#1c2420]"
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
    resetKey,
}: {
    snapshots: NonNullable<AssetData["snapshots"]>;
    mode: "total" | "source";
    hideAmounts: boolean;
    resetKey: string;
}) {
    const wrapRef = useRef<HTMLDivElement>(null);
    const draggingRef = useRef(false);
    const [dragging, setDragging] = useState(false);
    const [chartWidth, setChartWidth] = useState(340);
    // 默认选中最新一天；切换范围/模式后重置为该范围内最新一天。
    // 不用 key 重挂载，提示框和选中点才能平滑移动。
    const [selected, setSelected] = useState(snapshots.length - 1);
    const snapshotKey = `${snapshots.length}-${snapshots.at(-1)?.date ?? ""}`;
    const [prevResetKey, setPrevResetKey] = useState(
        `${resetKey}|${snapshotKey}`,
    );
    const currentResetKey = `${resetKey}|${snapshotKey}`;
    if (currentResetKey !== prevResetKey) {
        setPrevResetKey(currentResetKey);
        setSelected(snapshots.length - 1);
    }
    useEffect(() => {
        const el = wrapRef.current;
        if (!el) return;
        const update = () => setChartWidth(el.clientWidth || 340);
        update();
        const observer = new ResizeObserver(update);
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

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
                                        className="asset-stack-segment"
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
                <div className="mx-auto h-2.5 w-2.5 rounded-full bg-[#0a0a0a] dark:bg-[#e8eef7]" />
                <div className="asset-board-num asset-board-ink mt-3 text-xl font-semibold">
                    ¥{hideAmounts ? "••••••" : fmtMoney(snap.totalCny)}
                </div>
                <p className="mt-1 text-xs asset-board-muted">
                    {snap.date} 已记录第一天快照，明天开始形成曲线
                </p>
            </div>
        );
    }

    const width = Math.max(280, chartWidth);
    const height = 216;
    const padLeft = 54;
    const padRight = 12;
    const padTop = 14;
    const padBottom = 28;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const totals = snapshots.map((s) => s.totalCny);
    const rawMin = Math.min(...totals);
    const rawMax = Math.max(...totals);
    const span = Math.max(rawMax - rawMin, rawMax * 0.01, 1);
    const min = mode === "source" ? 0 : rawMin - span * 0.18;
    const max = mode === "source" ? rawMax * 1.04 : rawMax + span * 0.18;
    const x = (i: number) =>
        padLeft + (i / Math.max(1, snapshots.length - 1)) * plotW;
    const y = (value: number) =>
        padTop + (1 - (value - min) / Math.max(1, max - min)) * plotH;
    const line = totals
        .map((value, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(value)}`)
        .join(" ");
    const area = `${line} L${x(snapshots.length - 1)},${height - padBottom} L${x(0)},${height - padBottom} Z`;
    // 只画快照里实际出现且金额大于 0 的来源，历史零值不产生空图例
    const sourceKeys = Array.from(
        new Set(snapshots.flatMap((s) => Object.keys(s.bySource ?? {}))),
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

    // 纵轴刻度：4 档，单位万；窄区间多留小数位保证能区分
    const yTicks = [0, 1, 2, 3].map((i) => min + ((max - min) * i) / 3);
    const tickStepWan = (max - min) / 3 / 10000;
    const tickDigits = tickStepWan >= 1 ? 1 : tickStepWan >= 0.05 ? 2 : 3;
    const fmtTick = (value: number) =>
        hideAmounts
            ? "••万"
            : `${(value / 10000).toFixed(tickDigits).replace(/\.0+$/, "")}万`;
    // 横轴刻度：最多约 5 个日期，均匀分布含首尾
    const xTickCount = Math.min(5, snapshots.length);
    const xTicks = Array.from(
        new Set(
            Array.from({ length: xTickCount }, (_, i) =>
                Math.round(
                    (i * (snapshots.length - 1)) / Math.max(1, xTickCount - 1),
                ),
            ),
        ),
    );

    const selIndex = Math.min(Math.max(0, selected), snapshots.length - 1);
    const sel = snapshots[selIndex];
    const prev = selIndex > 0 ? snapshots[selIndex - 1] : undefined;
    const selChange = prev ? sel.totalCny - prev.totalCny : null;
    const selChangePct =
        prev && prev.totalCny > 0 && selChange !== null
            ? (selChange / prev.totalCny) * 100
            : null;
    const selSources =
        mode === "source"
            ? Object.entries(sel.bySource ?? {})
                  .filter(([, value]) => value > 0)
                  .sort((a, b) => b[1] - a[1])
            : [];
    const selX = x(selIndex);
    const selY = y(sel.totalCny);

    const pickFromClientX = (clientX: number) => {
        const rect = wrapRef.current?.getBoundingClientRect();
        if (!rect || rect.width === 0) return;
        const localX = ((clientX - rect.left) / rect.width) * width;
        const ratio = (localX - padLeft) / Math.max(1, plotW);
        const idx = Math.round(ratio * (snapshots.length - 1));
        setSelected(Math.min(Math.max(0, idx), snapshots.length - 1));
    };

    // 提示框放在选中点的另一侧，夹在卡片内，不遮挡选中点
    const tipWidth = mode === "source" ? 278 : 188;
    const tipLeft =
        mode === "source"
            ? Math.min(Math.max(2, selX - tipWidth / 2), width - tipWidth - 2)
            : selX > width / 2
              ? Math.max(2, selX - tipWidth - 14)
              : Math.min(width - tipWidth - 2, selX + 14);
    // 分来源提示框放在选中点下方，避免遮住高亮点
    const tipTop =
        mode === "source"
            ? selY + 16
            : Math.min(Math.max(2, selY - 34), height - 96);

    return (
        <div className="mt-2">
            <div
                ref={wrapRef}
                className="asset-snapshot-chart relative select-none"
                data-dragging={dragging}
                style={{ touchAction: "pan-y" }}
                role="img"
                aria-label="每日快照资产变化曲线，点按或拖动查看某天数据"
                onPointerDown={(e) => {
                    draggingRef.current = true;
                    setDragging(true);
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    pickFromClientX(e.clientX);
                }}
                onPointerMove={(e) => {
                    if (draggingRef.current) pickFromClientX(e.clientX);
                }}
                onPointerUp={() => {
                    draggingRef.current = false;
                    setDragging(false);
                }}
                onPointerCancel={() => {
                    draggingRef.current = false;
                    setDragging(false);
                }}
            >
                <svg
                    viewBox={`0 0 ${width} ${height}`}
                    className="block w-full"
                    style={{ height }}
                    aria-hidden="true"
                >
                    {/* 纵轴网格 + 刻度 */}
                    {yTicks.map((value) => (
                        <g key={value}>
                            <line
                                x1={padLeft}
                                x2={width - padRight}
                                y1={y(value)}
                                y2={y(value)}
                                stroke="currentColor"
                                strokeOpacity="0.08"
                                strokeDasharray="4 5"
                            />
                            <text
                                x={padLeft - 6}
                                y={y(value)}
                                textAnchor="end"
                                dominantBaseline="middle"
                                fontSize="10"
                                className="asset-board-faint asset-board-num"
                                fill="currentColor"
                            >
                                {fmtTick(value)}
                            </text>
                        </g>
                    ))}
                    {/* 坐标轴线 */}
                    <line
                        x1={padLeft}
                        x2={padLeft}
                        y1={padTop}
                        y2={height - padBottom}
                        stroke="currentColor"
                        strokeOpacity="0.14"
                    />
                    <line
                        x1={padLeft}
                        x2={width - padRight}
                        y1={height - padBottom}
                        y2={height - padBottom}
                        stroke="currentColor"
                        strokeOpacity="0.14"
                    />
                    {/* 横轴日期刻度 */}
                    {xTicks.map((i) => (
                        <text
                            key={i}
                            x={x(i)}
                            y={height - padBottom + 17}
                            textAnchor={
                                i === 0
                                    ? "start"
                                    : i === snapshots.length - 1
                                      ? "end"
                                      : "middle"
                            }
                            fontSize="10"
                            className="asset-board-faint asset-board-num"
                            fill="currentColor"
                        >
                            {snapshots[i].date.slice(5)}
                        </text>
                    ))}
                    {mode === "source" &&
                        sourceKeys.map((key, sourceIndex) => {
                            const upper = snapshots.map((s) =>
                                sourceKeys
                                    .slice(0, sourceIndex + 1)
                                    .reduce(
                                        (sum, k) =>
                                            sum + (s.bySource?.[k] ?? 0),
                                        0,
                                    ),
                            );
                            const lower = snapshots.map((s) =>
                                sourceKeys
                                    .slice(0, sourceIndex)
                                    .reduce(
                                        (sum, k) =>
                                            sum + (s.bySource?.[k] ?? 0),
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
                            <path d={area} fill="#3d3d3d" fillOpacity="0.10" />
                            <path
                                d={line}
                                fill="none"
                                stroke="#3d3d3d"
                                strokeWidth="2.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                className="dark:stroke-[#8a8a8a]"
                            />
                        </>
                    )}
                    {/* 选中日引导线 + 高亮点 */}
                    <line
                        className="asset-snapshot-guide"
                        x1={selX}
                        x2={selX}
                        y1={padTop}
                        y2={height - padBottom}
                        stroke="currentColor"
                        strokeOpacity="0.35"
                        strokeDasharray="3 4"
                    />
                    <circle
                        className="asset-snapshot-point"
                        cx={selX}
                        cy={selY}
                        r="5"
                        fill="#c4122f"
                        stroke="white"
                        strokeWidth="2"
                    />
                </svg>

                {/* 选中日提示框 */}
                <div
                    className="asset-board-card asset-snapshot-tooltip pointer-events-none absolute z-10 px-3 py-2.5"
                    style={{
                        left: tipLeft,
                        top: tipTop,
                        width: tipWidth,
                        borderRadius: 10,
                    }}
                >
                    <div className="text-[11px] asset-board-faint">
                        {sel.date}
                        {selIndex === snapshots.length - 1 ? " · 最新" : ""}
                    </div>
                    <div className="asset-board-num asset-board-ink mt-0.5 text-[15px] font-semibold whitespace-nowrap">
                        ¥{hideAmounts ? "••••••" : fmtMoney(sel.totalCny)}
                    </div>
                    {selChange !== null ? (
                        <div
                            className={`asset-board-num mt-0.5 text-[11px] whitespace-nowrap ${
                                selChange > 0
                                    ? "asset-board-up"
                                    : selChange < 0
                                      ? "asset-board-down"
                                      : "asset-board-faint"
                            }`}
                        >
                            较前一天{" "}
                            {selChange > 0 ? "+" : selChange < 0 ? "−" : ""}¥
                            {hideAmounts
                                ? "••••"
                                : fmtMoney(Math.abs(selChange))}
                            {selChangePct !== null &&
                                ` (${selChangePct > 0 ? "+" : ""}${selChangePct.toFixed(2)}%)`}
                        </div>
                    ) : (
                        <div className="mt-0.5 text-[11px] asset-board-faint">
                            区间首日
                        </div>
                    )}
                    {mode === "source" && selSources.length > 0 && (
                        <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 border-t asset-board-line pt-2 text-[11px] asset-board-muted">
                            {selSources.map(([key, value]) => (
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
                                    <span className="shrink-0 whitespace-nowrap">
                                        {sourceName(key)}
                                    </span>
                                    <span className="asset-board-num ml-auto shrink-0">
                                        {hideAmounts
                                            ? "••••"
                                            : `¥${fmtMoney(value, 0)}`}
                                    </span>
                                </span>
                            ))}
                        </div>
                    )}
                </div>
            </div>
            {mode === "source" && (
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1.5 text-[11px] asset-board-muted">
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
