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
                "h-14 w-14 shrink-0 rounded-full bg-[var(--cent-gold)] text-[#1c2420] ring-4 ring-[#f3efe7]/60 shadow-[0_14px_32px_rgb(60_50_30/0.3)] flex items-center justify-center cursor-pointer transform transition-transform duration-200 hover:scale-105 active:scale-95 dark:bg-[var(--cent-gold)] dark:text-[#1c2420] dark:ring-black/20 sm:my-1",
                className,
            )}
            {...props}
        >
            {children}
        </button>
    );
}
