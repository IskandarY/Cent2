/** biome-ignore-all lint/a11y/noSvgWithoutTitle: <explanation> */
import { createPortal } from "react-dom";
import { useShallow } from "zustand/shallow";
import { useIntl } from "@/locale";
import { useIsLogin, useUserStore } from "@/store/user";

const loaded = import("@/api/storage");

const loadStorageAPI = async () => {
    const lib = await loaded;
    return lib.StorageAPI;
};

type Provider = "github" | "gitee" | "webdav" | "s3" | "offline";

export default function Login() {
    const t = useIntl();
    const isLogin = useIsLogin();
    const [loading] = useUserStore(
        useShallow((state) => {
            return [state.loading];
        }),
    );
    if (isLogin) {
        return null;
    }
    const login = async (provider: Provider) => {
        const StorageAPI = await loadStorageAPI();
        StorageAPI.loginWith(provider);
    };
    const loginManually = async (provider: "github" | "gitee") => {
        const StorageAPI = await loadStorageAPI();
        StorageAPI.loginManuallyWith(provider);
    };
    return createPortal(
        <div className="fixed inset-0 z-[60] h-[100dvh] w-screen overflow-y-auto overscroll-contain">
            <div className="fixed inset-0 bg-black/55" />
            <div className="relative flex min-h-full w-full items-center justify-center px-4 py-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))]">
                <div className="w-[min(360px,94vw)] border border-foreground bg-[var(--cent-paper)] text-foreground shadow-[0_24px_60px_rgba(0,0,0,0.35)]">
                    {/* 刊头 */}
                    <div className="border-b-2 border-foreground px-5 pt-5 pb-4">
                        <div className="flex items-baseline justify-between">
                            <span className="vogue-serif text-[13px] tracking-[0.35em]">
                                CENT
                            </span>
                            <span className="vogue-num text-[13px] text-muted-foreground">
                                %
                            </span>
                        </div>
                        <h1 className="vogue-serif mt-3 text-[44px] leading-none font-bold">
                            {t("APP_NAME")}
                            <span className="text-[#c4122f]">.</span>
                        </h1>
                        <p className="mt-2 text-[13px] text-muted-foreground">
                            {t("app-introduce")}
                        </p>
                        <p className="mt-1 text-[11px] text-muted-foreground/70">
                            {t("pwa-install-tip")}
                        </p>
                    </div>

                    {loading ? (
                        <div className="flex items-center justify-center gap-2 px-5 py-10 text-sm">
                            <i className="icon-[mdi--loading] animate-spin" />
                            {t("login")}
                        </div>
                    ) : (
                        <div className="px-5 py-4">
                            <div className="text-[11px] tracking-[0.25em] text-muted-foreground">
                                选择账本存放方式
                            </div>

                            <button
                                type="button"
                                className="mt-3 flex w-full cursor-pointer items-center gap-3 bg-foreground px-4 py-3.5 text-left text-background transition-transform active:scale-[0.99]"
                                onClick={() => login("github")}
                            >
                                <i className="icon-[mdi--github] size-5 shrink-0" />
                                <span className="vogue-serif flex-1 text-[15px] font-bold">
                                    {t("login-to-github")}
                                </span>
                                <span aria-hidden>→</span>
                            </button>
                            <button
                                type="button"
                                className="mt-1.5 w-full cursor-pointer text-right text-[11px] text-muted-foreground underline"
                                onClick={() => loginManually("github")}
                            >
                                {t("or-use-an-exist-token")}
                            </button>

                            <button
                                type="button"
                                className="mt-2 flex w-full cursor-pointer items-center gap-3 bg-[#b7312d] px-4 py-3.5 text-left text-white transition-transform active:scale-[0.99]"
                                onClick={() => login("gitee")}
                            >
                                <svg
                                    fill="currentColor"
                                    width="20"
                                    height="20"
                                    viewBox="0 0 24 24"
                                    role="img"
                                    className="shrink-0"
                                    xmlns="http://www.w3.org/2000/svg"
                                >
                                    <path d="M11.984 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.016 0zm6.09 5.333c.328 0 .593.266.592.593v1.482a.594.594 0 0 1-.593.592H9.777c-.982 0-1.778.796-1.778 1.778v5.63c0 .327.266.592.593.592h5.63c.982 0 1.778-.796 1.778-1.778v-.296a.593.593 0 0 0-.592-.593h-4.15a.592.592 0 0 1-.592-.592v-1.482a.593.593 0 0 1 .593-.592h6.815c.327 0 .593.265.593.592v3.408a4 4 0 0 1-4 4H5.926a.593.593 0 0 1-.593-.593V9.778a4.444 4.444 0 0 1 4.445-4.444h8.296z" />
                                </svg>
                                <span className="vogue-serif flex-1 text-[15px] font-bold">
                                    {t("login-to-gitee")}
                                </span>
                                <span aria-hidden>→</span>
                            </button>
                            <button
                                type="button"
                                className="mt-1.5 w-full cursor-pointer text-right text-[11px] text-muted-foreground underline"
                                onClick={() => loginManually("gitee")}
                            >
                                {t("or-use-an-exist-token")}
                            </button>

                            <div className="mt-4 border-t border-foreground">
                                {(
                                    [
                                        {
                                            provider: "webdav",
                                            icon: "icon-[mdi--floppy-disk]",
                                            label: "Web DAV",
                                            beta: true,
                                        },
                                        {
                                            provider: "s3",
                                            icon: "icon-[mdi--database]",
                                            label: "S3",
                                            beta: true,
                                        },
                                        {
                                            provider: "offline",
                                            icon: "icon-[mdi--local]",
                                            label: t("offline-mode"),
                                            beta: false,
                                        },
                                    ] as const
                                ).map((item) => (
                                    <button
                                        key={item.provider}
                                        type="button"
                                        className="flex w-full cursor-pointer items-center gap-3 border-b border-[var(--border)] px-1 py-3 text-left transition-colors active:bg-black/5 dark:active:bg-white/10"
                                        onClick={() => login(item.provider)}
                                    >
                                        <i
                                            className={`${item.icon} size-5 shrink-0`}
                                        />
                                        <span className="flex-1 text-[14px]">
                                            {item.label}
                                            {item.beta && (
                                                <span className="ml-2 border border-[#c4122f] px-1 text-[9px] tracking-wider text-[#c4122f]">
                                                    BETA
                                                </span>
                                            )}
                                        </span>
                                        <span
                                            aria-hidden
                                            className="text-muted-foreground"
                                        >
                                            →
                                        </span>
                                    </button>
                                ))}
                            </div>
                            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                                账本数据存在你自己的仓库里，Cent 只负责记账和展示。
                            </p>
                        </div>
                    )}
                </div>
            </div>
        </div>,
        document.body,
    );
}
