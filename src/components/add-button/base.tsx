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
                "h-16 w-16 shrink-0 rounded-full bg-[#111] text-white shadow-[0_14px_32px_rgb(0_0_0/0.32)] flex items-center justify-center cursor-pointer transform transition-transform duration-200 hover:scale-105 active:scale-95 dark:bg-[#f5f5f7] dark:text-[#111]",
                className,
            )}
            {...props}
        >
            {children}
        </button>
    );
}
