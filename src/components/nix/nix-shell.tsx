import dayjs from "dayjs";
import { motion } from "motion/react";
import {
    type ReactNode,
    type PointerEvent as ReactPointerEvent,
    useMemo,
    useRef,
    useState,
} from "react";
import { cn } from "@/utils";
import "./nix.css";

export type NixCard = {
    key: string;
    title: string;
    sub?: string;
    amount: string;
    detail?: string;
};

/**
 * 参考图风格外壳：黑顶账户层 + 来源卡片（左右滑）+ 白色大圆角 sheet。
 * sheet 可拖动三档吸附：0=上拉全展开，1=半开，2=下拉到底露出来源层。
 * 拖动只认把手与金额区（header），不与日历点击/列表滚动打架。
 */
export default function NixShell({
    bellCount = 0,
    onBell,
    cards,
    onCardClick,
    header,
    sourceGrid,
    scroll = true,
    children,
}: {
    bellCount?: number;
    onBell?: () => void;
    cards: NixCard[];
    onCardClick?: (card: NixCard) => void;
    header: ReactNode;
    sourceGrid?: ReactNode;
    scroll?: boolean;
    children: ReactNode;
}) {
    const [snap, setSnap] = useState(0);
    const [dragY, setDragY] = useState<number | null>(null);
    const [cardIndex, setCardIndex] = useState(0);
    const containerRef = useRef<HTMLDivElement>(null);
    const dragRef = useRef<{
        startY: number;
        startOffset: number;
        lastY: number;
        lastT: number;
        velocity: number;
    } | null>(null);

    const snaps = useMemo(() => [0, 0.27, 0.5], []);
    const containerH = () => containerRef.current?.clientHeight ?? 800;
    const offsetFor = (index: number) => snaps[index] * containerH();
    const offset = dragY ?? offsetFor(snap);

    const onPointerDown = (e: ReactPointerEvent) => {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        dragRef.current = {
            startY: e.clientY,
            startOffset: offsetFor(snap),
            lastY: e.clientY,
            lastT: performance.now(),
            velocity: 0,
        };
        setDragY(offsetFor(snap));
    };
    const onPointerMove = (e: ReactPointerEvent) => {
        const drag = dragRef.current;
        if (!drag) return;
        const now = performance.now();
        const dt = Math.max(1, now - drag.lastT);
        drag.velocity = (e.clientY - drag.lastY) / dt;
        drag.lastY = e.clientY;
        drag.lastT = now;
        const max = offsetFor(2);
        const next = Math.min(
            max,
            Math.max(0, drag.startOffset + (e.clientY - drag.startY)),
        );
        setDragY(next);
    };
    const onPointerUp = () => {
        const drag = dragRef.current;
        dragRef.current = null;
        if (!drag || dragY === null) return;
        // 先按松手位置找最近档，长拖可一次到底；快速甩动再按方向偏置一档
        let next = snap;
        let best = Number.POSITIVE_INFINITY;
        snaps.forEach((_, i) => {
            const d = Math.abs(offsetFor(i) - dragY);
            if (d < best) {
                best = d;
                next = i;
            }
        });
        if (drag.velocity > 0.9) next = Math.min(2, next + 1);
        else if (drag.velocity < -0.9) next = Math.max(0, next - 1);
        setSnap(next);
        setDragY(null);
    };

    return (
        <div ref={containerRef} className="nix-root page-show">
            <div className="nix-inner">
                <div className="nix-black-top">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5 text-white">
                            <div className="nix-avatar">yo</div>
                            <b className="text-[16px]">yo · Cent</b>
                        </div>
                        <button
                            type="button"
                            aria-label={
                                bellCount > 0
                                    ? `到期提醒 ${bellCount} 项`
                                    : "到期提醒"
                            }
                            className="nix-bell"
                            onClick={onBell}
                        >
                            <i className="icon-[mdi--bell-outline] size-5"></i>
                            {bellCount > 0 && <span className="nix-bell-dot" />}
                        </button>
                    </div>
                </div>

                {/* 来源卡片层：sheet 上拉时只露头，下拉后完整露出，可左右滑 */}
                <div
                    className="nix-card-track scrollbar-hidden"
                    onScroll={(e) => {
                        const el = e.currentTarget;
                        const w = el.clientWidth * 0.86 + 12;
                        setCardIndex(
                            Math.min(
                                cards.length - 1,
                                Math.max(0, Math.round(el.scrollLeft / w)),
                            ),
                        );
                    }}
                >
                    {cards.map((card) => (
                        <button
                            key={card.key}
                            type="button"
                            aria-label={`来源 ${card.title}`}
                            className="nix-card"
                            onClick={() => onCardClick?.(card)}
                        >
                            <span className="flex items-center justify-between gap-3">
                                <b className="truncate text-[18px]">
                                    {card.title}
                                </b>
                                <span className="shrink-0 text-[12px] font-bold tracking-[0.14em] text-[#c7c7cc]">
                                    {card.sub}
                                </span>
                            </span>
                            <span className="nix-card-amount">
                                {card.amount}
                            </span>
                            <span className="block truncate text-[13px] text-[#c7c7cc]">
                                {card.detail}
                            </span>
                            <span className="mt-4 flex gap-1.5">
                                {cards.map((c, i) => (
                                    <i
                                        key={c.key}
                                        className={cn(
                                            "block h-2 rounded-full bg-[#48484a]",
                                            i === cardIndex
                                                ? "w-6 bg-white"
                                                : "w-2",
                                        )}
                                    />
                                ))}
                            </span>
                        </button>
                    ))}
                </div>

                {/* 下拉到底露出的来源小计格 */}
                {sourceGrid && (
                    <div
                        className="nix-source-grid"
                        style={{
                            opacity: snap === 2 && dragY === null ? 1 : 0,
                            pointerEvents:
                                snap === 2 && dragY === null ? "auto" : "none",
                        }}
                    >
                        {sourceGrid}
                    </div>
                )}

                <motion.section
                    aria-label="主界面"
                    className="nix-sheet"
                    animate={{ y: offset }}
                    transition={
                        dragY !== null
                            ? { duration: 0 }
                            : {
                                  type: "spring",
                                  stiffness: 320,
                                  damping: 34,
                                  mass: 0.9,
                              }
                    }
                >
                    <div
                        className="nix-sheet-head"
                        role="slider"
                        aria-label="拖动展开或收起"
                        aria-valuemin={0}
                        aria-valuemax={2}
                        aria-valuenow={snap}
                        tabIndex={0}
                        onPointerDown={onPointerDown}
                        onPointerMove={onPointerMove}
                        onPointerUp={onPointerUp}
                        onPointerCancel={onPointerUp}
                        onKeyDown={(e) => {
                            if (e.key === "ArrowDown")
                                setSnap((v) => Math.min(2, v + 1));
                            if (e.key === "ArrowUp")
                                setSnap((v) => Math.max(0, v - 1));
                        }}
                    >
                        <div className="nix-grab" />
                        {header}
                    </div>
                    <div
                        className={cn(
                            "nix-sheet-body",
                            scroll && "overflow-y-auto",
                        )}
                    >
                        {children}
                    </div>
                </motion.section>
            </div>
        </div>
    );
}

export type NixMark = { icon: string; color: string; title?: string };

/** 月历：图标=当天事项/账单分类首字，点日期下钻 */
export function NixCalendar({
    marks,
    onDay,
    initialMonth,
}: {
    marks: Map<string, NixMark>;
    onDay: (date: string) => void;
    initialMonth?: dayjs.Dayjs;
}) {
    const [month, setMonth] = useState(() =>
        (initialMonth ?? dayjs()).startOf("month"),
    );
    const today = dayjs();
    const first = month.startOf("month");
    const offset = (first.day() + 6) % 7; // 周一为首列
    const days = month.daysInMonth();
    const cells: (number | null)[] = [
        ...Array.from({ length: offset }, () => null),
        ...Array.from({ length: days }, (_, i) => i + 1),
    ];
    return (
        <div className="nix-calendar">
            <div className="mb-2 flex items-center justify-between">
                <button
                    type="button"
                    aria-label="上个月"
                    className="nix-cal-nav"
                    onClick={() => setMonth((m) => m.subtract(1, "month"))}
                >
                    <i className="icon-[mdi--chevron-left] size-5"></i>
                </button>
                <b className="text-[15px]">{month.format("YYYY年M月")}</b>
                <button
                    type="button"
                    aria-label="下个月"
                    className="nix-cal-nav"
                    onClick={() => setMonth((m) => m.add(1, "month"))}
                >
                    <i className="icon-[mdi--chevron-right] size-5"></i>
                </button>
            </div>
            <div className="nix-cal-head">
                {"一二三四五六日".split("").map((d) => (
                    <span key={d}>{d}</span>
                ))}
            </div>
            <div className="nix-cal-grid">
                {cells.map((day, i) => {
                    if (day === null)
                        return <div key={`e-${i}`} className="nix-day" />;
                    const date = month.date(day).format("YYYY-MM-DD");
                    const mark = marks.get(date);
                    const isToday = today.isSame(month.date(day), "day");
                    return (
                        <button
                            key={date}
                            type="button"
                            aria-label={`${date}${mark?.title ? ` ${mark.title}` : ""}`}
                            className="nix-day"
                            onClick={() => onDay(date)}
                        >
                            {mark ? (
                                <>
                                    <span
                                        className="nix-day-icon"
                                        style={{ background: mark.color }}
                                    >
                                        {mark.icon}
                                    </span>
                                    <i>{day}</i>
                                </>
                            ) : (
                                <span className={cn(isToday && "nix-today")}>
                                    {day}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

/** 点元素后升起的黑色详情抽屉 */
export function NixDrawer({
    open,
    title,
    tag,
    onClose,
    children,
}: {
    open: boolean;
    title: string;
    tag?: string;
    onClose: () => void;
    children: ReactNode;
}) {
    if (!open) return null;
    return (
        <div
            className="fixed inset-0 z-[60] flex items-end justify-center"
            role="dialog"
            aria-label={title}
        >
            <button
                type="button"
                aria-label="关闭详情"
                className="absolute inset-0 cursor-pointer bg-black/45"
                onClick={onClose}
            />
            <motion.div
                initial={{ y: 64, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ type: "spring", stiffness: 340, damping: 32 }}
                className="nix-drawer relative max-h-[82dvh] w-full max-w-[680px] overflow-y-auto"
            >
                <div className="nix-grab nix-grab-dark" />
                <div className="flex items-start justify-between gap-3">
                    <b className="text-[19px]">{title}</b>
                    {tag && (
                        <span className="shrink-0 text-[12px] font-bold text-[#ffd60a]">
                            {tag}
                        </span>
                    )}
                </div>
                {children}
            </motion.div>
        </div>
    );
}

export function NixDrawerActions({
    actions,
}: {
    actions: { label: string; primary?: boolean; onClick: () => void }[];
}) {
    return (
        <div className="mt-4 grid grid-cols-3 gap-2.5">
            {actions.map((a) => (
                <button
                    key={a.label}
                    type="button"
                    className={cn(
                        "nix-action",
                        a.primary && "nix-action-primary",
                    )}
                    onClick={a.onClick}
                >
                    {a.label}
                </button>
            ))}
        </div>
    );
}
