import dayjs from "dayjs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useShallow } from "zustand/shallow";
import { StorageAPI } from "@/api/storage";
import { isPendingBill } from "@/asset-board";
import CloudLoopIcon from "@/assets/icons/cloud-loop.svg?react";
import AnimatedNumber from "@/components/animated-number";
import { showBookGuide } from "@/components/book/util";
import Ledger from "@/components/ledger";
import Loading from "@/components/loading";
import { amountToNumber } from "@/ledger/bill";
import { useIntl } from "@/locale";
import { useBookStore } from "@/store/book";
import { useLedgerStore } from "@/store/ledger";
import { usePreferenceStore } from "@/store/preference";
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
        <div className="page-show flex h-full w-full flex-col overflow-hidden px-3 pt-3 pb-[calc(5.6rem+env(safe-area-inset-bottom))] sm:pb-3">
            <div className="mx-auto flex w-full max-w-[680px] shrink-0 items-end justify-between gap-4 px-1">
                <div className="min-w-0">
                    <div className="text-[11px] font-semibold tracking-[0.18em] text-muted-foreground">
                        {today.format("M月D日")} · 周
                        {"日一二三四五六"[today.day()]}
                    </div>
                    <h1 className="cent-serif mt-0.5 text-[27px] leading-tight font-bold">
                        记账
                    </h1>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1.5">
                    {currentBook && (
                        <button
                            type="button"
                            aria-label="切换账本"
                            className="cent-card flex cursor-pointer items-center gap-1.5 !rounded-full px-3 py-1.5 text-xs font-medium transition-transform duration-200 active:scale-95"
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
                            "inline-flex cursor-pointer items-center gap-1.5 px-1 text-[11px] text-muted-foreground transition-transform duration-200 active:scale-95",
                            sync === "failed" &&
                                "rounded-full bg-[#b0563f]/15 px-2.5 py-1 font-semibold text-[#b0563f]",
                        )}
                        onClick={() => {
                            StorageAPI.toSync();
                        }}
                    >
                        <span
                            className={cn(
                                "h-2 w-2 shrink-0 rounded-full",
                                sync === "success" && "bg-[#4e7a6b]",
                                sync === "syncing" &&
                                    "animate-pulse bg-[#c2a15c]",
                                sync === "wait" && "bg-[#c2a15c]",
                                sync !== "success" &&
                                    sync !== "syncing" &&
                                    sync !== "wait" &&
                                    "bg-[#c97b63]",
                            )}
                        />
                        {syncText}
                        {sync === "syncing" ? (
                            <CloudLoopIcon width={14} height={14} />
                        ) : (
                            <i className={cn(syncIconClassName, "size-3.5")}></i>
                        )}
                    </button>
                </div>
            </div>

            <section
                data-today-overview
                className="cent-hero mx-auto mt-3 flex w-full max-w-[680px] shrink-0 items-end justify-between gap-4 rounded-[22px] px-5 py-4"
            >
                <div className="min-w-0">
                    <div className="text-[11px] font-medium tracking-[0.1em] opacity-65">
                        本月支出
                    </div>
                    <div className="cent-num mt-1 flex items-baseline gap-0.5 text-[31px] leading-[1.05] font-bold tracking-[-0.03em]">
                        <span className="text-[22px]">¥</span>
                        <AnimatedNumber value={monthExpense} showSign={false} />
                    </div>
                </div>
                <div className="cent-num shrink-0 text-right text-xs leading-6 opacity-90">
                    <div>
                        今日{" "}
                        <span className="text-[15px] font-semibold">
                            {currentDateAmount > 0 ? "+" : ""}
                            {currentDateAmount.toFixed(2)}
                        </span>
                    </div>
                    <div>{currentDateBills.length} 笔</div>
                </div>
            </section>

            <div className="mx-auto mt-2.5 grid w-full max-w-[680px] shrink-0 grid-cols-[1fr_1.35fr] gap-2.5">
                <button
                    type="button"
                    className="cent-card cursor-pointer p-3.5 text-left transition-transform duration-200 active:scale-[0.98]"
                    onClick={() => {
                        if (pendingCount > 0) {
                            navigate("/assets");
                        }
                    }}
                >
                    <div className="text-[11px] tracking-[0.06em] text-muted-foreground">
                        待整理
                    </div>
                    <div className="cent-num mt-1 text-xl font-bold">
                        {pendingCount} 笔
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                        {pendingCount > 0 ? "点按查看" : "今晚小白整理"}
                    </div>
                </button>
                <div className="cent-card p-3.5">
                    <div className="cent-num text-[11px] tracking-[0.06em] text-muted-foreground">
                        近 7 天支出 · 合计{" "}
                        {amountToNumber(
                            last7.reduce((a, d) => a + d.value, 0),
                        ).toFixed(2)}
                    </div>
                    <div className="mt-2 flex h-10 items-end gap-[7px]">
                        {last7.map((d, i) => (
                            <div
                                key={i}
                                className="flex flex-1 flex-col items-center justify-end gap-1 self-stretch"
                            >
                                <div
                                    className={cn(
                                        "w-full max-w-[26px] rounded-[4px]",
                                        i === 6
                                            ? "bg-[#c2a15c]"
                                            : d.isMax
                                              ? "bg-[#4e7a6b]"
                                              : "bg-[#b9c4b8] dark:bg-[#3d4a42]",
                                    )}
                                    style={{
                                        height: `${Math.max(3, (d.height / 100) * 30)}px`,
                                    }}
                                />
                                <span className="text-[10px] leading-none text-muted-foreground">
                                    {d.label}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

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

            <div className="cent-card mx-auto mt-1 min-h-0 w-full max-w-[680px] flex-1 translate-0 overflow-hidden px-1.5 py-1">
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
                <div className="fixed inset-0 z-50 flex flex-col bg-[#f3efe7] p-3 pb-[calc(5.6rem+env(safe-area-inset-bottom))] dark:bg-[#131714]">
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
                    <div className="cent-card mx-auto mt-1 min-h-0 w-full max-w-[680px] flex-1 overflow-hidden px-1.5 py-1">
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
