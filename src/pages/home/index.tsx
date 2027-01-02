import dayjs from "dayjs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { useShallow } from "zustand/shallow";
import { StorageAPI } from "@/api/storage";
import { isPendingBill, PENDING_TAG_ID, PENDING_TAG_NAME } from "@/asset-board";
import AiReportCard from "@/components/ai-report-card";
import AnimatedNumber from "@/components/animated-number";
import { showBookGuide } from "@/components/book/util";
import Ledger from "@/components/ledger";
import Loading from "@/components/loading";
import PageHeader from "@/components/page-header";
import { amountToNumber, numberToAmount } from "@/ledger/bill";
import { useIntl } from "@/locale";
import { useBookStore } from "@/store/book";
import { useLedgerStore } from "@/store/ledger";
import { cn } from "@/utils";
import { filterOrderedBillListByTimeRange } from "@/utils/filter";

let ledgerAnimationShows = false;

export default function Page() {
    const t = useIntl();

    const { bills, loading, sync } = useLedgerStore();
    const currentBook = useBookStore(
        useShallow((state) => {
            const { currentBookId, books } = state;
            return books.find((b) => b.id === currentBookId);
        }),
    );
    const syncIconClassName =
        sync === "wait"
            ? "icon-[mdi--cloud-minus-outline]"
            : sync === "syncing"
              ? "icon-[line-md--cloud-alt-print-loop]"
              : sync === "success"
                ? "icon-[mdi--cloud-check-outline]"
                : "icon-[mdi--cloud-remove-outline] text-red-600";

    const navigate = useNavigate();
    const pendingCount = useMemo(
        () => bills.filter(isPendingBill).length,
        [bills],
    );
    const [, setCurrentDate] = useState(dayjs());
    const [ledgerOpen, setLedgerOpen] = useState(false);
    const [quickText, setQuickText] = useState("");
    const [quickSaving, setQuickSaving] = useState(false);

    // 一句话记账：原文存备注、金额自动识别、打待整理标签，晚上由小白整理分类扣款
    const saveQuick = async () => {
        const text = quickText.trim();
        if (!text || quickSaving) return;
        setQuickSaving(true);
        try {
            const matches = [
                ...text.matchAll(/(\d+(?:\.\d{1,2})?)\s*(元|块|¥)?/g),
            ].filter((m) => m[1]);
            const withUnit = matches.filter(
                (m) => m[2] || text[m.index - 1] === "¥",
            );
            const picked = withUnit.at(-1) ?? matches.at(-1);
            const amount = picked ? parseFloat(picked[1]) : 0;
            const isIncome = /收入|工资|到账|报销款/.test(text);
            const meta = useLedgerStore.getState().infos?.meta;
            if (!meta?.tags?.some((t) => t.id === PENDING_TAG_ID)) {
                await useLedgerStore.getState().updateGlobalMeta((prev) => ({
                    ...prev,
                    tags: [
                        ...(prev.tags ?? []),
                        { id: PENDING_TAG_ID, name: PENDING_TAG_NAME },
                    ],
                }));
            }
            await useLedgerStore.getState().addBill({
                type: isIncome ? "income" : "expense",
                // 待整理先归「其他」，不要默认餐饮，整理时再定分类
                categoryId: isIncome ? "other-income" : "other-expenses",
                comment: text,
                amount: numberToAmount(amount),
                time: Date.now(),
                tagIds: [PENDING_TAG_ID],
            });
            setQuickText("");
            toast.success(
                amount > 0
                    ? `已记 ¥${amount}，待整理`
                    : "已存待整理（没识别到金额）",
                { duration: 2000 },
            );
        } catch {
            toast.error("保存失败，再试一次", { duration: 2000 });
        } finally {
            setQuickSaving(false);
        }
    };
    const ledgerRef = useRef<any>(null);

    const today = useMemo(() => dayjs(), []);
    const currentDateBills = useMemo(() => {
        return filterOrderedBillListByTimeRange(bills, [
            today.startOf("day"),
            today.endOf("day"),
        ]);
    }, [bills, today]);

    const monthExpense = useMemo(() => {
        return amountToNumber(
            bills
                .filter(
                    (b) =>
                        !isPendingBill(b) &&
                        b.type !== "income" &&
                        dayjs(b.time).isSame(today, "month"),
                )
                .reduce((sum, b) => sum + Math.abs(b.amount), 0),
        );
    }, [bills, today]);

    const currentDateAmount = useMemo(() => {
        return amountToNumber(
            currentDateBills
                .filter((b) => !isPendingBill(b))
                .reduce((p, c) => {
                    return p + c.amount * (c.type === "income" ? 1 : -1);
                }, 0),
        );
    }, [currentDateBills]);

    const last7 = useMemo(() => {
        const days = Array.from({ length: 7 }, (_, i) =>
            today.subtract(6 - i, "day"),
        );
        const values = days.map((d) =>
            bills
                .filter(
                    (b) =>
                        !isPendingBill(b) &&
                        b.type !== "income" &&
                        dayjs(b.time).isSame(d, "day"),
                )
                .reduce((sum, b) => sum + Math.abs(b.amount), 0),
        );
        const max = Math.max(...values, 1);
        return days.map((d, i) => ({
            label: "日一二三四五六"[d.day()],
            value: values[i],
            height: Math.max(8, (values[i] / max) * 100),
            isMax: values[i] > 0 && values[i] === max,
        }));
    }, [bills, today]);

    const allLoaded = useRef(false);

    // 滚动时需要加载全部bills
    const onDateClick = useCallback(
        (date: dayjs.Dayjs) => {
            setCurrentDate(date);
            const index = bills.findIndex((bill) => {
                const billDate = dayjs.unix(bill.time / 1000);
                return billDate.isSame(date, "day");
            });
            if (index >= 0) {
                ledgerRef.current?.scrollToIndex(index);
            }
        },
        [bills],
    );

    const onItemShow = useCallback((index: number) => {
        if (!allLoaded.current && index >= 120) {
            useLedgerStore.getState().refreshBillList();
            allLoaded.current = true;
        }
    }, []);

    const presence = useMemo(() => {
        if (ledgerAnimationShows) {
            return false;
        }
        return true;
    }, []);

    // safari capable
    useEffect(() => {
        ledgerAnimationShows = true;
    }, []);
    const syncText =
        sync === "wait"
            ? "等待同步"
            : sync === "syncing"
              ? "正在同步"
              : sync === "success"
                ? "已同步"
                : "同步失败，点按重试";

    return (
        <div className="page-show flex h-full w-full flex-col overflow-hidden px-3 pt-3 pb-[calc(.65rem+env(safe-area-inset-bottom))] sm:pb-3">
            <div className="mx-auto w-full max-w-[680px] shrink-0">
                <PageHeader
                    title="记账"
                    right={
                        <div className="flex shrink-0 flex-col items-end gap-1">
                            {currentBook && (
                                <button
                                    type="button"
                                    aria-label="切换账本"
                                    className="flex cursor-pointer items-center gap-1.5 text-xs font-medium active:scale-95"
                                    onClick={() => {
                                        showBookGuide();
                                    }}
                                >
                                    <i className="icon-[mdi--book-outline] size-4"></i>
                                    账本 · {currentBook.name}
                                </button>
                            )}
                            <button
                                type="button"
                                aria-label={`${syncText}，点按同步`}
                                className={cn(
                                    "inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground active:scale-95",
                                    sync === "failed" &&
                                        "font-semibold text-[#c4122f]",
                                )}
                                onClick={() => {
                                    StorageAPI.toSync();
                                }}
                            >
                                <span
                                    className={cn(
                                        "h-2 w-2 shrink-0 rounded-full",
                                        sync === "success" && "bg-foreground",
                                        sync === "syncing" &&
                                            "animate-pulse bg-[#c4122f]",
                                        sync === "wait" && "bg-[#a3a3a3]",
                                        sync !== "success" &&
                                            sync !== "syncing" &&
                                            sync !== "wait" &&
                                            "bg-[#c4122f]",
                                    )}
                                />
                                {syncText}
                                <i
                                    className={cn(
                                        syncIconClassName,
                                        "size-3.5",
                                    )}
                                ></i>
                            </button>
                        </div>
                    }
                />
            </div>

            <section
                data-today-overview
                className="mx-auto mt-4 w-full max-w-[680px] shrink-0 px-1"
            >
                <div className="flex items-center justify-between">
                    <div className="vogue-serif flex items-center gap-2 text-[15px]">
                        <span className="vogue-dot" />
                        本月支出 · {today.format("MMMM").toUpperCase()}
                    </div>
                    <div className="text-[13px] text-muted-foreground">
                        {
                            bills.filter(
                                (b) =>
                                    !isPendingBill(b) &&
                                    dayjs(b.time).isSame(today, "month"),
                            ).length
                        }{" "}
                        笔
                    </div>
                </div>
                <div className="vogue-num mt-1 flex items-baseline gap-1 text-[64px] leading-[1.05] font-bold">
                    <span className="text-[40px]">¥</span>
                    <AnimatedNumber value={monthExpense} showSign={false} />
                </div>
                <div className="mt-3 grid grid-cols-3 border-y border-foreground">
                    <div className="py-2.5 pr-3">
                        <div className="text-[12px] text-muted-foreground">
                            今日
                        </div>
                        <div className="vogue-num mt-0.5 text-[19px] font-bold">
                            ¥{currentDateAmount > 0 ? "+" : ""}
                            {Math.abs(currentDateAmount).toFixed(2)}
                        </div>
                    </div>
                    <button
                        type="button"
                        className="cursor-pointer border-x border-[var(--border)] px-3 py-2.5 text-left active:scale-[0.98]"
                        onClick={() => {
                            if (pendingCount > 0) {
                                navigate("/assets");
                            }
                        }}
                    >
                        <div className="text-[12px] text-muted-foreground">
                            待整理
                        </div>
                        <div className="vogue-num mt-0.5 text-[19px] font-bold">
                            {pendingCount} 笔
                        </div>
                    </button>
                    <div className="py-2.5 pl-3">
                        <div className="text-[12px] text-muted-foreground">
                            近 7 天 · 合计
                        </div>
                        <div className="vogue-num mt-0.5 text-[19px] font-bold">
                            ¥
                            {amountToNumber(
                                last7.reduce((a, d) => a + d.value, 0),
                            ).toFixed(2)}
                        </div>
                    </div>
                </div>
                <div className="mt-2 flex h-9 items-end gap-[7px] px-0.5">
                    {last7.map((d, i) => (
                        <div
                            key={i}
                            className="flex flex-1 flex-col items-center justify-end gap-1 self-stretch"
                        >
                            <div
                                className={cn(
                                    "w-full max-w-[26px]",
                                    i === 6
                                        ? "bg-[#c4122f]"
                                        : d.isMax
                                          ? "bg-foreground"
                                          : "bg-[#c9c9c9] dark:bg-[#3d3d3d]",
                                )}
                                style={{
                                    height: `${Math.max(3, (d.height / 100) * 26)}px`,
                                }}
                            />
                            <span className="text-[10px] leading-none text-muted-foreground">
                                {d.label}
                            </span>
                        </div>
                    ))}
                </div>
                <div className="mt-3 flex w-full items-center gap-2 border border-foreground bg-[var(--cent-paper)] py-2 pr-2 pl-4">
                    <input
                        value={quickText}
                        onChange={(e) => setQuickText(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") saveQuick();
                        }}
                        placeholder="一句话记一笔，如：午饭 35"
                        aria-label="一句话记账"
                        enterKeyHint="done"
                        className="vogue-serif min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
                    />
                    <button
                        type="button"
                        aria-label="保存一句话记账"
                        disabled={!quickText.trim() || quickSaving}
                        className="vogue-serif shrink-0 cursor-pointer bg-foreground px-4 py-1.5 text-[14px] font-bold text-background transition-opacity disabled:opacity-35"
                        onClick={saveQuick}
                    >
                        {quickSaving ? "保存中" : "保存"}
                    </button>
                </div>
                <AiReportCard page="ledger" className="mt-3" />
            </section>

            <div className="mx-auto mt-3 flex w-full max-w-[680px] shrink-0 items-center justify-between px-1.5">
                <h2 className="cent-serif text-[17px] font-bold">流水</h2>
                <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <button
                        type="button"
                        aria-label="展开流水"
                        className="cursor-pointer rounded-full px-2 py-1.5 transition-transform duration-200 active:scale-95"
                        onClick={() => setLedgerOpen(true)}
                    >
                        展开全部
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                        type="button"
                        aria-label="刷新账单"
                        className="flex cursor-pointer items-center rounded-full px-2 py-1.5 transition-transform duration-200 active:scale-95"
                        onClick={() => {
                            if (loading) {
                                return;
                            }
                            useLedgerStore.getState().initCurrentBook();
                        }}
                    >
                        {loading ? (
                            <Loading className="[&_i]:size-3.5" />
                        ) : (
                            "刷新"
                        )}
                    </button>
                </div>
            </div>

            <div className="mx-auto mt-1 min-h-0 w-full max-w-[680px] flex-1 translate-0 overflow-hidden border-t border-[var(--border)] px-1.5 py-1">
                <div className="h-full w-full">
                    {bills.length > 0 ? (
                        <Ledger
                            ref={ledgerRef}
                            bills={bills}
                            className={cn(bills.length > 0 && "relative")}
                            enableDivideAsOrdered
                            showTime
                            onItemShow={onItemShow}
                            onVisibleDateChange={setCurrentDate}
                            onDateClick={onDateClick}
                            presence={presence}
                        />
                    ) : (
                        <div className="p-8 text-center text-sm text-muted-foreground">
                            {t("nothing-here-add-one-bill")}
                        </div>
                    )}
                </div>
            </div>

            {ledgerOpen && (
                <div className="fixed inset-0 z-50 flex flex-col bg-background p-3 pb-[calc(6.4rem+env(safe-area-inset-bottom))] ">
                    <div className="mx-auto flex w-full max-w-[680px] items-center justify-between px-1.5 py-1">
                        <h2 className="text-[15px] font-bold">流水</h2>
                        <button
                            type="button"
                            aria-label="收起流水"
                            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground active:scale-95"
                            onClick={() => setLedgerOpen(false)}
                        >
                            <i className="icon-[mdi--close] size-5"></i>
                        </button>
                    </div>
                    <div className="mx-auto mt-1 min-h-0 w-full max-w-[680px] flex-1 overflow-hidden px-1.5 py-1">
                        <Ledger
                            bills={bills}
                            enableDivideAsOrdered
                            showTime
                            onItemShow={onItemShow}
                            onVisibleDateChange={setCurrentDate}
                            onDateClick={onDateClick}
                            presence={false}
                        />
                    </div>
                </div>
            )}
        </div>
    );
}
