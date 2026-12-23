import { Component, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";

type Props = {
    children: ReactNode;
    /** 路由变化时重置错误状态 */
    resetKey: string;
    onBack: () => void;
};

type State = { hasError: boolean };

class Boundary extends Component<Props, State> {
    state: State = { hasError: false };

    static getDerivedStateFromError(): State {
        return { hasError: true };
    }

    componentDidCatch(error: unknown) {
        console.error("[cent] page render error:", error);
    }

    componentDidUpdate(prev: Props) {
        if (prev.resetKey !== this.props.resetKey && this.state.hasError) {
            this.setState({ hasError: false });
        }
    }

    render() {
        if (!this.state.hasError) {
            return this.props.children;
        }
        return (
            <div className="w-full h-full flex flex-col items-center justify-center gap-4 p-6 text-center">
                <p className="text-base font-medium">这个页面打开失败了</p>
                <p className="text-sm text-muted-foreground">
                    可能是刚更新了版本，刷新一下通常就好，账单数据不受影响。
                </p>
                <div className="flex gap-3">
                    <button
                        type="button"
                        className="rounded-full bg-[#16283f] px-5 py-2.5 text-sm text-white cursor-pointer dark:bg-[#e8eef7] dark:text-[#16283f]"
                        onClick={() => window.location.reload()}
                    >
                        重新加载
                    </button>
                    <button
                        type="button"
                        className="rounded-full border px-5 py-2.5 text-sm cursor-pointer"
                        onClick={this.props.onBack}
                    >
                        返回
                    </button>
                </div>
            </div>
        );
    }
}

export default function PageErrorBoundary({
    children,
}: {
    children: ReactNode;
}) {
    const location = useLocation();
    const navigate = useNavigate();
    return (
        <Boundary resetKey={location.pathname} onBack={() => navigate(-1)}>
            {children}
        </Boundary>
    );
}
