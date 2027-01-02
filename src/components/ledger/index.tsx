/** biome-ignore-all lint/a11y/noStaticElementInteractions: <explanation> */
/** biome-ignore-all lint/a11y/useKeyWithClickEvents: <explanation> */

import { useVirtualizer } from "@tanstack/react-virtual";
import dayjs, { type Dayjs } from "dayjs";
import {
    forwardRef,
    useEffect,
    useImperativeHandle,
    useRef,
    useState,
} from "react";
import { isPendingBill } from "@/asset-board";
import type { OutputType } from "@/database/stash";
import { amountToNumber } from "@/ledger/bill";
import type { Bill } from "@/ledger/type";
import { cn } from "@/utils";
import { denseDate } from "@/utils/time";
import { showBillInfo } from "../bill-info";
import { Checkbox } from "../ui/checkbox";
import BillItem from "./item";
import "./style.scss";

function Divider({
    date: day,
    total,
    onClick,
}: {
    date: Dayjs;
    total?: number;
    onClick?: () => void;
}) {
    return (
        <div
            className="flex items-baseline justify-between px-3 pt-3.5 pb-1 text-xs ledger-divider cursor-pointer text-muted-foreground"
            onClick={onClick}
        >
            <span>{denseDate(day)}</span>
            {total !== undefined && (
                <span className="cent-num">
                    {total > 0 ? "+" : ""}
                    {total.toFixed(2)}
                </span>
            )}
        </div>
    );
}

type LedgerRef = {
    scrollToIndex: (index: number) => void;
};

type LedgerProps = {
    bills: OutputType<Bill>[];
    /** 如果传入的列表已按时间降序，则尝试按照日期分隔 */
    enableDivideAsOrdered?: boolean;
    className?: string;
    showTime?: boolean;
    selectedIds?: string[];
    /** 是否显示列表首次出场动画 */
    presence?: boolean;
    /** 跟随页面一起滚动（祖先需带 data-page-scroll），而不是列表内部单独滚动 */
    pageScroll?: boolean;
    onSelectChange?: (id: string) => void;
    afterEdit?: (bill: Bill) => void;
    onItemShow?: (index: number) => void;
    onVisibleDateChange?: (date: Dayjs) => void;
    onDateClick?: (date: Dayjs) => void;
};

const Ledger = forwardRef<LedgerRef, LedgerProps>(
    (
        {
            bills,
            enableDivideAsOrdered,
            className,
            showTime,
            selectedIds,
            presence,
            pageScroll,
            onSelectChange,
            afterEdit,
            onItemShow,
            onVisibleDateChange,
            onDateClick,
        },
        ref,
    ) => {
        const parentRef = useRef<HTMLDivElement>(null);
        const [stickyDate, setStickyDate] = useState<Dayjs | null>(null);
        const [scrollMargin, setScrollMargin] = useState(0);

        const getScrollEl = () =>
            pageScroll
                ? parentRef.current?.closest<HTMLElement>(
                      "[data-page-scroll]",
                  )
                : parentRef.current;

        // 页面滚动模式：量出列表在页面内容中的起始偏移（上方卡片展开/收起会变）
        useEffect(() => {
            if (!pageScroll) return;
            const measure = () => {
                const el = parentRef.current;
                const scrollEl = getScrollEl();
                if (!el || !scrollEl) return;
                const margin =
                    el.getBoundingClientRect().top -
                    scrollEl.getBoundingClientRect().top +
                    scrollEl.scrollTop;
                setScrollMargin((prev) =>
                    Math.abs(prev - margin) > 1 ? margin : prev,
                );
            };
            measure();
            const ro = new ResizeObserver(measure);
            const scrollEl = getScrollEl();
            if (scrollEl) {
                for (const child of scrollEl.children) ro.observe(child);
            }
            window.addEventListener("resize", measure);
            return () => {
                ro.disconnect();
                window.removeEventListener("resize", measure);
            };
            // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [pageScroll, bills.length]);

        useImperativeHandle(ref, () => ({
            scrollToIndex: (index: number) => {
                rowVirtualizer.scrollToIndex(index);
            },
        }));

        const rowVirtualizer = useVirtualizer({
            count: bills.length,
            getScrollElement: () => getScrollEl() ?? null,
            scrollMargin: pageScroll ? scrollMargin : 0,
            // 使用一个合理的预估高度，这个值可以帮助虚拟化器在初次渲染时计算总高度
            // 它不必须非常精确，但越接近实际平均值，用户体验越好
            estimateSize: () => 54, // 假设一个合理的平均高度
            overscan: 5,
            paddingEnd: 80,
        });

        const enableSelect = selectedIds !== undefined;

        const dayTotals = (() => {
            const map = new Map<string, number>();
            if (!enableDivideAsOrdered) return map;
            for (const bill of bills) {
                if (isPendingBill(bill)) continue;
                const key = dayjs.unix(bill.time / 1000).format("YYYY-MM-DD");
                const signed =
                    bill.amount * (bill.type === "income" ? 1 : -1);
                map.set(key, (map.get(key) ?? 0) + signed);
            }
            for (const [key, value] of map) {
                map.set(key, amountToNumber(value));
            }
            return map;
        })();

        useEffect(() => {
            const el = getScrollEl();
            if (!el) return;
            const handleScroll = () => {
                const scrollTop = el.scrollTop;
                const visibleItems = rowVirtualizer.getVirtualItems();
                // 找到第一个底部超过 scrollTop 的 item，即当前顶部可见的那个
                const firstVisible = visibleItems.find(
                    (item) => item.start + item.size > scrollTop,
                );
                if (firstVisible) {
                    const firstBill = bills[firstVisible.index];
                    const curDate = dayjs.unix(firstBill.time / 1000);
                    onVisibleDateChange?.(curDate);
                    if (enableDivideAsOrdered) {
                        setStickyDate((prev) => {
                            if (prev && curDate.isSame(prev, "day"))
                                return prev;
                            return curDate;
                        });
                    }
                }
            };
            el.addEventListener("scroll", handleScroll, { passive: true });
            // 初始调用
            handleScroll();
            return () => el.removeEventListener("scroll", handleScroll);
        }, [bills, enableDivideAsOrdered, onVisibleDateChange, rowVirtualizer]);

        useEffect(() => {
            if (!presence) {
                return;
            }
            const listEl =
                parentRef.current?.querySelector<HTMLDivElement>(
                    "[data-main-ledger]",
                );
            if (!listEl) {
                return;
            }
            listEl.classList.add("animated-bill-list");
            setTimeout(() => {
                listEl.classList.remove("animated-bill-list");
            }, 1600);
        }, [presence]);

        return (
            <div
                ref={parentRef}
                className={cn("relative bill-list", className)}
                style={
                    pageScroll
                        ? { overflow: "visible" }
                        : { height: "100%", overflow: "auto" }
                }
            >
                {enableDivideAsOrdered && stickyDate && (
                    <div
                        key={stickyDate.format("YYYY-MM-DD")}
                        className="sticky top-0 z-[2] flex items-baseline justify-between px-3 py-2 text-xs ledger-divider text-muted-foreground cent-ledger-head cursor-pointer"
                        onClick={() => onDateClick?.(stickyDate)}
                    >
                        <span>{denseDate(stickyDate)}</span>
                        <span className="cent-num">
                            {(() => {
                                const total = dayTotals.get(
                                    stickyDate.format("YYYY-MM-DD"),
                                );
                                return total === undefined
                                    ? ""
                                    : `${total > 0 ? "+" : ""}${total.toFixed(2)}`;
                            })()}
                        </span>
                    </div>
                )}
                <div
                    data-main-ledger
                    className={cn(
                        enableDivideAsOrdered && "translate-x-0",
                    )}
                    style={{
                        height: `${rowVirtualizer.getTotalSize() - (pageScroll ? scrollMargin : 0)}px`,
                        width: "100%",
                        position: "relative",
                    }}
                >
                    {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                        const bill = bills[virtualRow.index];
                        const curDate = dayjs.unix(bill.time / 1000);
                        const isDivider = !enableDivideAsOrdered
                            ? undefined
                            : (() => {
                                  const lastBill = bills[virtualRow.index + 1];
                                  if (!lastBill) {
                                      return undefined;
                                  }
                                  const lastDate = dayjs.unix(
                                      lastBill.time / 1000,
                                  );
                                  const isSameDay = lastDate.isSame(
                                      curDate,
                                      "days",
                                  );
                                  if (!isSameDay) {
                                      return lastDate;
                                  }
                              })();
                        onItemShow?.(virtualRow.index);
                        return (
                            <div
                                key={virtualRow.key}
                                data-index={virtualRow.index}
                                // 这一行非常关键：将 ref={rowVirtualizer.measureElement}
                                // 传递给每个虚拟行的 DOM 元素
                                ref={rowVirtualizer.measureElement}
                                style={{
                                    position: "absolute",
                                    top: `${virtualRow.start - (pageScroll ? scrollMargin : 0)}px`,
                                    left: 0,
                                    width: "100%",
                                }}
                            >
                                <div
                                    className={`w-full flex items-center overflow-hidden ledger-item item-${virtualRow.index}`}
                                    onClick={
                                        enableSelect
                                            ? () => {
                                                  onSelectChange?.(bill.id);
                                              }
                                            : undefined
                                    }
                                >
                                    {enableSelect && (
                                        <Checkbox
                                            checked={selectedIds.includes(
                                                bill.id,
                                            )}
                                        ></Checkbox>
                                    )}
                                    <BillItem
                                        bill={bill}
                                        index={virtualRow.index + 1}
                                        className="flex-1 overflow-hidden"
                                        onClick={
                                            enableSelect
                                                ? undefined
                                                : async () => {
                                                      await showBillInfo(bill);
                                                      afterEdit?.(bill);
                                                  }
                                        }
                                        showTime={showTime}
                                    />
                                </div>
                                {isDivider && (
                                    <Divider
                                        date={isDivider}
                                        total={dayTotals.get(
                                            isDivider.format("YYYY-MM-DD"),
                                        )}
                                        onClick={() => onDateClick?.(isDivider)}
                                    />
                                )}
                                {enableDivideAsOrdered &&
                                    virtualRow.index === bills.length - 1 && (
                                        <div className="ledger-end flex items-center py-2 px-3 text-xs text-muted-foreground">
                                            The end
                                        </div>
                                    )}
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    },
);

export default Ledger;
