import { useNavigate } from "react-router";
import { useShallow } from "zustand/shallow";
import { upcomingReminders } from "@/asset-board";
import NixShell from "@/components/nix/nix-shell";
import SettingsForm from "@/components/settings/form";
import { useBookStore } from "@/store/book";
import { useLedgerStore } from "@/store/ledger";

export default function Page() {
    const navigate = useNavigate();
    const meta = useLedgerStore(useShallow((state) => state.infos?.meta));
    const currentBook = useBookStore(
        useShallow((state) =>
            state.books.find((b) => b.id === state.currentBookId),
        ),
    );
    const bellCount = upcomingReminders(meta?.assets?.reminders, 30).length;
    return (
        <NixShell
            bellCount={bellCount}
            onBell={() => navigate("/assets")}
            cards={[
                {
                    key: "book",
                    title: currentBook ? `账本 · ${currentBook.name}` : "账本",
                    sub: "设置",
                    amount: "设置",
                    detail: "刷新到最新版在其他设置第一行",
                },
            ]}
            header={
                <div className="nix-amount-row">
                    <div className="nix-amount">设置</div>
                    <div className="nix-amount-side">
                        账本与系统
                        <br />
                        <b>{currentBook?.name ?? ""}</b>
                    </div>
                </div>
            }
            scroll={false}
        >
            <div className="h-full w-full overflow-hidden">
                <SettingsForm page />
            </div>
        </NixShell>
    );
}
