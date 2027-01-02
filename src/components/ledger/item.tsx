/** biome-ignore-all lint/suspicious/noArrayIndexKey: <explanation> */
import { useMemo } from "react";
import useCategory from "@/hooks/use-category";
import { useCreators } from "@/hooks/use-creator";
import { useCurrency } from "@/hooks/use-currency";
import { useTag } from "@/hooks/use-tag";
import { amountToNumber } from "@/ledger/bill";
import type { Bill } from "@/ledger/type";
import { useIntl } from "@/locale";
import { useUserStore } from "@/store/user";
import { cn } from "@/utils";
import { denseTime } from "@/utils/time";
import CategoryIcon from "../category/icon";
import Money from "../money";

interface BillItemProps {
    bill: Bill;
    onClick?: () => void;
    className?: string;
    showTime?: boolean;
    index?: number;
}

export default function BillItem({
    bill,
    className,
    onClick,
    showTime,
    index,
}: BillItemProps) {
    const t = useIntl();
    const { categories } = useCategory();
    const { tags: allTags } = useTag();
    const category = useMemo(
        () => categories.find((c) => c.id === bill.categoryId),
        [bill.categoryId, categories],
    );

    const { id: selfId } = useUserStore();
    const creators = useCreators();
    const creator = creators.find((c) => c.id === bill.creatorId);
    const isMe = creator?.id === selfId;
    const tags = bill.tagIds
        ?.map((id) => allTags.find((t) => t.id === id))
        .filter((v) => v !== undefined);

    const { baseCurrency, allCurrencies } = useCurrency();
    const currency =
        bill.currency?.target === baseCurrency.id
            ? undefined
            : allCurrencies.find((c) => c.id === bill.currency?.target);
    return (
        <button
            type="button"
            className={cn(
                "bill-item flex justify-between items-center gap-2 px-2 py-2.5 buttoned cursor-pointer border-b border-[var(--border)] transition-colors active:bg-muted",
                className,
            )}
            data-bill-tags={tags?.map((v) => v.name).join(" ")}
            onClick={onClick}
        >
            {/* 左侧编号 + 图标 + 信息 */}
            <div className="flex items-center overflow-hidden">
                {index !== undefined && (
                    <span className="vogue-num w-7 shrink-0 text-[13px] text-muted-foreground">
                        {String(index).padStart(2, "0")}
                    </span>
                )}
                <div className="bg-[var(--cent-paper)] border border-[var(--border)] w-[38px] h-[38px] flex-shrink-0 flex items-center justify-center text-foreground">
                    {category?.icon && <CategoryIcon icon={category.icon} />}
                </div>
                <div className="flex flex-col px-3 overflow-hidden text-left">
                    <div className="flex items-center text-[15px] gap-1.5">
                        <div className="vogue-serif flex-shrink-0 font-bold">
                            {category ? category.name : ""}
                        </div>
                        <div className="flex flex-wrap gap-x-2 gap-y-1">
                            {tags?.map((tag) => (
                                <div
                                    key={tag.id}
                                    className="text-[10px] border border-[var(--border)] text-muted-foreground flex items-center px-1.5 py-[2px] h-4"
                                >
                                    {tag.name}
                                </div>
                            ))}
                        </div>
                    </div>
                    <div className="flex text-[11px] text-muted-foreground">
                        <div>
                            {isMe ? t("me") : (creator?.name ?? "unknown-user")}
                            {showTime && ` · ${denseTime(bill.time)}`}
                        </div>
                        {bill.comment && (
                            <>
                                <div className="px-1">|</div>
                                <div className="truncate">{bill.comment}</div>
                            </>
                        )}
                    </div>
                </div>
            </div>

            {/* 金额 */}
            <div className="bill-item-tail text-right">
                <div
                    className={`text-[15px] font-bold cent-num truncate flex-shrink-0 flex flex-col items-end ${
                        bill.type === "expense"
                            ? "text-semantic-expense"
                            : bill.type === "income"
                              ? "text-semantic-income"
                              : ""
                    }`}
                >
                    <span className="flex items-baseline whitespace-nowrap">
                        {bill.type === "expense"
                            ? "-"
                            : bill.type === "income"
                              ? "+"
                              : ""}
                        <Money value={amountToNumber(bill.amount)} accurate />
                    </span>

                    {currency && (
                        <div className="text-xs">
                            {currency.symbol}
                            <Money
                                value={amountToNumber(bill.currency!.amount)}
                                accurate
                            />
                        </div>
                    )}
                </div>

            </div>
        </button>
    );
}
