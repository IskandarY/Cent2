import { useIntl } from "@/locale";
import { cn } from "@/utils";
import { toFixed, toThousand } from "@/utils/number";
import Money from "../money";

export const FocusTypes = ["income", "expense", "balance"] as const;
export type FocusType = (typeof FocusTypes)[number];

export function FocusTypeSelector({
    value: focusType,
    onValueChange: setFocusType,
    money,
}: {
    value: FocusType;
    onValueChange: (v: FocusType) => void;
    money: number[];
}) {
    const t = useIntl();
    const btnClass = `cent-card cent-num min-w-0 flex-1 cursor-pointer p-3 text-left transition-all duration-200 active:scale-[0.98]`;
    const selectedClass = `ring-2 ring-[#4e7a6b]/70 dark:ring-[#7fa893]/70`;
    return (
        <div className="flex w-full max-w-[600px] items-stretch gap-2.5 px-0.5">
            <button
                type="button"
                className={cn(
                    btnClass,
                    focusType === "income" && selectedClass,
                )}
                onClick={() => {
                    setFocusType("income");
                }}
            >
                <div className="text-[11px] tracking-[0.06em] text-muted-foreground">
                    {t("income")}
                </div>
                <div className="mt-1 truncate text-[17px] font-bold text-semantic-income">
                    +<Money value={money[0]} />
                </div>
            </button>
            <button
                type="button"
                className={cn(
                    btnClass,
                    focusType === "expense" && selectedClass,
                )}
                onClick={() => setFocusType("expense")}
            >
                <div className="text-[11px] tracking-[0.06em] text-muted-foreground">
                    {t("expense")}
                </div>
                <div className="mt-1 truncate text-[17px] font-bold text-semantic-expense">
                    -<Money value={money[1]} />
                </div>
            </button>
            <button
                type="button"
                className={cn(
                    btnClass,
                    focusType === "balance" && selectedClass,
                )}
                onClick={() => setFocusType("balance")}
            >
                <div className="text-[11px] tracking-[0.06em] text-muted-foreground">
                    {t("Balance")}
                </div>
                <div className="mt-1 truncate text-[17px] font-bold">
                    <Money value={money[2]} />
                </div>
            </button>
        </div>
    );
}
