import { StorageAPI } from "@/api/storage";
import PopupLayout from "@/layouts/popup-layout";
import { useIntl } from "@/locale";
import { useUserStore } from "@/store/user";
import TagSettingsItem from "../bill-tag";
import { BookSettings } from "../book";
import CategorySettingsItem from "../category";
import CurrencySettingsItem from "../currency";
import DataManagerSettingsItem from "../data-manager";
import modal from "../modal";
import PageHeader from "../page-header";
import { Button } from "../ui/button";
import AgentConnectSettingsItem from "./agent-connect";
import BackupHealthCard from "./backup-health";
import LabSettingsItem from "./lab";
import LanguageSettingsItem from "./language";
import RefreshSettingsItem from "./refresh";
import ThemeSettingsItem from "./theme";
import UserSettingsItem from "./user";

function UserInfo() {
    const t = useIntl();
    const { id, avatar_url, name, expired } = useUserStore();
    const toLogOut = async () => {
        await modal.prompt({ title: t("logout-warning") });

        await Promise.all([
            StorageAPI.logout(),
            new Promise<void>((res) => {
                setTimeout(() => {
                    res();
                }, 100);
            }),
        ]);
        localStorage.clear();
        sessionStorage.clear();
        location.reload();
    };
    return (
        <div className="flex items-center justify-between gap-2 px-4 py-4">
            <div className="flex-1 flex items-center gap-2 overflow-hidden">
                <img
                    src={avatar_url}
                    alt={`${id}`}
                    className="w-12 h-12 rounded-full border shadow-sm"
                />

                <div className="flex flex-col overflow-hidden">
                    <div className="flex">
                        <div className="flex-1 truncate font-bold tracking-[-0.025em]">
                            {name}
                        </div>
                        <div
                            className="px-2 flex-shrink-0"
                            title={`Signed with ${StorageAPI.name}`}
                        >
                            <div className="text-xs border rounded-full px-2 py-0.5 bg-muted text-muted-foreground">
                                {StorageAPI.name}
                            </div>
                        </div>
                    </div>
                    <div className="text-sm text-muted-foreground cent-num">
                        {id}
                    </div>
                </div>
            </div>
            <div className="flex items-center gap-2">
                {expired && (
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                            StorageAPI.loginWith(StorageAPI.type);
                        }}
                    >
                        <i className="icon-[mdi--reload]"></i>
                        {t("re-login")}
                    </Button>
                )}
                <Button size="sm" variant="destructive" onClick={toLogOut}>
                    {t("logout")}
                </Button>
            </div>
        </div>
    );
}

export default function SettingsForm({
    onConfirm,
    onCancel,
    page,
}: {
    onConfirm?: (isEdit: boolean) => void;
    onCancel?: () => void;
    page?: boolean;
}) {
    const t = useIntl();

    return (
        <PopupLayout
            hideBack={page}
            onBack={onCancel}
            title={page ? "" : t("settings")}
            className={
                page ? "h-full overflow-hidden pt-3" : "h-full overflow-hidden"
            }
        >
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                {page && (
                    <div className="mx-3 shrink-0">
                        <PageHeader title="设置" />
                    </div>
                )}
                <div className="cent-card mx-3 mt-3 flex-shrink-0">
                    <UserInfo />
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 pt-3 pb-[calc(6.6rem+env(safe-area-inset-bottom))]">
                    {/* 按使用频率排：常用 → 记账配置 → 账本与数据（低频放最后） */}
                    <div className="cent-card mx-3 overflow-hidden flex-shrink-0">
                        <div className="vogue-serif px-4 pt-4 pb-1 text-[15px] font-bold">
                            {t("common-settings")}
                        </div>
                        <div className="flex flex-col divide-y px-1 pb-1">
                            <RefreshSettingsItem />
                            <ThemeSettingsItem />
                            <LanguageSettingsItem />
                        </div>
                    </div>
                    <div className="cent-card mx-3 overflow-hidden flex-shrink-0">
                        <div className="vogue-serif px-4 pt-4 pb-1 text-[15px] font-bold">
                            {t("billing-functions")}
                        </div>
                        <div className="flex flex-col divide-y px-1 pb-1">
                            <CategorySettingsItem />
                            <TagSettingsItem />
                            <CurrencySettingsItem />
                            <LabSettingsItem />
                        </div>
                    </div>
                    <div className="cent-card mx-3 overflow-hidden flex-shrink-0">
                        <div className="vogue-serif px-4 pt-4 pb-1 text-[15px] font-bold">
                            {t("book-and-data")}
                        </div>
                        <div className="flex flex-col divide-y px-1 pb-1">
                            <BookSettings />
                            <AgentConnectSettingsItem />
                            <UserSettingsItem />
                            <DataManagerSettingsItem />
                        </div>
                    </div>
                    <BackupHealthCard />
                </div>
            </div>
        </PopupLayout>
    );
}
