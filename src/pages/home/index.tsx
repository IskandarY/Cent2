import dayjs from "dayjs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { useShallow } from "zustand/shallow";
import { StorageAPI } from "@/api/storage";
import {
    fmtMoney,
    isPendingBill,
    PENDING_TAG_ID,
    sourceName,
    summarizeAssets,
    upcomingReminders,
} from "@/asset-board";
import { goAddBill } from "@/components/bill-editor";
import { showBillInfo } from "@/components/bill-info";
import { showBookGuide } from "@/components/book/util";
import Ledger from "@/components/ledger";
import Loading from "@/components/loading";
import NixShell, {
    NixCalendar,
    NixDrawer,
    NixDrawerActions,
    type NixMark,
} from "@/components/nix/nix-shell";
import useCategory from "@/hooks/use-category";
import { amountToNumber, numberToAmount } from "@/ledger/bill";
import { useIntl } from "@/locale";
import { useBookStore } from "@/store/book";
import { useLedgerStore } from "@/store/ledger";
import { cn } from "@/utils";
import { filterOrderedBillListByTimeRange } from "@/utils/filter";

let ledgerAnimationShows = false;

const MARK_COLORS = ["#d92b20", "#2456e6", "#0b6e4f", "#111111", "#b28200", "#7a4fa3"];

export default function Page() {
    const t = useIntl();
    const { bills, loading, sync } = useLedgerStore();
    const meta = useLedgerStore(useShallow((state) => state.infos?.meta));
    const currentBook = useBookStore(
        useShallow((state) => {
            const { currentBookId, books } = state;
            return books.find((b) => b.id === currentBookId);
        }),
    );
    const navigate = useNavigate();
    const { categories, expenses } = useCategory();
    const pendingCount = useMemo(() => bills.filter(isPendingBill).length, [bills]);
    const [, setCurrentDate] = useState(dayjs());
    const [ledgerOpen, setLedgerOpen] = useState(false);
    const [dayDrawer, setDayDrawer] = useState<string | null>(null);
    const [entryText, setEntryText] = useState("");
    const [saving, setSaving] = useState(false);
    const ledgerRef = useRef<any>(null);
    const today = useMemo(() => dayjs(), []);

    const currentDateBills = useMemo(
        () =>
            filterOrderedBillListByTimeRange(bills, [
                today.startOf("day"),
                today.endOf("day"),
            ]),
        [bills, today],
    );
    const monthBills = useMemo(
        () => bills.filter((b) => dayjs(b.time).isSame(today, "month")),
        [bills, today],
    );
    const monthExpense = useMemo(
        () =>
            amountToNumber(
                monthBills
                    .filter((b) => !isPendingBill(b) && b.type !== "income")
                    .reduce((sum, b) => sum + Math.abs(b.amount), 0),
            ),
        [monthBills],
    );
    const highest = useMemo(
        () =>
            monthBills
                .filter((b) => !isPendingBill(b) && b.type !== "income")
                .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))[0],
        [monthBills],
    );
    const last7 = useMemo(() => {
        const days = Array.from({ length: 7 }, (_, i) => today.subtract(6 - i, "day"));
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

    const categoryName = useCallback(
        (id: string) => categories.find((c) => c.id === id)?.name ?? "账单",
        [categories],
    );
    const marks = useMemo(() => {
        const map = new Map<string, NixMark>();
        for (const b of bills) {
            const date = dayjs(b.time).format("YYYY-MM-DD");
            if (map.has(date)) continue;
            const name = categoryName(b.categoryId);
            const hash = [...name].reduce((p, c) => p + c.charCodeAt(0), 0);
            map.set(date, {
                icon: name.slice(0, 1),
                color: MARK_COLORS[hash % MARK_COLORS.length],
                title: name,
            });
        }
        return map;
    }, [bills, categoryName]);

    const summary = useMemo(
        () => summarizeAssets(meta?.assets ?? { holdings: [] }),
        [meta?.assets],
    );
    const cards = useMemo(() => {
        const sources = summary.bySource.map((s) => ({
            key: s.source,
            title: sourceName(s.source),
            sub: "资产来源",
            amount: `¥${fmtMoney(s.cny)}`,
            detail: `${s.count} 条持仓 · 点开看资产`,
        }));
        return sources.length
            ? sources
            : [
                  {
                      key: "entry",
                      title: "打开即记 · 工行卡",
                      sub: `待整理 ${pendingCount}`,
                      amount: `¥${fmtMoney(monthExpense)}`,
                      detail: "本月支出 · 支出默认扣工行卡",
                  },
              ];
    }, [summary.bySource, pendingCount, monthExpense]);
    const bellCount = upcomingReminders(meta?.assets?.reminders, 30).length;

    const allLoaded = useRef(false);
    const onItemShow = useCallback((index: number) => {
        if (!allLoaded.current && index >= 120) {
            useLedgerStore.getState().refreshBillList();
            allLoaded.current = true;
        }
    }, []);
    const presence = useMemo(() => !ledgerAnimationShows, []);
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

    // 打开即记：金额+一句话，分类留空进待整理（小白每晚整理归类扣工行）
    const parsed = useMemo(() => {
        const m = entryText.match(/(\d+(?:\.\d{1,2})?)/);
        if (!m) return null;
        const amount = Number(m[1]);
        const comment = entryText.replace(m[0], "").trim();
        return amount > 0 ? { amount, comment } : null;
    }, [entryText]);
    const saveEntry = async () => {
        if (!parsed || saving) return;
        const category = expenses[0];
        if (!category) {
            goAddBill();
            return;
        }
        setSaving(true);
        try {
            await useLedgerStore.getState().addBill({
                categoryId: category.id,
                amount: numberToAmount(parsed.amount),
                comment: parsed.comment || undefined,
                type: "expense",
                time: Date.now(),
                tagIds: [PENDING_TAG_ID],
            });
            setEntryText("");
            toast.success("已记一笔，今晚整理归类", { duration: 2000 });
        } finally {
            setSaving(false);
        }
    };

    const dayBills = useMemo(
        () =>
            dayDrawer
                ? bills.filter((b) => dayjs(b.time).format("YYYY-MM-DD") === dayDrawer)
                : [],
        [bills, dayDrawer],
    );
    const [intPart, decPart] = monthExpense.toFixed(2).split(".");

    return (
        <>
            <NixShell
                bellCount={bellCount}
                onBell={() => navigate("/assets")}
                cards={cards}
                onCardClick={() => navigate("/assets")}
                sourceGrid={cards.slice(0, 4).map((c) => (
                    <button
                        key={c.key}
                        type="button"
                        className="nix-source-cell"
                        onClick={() => navigate("/assets")}
                    >
                        <span>{c.title}</span>
                        <b>{c.amount}</b>
                    </button>
                ))}
                header={
                    <div className="nix-amount-row">
                        <div className="nix-amount">
                            ¥{Number(intPart).toLocaleString("zh-CN")}
                            <span className="nix-dec">.{decPart}</span>
                        </div>
                        <div className="nix-amount-side">
                            本月支出
                            <br />
                            <b>{monthBills.filter((b) => !isPendingBill(b)).length} 笔</b>
                        </div>
                        <div className="ml-auto flex shrink-0 flex-col items-end gap-1">
                            {currentBook && (
                                <button
                                    type="button"
                                    aria-label="切换账本"
                                    className="cursor-pointer rounded-full bg-[#f5f5f7] px-3 py-1.5 text-xs font-medium active:scale-95 dark:bg-[#2c2c2e]"
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={() => showBookGuide()}
                                >
                                    账本 · {currentBook.name}
                                </button>
                            )}
                            <button
                                type="button"
                                aria-label={`${syncText}，点按同步`}
                                className={cn(
                                    "cursor-pointer px-1 text-[11px] text-[#8e8e93] active:scale-95",
                                    sync === "failed" && "font-semibold text-[#d92b20]",
                                )}
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={() => StorageAPI.toSync()}
                            >
                                {today.format("M月D日")} · {syncText}
                            </button>
                        </div>
                    </div>
                }
            >
                {/* 打开即记输入条 */}
                <div className="nix-entry-bar mt-2">
                    <input
                        aria-label="打开即记，金额加一句话"
                        placeholder="金额 + 一句话，如 午饭 32"
                        value={entryText}
                        onChange={(e) => setEntryText(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") saveEntry();
                        }}
                    />
                    <button
                        type="button"
                        className="nix-entry-save"
                        disabled={!parsed || saving}
                        onClick={saveEntry}
                    >
                        {parsed ? `保存 ¥${parsed.amount}` : "保存"}
                    </button>
                </div>
                <div className="mt-2 px-2 text-[12px] text-[#8e8e93]">
                    待整理 {pendingCount} 笔 · 支出默认扣工行卡 · 分类今晚整理
                </div>

                <NixCalendar marks={marks} onDay={setDayDrawer} />

                <button
                    type="button"
                    className="nix-insight mt-4"
                    onClick={() => (highest ? showBillInfo(highest) : goAddBill())}
                >
                    <span className="nix-insight-ic">{pendingCount > 0 ? "!" : "✓"}</span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <b className="text-[15px]">
                            {pendingCount > 0
                                ? `待整理 ${pendingCount} 笔，今晚 23:12 自动整理`
                                : "待整理 0 笔，今晚 23:12 自动整理"}
                        </b>
                        <span className="text-[12px] text-[#8e8e93]">
                            {highest
                                ? `本月最高单笔：${highest.comment || categoryName(highest.categoryId)} ¥${amountToNumber(Math.abs(highest.amount)).toFixed(2)}，点开看`
                                : pendingCount > 0
                                  ? "刚记的在待整理里，整理后计入本月支出"
                                  : "本月还没有支出，记一笔试试"}
                        </span>
                    </span>
                </button>

                <div className="mt-4 grid grid-cols-[1fr_1.35fr] gap-2.5">
                    <div className="cent-card p-3.5">
                        <div className="text-[11px] text-muted-foreground">今日</div>
                        <div className="cent-num mt-1 text-xl font-bold">
                            {currentDateBills.length} 笔
                        </div>
                        <div className="mt-0.5 text-[11px] text-muted-foreground">
                            点日历看那天账单
                        </div>
                    </div>
                    <div className="cent-card p-3.5">
                        <div className="cent-num text-[11px] text-muted-foreground">
                            近 7 天支出 · 合计{" "}
                            {amountToNumber(last7.reduce((a, d) => a + d.value, 0)).toFixed(2)}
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
                                                ? "bg-[#111] dark:bg-[#f5f5f7]"
                                                : d.isMax
                                                  ? "bg-[#d92b20]"
                                                  : "bg-[#d1d1d6] dark:bg-[#48484a]",
                                        )}
                                        style={{ height: `${Math.max(3, (d.height / 100) * 30)}px` }}
                                    />
                                    <span className="text-[10px] leading-none text-muted-foreground">
                                        {d.label}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="mt-4 flex items-center justify-between px-1">
                    <h2 className="text-[17px] font-bold">流水</h2>
                    <div className="flex items-center gap-1 text-[12px] text-[#8e8e93]">
                        <button
                            type="button"
                            aria-label="展开流水"
                            className="cursor-pointer rounded-full px-2 py-1.5 active:scale-95"
                            onClick={() => setLedgerOpen(true)}
                        >
                            展开全部
                        </button>
                        <span aria-hidden="true">·</span>
                        <button
                            type="button"
                            aria-label="刷新账单"
                            className="flex cursor-pointer items-center rounded-full px-2 py-1.5 active:scale-95"
                            onClick={() => {
                                if (!loading) useLedgerStore.getState().initCurrentBook();
                            }}
                        >
                            {loading ? <Loading className="[&_i]:size-3.5" /> : "刷新"}
                        </button>
                    </div>
                </div>
                <div className="cent-card mt-1 h-[540px] overflow-hidden px-1.5 py-1">
                    {bills.length > 0 ? (
                        <Ledger
                            ref={ledgerRef}
                            bills={bills}
                            className="relative"
                            enableDivideAsOrdered
                            showTime
                            onItemShow={onItemShow}
                            onVisibleDateChange={setCurrentDate}
                            presence={presence}
                        />
                    ) : (
                        <div className="p-8 text-center text-sm text-muted-foreground">
                            {t("nothing-here-add-one-bill")}
                        </div>
                    )}
                </div>
            </NixShell>

            <NixDrawer
                open={dayDrawer !== null}
                title={dayDrawer ? `${dayjs(dayDrawer).format("M月D日")}账单` : ""}
                tag={`${dayBills.length} 笔`}
                onClose={() => setDayDrawer(null)}
            >
                {dayBills.length === 0 ? (
                    <p className="mt-4 text-[14px] text-[#aeaeb2]">这天没有账单。</p>
                ) : (
                    <div className="mt-2 divide-y divide-white/10">
                        {dayBills.map((b) => (
                            <button
                                key={b.id}
                                type="button"
                                className="flex w-full items-center gap-3 py-3 text-left cursor-pointer"
                                onClick={() => showBillInfo(b)}
                            >
                                <span className="flex-1 min-w-0">
                                    <span className="block truncate text-[15px] font-medium">
                                        {b.comment || categoryName(b.categoryId)}
                                    </span>
                                    <span className="block text-[12px] text-[#aeaeb2]">
                                        {categoryName(b.categoryId)}
                                        {isPendingBill(b) ? " · 待整理" : ""}
                                    </span>
                                </span>
                                <b className="cent-num">
                                    {b.type === "income" ? "+" : "−"}¥
                                    {amountToNumber(Math.abs(b.amount)).toFixed(2)}
                                </b>
                            </button>
                        ))}
                    </div>
                )}
                <NixDrawerActions
                    actions={[
                        { label: "记一笔", primary: true, onClick: () => goAddBill() },
                        {
                            label: "搜索筛选",
                            onClick: () =>
                                navigate("/search", {
                                    state: {
                                        filter: dayDrawer
                                            ? {
                                                  start: dayjs(dayDrawer).startOf("day").valueOf(),
                                                  end: dayjs(dayDrawer).endOf("day").valueOf(),
                                              }
                                            : {},
                                    },
                                }),
                        },
                        { label: "全部流水", onClick: () => { setDayDrawer(null); setLedgerOpen(true); } },
                    ]}
                />
            </NixDrawer>

            {ledgerOpen && (
                <div className="fixed inset-0 z-50 flex flex-col bg-white p-3 pb-[calc(6.4rem+env(safe-area-inset-bottom))] dark:bg-[#1c1c1e]">
                    <div className="mx-auto flex w-full max-w-[680px] items-center justify-between px-1.5 py-1">
                        <h2 className="text-[15px] font-bold">流水</h2>
                        <button
                            type="button"
                            aria-label="收起流水"
                            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full active:scale-95"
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
                            presence={false}
                        />
                    </div>
                </div>
            )}
        </>
    );
}
