import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router";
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
    const [dragPath, setDragPath] = useState<TabPath | null>(null);
    const [dragPct, setDragPct] = useState<number | null>(null);
    const navRef = useRef<HTMLElement | null>(null);
    const dragging = useRef(false);
    const pressStart = useRef<{ x: number; id: number } | null>(null);
    const [justDragged, setJustDragged] = useState(false);
    const lensX = useMotionValue(Math.max(0, TABS.findIndex((t) => t.path === location.pathname)) * 25 + 12.5);
    const lensSpring = useSpring(lensX, { stiffness: 420, damping: 34, mass: 0.7 });
    const lensLeft = useTransform(lensSpring, (v) => `${v}%`);
    const dragDir = useRef(1);

    const tabAtX = (clientX: number): TabPath | null => {
        const rect = navRef.current?.getBoundingClientRect();
        if (!rect || rect.width === 0) return null;
        const idx = Math.min(3, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 4)));
        return TABS[idx].path;
    };
    const shrunkRef = useRef(false);
    const lastScroll = useRef(new WeakMap<Element, number>());
    const scrollAccum = useRef(0);
    const lastToggleAt = useRef(0);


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

    // 切页回到展开态；拖动选中态保持到页面切完再交接，避免旧页签闪一下
    useEffect(() => {
        shrunkRef.current = false;
        scrollAccum.current = 0;
        setShrunk(false);
        setDragPath(null);
        const idx = TABS.findIndex((t) => t.path === location.pathname);
        if (idx >= 0 && !dragging.current) lensX.set(idx * 25 + 12.5);
        // eslint-disable-next-line react-hooks/exhaustive-deps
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
                        layoutId="cent-desktop-nav-capsule"
                        className="absolute inset-0 rounded-full bg-[var(--cent-nav-capsule)]"
                        transition={spring}
                    />
                )}
                <span className="relative z-10">
                    <i className={`${tab.icon} block size-5`}></i>
                    {active && dragPct === null && (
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

    const mobileTabButton = (tab: (typeof TABS)[number]) => {
        const active = (dragPath ?? currentTab?.path) === tab.path;
        return (
            <button
                key={tab.path}
                type="button"
                aria-label={tab.label}
                aria-current={active ? "page" : undefined}
                className={`relative flex h-full min-w-0 flex-1 cursor-pointer flex-col items-center justify-center rounded-full px-1 transition-[color,transform] duration-200 active:scale-95 ${
                    active && dragPct === null
                        ? "text-[var(--cent-nav-active)]"
                        : active
                          ? "text-foreground"
                          : "text-muted-foreground"
                }`}
                onClick={() => navigate(tab.path)}
            >
                <motion.span
                    className="relative z-10"
                    initial={false}
                    animate={{ y: 0, scale: dragPct !== null && active ? 1.45 : 1 }}
                    transition={spring}
                >
                    <i className={`${tab.icon} block size-5`}></i>
                    {active && dragPct === null && (
                        <span className="vogue-dot absolute -top-0.5 -right-2" />
                    )}
                </motion.span>
                <motion.span
                    className={`vogue-serif relative z-10 text-[11px] leading-none ${dragPct !== null ? "font-bold text-foreground" : ""}`}
                    initial={false}
                    animate={{
                        opacity: shrunk ? 0 : 1,
                        height: shrunk ? 0 : 11,
                        marginTop: shrunk ? 0 : 2,
                    }}
                    transition={{ duration: reduceMotion ? 0 : 0.18 }}
                >
                    {tab.label}
                </motion.span>
            </button>
        );
    };

    const mobileNav = (
        <div className="vogue-nav-layer fixed right-0 bottom-0 left-0 z-[3] sm:hidden">
            <div className="relative mx-auto h-[calc(6.4rem+env(safe-area-inset-bottom))] max-w-[680px]">
                {/* 主玻璃胶囊：单层连续变形；收起时四图标保留（文字隐去），可直接切页 */}
                <motion.nav
                    ref={navRef as never}
                    aria-label="主导航"
                    className="vogue-glass absolute bottom-[calc(.65rem+env(safe-area-inset-bottom))] touch-none overflow-hidden rounded-full select-none"
                    onPointerDown={(e) => {
                        pressStart.current = { x: e.clientX, id: e.pointerId };
                    }}
                    onPointerMove={(e) => {
                        if (!dragging.current) {
                            if (!pressStart.current || Math.abs(e.clientX - pressStart.current.x) < 8) return;
                            dragging.current = true;
                            (e.currentTarget as Element).setPointerCapture(e.pointerId);
                        }
                        setDragPath(tabAtX(e.clientX));
                        const r = navRef.current?.getBoundingClientRect();
                        if (r) { const pct = Math.min(87.5, Math.max(12.5, ((e.clientX - r.left) / r.width) * 100)); setDragPct(pct); lensX.set(pct); }
                    }}
                    onPointerUp={(e) => {
                        pressStart.current = null;
                        if (!dragging.current) return;
                        dragging.current = false;
                        const target = tabAtX(e.clientX);
                        setJustDragged(true);
                        setTimeout(() => setJustDragged(false), 600);
                        const idx = target ? TABS.findIndex((t) => t.path === target) : -1;
                        if (idx >= 0) dragDir.current = lensX.get() <= idx * 25 + 12.5 ? 1 : -1;
                        if (idx >= 0) lensX.set(idx * 25 + 12.5);
                        setTimeout(() => {
                            setDragPct(null);
                            if (target && target !== location.pathname) {
                                navigate(target);
                            } else {
                                setDragPath(null);
                            }
                        }, 190);
                    }}
                    onPointerCancel={() => {
                        pressStart.current = null;
                        dragging.current = false;
                        setDragPath(null);
                        setDragPct(null);
                    }}
                    initial={false}
                    animate={{
                        scale: dragPct !== null ? 0.97 : 1,
                        left: shrunk ? 16 : 12,
                        right: shrunk ? 88 : 12,
                        height: shrunk ? 60 : 68,
                        bottom: shrunk
                            ? "calc(.65rem + env(safe-area-inset-bottom) + 4px)"
                            : "calc(.65rem + env(safe-area-inset-bottom))",
                    }}
                    transition={spring}
                >
                    <div className="absolute inset-0 grid grid-cols-4 items-center gap-1 p-1.5">
                        {TABS.map(mobileTabButton)}
                    </div>
                    <motion.span
                        aria-hidden="true"
                        className="pointer-events-none absolute z-0 -translate-x-1/2 rounded-full"
                        style={{ left: lensLeft }}
                        initial={false}
                        animate={{
                            top: dragPct !== null ? 2 : shrunk ? 10 : 6,
                            bottom: dragPct !== null ? 2 : shrunk ? 10 : 6,
                            width: dragPct !== null ? "calc(25% + 16px)" : shrunk ? "calc(25% - 24px)" : "calc(25% - 10px)",
                            scaleY: dragPct !== null ? 1.06 : 1,
                        }}
                        transition={spring}
                    >
                        <motion.span
                            className="absolute inset-0 rounded-full bg-[var(--cent-nav-capsule)]"
                            initial={false}
                            animate={{ opacity: dragPct !== null ? 0 : 1 }}
                            transition={{ duration: 0.18 }}
                        />
                        <motion.span
                            className="absolute inset-0 rounded-full border border-white/80 bg-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,.85),inset_0_-1px_0_rgba(255,255,255,.35),0_6px_20px_rgba(0,0,0,.18)] dark:border-white/50 dark:bg-white/5"
                            initial={false}
                            animate={{ opacity: dragPct !== null ? 1 : 0 }}
                            transition={{ duration: 0.18 }}
                        />
                    </motion.span>
                </motion.nav>

                {/* 加号：展开时红色实心悬浮上方，收起时分离成玻璃圆落回同一行 */}
                <motion.div
                    className={`absolute right-4 bottom-[calc(.65rem+env(safe-area-inset-bottom)+2px)] h-14 w-14 rounded-full ${
                        shrunk ? "vogue-glass" : ""
                    }`}
                    initial={false}
                    animate={{ y: shrunk ? 0 : -82 }}
                    transition={spring}
                >
                    <ComplexAddButton
                        className="ring-0"
                        style={
                            shrunk
                                ? {
                                      background: "transparent",
                                      color: "#c4122f",
                                      boxShadow: "none",
                                  }
                                : undefined
                        }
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
