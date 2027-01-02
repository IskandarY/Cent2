import { useState } from "react";
import { useShallow } from "zustand/shallow";
import type { AiReport } from "@/ledger/type";
import { useLedgerStore } from "@/store/ledger";
import { cn } from "@/utils";

/** 正文渲染：换行分段，**加粗**，其余原样。报告内容由 AI 自由发挥，这里不规定结构 */
function renderBody(body: string) {
    return body.split(/\n{2,}/).map((para, i) => (
        <p key={i} className={i > 0 ? "mt-2" : undefined}>
            {para.split("\n").map((line, j) => (
                <span key={j}>
                    {j > 0 && <br />}
                    {line.split(/(\*\*[^*]+\*\*)/g).map((part, k) =>
                        part.startsWith("**") && part.endsWith("**") ? (
                            <b key={k}>{part.slice(2, -2)}</b>
                        ) : (
                            <span key={k}>{part}</span>
                        ),
                    )}
                </span>
            ))}
        </p>
    ));
}

const formatAt = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * AI 报告卡：显示 AI 写回账本的最新一份报告（meta.aiReports）。
 * 没有报告时不渲染，不占版面。
 */
export default function AiReportCard({
    page,
    className,
}: {
    page: AiReport["page"];
    className?: string;
}) {
    const reports = useLedgerStore(
        useShallow((state) =>
            (state.infos?.meta?.aiReports ?? [])
                .filter((r) => r.page === page)
                .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        ),
    );
    const [open, setOpen] = useState(true);
    const [showHistory, setShowHistory] = useState(false);
    const latest = reports[0];
    if (!latest) return null;
    const history = reports.slice(1, 6);

    return (
        <section
            className={cn(
                "border border-foreground bg-[var(--cent-paper)]",
                className,
            )}
        >
            <button
                type="button"
                className="flex w-full cursor-pointer items-center justify-between gap-2 border-b border-foreground px-3.5 py-2.5 text-left"
                onClick={() => setOpen((v) => !v)}
            >
                <span className="vogue-serif flex min-w-0 items-center gap-2 text-[15px] font-bold">
                    <span className="vogue-dot shrink-0" />
                    <span className="truncate">{latest.title}</span>
                </span>
                <span className="shrink-0 text-[11px] text-muted-foreground">
                    {latest.author ? `${latest.author} · ` : ""}
                    {formatAt(latest.createdAt)} {open ? "▴" : "▾"}
                </span>
            </button>
            {open && (
                <div className="px-3.5 py-3 text-[13.5px] leading-[1.75]">
                    {renderBody(latest.body)}
                    {history.length > 0 && (
                        <div className="mt-3 border-t border-[var(--border)] pt-2">
                            <button
                                type="button"
                                className="cursor-pointer text-[12px] text-muted-foreground underline"
                                onClick={() => setShowHistory((v) => !v)}
                            >
                                {showHistory ? "收起往期报告" : "往期报告"}
                            </button>
                            {showHistory &&
                                history.map((r) => (
                                    <div key={r.id} className="mt-3">
                                        <div className="vogue-serif text-[13px] font-bold">
                                            {r.title}
                                            <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                                                {formatAt(r.createdAt)}
                                            </span>
                                        </div>
                                        <div className="mt-1 text-muted-foreground">
                                            {renderBody(r.body)}
                                        </div>
                                    </div>
                                ))}
                        </div>
                    )}
                </div>
            )}
        </section>
    );
}
