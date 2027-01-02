import type { CSSProperties } from "react";
import { BaseButton } from "./base";

export default function AddButton({
    onClick,
    className,
    style,
}: {
    onClick?: () => void;
    className?: string;
    style?: CSSProperties;
}) {
    return (
        <BaseButton
            aria-label="新增记账"
            className={className}
            style={style}
            onClick={onClick}
        >
            <i className="icon-[mdi--add] size-7"></i>
        </BaseButton>
    );
}
