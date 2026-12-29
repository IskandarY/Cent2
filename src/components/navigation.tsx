import { motion, useReducedMotion } from "motion/react";
import { useMemo } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router";
import ComplexAddButton from "./add-button";
import { goAddBill } from "./bill-editor";
import { showSettings } from "./settings";

export default function Navigation() {
    const location = useLocation();
    const navigate = useNavigate();
    const reduceMotion = useReducedMotion();

    const currentTab = useMemo(() => {
        return ["/stat", "/", "/assets"].find((x) => location.pathname === x);
    }, [location.pathname]);

    const switchTab = (value: "/" | "/stat" | "/assets") => {
        navigate(`${value}`);
    };

    const capsuleTransition = reduceMotion
        ? { duration: 0 }
        : {
              type: "spring" as const,
              stiffness: 430,
              damping: 36,
              mass: 0.85,
          };

    const centerButton = (
        value: "/" | "/stat",
        label: string,
        iconClass: string,
    ) => {
        const active = currentTab === value;
        return (
            <button
                type="button"
                aria-label={label}
                aria-current={active ? "page" : undefined}
                className={`relative flex-1 h-full w-full rounded-full flex items-center justify-center cursor-pointer transition-colors duration-300 hover:bg-accent active:scale-95 ${
                    active
                        ? "text-primary-foreground hover:bg-transparent"
                        : "text-muted-foreground"
                }`}
                onClick={() => switchTab(value)}
            >
                {active && (
                    <motion.span
                        layoutId="cent-bottom-nav-capsule"
                        className="absolute inset-0 rounded-full bg-primary"
                        transition={capsuleTransition}
                    />
                )}
                <i className={`relative z-10 ${iconClass} size-5`}></i>
            </button>
        );
    };

    return createPortal(
        <div
            className="floating-tab fixed w-screen h-18 flex items-center justify-around sm:h-screen
         sm:w-18 sm:flex-col sm:justify-start z-[0] 
         bottom-[calc(.25rem+env(safe-area-inset-bottom))]
         sm:top-[env(safe-area-inset-top)] sm:left-[calc(.25rem+env(safe-area-inset-left))]"
        >
            {/* assets */}
            <button
                type="button"
                aria-label="资产"
                aria-current={currentTab === "/assets" ? "page" : undefined}
                title="资产"
                className={`w-14 h-14 sm:w-10 sm:h-10 cursor-pointer flex items-center justify-center rounded-full border shadow-[0_8px_24px_rgb(22_40_63/0.14)] m-2 transition-[background-color,color,border-color,transform] duration-300 hover:bg-accent active:scale-95 ${
                    currentTab === "/assets"
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-card text-foreground"
                }`}
                onClick={() => switchTab("/assets")}
            >
                <i className="icon-[mdi--wallet-outline] size-5"></i>
            </button>

            {/* middle group */}
            <div className="relative flex items-center rounded-full p-1 bg-card border w-56 h-14 m-2 shadow-[0_8px_24px_rgb(22_40_63/0.14)] sm:flex-col sm:w-10 sm:h-50 sm:-order-1">
                {centerButton("/", "记账", "icon-[mdi--format-align-center]")}

                <ComplexAddButton
                    onClick={() => {
                        goAddBill();
                    }}
                />

                {centerButton("/stat", "统计", "icon-[mdi--chart-box-outline]")}
            </div>

            {/* settings */}
            <button
                type="button"
                aria-label="设置"
                className="w-14 h-14 sm:w-10 sm:h-10 cursor-pointer flex items-center justify-center rounded-full border bg-card text-muted-foreground shadow-[0_8px_24px_rgb(22_40_63/0.14)] m-2 transition-[background-color,color,transform] duration-300 hover:bg-accent active:scale-95"
                onClick={() => {
                    showSettings();
                }}
            >
                <i className="icon-[mdi--more-horiz] size-5"></i>
            </button>
        </div>,
        document.body,
    );
}
