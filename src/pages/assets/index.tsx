import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/shallow";
import {
    ASSET_SOURCES,
    fmtMoney,
    holdingValueNative,
    isPendingBill,
    KIND_LABELS,
    PENDING_TAG_ID,
    parseAssetImport,
    sourceName,
    summarizeAssets,
    todayStr,
    withTodaySnapshot,
} from "@/asset-board";
import { amountToNumber } from "@/ledger/bill";
import type { AssetData, AssetHolding } from "@/ledger/type";
import { useCurrencyStore } from "@/store/currency";
import { useLedgerStore } from "@/store/ledger";
import { cn } from "@/utils";

const FIAT_SUGGEST = ["USD", "SGD", "GBP", "HKD", "EUR", "JPY", "AUD", "CAD"];

type Draft = Partial<AssetHolding> & { name: string; source: string };

const emptyDraft = (): Draft => ({
    name: "",
    source: "yunshanfu",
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
    const fileRef = useRef<HTMLInputElement>(null);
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
        if (!draft?.name.trim()) return;
        const holding: AssetHolding = {
            id: draft.id ?? `h-${Date.now()}`,
            source: draft.source,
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
    const fxCurrencies = Array.from(
        new Set([
            ...summary.byCurrency.map((c) => c.currency),
            "USD",
            "SGD",
            "GBP",
            "USDT",
        ]),
    ).filter((c) => c !== "CNY");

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
                className="border rounded px-2 py-1.5 text-sm bg-background"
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
        <div className="w-full h-full overflow-y-auto page-show pb-24">
            <div className="max-w-[640px] mx-auto p-3 flex flex-col gap-3">
                {/* 总资产 */}
                <div className="rounded-xl border bg-card p-4 text-card-foreground">
                    <div className="flex items-baseline justify-between">
                        <span className="text-lg font-semibold">总资产</span>
                        <span className="text-xs text-muted-foreground">
                            {todayStr()}
                        </span>
                    </div>
                    <div className="text-3xl font-bold mt-1">
                        ¥{fmtMoney(summary.totalCny)}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        {summary.byCurrency.map((c) => (
                            <span key={c.currency}>
                                {c.currency} {fmtMoney(c.native)}
                                {c.currency !== "CNY" &&
                                    (c.fxMissing
                                        ? "（缺汇率，未折算）"
                                        : ` ≈ ¥${fmtMoney(c.cny)}`)}
                                {summary.totalCny > 0 &&
                                    ` · ${((c.cny / summary.totalCny) * 100).toFixed(1)}%`}
                            </span>
                        ))}
                        {summary.byCurrency.length === 0 && (
                            <span>还没有持仓，导入资产 JSON 或手动添加</span>
                        )}
                    </div>
                    <div className="mt-2 text-[11px] text-muted-foreground">
                        {summary.reconciled
                            ? "勾稽一致：币种小计 = 来源小计 = 总资产"
                            : "勾稽不一致，请检查持仓与汇率"}
                        {summary.missingFx.length > 0 &&
                            `；缺汇率：${summary.missingFx.join("、")}`}
                    </div>
                </div>

                {message && (
                    <div className="text-xs border rounded-lg bg-card px-3 py-2 text-card-foreground">
                        {message}
                    </div>
                )}

                {/* 待整理 */}
                {pending.length > 0 && (
                    <section className="border rounded-xl bg-card p-3 text-card-foreground">
                        <h2 className="font-semibold">
                            待整理（{pending.length}）
                        </h2>
                        <p className="text-xs opacity-60 mt-0.5">
                            未计入收支统计，整理后去掉「待整理」标签即入账
                        </p>
                        <div className="divide-y mt-1">
                            {pending.map((b) => (
                                <div
                                    key={b.id}
                                    className="py-2 flex items-center gap-2 text-sm"
                                >
                                    <span
                                        className={cn(
                                            "font-medium",
                                            b.type === "income"
                                                ? "text-semantic-income"
                                                : "text-semantic-expense",
                                        )}
                                    >
                                        {b.type === "income" ? "+" : "-"}
                                        {fmtMoney(amountToNumber(b.amount))}
                                    </span>
                                    <span className="flex-1 truncate opacity-80">
                                        {b.comment || "（无备注）"}
                                    </span>
                                    <button
                                        type="button"
                                        className="text-xs border rounded px-2 py-1 cursor-pointer"
                                        onClick={() => organizeBill(b.id)}
                                    >
                                        整理完成
                                    </button>
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                {/* 来源占比 */}
                <section className="border rounded-xl bg-card p-3 text-card-foreground">
                    <h2 className="font-semibold mb-2">来源占比</h2>
                    <div className="flex flex-col gap-1.5">
                        {summary.bySource.map((s) => (
                            <div
                                key={s.source}
                                className="flex items-center gap-2 text-sm"
                            >
                                <span className="w-24 shrink-0">
                                    {sourceName(s.source)}
                                </span>
                                <div className="flex-1 h-2 rounded bg-foreground/10 overflow-hidden">
                                    <div
                                        className="h-full rounded bg-chart-2"
                                        style={{
                                            width: `${summary.totalCny > 0 ? Math.max(0, (s.cny / summary.totalCny) * 100) : 0}%`,
                                        }}
                                    />
                                </div>
                                <span className="text-xs w-32 text-right">
                                    ¥{fmtMoney(s.cny)}
                                    {summary.totalCny > 0 &&
                                        ` ${((s.cny / summary.totalCny) * 100).toFixed(1)}%`}
                                </span>
                            </div>
                        ))}
                    </div>
                </section>

                {/* 快照曲线 */}
                {snapshots.length > 0 && (
                    <section className="border rounded-xl bg-card p-3 text-card-foreground">
                        <h2 className="font-semibold mb-2">每日快照</h2>
                        <div className="flex items-end gap-1 h-16">
                            {snapshots.slice(-60).map((s) => (
                                <div
                                    key={s.date}
                                    title={`${s.date} ¥${fmtMoney(s.totalCny)}`}
                                    className="flex-1 rounded-t min-w-[3px] bg-chart-2/80"
                                    style={{
                                        height: `${maxSnap > minSnap ? 15 + ((s.totalCny - minSnap) / (maxSnap - minSnap)) * 85 : 60}%`,
                                    }}
                                />
                            ))}
                        </div>
                        <div className="flex justify-between text-[11px] text-muted-foreground mt-1">
                            <span>{snapshots[0].date}</span>
                            <span>
                                最新 ¥
                                {fmtMoney(
                                    snapshots[snapshots.length - 1].totalCny,
                                )}
                            </span>
                            <span>{snapshots[snapshots.length - 1].date}</span>
                        </div>
                    </section>
                )}

                {/* 汇率 */}
                <section className="border rounded-xl bg-card p-3 text-card-foreground">
                    <h2 className="font-semibold mb-1">汇率（折人民币）</h2>
                    <p className="text-xs opacity-60 mb-2">
                        1 单位外币 = ? 人民币，可手动校准；USDT 单独币种
                    </p>
                    <div className="flex flex-col gap-2">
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

                {/* 持仓 */}
                <section className="border rounded-xl bg-card p-3 text-card-foreground">
                    <div className="flex items-center justify-between mb-2">
                        <h2 className="font-semibold">
                            持仓（{data.holdings.length}）
                        </h2>
                        <div className="flex gap-1.5 text-xs">
                            <button
                                type="button"
                                className="border rounded px-2 py-1 cursor-pointer"
                                onClick={() => setShowImport((v) => !v)}
                            >
                                导入JSON
                            </button>
                            <button
                                type="button"
                                className="border rounded px-2 py-1 cursor-pointer"
                                onClick={doExport}
                            >
                                导出JSON
                            </button>
                            <button
                                type="button"
                                className="rounded bg-primary px-2 py-1 text-primary-foreground cursor-pointer"
                                onClick={() => setDraft(emptyDraft())}
                            >
                                添加持仓
                            </button>
                        </div>
                    </div>

                    {showImport && (
                        <div className="mb-3 flex flex-col gap-2">
                            <p className="text-xs opacity-60">
                                导入会替换现有持仓（汇率合并保留）。格式：
                                {"{ holdings: [...], fxRates: {...} }"}
                                ，持仓字段
                                source/kind/code/name/quantity/manualValue/price/currency
                                等。
                            </p>
                            <textarea
                                className="border rounded p-2 text-xs h-24 bg-background"
                                placeholder="粘贴资产 JSON"
                                value={importText}
                                onChange={(e) => setImportText(e.target.value)}
                            />
                            <div className="flex gap-2 text-xs">
                                <button
                                    type="button"
                                    className="rounded bg-primary px-3 py-1.5 text-primary-foreground cursor-pointer"
                                    onClick={() => doImport(importText)}
                                >
                                    确认导入
                                </button>
                                <button
                                    type="button"
                                    className="border rounded px-3 py-1.5 cursor-pointer"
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

                    {draft && (
                        <div className="mb-3 border rounded-lg p-3 flex flex-col gap-2">
                            <div className="grid grid-cols-2 gap-2">
                                <label className="flex flex-col gap-1 text-xs opacity-80 col-span-2">
                                    名称
                                    <input
                                        className="border rounded px-2 py-1.5 text-sm bg-background"
                                        value={draft.name}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                name: e.target.value,
                                            })
                                        }
                                    />
                                </label>
                                <label className="flex flex-col gap-1 text-xs opacity-80">
                                    来源
                                    <select
                                        className="border rounded px-2 py-1.5 text-sm bg-background"
                                        value={draft.source}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                source: e.target.value,
                                            })
                                        }
                                    >
                                        {ASSET_SOURCES.map((s) => (
                                            <option key={s.key} value={s.key}>
                                                {s.name}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <label className="flex flex-col gap-1 text-xs opacity-80">
                                    类型
                                    <select
                                        className="border rounded px-2 py-1.5 text-sm bg-background"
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
                                <label className="flex flex-col gap-1 text-xs opacity-80">
                                    代码
                                    <input
                                        className="border rounded px-2 py-1.5 text-sm bg-background"
                                        value={draft.code ?? ""}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                code: e.target.value,
                                            })
                                        }
                                    />
                                </label>
                                <label className="flex flex-col gap-1 text-xs opacity-80">
                                    币种
                                    <input
                                        className="border rounded px-2 py-1.5 text-sm bg-background uppercase"
                                        value={draft.currency ?? "CNY"}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                currency: e.target.value,
                                            })
                                        }
                                    />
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
                                <label className="flex flex-col gap-1 text-xs opacity-80">
                                    价格日期
                                    <input
                                        type="date"
                                        className="border rounded px-2 py-1.5 text-sm bg-background"
                                        value={draft.priceAsOf ?? ""}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                priceAsOf: e.target.value,
                                            })
                                        }
                                    />
                                </label>
                                <label className="flex flex-col gap-1 text-xs opacity-80">
                                    渠道
                                    <input
                                        className="border rounded px-2 py-1.5 text-sm bg-background"
                                        value={draft.channel ?? ""}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                channel: e.target.value,
                                            })
                                        }
                                    />
                                </label>
                                <label className="flex flex-col gap-1 text-xs opacity-80 col-span-2">
                                    备注
                                    <input
                                        className="border rounded px-2 py-1.5 text-sm bg-background"
                                        value={draft.note ?? ""}
                                        onChange={(e) =>
                                            setDraft({
                                                ...draft,
                                                note: e.target.value,
                                            })
                                        }
                                    />
                                </label>
                                <label className="flex items-center gap-2 text-xs col-span-2">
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
                            <div className="flex gap-2 text-xs">
                                <button
                                    type="button"
                                    className="rounded bg-primary px-3 py-1.5 text-primary-foreground cursor-pointer"
                                    onClick={saveHolding}
                                >
                                    保存
                                </button>
                                <button
                                    type="button"
                                    className="border rounded px-3 py-1.5 cursor-pointer"
                                    onClick={() => setDraft(null)}
                                >
                                    取消
                                </button>
                            </div>
                        </div>
                    )}

                    {ASSET_SOURCES.map((src) => {
                        const rows = data.holdings.filter(
                            (h) => h.source === src.key,
                        );
                        if (!rows.length) return null;
                        return (
                            <div key={src.key} className="mb-2">
                                <div className="text-xs font-medium opacity-70 py-1">
                                    {src.name}
                                    <span className="opacity-60">
                                        {" "}
                                        · {src.sub}
                                    </span>
                                </div>
                                <div className="divide-y">
                                    {rows.map((h) => {
                                        const native = holdingValueNative(h);
                                        const rate =
                                            h.currency === "CNY"
                                                ? 1
                                                : (data.fxRates?.[h.currency]
                                                      ?.rateToCny ?? 0);
                                        return (
                                            <div
                                                key={h.id}
                                                className="py-2 flex items-center gap-2 text-sm"
                                            >
                                                <div className="flex-1 min-w-0">
                                                    <div className="truncate">
                                                        {h.name}
                                                        {h.code && (
                                                            <span className="opacity-50 text-xs">
                                                                {" "}
                                                                {h.code}
                                                            </span>
                                                        )}
                                                        {h.counted ===
                                                            false && (
                                                            <span className="opacity-50 text-xs">
                                                                （备忘，不计入）
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="text-[11px] opacity-55 truncate">
                                                        {KIND_LABELS[h.kind]}
                                                        {h.quantity != null &&
                                                            ` · ${h.quantity} 份`}
                                                        {h.price != null &&
                                                            ` · 价 ${h.price}${h.priceAsOf ? ` (${h.priceAsOf})` : ""}`}
                                                        {h.channel &&
                                                            ` · ${h.channel}`}
                                                        {h.note &&
                                                            ` · ${h.note}`}
                                                    </div>
                                                </div>
                                                <div className="text-right">
                                                    <div>
                                                        {h.currency}{" "}
                                                        {fmtMoney(native)}
                                                    </div>
                                                    {h.currency !== "CNY" && (
                                                        <div className="text-[11px] opacity-55">
                                                            {rate
                                                                ? `≈ ¥${fmtMoney(native * rate)}`
                                                                : "缺汇率"}
                                                        </div>
                                                    )}
                                                </div>
                                                <button
                                                    type="button"
                                                    className="text-xs border rounded px-1.5 py-1 cursor-pointer"
                                                    onClick={() =>
                                                        setDraft({ ...h })
                                                    }
                                                >
                                                    编辑
                                                </button>
                                                <button
                                                    type="button"
                                                    className="text-xs border rounded px-1.5 py-1 text-destructive cursor-pointer"
                                                    onClick={() =>
                                                        deleteHolding(h.id)
                                                    }
                                                >
                                                    删除
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}
                    {data.holdings.length === 0 && (
                        <p className="text-sm opacity-60 py-4 text-center">
                            还没有持仓。点「导入JSON」导入资产数据，或手动添加。
                        </p>
                    )}
                </section>
            </div>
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
            <span className="w-14 font-medium">{currency}</span>
            <input
                type="number"
                inputMode="decimal"
                step="any"
                className="border rounded px-2 py-1 w-32 bg-background"
                placeholder="未设置"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onBlur={() => {
                    const n = Number(value);
                    if (n > 0 && n !== rate) onSave(n);
                }}
            />
            <span className="text-xs opacity-55">
                {asOf ? `更新于 ${asOf}` : "尚未设置"}
            </span>
            {onSuggest && (
                <button
                    type="button"
                    className="text-xs border rounded px-2 py-1 cursor-pointer"
                    onClick={onSuggest}
                >
                    填参考汇率
                </button>
            )}
        </div>
    );
}
