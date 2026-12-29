import { useEffect } from "react";
import { StorageAPI } from "@/api/storage";
import { useBookStore } from "@/store/book";
import { useLedgerStore } from "@/store/ledger";
import { cn } from "@/utils";

/** 备份健康：同步状态/上次同步/条数/最新快照，只读展示，不暴露任何密钥 */
export default function BackupHealthCard() {
    const bills = useLedgerStore((s) => s.bills);
    const infos = useLedgerStore((s) => s.infos);
    const sync = useLedgerStore((s) => s.sync);
    const lastSyncAt = useLedgerStore((s) => s.lastSyncAt);
    const currentBookId = useBookStore((s) => s.currentBookId);

    useEffect(() => {
        // 账单默认只加载前 200 条，健康卡需要真实总数
        useLedgerStore.getState().refreshBillList();
    }, []);

    const assets = infos?.meta?.assets;
    const latestSnapshot = [...(assets?.snapshots ?? [])]
        .sort((a, b) => a.date.localeCompare(b.date))
        .at(-1);
    const syncLabel =
        sync === "success"
            ? "已同步"
            : sync === "syncing"
              ? "正在同步"
              : sync === "wait"
                ? "等待同步"
                : "同步失败，点首页同步胶囊重试";
    const fmtTime = (iso?: string) =>
        iso
            ? new Date(iso).toLocaleString("zh-CN", {
                  month: "numeric",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
              })
            : "暂无记录";
    const rows: [string, string][] = [
        ["同步状态", syncLabel],
        ["上次同步", fmtTime(lastSyncAt)],
        ["账单条数", `${bills.length} 条`],
        ["持仓条数", `${assets?.holdings?.length ?? 0} 条`],
        ["最新快照", latestSnapshot?.date ?? "暂无"],
        [
            "数据仓库",
            `${StorageAPI.name}${currentBookId ? ` · ${currentBookId}` : ""}`,
        ],
    ];
    return (
        <div className="cent-card mx-3 overflow-hidden flex-shrink-0">
            <div className="px-4 pt-4 pb-1 text-sm font-bold tracking-[-0.02em]">
                备份健康
            </div>
            <div className="flex flex-col px-4 pb-3">
                {rows.map(([label, value]) => (
                    <div
                        key={label}
                        className="flex items-center justify-between gap-3 py-2 text-[13px] [&:not(:last-child)]:border-b [&:not(:last-child)]:border-border/60"
                    >
                        <span className="text-muted-foreground">{label}</span>
                        <span
                            className={cn(
                                "cent-num min-w-0 truncate font-medium",
                                label === "同步状态" &&
                                    sync === "failed" &&
                                    "text-[#b0563f]",
                            )}
                        >
                            {label === "同步状态" && (
                                <span
                                    className={cn(
                                        "mr-1.5 inline-block h-2 w-2 rounded-full align-middle",
                                        sync === "success" && "bg-[#4e7a6b]",
                                        sync === "syncing" &&
                                            "animate-pulse bg-[#c2a15c]",
                                        sync === "wait" && "bg-[#c2a15c]",
                                        sync === "failed" && "bg-[#b0563f]",
                                    )}
                                />
                            )}
                            {value}
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
}
