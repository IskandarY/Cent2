import { Copy, Upload, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { fmtMoney, holdingValueNative, sourceName } from "@/asset-board";
import {
    applyImport,
    findExisting,
    type ImportMode,
    importPrompt,
    type ParsedImport,
    parseImportText,
} from "@/asset-board/import";
import type { AssetData, AssetHolding } from "@/ledger/type";
import { cn } from "@/utils";

const FORMAT_NAMES = { json: "JSON", table: "表格", lines: "逐行文字" };

export default function ImportSheet({
    data,
    onImport,
    onClose,
}: {
    data: AssetData;
    onImport: (next: AssetData, message: string) => Promise<void>;
    onClose: () => void;
}) {
    const [text, setText] = useState("");
    const [mode, setMode] = useState<ImportMode>("merge");
    const [saving, setSaving] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);

    const { parsed, error } = useMemo((): {
        parsed?: ParsedImport;
        error?: string;
    } => {
        if (!text.trim()) return {};
        try {
            return { parsed: parseImportText(text) };
        } catch (e) {
            return { error: (e as Error).message };
        }
    }, [text]);

    const readFile = async (file?: File) => {
        if (!file) return;
        const buffer = await file.arrayBuffer();
        let content = new TextDecoder("utf-8").decode(buffer);
        // 国内 Excel 导出的 CSV 常见 GBK 编码
        if (content.includes("\uFFFD")) {
            content = new TextDecoder("gbk").decode(buffer);
        }
        setText(content);
    };

    const copyPrompt = async () => {
        const sources = Array.from(
            new Set(data.holdings.map((h) => sourceName(h.source))),
        );
        try {
            await navigator.clipboard.writeText(importPrompt(sources));
            toast.success("提示词已复制，发给任意 AI 后把结果粘贴回来");
        } catch {
            toast.error("复制失败，请检查剪贴板权限");
        }
    };

    const count =
        (parsed?.holdings.length ?? 0) + (parsed?.reminders?.length ?? 0);

    const confirm = async () => {
        if (!parsed || !count || saving) return;
        setSaving(true);
        try {
            // 只导入事项时不能走「全部替换」，否则会清空持仓
            const effective = parsed.holdings.length ? mode : "merge";
            const result = applyImport(data, parsed, effective);
            await onImport(
                result.data,
                effective === "replace"
                    ? `已用 ${result.data.holdings.length} 条持仓替换原有数据`
                    : `已导入：新增 ${result.added} 条，更新 ${result.updated} 条`,
            );
        } catch (e) {
            toast.error(`导入失败：${(e as Error).message}`);
            setSaving(false);
        }
    };

    return createPortal(
        <div className="asset-board-modal-backdrop fixed inset-0 z-50 flex items-end justify-center">
            <div
                role="dialog"
                aria-label="导入资产"
                className="asset-board-card max-h-[88dvh] w-full max-w-[680px] overflow-y-auto overscroll-contain rounded-b-none p-4 sm:rounded-[28px]"
                style={{
                    paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))",
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                    e.preventDefault();
                    readFile(e.dataTransfer.files[0]);
                }}
            >
                <div className="mb-2 flex items-center justify-between">
                    <h2 className="asset-board-serif asset-board-ink text-[18px] font-semibold">
                        导入资产
                    </h2>
                    <button
                        type="button"
                        aria-label="关闭"
                        className="asset-board-chip grid h-8 w-8 place-items-center rounded-full cursor-pointer"
                        onClick={onClose}
                    >
                        <X size={16} />
                    </button>
                </div>
                <p className="text-xs asset-board-muted">
                    一行一条「平台 名称 金额」即可；也可以直接粘贴 Excel
                    表格、CSV 或 AI 整理好的 JSON。
                </p>
                <textarea
                    aria-label="资产内容"
                    className="asset-board-input mt-2 h-32 w-full rounded-xl p-2.5 text-[13px]"
                    placeholder={
                        "招商银行 活期 12000\n支付宝 余额宝 3.5万\nWise 现金 800 USD"
                    }
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                />
                <div className="mt-2 flex flex-wrap gap-2 text-[13px]">
                    <button
                        type="button"
                        className="asset-board-chip flex items-center gap-1.5 rounded-xl px-3 py-2 cursor-pointer"
                        onClick={() => fileRef.current?.click()}
                    >
                        <Upload size={14} /> 选择文件
                    </button>
                    <button
                        type="button"
                        className="asset-board-chip flex items-center gap-1.5 rounded-xl px-3 py-2 cursor-pointer"
                        onClick={copyPrompt}
                    >
                        <Copy size={14} /> 复制 AI 整理提示词
                    </button>
                    <input
                        ref={fileRef}
                        type="file"
                        accept=".json,.csv,.tsv,.txt,.md,application/json,text/*"
                        className="hidden"
                        onChange={(e) => {
                            readFile(e.target.files?.[0]);
                            e.target.value = "";
                        }}
                    />
                </div>

                {error && (
                    <p className="mt-3 text-xs asset-board-up">{error}</p>
                )}

                {parsed && (
                    <div className="mt-3 border-t asset-board-line pt-3">
                        <div className="text-xs asset-board-muted">
                            按{FORMAT_NAMES[parsed.format]}识别到{" "}
                            {parsed.holdings.length} 条持仓
                            {parsed.reminders?.length
                                ? `、${parsed.reminders.length} 条事项`
                                : ""}
                        </div>
                        <div className="mt-1 max-h-52 overflow-y-auto divide-y asset-board-line">
                            {parsed.holdings.map((item, i) => {
                                const existing =
                                    mode === "merge"
                                        ? findExisting(data.holdings, item)
                                        : undefined;
                                const value = holdingValueNative(
                                    item as AssetHolding,
                                );
                                return (
                                    <div
                                        // biome-ignore lint/suspicious/noArrayIndexKey: 预览列表整体重算
                                        key={i}
                                        className="flex items-center gap-2 py-1.5 text-[13px]"
                                    >
                                        <span
                                            className={cn(
                                                "shrink-0 rounded-full border px-1.5 text-[10px]",
                                                existing && "asset-board-faint",
                                            )}
                                        >
                                            {existing ? "更新" : "新增"}
                                        </span>
                                        <span className="min-w-0 flex-1 truncate">
                                            {sourceName(item.source)} ·{" "}
                                            {item.name}
                                        </span>
                                        <span className="asset-board-num shrink-0">
                                            {item.currency ??
                                                existing?.currency ??
                                                "CNY"}{" "}
                                            {value ? fmtMoney(value) : "—"}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                        {parsed.errors.length > 0 && (
                            <div className="mt-2 text-xs asset-board-up">
                                <div>{parsed.errors.length} 行会被跳过：</div>
                                {parsed.errors.slice(0, 5).map((e) => (
                                    <div key={e} className="truncate">
                                        {e}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                <div className="mt-3 flex flex-col gap-1.5 text-[13px]">
                    {(
                        [
                            ["merge", "更新并新增（没提到的持仓保持不变）"],
                            ["replace", "全部替换现有持仓"],
                        ] as const
                    ).map(([value, label]) => (
                        <label key={value} className="flex items-center gap-2">
                            <input
                                type="radio"
                                name="import-mode"
                                checked={mode === value}
                                onChange={() => setMode(value)}
                            />
                            {label}
                        </label>
                    ))}
                </div>
                <button
                    type="button"
                    disabled={!count || saving}
                    className="mt-3 w-full rounded-xl bg-[#0a0a0a] px-4 py-2.5 text-sm text-white cursor-pointer disabled:opacity-40 dark:bg-[#f4f2ee] dark:text-[#1c2420]"
                    onClick={confirm}
                >
                    {saving
                        ? "导入中…"
                        : count
                          ? `确认导入 ${count} 条`
                          : "确认导入"}
                </button>
            </div>
        </div>,
        document.body,
    );
}
