import SettingsForm from "@/components/settings/form";

export default function Page() {
    return (
        <div className="page-show flex h-full w-full flex-col overflow-hidden pb-[calc(5.6rem+env(safe-area-inset-bottom))] sm:pb-3">
            <SettingsForm page />
        </div>
    );
}
