import { type HTMLMotionProps, motion, useSpring } from "motion/react";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { toFixed, toThousand } from "@/utils/number";

type AnimatedNumberProps = {
    value: number;
    showSign?: boolean;
} & HTMLMotionProps<"span">;

const withPM = (v: string) => {
    if (v.startsWith("-")) {
        return v;
    }
    return `+${v}`;
};

const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
    value,
    showSign = true,
    ...restProps
}) => {
    const previousValueRef = useRef(value);

    // 根据传入的 value 自动判断小数位数
    const precision = Math.min(
        (value.toString().split(".")[1] || "").length,
        2,
    );

    const springValue = useSpring(previousValueRef.current, {
        stiffness: 100,
        damping: 20,
    });

    const [displayValue, setDisplayValue] = useState(value.toFixed(precision));

    useEffect(() => {
        springValue.set(value);

        const unsubscribe = springValue.on("change", (latest) => {
            // 检查 value 是否为整数
            const isInteger = Number.isInteger(value);

            if (isInteger) {
                // 如果 value 是整数，只显示整数
                const text = toThousand(Math.round(latest)).toString();
                setDisplayValue(showSign ? withPM(text) : text);
            } else {
                // 如果 value 是小数，使用自动计算的精度
                const text = toThousand(toFixed(latest, precision));
                setDisplayValue(showSign ? withPM(text) : text);
            }
        });

        return () => unsubscribe();
    }, [springValue, value, precision, showSign]);

    useEffect(() => {
        previousValueRef.current = value;
    });

    return (
        <motion.span {...restProps}>
            {/* <Money value={springValue.get()} /> */}
            {displayValue}
        </motion.span>
    );
};

export default AnimatedNumber;
