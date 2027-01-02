import { toast } from "sonner";
import { StorageAPI } from "@/api/storage";
import { useIntl } from "@/locale";
import { useBookStore } from "@/store/book";
import { agentDoc } from "@/tidal/agent-doc";
import { cn } from "@/utils";
import { Button } from "../ui/button";

/** 复制 AI 接入说明：粘给 AI Agent，它自己下载 MCP 工具接入当前账本 */
export default function AgentConnectSettingsItem() {
    const t = useIntl();
    const currentBookId = useBookStore((s) => s.currentBookId);
    const provider = StorageAPI.type;
    if (provider !== "github" && provider !== "gitee") return null;

    const onCopy = async () => {
        if (!currentBookId) {
            toast.error(t("agent-connect-no-book"));
            return;
        }
        const text = agentDoc(provider, currentBookId, location.origin);
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            const ta = document.createElement("textarea");
            ta.value = text;
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            ta.remove();
        }
        toast.success(t("agent-connect-copied"));
    };

    return (
        <div className="lab">
            <Button
                onClick={onCopy}
                variant="ghost"
                className="w-full py-4 rounded-none h-auto"
            >
                <div className="w-full px-4 flex justify-between items-center gap-2">
                    <div className="flex flex-1 items-center gap-2 min-w-0">
                        <i
                            className={cn(
                                "icon-[mdi--robot-outline] size-5 shrink-0",
                            )}
                        ></i>
                        <div className="flex flex-col items-start min-w-0">
                            <span>{t("agent-connect")}</span>
                            <span className="text-xs font-normal text-muted-foreground truncate">
                                {t("agent-connect-desc")}
                            </span>
                        </div>
                    </div>
                    <i className="icon-[mdi--content-copy] size-5 shrink-0"></i>
                </div>
            </Button>
        </div>
    );
}
