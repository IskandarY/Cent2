import type { ReactNode } from "react";
import { useIntl } from "@/locale";
import { cn } from "@/utils";

export default function PopupLayout({
    title,
    children,
    onBack,
    className,
    hideBack,
    right,
}: {
    title?: string | ReactNode;
    children?: ReactNode;
    onBack?: () => void;
    className?: string;
    hideBack?: boolean;
    right?: ReactNode;
}) {
    const t = useIntl();
    return (
        <div className={cn("flex-1 flex flex-col overflow-hidden", className)}>
            {(title || !hideBack || right) && (
                <div className="w-full flex items-center gap-2 px-3 pt-3 pb-2 flex-shrink-0">
                    {!hideBack && (
                        <button
                            type="button"
                            className="cent-glass flex shrink-0 cursor-pointer items-center rounded-full py-1.5 pr-3 pl-1.5 text-sm font-medium transition-transform duration-200 active:scale-95"
                            onClick={(e) => {
                                onBack?.();
                                e.stopPropagation();
                            }}
                        >
                            <div className="flex items-center justify-center">
                                <i className="icon-[mdi--chevron-left] size-5"></i>
                            </div>
                            {t("back")}
                        </button>
                    )}
                    <div className="flex min-h-10 min-w-0 flex-1 items-center justify-center truncate text-center text-[17px] font-bold tracking-[-0.025em]">
                        {title}
                    </div>
                    {right && (
                        <div className="flex shrink-0 items-center gap-1">
                            {right}
                        </div>
                    )}
                </div>
            )}
            {children}
        </div>
    );
}
