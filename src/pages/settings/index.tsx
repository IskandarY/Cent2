import SettingsForm from "@/components/settings/form";

export default function Page() {
    return (
        <div className="page-show flex h-full w-full flex-col overflow-hidden">
            <SettingsForm page />
        </div>
    );
}
