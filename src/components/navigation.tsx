import dayjs from "dayjs";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router";
import { useShallow } from "zustand/shallow";
import { isPendingBill, summarizeAssets } from "@/asset-board";
import { amountToNumber } from "@/ledger/bill";
import { useLedgerStore } from "@/store/ledger";
import ComplexAddButton from "./add-button";
import { goAddBill } from "./bill-editor";

type TabPath = "/" | "/stat" | "/assets" | "/settings";

const TABS: { path: TabPath; label: string; icon: string }[] = [
    { path: "/assets", label: "资产", icon: "icon-[mdi--wallet-outline]" },
    { path: "/", label: "记账", icon: "icon-[mdi--format-align-center]" },
    { path: "/stat", label: "统计", icon: "icon-[mdi--chart-box-outline]" },
    { path: "/settings", label: "设置", icon: "icon-[mdi--more-horiz]" },
];

/**
 * Vogue 风玻璃变形导航（手机端）：
 * 展开 = 悬浮毛玻璃胶囊四页签 + 红加号悬浮右上；
 * 向下滚动收起 = 左玻璃小圆（当前页）+ 中玻璃信息胶囊 + 右红加号落回同一行；
 * 向上滚动 / 点小圆或信息胶囊展开。桌面端左侧竖排玻璃导航，不变形。
 */
export default function Navigation() {
    const location = useLocation();
    const navigate = useNavigate();
    const reduceMotion = useReducedMotion();
    const [shrunk, setShrunk] = useState(false);
    const shrunkRef = useRef(false);
    const lastScroll = useRef(new WeakMap<Element, number>());
    const scrollAccum = useRef(0);
    const lastToggleAt = useRef(0);

    const bills = useLedgerStore((state) => state.bills);
    const meta = useLedgerStore(useShallow((state) => state.infos?.meta));

    const currentTab = useMemo(
        () => TABS.find((t) => t.path === location.pathname),
        [location.pathname],
    );

    const setShrunkBoth = (v: boolean) => {
        if (shrunkRef.current === v) return;
        shrunkRef.current = v;
        lastToggleAt.current = performance.now();
        scrollAccum.current = 0;
        setShrunk(v);
    };

    // 切页回到展开态
    useEffect(() => {
        shrunkRef.current = false;
        scrollAccum.current = 0;
        setShrunk(false);
    }, [location.pathname]);

    // 监听主滚动容器：累计滚动距离迟滞触发，避免惯性回弹反复收起/展开闪烁
    useEffect(() => {
        const onScroll = (e: Event) => {
            const el = e.target as Element | Document;
            const isDoc = el instanceof Document;
            // 只认主滚动区，忽略小内嵌列表的滚动
            if (!isDoc && (el as Element).clientHeight < 320) return;
            const top = isDoc ? window.scrollY : (el as Element).scrollTop;
            if (typeof top !== "number") return;
            const key = isDoc ? document.body : (el as Element);
            const prev = lastScroll.current.get(key) ?? top;
            lastScroll.current.set(key, top);
            const delta = top - prev;
            if (top < 48) {
                setShrunkBoth(false);
                return;
            }
            // 刚切换完的冷却期内不反向触发
            if (performance.now() - lastToggleAt.current < 450) return;
            if (Math.sign(delta) !== Math.sign(scrollAccum.current)) {
                scrollAccum.current = 0;
            }
            scrollAccum.current += delta;
            if (!shrunkRef.current && top > 160 && scrollAccum.current > 56) {
                setShrunkBoth(true);
            } else if (shrunkRef.current && scrollAccum.current < -56) {
                setShrunkBoth(false);
            }
        };
        document.addEventListener("scroll", onScroll, {
            capture: true,
            passive: true,
        });
        return () =>
            document.removeEventListener("scroll", onScroll, { capture: true });
    }, []);

    const infoText = useMemo(() => {
        if (!currentTab) return "";
        const today = dayjs();
        const monthExpense = amountToNumber(
            bills
                .filter(
                    (b) =>
                        !isPendingBill(b) &&
                        b.type !== "income" &&
                        dayjs(b.time).isSame(today, "month"),
                )
                .reduce((sum, b) => sum + Math.abs(b.amount), 0),
        );
        const fmt = (v: number) =>
            `¥${Math.round(v).toLocaleString("zh-CN")}`;
        switch (currentTab.path) {
            case "/":
                return `本月 ${fmt(monthExpense)}`;
            case "/stat":
                return `本月 ${fmt(monthExpense)}`;
            case "/assets": {
                const hidden =
                    typeof localStorage !== "undefined" &&
                    localStorage.getItem("cent-assets-hide-amounts") === "1";
                if (hidden) return "金额已隐藏";
                const total = summarizeAssets(meta?.assets).totalCny;
                return total > 0 ? fmt(total) : "";
            }
            default:
                return "";
        }
    }, [bills, meta, currentTab]);

    const spring = reduceMotion
        ? { duration: 0 }
        : { type: "spring" as const, stiffness: 320, damping: 28, mass: 0.9 };

    const tabButton = (tab: (typeof TABS)[number]) => {
        const active = currentTab?.path === tab.path;
        return (
            <button
                key={tab.path}
                type="button"
                aria-label={tab.label}
                aria-current={active ? "page" : undefined}
                className={`relative flex h-full min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full px-1 transition-[color,transform] duration-200 active:scale-95 sm:h-14 sm:w-full sm:flex-none ${
                    active
                        ? "text-[var(--cent-nav-active)]"
                        : "text-muted-foreground hover:text-foreground"
                }`}
                onClick={() => navigate(tab.path)}
            >
                {active && (
                    <motion.span
                        layoutId="cent-bottom-nav-capsule"
                        className="absolute inset-0 rounded-full bg-[var(--cent-nav-capsule)]"
                        transition={spring}
                    />
                )}
                <span className="relative z-10">
                    <i className={`${tab.icon} block size-5`}></i>
                    {active && (
                        <span className="vogue-dot absolute -top-0.5 -right-2" />
                    )}
                </span>
                <span className="vogue-serif relative z-10 text-[11px] leading-none">
                    {tab.label}
                </span>
            </button>
        );
    };

    const desktopNav = (
        <nav
            aria-label="主导航"
            className="vogue-glass fixed top-1/2 left-[calc(.75rem+env(safe-area-inset-left))] z-[3] hidden h-auto w-[72px] -translate-y-1/2 flex-col items-center gap-1 rounded-full p-2 sm:flex"
        >
            {tabButton(TABS[0])}
            {tabButton(TABS[1])}
            <div className="flex min-w-0 items-center justify-center">
                <ComplexAddButton onClick={() => goAddBill()} />
            </div>
            {tabButton(TABS[2])}
            {tabButton(TABS[3])}
        </nav>
    );

    const mobileNav = (
        <div className="vogue-nav-layer fixed right-0 bottom-0 left-0 z-[3] sm:hidden">
            <div className="relative mx-auto h-[calc(6.4rem+env(safe-area-inset-bottom))] max-w-[680px]">
                {/* 左玻璃小圆：收起时出现，点按展开 */}
                <motion.button
                    type="button"
                    aria-label="展开导航"
                    className="vogue-glass absolute bottom-[calc(.65rem+env(safe-area-inset-bottom)+4px)] left-3 grid h-[60px] w-[60px] cursor-pointer place-items-center rounded-full"
                    initial={false}
                    animate={{
                        opacity: shrunk ? 1 : 0,
                        x: shrunk ? 0 : -10,
                    }}
                    transition={spring}
                    style={{ pointerEvents: shrunk ? "auto" : "none" }}
                    onClick={() => setShrunkBoth(false)}
                >
                    <i
                        className={`${currentTab?.icon ?? TABS[1].icon} size-6`}
                    ></i>
                    <span className="vogue-dot absolute top-2.5 right-3" />
                </motion.button>

                {/* 主玻璃胶囊：单层连续变形，不做双层交叉淡入，避免 backdrop 重绘闪烁 */}
                <motion.nav
                    aria-label="主导航"
                    className="vogue-glass absolute bottom-[calc(.65rem+env(safe-area-inset-bottom))] overflow-hidden rounded-full"
                    initial={false}
                    animate={{
                        left: shrunk ? 84 : 12,
                        right: shrunk ? 80 : 12,
                        height: shrunk ? 60 : 68,
                        bottom: shrunk
                            ? "calc(.65rem + env(safe-area-inset-bottom) + 4px)"
                            : "calc(.65rem + env(safe-area-inset-bottom))",
                    }}
                    transition={spring}
                >
                    {/* 展开态四页签 */}
                    <motion.div
                        className="absolute inset-0 grid grid-cols-4 items-center gap-1 p-1.5"
                        initial={false}
                        animate={{ opacity: shrunk ? 0 : 1 }}
                        transition={{ duration: reduceMotion ? 0 : 0.16 }}
                        style={{
                            pointerEvents: shrunk ? "none" : "auto",
                        }}
                    >
                        {TABS.map(tabButton)}
                    </motion.div>
                    {/* 收起态信息胶囊 */}
                    <motion.button
                        type="button"
                        aria-label="展开导航"
                        className="absolute inset-0 flex cursor-pointer items-center justify-between gap-2 px-5"
                        initial={false}
                        animate={{ opacity: shrunk ? 1 : 0 }}
                        transition={{
                            duration: reduceMotion ? 0 : 0.16,
                            delay: shrunk && !reduceMotion ? 0.08 : 0,
                        }}
                        style={{
                            pointerEvents: shrunk ? "auto" : "none",
                        }}
                        onClick={() => setShrunkBoth(false)}
                    >
                        <span className="vogue-serif text-[17px] font-bold">
                            {currentTab?.label}
                        </span>
                        {infoText && (
                            <span className="vogue-num truncate text-[14px] text-muted-foreground">
                                {infoText}
                            </span>
                        )}
                    </motion.button>
                </motion.nav>

                {/* 红加号：展开时悬浮导航上方，收起时落回同一行（transform 位移，不动 layout） */}
                <motion.div
                    className="absolute right-4 bottom-[calc(.65rem+env(safe-area-inset-bottom)+2px)]"
                    initial={false}
                    animate={{ y: shrunk ? 0 : -82 }}
                    transition={spring}
                >
                    <ComplexAddButton
                        className="ring-0"
                        onClick={() => goAddBill()}
                    />
                </motion.div>
            </div>
        </div>
    );

    return createPortal(
        <>
            {desktopNav}
            {mobileNav}
        </>,
        document.body,
    );
}
