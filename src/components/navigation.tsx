import { motion, useReducedMotion } from "motion/react";
import { useMemo } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router";
import ComplexAddButton from "./add-button";
import { goAddBill } from "./bill-editor";

type TabPath = "/" | "/stat" | "/assets" | "/settings";

/** 参考图式底部导航：浅灰胶囊（资产/记账/统计/设置）+ 右侧黑色圆形 + */
export default function Navigation() {
    const location = useLocation();
    const navigate = useNavigate();
    const reduceMotion = useReducedMotion();

    const currentTab = useMemo(() => {
        return ["/stat", "/", "/assets", "/settings"].find(
            (x) => location.pathname === x,
        );
    }, [location.pathname]);

    const capsuleTransition = reduceMotion
        ? { duration: 0 }
        : {
              type: "spring" as const,
              stiffness: 320,
              damping: 30,
              mass: 0.85,
          };

    const tabButton = (value: TabPath, label: string, iconClass: string) => {
        const active = currentTab === value;
        return (
            <button
                type="button"
                aria-label={label}
                aria-current={active ? "page" : undefined}
                className={`relative flex h-full min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full px-1 transition-[color,transform] duration-200 active:scale-95 ${
                    active
                        ? "text-[#111] dark:text-[#f5f5f7]"
                        : "text-[#8e8e93] hover:text-[#111] dark:hover:text-white"
                }`}
                onClick={() => navigate(value)}
            >
                {active && (
                    <motion.span
                        layoutId="cent-bottom-nav-capsule"
                        className="absolute inset-0 rounded-full bg-[#e9e9ec] dark:bg-[#3a3a3c]"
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
            className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] left-4 z-[3] mx-auto flex max-w-[620px] items-center gap-3"
        >
            <div className="flex h-[62px] flex-1 items-center gap-1 rounded-[999px] bg-[#f5f5f7]/95 p-1.5 shadow-[0_14px_36px_rgb(0_0_0/0.18)] backdrop-blur dark:bg-[#2c2c2e]/95">
                {tabButton("/assets", "资产", "icon-[mdi--wallet-outline]")}
                {tabButton("/", "记账", "icon-[mdi--format-align-center]")}
                {tabButton("/stat", "统计", "icon-[mdi--chart-box-outline]")}
                {tabButton("/settings", "设置", "icon-[mdi--cog-outline]")}
            </div>
            <ComplexAddButton
                onClick={() => {
                    goAddBill();
                }}
            />
        </nav>,
        document.body,
    );
}
