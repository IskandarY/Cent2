import type { HtmlHTMLAttributes, ReactNode } from "react";
import { cn } from "@/utils";

export function BaseButton({
    children,
    className,
    ...props
}: { children?: ReactNode } & HtmlHTMLAttributes<HTMLButtonElement>) {
    return (
        <button
            type="button"
            className={cn(
                "w-18 h-18 sm:w-14 sm:h-14 rounded-full bg-[#16283f] dark:bg-[#22344d] dark:border dark:border-white/15 shadow-[0_10px_28px_rgb(22_40_63/0.35)] flex items-center justify-center m-1 cursor-pointer transform transition-all hover:scale-105 active:scale-95",
                className,
            )}
            {...props}
        >
            {children}
        </button>
    );
}
