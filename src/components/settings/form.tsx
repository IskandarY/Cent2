import { StorageAPI, StorageDeferredAPI } from "@/api/storage";
import PopupLayout from "@/layouts/popup-layout";
import { useIntl } from "@/locale";
import { useUserStore } from "@/store/user";
import TagSettingsItem from "../bill-tag";
import { BookSettings } from "../book";
import CategorySettingsItem from "../category";
import CurrencySettingsItem from "../currency";
import DataManagerSettingsItem from "../data-manager";
import modal from "../modal";
import { Button } from "../ui/button";
import AboutSettingsItem from "./about";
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
                        <div className="cent-serif font-semibold flex-1 truncate">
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
}: {
    onConfirm?: (isEdit: boolean) => void;
    onCancel?: () => void;
}) {
    const t = useIntl();

    return (
        <PopupLayout
            onBack={onCancel}
            title={t("settings")}
            className="h-full overflow-hidden"
        >
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <div className="cent-card mx-3 mt-1 flex-shrink-0">
                    <UserInfo />
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                    <div className="cent-card mx-3 overflow-hidden flex-shrink-0">
                        <div className="cent-serif font-semibold text-sm px-4 pt-3 pb-1">
                            {t("book-settings")}
                        </div>
                        <div className="flex flex-col divide-y px-1 pb-1">
                            <BookSettings />
                            <UserSettingsItem />
                            <DataManagerSettingsItem />
                        </div>
                    </div>
                    <div className="cent-card mx-3 overflow-hidden flex-shrink-0">
                        <div className="cent-serif font-semibold text-sm px-4 pt-3 pb-1">
                            {t("billing-functions")}
                        </div>
                        <div className="flex flex-col divide-y px-1 pb-1">
                            <CategorySettingsItem />
                            <TagSettingsItem />
                            <CurrencySettingsItem />
                        </div>
                    </div>

                    <div className="cent-card mx-3 overflow-hidden flex-shrink-0">
                        <div className="cent-serif font-semibold text-sm px-4 pt-3 pb-1">
                            {t("other-settings")}
                        </div>
                        <div className="flex flex-col divide-y px-1 pb-1">
                            <RefreshSettingsItem />
                            <LabSettingsItem />
                            <AboutSettingsItem />
                            <ThemeSettingsItem />
                            <LanguageSettingsItem />
                        </div>
                    </div>
                </div>
            </div>
        </PopupLayout>
    );
}
