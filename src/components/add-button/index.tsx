import { BaseButton } from "./base";

export default function AddButton({
    onClick,
    className,
}: {
    onClick?: () => void;
    className?: string;
}) {
    return (
        <BaseButton aria-label="新增记账" className={className} onClick={onClick}>
            <i className="icon-[mdi--add] size-7"></i>
        </BaseButton>
    );
}
