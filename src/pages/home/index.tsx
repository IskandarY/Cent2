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
import { denseDate } from "@/utils/time";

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
    const [currentDate, setCurrentDate] = useState(dayjs());
    const [ledgerOpen, setLedgerOpen] = useState(false);
    const ledgerRef = useRef<any>(null);

    const currentDateBills = useMemo(() => {
        const today = filterOrderedBillListByTimeRange(bills, [
            currentDate.startOf("day"),
            currentDate.endOf("day"),
        ]);
        return today;
    }, [bills, currentDate]);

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
            currentDate.subtract(6 - i, "day"),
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
        }));
    }, [bills, currentDate]);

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
            <section
                data-today-overview
                className="relative mx-auto cent-hero text-white shadow-[0_18px_40px_rgb(15_118_110/0.28)] [&_.text-muted-foreground]:text-white/60 w-full max-w-[680px] shrink-0 overflow-hidden rounded-[24px] p-4"
            >
                <div className="pointer-events-none absolute -top-20 -right-14 h-44 w-44 rounded-full bg-sky-300/10 blur-2xl dark:bg-sky-400/15" />
                <div className="pointer-events-none absolute -bottom-24 left-10 h-40 w-40 rounded-full bg-slate-300/10 blur-2xl dark:bg-slate-400/10" />
                <div className="relative flex items-start justify-between gap-4">
                    <div className="min-w-0">
                        <div className="text-[24px] leading-tight font-bold tracking-[-0.04em]">
                            今天
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                            {denseDate(currentDate)}
                            {currentBook && ` · ${currentBook.name}`}
                            <button
                                type="button"
                                aria-label={`${syncText}，点按同步`}
                                className="cent-island ml-2 inline-flex h-6 max-w-full cursor-pointer items-center gap-1.5 rounded-full px-2 align-middle text-[10px] font-medium transition-transform duration-200 active:scale-95"
                                onClick={() => {
                                    StorageAPI.toSync();
                                }}
                            >
                                <span
                                    className={cn(
                                        "h-2 w-2 shrink-0 rounded-full",
                                        sync === "success" &&
                                            "bg-emerald-400 shadow-[0_0_0_5px_rgb(52_211_153/0.16)]",
                                        sync === "syncing" &&
                                            "animate-pulse bg-sky-300 shadow-[0_0_0_5px_rgb(125_211_252/0.16)]",
                                        sync === "wait" && "bg-amber-300",
                                        sync !== "success" &&
                                            sync !== "syncing" &&
                                            sync !== "wait" &&
                                            "bg-rose-400",
                                    )}
                                />
                                <span className="truncate">
                                    {syncText}
                                    {pendingCount > 0 &&
                                        ` · 待整理 ${pendingCount}`}
                                </span>
                                {sync === "syncing" ? (
                                    <CloudLoopIcon width={16} height={16} />
                                ) : (
                                    <i
                                        className={cn(
                                            syncIconClassName,
                                            "size-4",
                                        )}
                                    ></i>
                                )}
                            </button>
                        </div>
                    </div>
                    {currentBook && (
                        <button
                            type="button"
                            aria-label="切换账本"
                            className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-white/70 bg-white/55 px-3 py-1.5 text-xs font-medium shadow-sm transition-transform duration-200 active:scale-95 dark:border-white/15 dark:bg-white/10"
                            onClick={() => {
                                showBookGuide();
                            }}
                        >
                            <i className="icon-[mdi--book-outline] size-4"></i>
                            账本
                        </button>
                    )}
                </div>
                <div className="relative mt-3 flex items-end justify-between gap-4">
                    <div className="min-w-0">
                        <div className="text-xs font-medium text-muted-foreground">
                            今日收支
                        </div>
                        <AnimatedNumber
                            value={currentDateAmount}
                            className="cent-num block truncate text-[34px] leading-[1.05] font-extrabold tracking-[-0.055em]"
                        />
                    </div>
                    {pendingCount > 0 ? (
                        <button
                            type="button"
                            className="cent-num shrink-0 cursor-pointer rounded-full bg-[#17263f] px-3.5 py-2 text-xs font-semibold text-white shadow-[0_10px_24px_rgb(23_38_63/0.28)] transition-transform duration-200 active:scale-95 dark:bg-[#eef4ff] dark:text-[#14213a]"
                            onClick={() => navigate("/assets")}
                        >
                            待整理 {pendingCount}
                        </button>
                    ) : (
                        <div className="shrink-0 rounded-full border border-white/70 bg-white/45 px-3 py-1.5 text-xs text-muted-foreground dark:border-white/15 dark:bg-white/10">
                            {currentDateBills.length} 笔
                        </div>
                    )}
                </div>
                <div className="relative mt-4 grid grid-cols-3 gap-2">
                    {[
                        ["今日笔数", `${currentDateBills.length} 笔`],
                        ["待整理", `${pendingCount} 笔`],
                        ["账本", currentBook?.name ?? "—"],
                    ].map(([label, value]) => (
                        <div
                            key={label}
                            className="home-tile rounded-[16px] bg-white/12 px-3 py-2.5"
                        >
                            <div className="text-[11px] text-muted-foreground">
                                {label}
                            </div>
                            <div className="cent-num mt-0.5 truncate text-sm font-semibold">
                                {value}
                            </div>
                        </div>
                    ))}
                </div>
                <div className="relative mt-2 rounded-[16px] bg-white/12 px-3 py-2.5">
                    <div className="flex items-baseline justify-between">
                        <span className="text-[11px] text-muted-foreground">
                            近 7 天支出
                        </span>
                        <span className="cent-num text-[11px] text-muted-foreground">
                            合计{" "}
                            {amountToNumber(
                                last7.reduce((a, d) => a + d.value, 0),
                            )}
                        </span>
                    </div>
                    <div className="mt-1.5 flex h-8 items-end gap-1.5">
                        {last7.map((d, i) => (
                            <div
                                key={i}
                                className="flex flex-1 flex-col items-center gap-1"
                            >
                                <div
                                    className={
                                        i === 6
                                            ? "w-full rounded-full bg-[#17263f] dark:bg-[#eef4ff]"
                                            : "w-full rounded-full bg-slate-300/80 dark:bg-white/25"
                                    }
                                    style={{
                                        height: `${Math.max(3, (d.height / 100) * 28)}px`,
                                    }}
                                />
                                <span className="text-[9px] leading-none text-muted-foreground">
                                    {d.label}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            <div className="mx-auto mt-3 flex w-full max-w-[680px] shrink-0 items-center justify-between px-1.5">
                <h2 className="text-[15px] font-bold tracking-[-0.02em]">
                    流水
                </h2>
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        aria-label="展开流水"
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-[background-color,color,transform] duration-200 hover:bg-white/55 hover:text-foreground active:scale-95 dark:hover:bg-white/10"
                        onClick={() => setLedgerOpen(true)}
                    >
                        <i className="icon-[mdi--arrow-expand] size-[18px]"></i>
                    </button>
                    <button
                        type="button"
                        aria-label="刷新账单"
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-[background-color,color,transform] duration-200 hover:bg-white/55 hover:text-foreground active:scale-95 dark:hover:bg-white/10"
                        onClick={() => {
                            if (loading) {
                                return;
                            }
                            useLedgerStore.getState().initCurrentBook();
                        }}
                    >
                        {loading ? (
                            <Loading className="[&_i]:size-[18px]" />
                        ) : (
                            <i className="icon-[mdi--refresh] size-[18px]"></i>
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
                <div className="fixed inset-0 z-50 flex flex-col bg-[#f7f3ea] p-3 pb-[calc(5.6rem+env(safe-area-inset-bottom))] dark:bg-[#0a0a0a]">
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
