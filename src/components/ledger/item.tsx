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
import { denseTime, shortTime } from "@/utils/time";
import CategoryIcon from "../category/icon";
import SmartImage from "../image";
import Money from "../money";

interface BillItemProps {
    bill: Bill;
    onClick?: () => void;
    className?: string;
    showTime?: boolean;
    showAssets?: boolean;
}

export default function BillItem({
    bill,
    className,
    onClick,
    showTime,
    showAssets,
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
                "bill-item flex justify-between items-center px-3 py-3.5 buttoned cursor-pointer rounded-[14px] transition-colors active:bg-muted",
                className,
            )}
            data-bill-tags={tags?.map((v) => v.name).join(" ")}
            onClick={onClick}
        >
            {/* 左侧图标 + 信息 */}
            <div className="flex items-center overflow-hidden">
                <div className="rounded-full bg-muted border w-10 h-10 flex-shrink-0 flex items-center justify-center text-primary dark:text-foreground">
                    {category?.icon && <CategoryIcon icon={category.icon} />}
                </div>
                <div className="flex flex-col px-4 overflow-hidden">
                    <div className="flex text-md gap-1 h-6">
                        <div className="flex-shrink-0 font-medium">
                            {category ? category.name : ""}
                        </div>
                        <div className="flex flex-wrap gap-x-2 gap-y-1">
                            {tags?.map((tag) => (
                                <div
                                    key={tag.id}
                                    className="text-[10px] rounded-full border bg-muted text-muted-foreground flex items-center px-1.5 py-[2px] h-4"
                                >
                                    {tag.name}
                                </div>
                            ))}
                        </div>
                    </div>
                    <div className="flex text-xs text-muted-foreground">
                        <div>
                            {isMe ? t("me") : (creator?.name ?? "unknown-user")}
                        </div>
                        {bill.comment && (
                            <>
                                <div className="px-1">|</div>
                                <div className="truncate">{bill.comment}</div>
                            </>
                        )}
                    </div>
                </div>
                <div className="flex-1 flex gap-2">
                    {showAssets &&
                        bill.images?.map((img, i) => (
                            <SmartImage
                                key={i}
                                source={img}
                                alt=""
                                className="w-8 h-8 object-cover rounded data-[state=loading]:animate-pulse bg-primary/10"
                            />
                        ))}
                </div>
            </div>

            {/* 金额 */}
            <div className="bill-item-tail text-right">
                <div
                    className={`text-lg font-bold cent-num truncate flex-shrink-0 flex flex-col items-end ${
                        bill.type === "expense"
                            ? "text-semantic-expense"
                            : bill.type === "income"
                              ? "text-semantic-income"
                              : ""
                    }`}
                >
                    <Money value={amountToNumber(bill.amount)} accurate />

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

                {showTime && (
                    <div className="text-[10px] text-muted-foreground cent-num">
                        {denseTime(bill.time)}
                    </div>
                )}
            </div>
        </button>
    );
}
