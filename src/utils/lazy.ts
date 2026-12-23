import { lazy } from "react";

const RELOAD_GUARD_KEY = "cent-chunk-reload-at";

/**
 * 懒加载页面 chunk。
 *
 * 部署新版后，旧页面内存里还是旧版代码，首次进入某个懒加载页面时
 * 请求的旧 hash chunk 已被新版 Service Worker 清理、服务器上也不存在，
 * import 会失败；没有错误边界时 React 会整页白屏卡死。
 * 这里失败时自动刷新一次拿到新版（10 秒内只刷一次，防死循环），
 * 刷新后仍失败则把错误抛给错误边界显示兜底界面。
 */
export const lazyWithReload = (
    preload: Parameters<typeof lazy>[0],
    guard?: () => Promise<void>,
) => {
    const safeLoad = async () => {
        try {
            await guard?.();
            return await preload();
        } catch (error) {
            const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) ?? 0);
            if (Date.now() - last > 10_000) {
                sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
                window.location.reload();
                // 刷新期间保持 Suspense 挂起，避免先闪白屏/报错
                return new Promise<never>(() => {});
            }
            throw error;
        }
    };

    // 预加载（失败不抛未捕获异常，真正进入页面时 safeLoad 会处理）
    // 等首屏空闲后再预加载，避免图表等大文件与首页抢带宽
    const warmUp = () => {
        preload().catch(() => {});
    };
    if (typeof requestIdleCallback === "function") {
        requestIdleCallback(warmUp, { timeout: 5000 });
    } else {
        setTimeout(warmUp, 2000);
    }
    return lazy(safeLoad);
};
