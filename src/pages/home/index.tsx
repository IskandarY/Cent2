import dayjs from "dayjs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useShallow } from "zustand/shallow";
import { StorageAPI } from "@/api/storage";
import { fmtMoney, isPendingBill, summarizeAssets } from "@/asset-board";
import CloudLoopIcon from "@/assets/icons/cloud-loop.svg?react";
import AnimatedNumber from "@/components/animated-number";
import { showBookGuide } from "@/components/book/util";
import { HintTooltip } from "@/components/hint";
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
    const showAssets = usePreferenceStore(
        useShallow((state) => state.showAssetsInLedger),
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
    const assetData = useLedgerStore(
        useShallow((state) => state.infos?.meta.assets),
    );
    const assetSummary = useMemo(() => summarizeAssets(assetData), [assetData]);
    const pendingCount = useMemo(
        () => bills.filter(isPendingBill).length,
        [bills],
    );
    const [currentDate, setCurrentDate] = useState(dayjs());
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
    return (
        <div className="w-full h-full p-3 flex flex-col overflow-hidden page-show">
            <div className="flex flex-wrap flex-col w-full gap-2">
                <div
                    data-today-overview
                    className="relative h-20 w-full flex justify-end rounded-[14px] sm:flex-1 p-4 text-white shadow-[0_10px_28px_rgb(22_40_63/0.22)] bg-[linear-gradient(135deg,#16283f,#274a73)] dark:bg-[linear-gradient(135deg,#1b293c,#16202f)] dark:border dark:border-white/10"
                >
                    <span className="absolute top-2.5 left-4 cent-serif font-semibold">
                        {denseDate(currentDate)}
                    </span>
                    <AnimatedNumber
                        value={currentDateAmount}
                        className="font-bold text-4xl cent-num"
                    />
                    {currentBook && (
                        <button
                            type="button"
                            className="absolute bottom-2.5 left-4 text-xs text-white/65 flex items-center gap-1 cursor-pointer"
                            onClick={() => {
                                showBookGuide();
                            }}
                        >
                            <i className="icon-[mdi--book]"></i>
                            {currentBook.name}
                        </button>
                    )}
                    <button
                        type="button"
                        className="absolute bottom-2.5 right-4 text-xs text-white/80 cursor-pointer cent-num"
                        onClick={() => navigate("/assets")}
                    >
                        总资产 ¥{fmtMoney(assetSummary.totalCny)}
                        {pendingCount > 0 && ` · 待整理 ${pendingCount}`}
                    </button>
                </div>
            </div>
            <div className="flex justify-between items-center pl-7 pr-5 py-1 h-8 text-muted-foreground">
                <button
                    className="cursor-pointer flex items-center"
                    type="button"
                    onClick={() => {
                        if (loading) {
                            return;
                        }
                        useLedgerStore.getState().initCurrentBook();
                    }}
                >
                    <div className={cn("opacity-0", loading && "opacity-100")}>
                        <Loading className="[&_i]:size-[18px]" />
                    </div>
                </button>
                <HintTooltip
                    persistKey={"cloudSyncHintShows"}
                    content={"等待云同步完成后，其他设备即可获取最新的账单数据"}
                >
                    <button
                        type="button"
                        className="cursor-pointer flex items-center"
                        onClick={() => {
                            StorageAPI.toSync();
                        }}
                    >
                        {sync === "syncing" ? (
                            <CloudLoopIcon width={18} height={18} />
                        ) : (
                            <i
                                className={cn(syncIconClassName, "size-[18px]")}
                            ></i>
                        )}
                    </button>
                </HintTooltip>
            </div>
            <div className="flex-1 translate-0 pb-[10px] overflow-hidden cent-card px-1">
                <div className="w-full h-full">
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
                            showAssets={showAssets}
                        />
                    ) : (
                        <div className="text-xs p-4 text-center">
                            {t("nothing-here-add-one-bill")}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
