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
                "h-14 w-14 shrink-0 rounded-full bg-[var(--cent-hero)] text-white ring-4 ring-white/45 shadow-[0_14px_32px_rgb(23_38_63/0.36)] flex items-center justify-center cursor-pointer transform transition-transform duration-200 hover:scale-105 active:scale-95 dark:bg-[var(--cent-hero)] dark:text-white dark:ring-white/10 sm:my-1",
                className,
            )}
            {...props}
        >
            {children}
        </button>
    );
}
