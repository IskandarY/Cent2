import { useState } from "react";
import { toast } from "sonner";

import { useIntl } from "@/locale";
import { refreshToLatestVersion } from "@/pwa-update";
import { cn } from "@/utils";
import { Button } from "../ui/button";

export default function RefreshSettingsItem() {
    const t = useIntl();
    const [checking, setChecking] = useState(false);

    const onRefresh = async () => {
        if (checking) return;
        setChecking(true);
        // 兜底：30 秒还没刷新页面就停掉转圈，允许重试
        window.setTimeout(() => setChecking(false), 30_000);
        try {
            const result = await refreshToLatestVersion();
            if (result === "updated" || result === "reloading") {
                toast.success(t("refresh-updated"));
                // 页面即将自动刷新，保持检查中状态防重复点击
                return;
            }
            if (result === "latest") {
                toast.success(t("refresh-already-latest"));
            } else if (result === "offline") {
                toast.error(t("refresh-offline"));
            } else {
                toast.error(t("refresh-failed"));
            }
        } catch {
            toast.error(t("refresh-failed"));
        }
        setChecking(false);
    };

    return (
        <div className="lab">
            <Button
                onClick={onRefresh}
                disabled={checking}
                variant="ghost"
                className="w-full py-4 rounded-none h-auto"
            >
                <div className="w-full px-4 flex justify-between items-center gap-2">
                    <div className="flex flex-1 items-center gap-2 min-w-0">
                        <i
                            className={cn(
                                "icon-[mdi--refresh] size-5 shrink-0",
                                checking && "animate-spin",
                            )}
                        ></i>
                        <div className="flex flex-col items-start min-w-0">
                            <span>{t("refresh-to-latest")}</span>
                            <span className="text-xs font-normal text-muted-foreground truncate">
                                {t("refresh-to-latest-desc")}
                            </span>
                        </div>
                    </div>
                    {checking ? (
                        <span className="text-xs font-normal text-muted-foreground shrink-0">
                            {t("refresh-checking")}
                        </span>
                    ) : (
                        <i className="icon-[mdi--chevron-right] size-5 shrink-0"></i>
                    )}
                </div>
            </Button>
        </div>
    );
}
