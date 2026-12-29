import { motion, useReducedMotion } from "motion/react";
import { useMemo } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router";
import ComplexAddButton from "./add-button";
import { goAddBill } from "./bill-editor";
import { showSettings } from "./settings";

type TabPath = "/" | "/stat" | "/assets";

export default function Navigation() {
    const location = useLocation();
    const navigate = useNavigate();
    const reduceMotion = useReducedMotion();

    const currentTab = useMemo(() => {
        return ["/stat", "/", "/assets"].find((x) => location.pathname === x);
    }, [location.pathname]);

    const capsuleTransition = reduceMotion
        ? { duration: 0 }
        : {
              type: "spring" as const,
              stiffness: 260,
              damping: 22,
              mass: 0.85,
          };

    const tabButton = (value: TabPath, label: string, iconClass: string) => {
        const active = currentTab === value;
        return (
            <button
                type="button"
                aria-label={label}
                aria-current={active ? "page" : undefined}
                className={`relative flex h-full min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full px-1 transition-[color,transform] duration-200 active:scale-95 sm:h-14 sm:w-full sm:flex-none ${
                    active
                        ? "text-[#111111]"
                        : "text-muted-foreground hover:text-foreground"
                }`}
                onClick={() => navigate(value)}
            >
                {active && (
                    <motion.span
                        layoutId="cent-bottom-nav-capsule"
                        className="absolute inset-0 rounded-full bg-[var(--cent-accent)] shadow-[0_10px_24px_rgb(23_38_63/0.28)]"
                        transition={capsuleTransition}
                    />
                )}
                <i className={`relative z-10 ${iconClass} size-5`}></i>
                <span className="relative z-10 text-[10px] leading-none font-medium">
                    {label}
                </span>
            </button>
        );
    };

    return createPortal(
        <nav
            aria-label="主导航"
            className="cent-glass fixed right-3 bottom-[calc(.65rem+env(safe-area-inset-bottom))] left-3 z-[3] grid h-[68px] grid-cols-5 items-center gap-1 sm:flex rounded-[999px] p-1.5 sm:top-1/2 sm:right-auto sm:bottom-auto sm:left-[calc(.75rem+env(safe-area-inset-left))] sm:h-auto sm:w-[72px] sm:-translate-y-1/2 sm:flex-col sm:rounded-[36px] sm:p-2"
        >
            {tabButton("/assets", "资产", "icon-[mdi--wallet-outline]")}
            {tabButton("/", "记账", "icon-[mdi--format-align-center]")}
            <div className="flex min-w-0 items-center justify-center">
                <ComplexAddButton
                    onClick={() => {
                        goAddBill();
                    }}
                />
            </div>
            {tabButton("/stat", "统计", "icon-[mdi--chart-box-outline]")}
            <button
                type="button"
                aria-label="设置"
                className="relative flex h-full min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full px-1 text-muted-foreground transition-[color,transform] duration-200 hover:text-foreground active:scale-95 sm:h-14 sm:w-full sm:flex-none"
                onClick={() => {
                    showSettings();
                }}
            >
                <i className="icon-[mdi--more-horiz] size-5"></i>
                <span className="text-[10px] leading-none font-medium">
                    设置
                </span>
            </button>
        </nav>,
        document.body,
    );
}
