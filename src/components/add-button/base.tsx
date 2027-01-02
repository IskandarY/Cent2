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
                "h-14 w-14 shrink-0 rounded-full bg-[#c4122f] text-white shadow-[0_14px_32px_rgb(196_18_47/0.35)] flex items-center justify-center cursor-pointer transform transition-transform duration-200 hover:scale-105 active:scale-95 sm:my-1",
                className,
            )}
            {...props}
        >
            {children}
        </button>
    );
}
