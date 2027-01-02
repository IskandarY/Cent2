import dayjs from "dayjs";
import type { ReactNode } from "react";
import { useCreators } from "@/hooks/use-creator";
import { useUserStore } from "@/store/user";

/**
 * Vogue 风统一页眉：当前登录用户名（Didone 粗体）+ 页名（宋体），
 * 右侧年月小字，下方墨黑发丝线。不占版面，一行搞定。
 * 用户名读当前账号：用户管理里设了昵称显示昵称，否则显示账号名；
 * 换账号登录自动跟着变，不写死。
 */
export default function PageHeader({
    title,
    right,
}: {
    title: string;
    right?: ReactNode;
}) {
    const { id, name } = useUserStore();
    const creators = useCreators();
    const displayName =
        creators.find((u) => u.id === id)?.name || name || String(id ?? "");
    return (
        <div className="w-full shrink-0">
            <div className="flex items-end justify-between gap-3 px-1 pt-1.5 pb-2">
                <div className="flex min-w-0 items-baseline gap-2">
                    {displayName && (
                        <span className="vogue-didone max-w-[40vw] truncate text-[22px] leading-none font-bold">
                            {displayName}
                        </span>
                    )}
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
