import dayjs from "dayjs";
import type { ReactNode } from "react";

/**
 * Vogue 风统一页眉：用户名 yo（Didone 粗体）+ 红点 + 页名（宋体），
 * 右侧年月小字，下方墨黑发丝线。不占版面，一行搞定。
 */
export default function PageHeader({
    title,
    right,
}: {
    title: string;
    right?: ReactNode;
}) {
    return (
        <div className="w-full shrink-0">
            <div className="flex items-end justify-between gap-3 px-1 pt-1.5 pb-2">
                <div className="flex min-w-0 items-baseline gap-2">
                    <span className="vogue-didone relative text-[22px] leading-none font-bold">
                        yo
                        <span className="vogue-dot absolute -top-0.5 -right-2.5" />
                    </span>
                    <h1 className="vogue-serif truncate text-[19px] leading-none font-bold">
                        {title}
                    </h1>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    {right ?? (
                        <span className="vogue-didone text-[13px] text-muted-foreground">
                            {dayjs().format("YYYY · MM")}
                        </span>
                    )}
                </div>
            </div>
            <div className="h-px bg-foreground" />
        </div>
    );
}
