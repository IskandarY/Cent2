/**
 * PWA 静默自动更新。
 *
 * iOS 主屏幕应用多是后台恢复、不重新导航，浏览器对 Service Worker
 * 的更新检查又会被节流，只靠 registerSW.js 的默认注册会长期停在旧版，
 * 用户只能回 Safari 刷新再重新添加。这里补上两件事：
 *
 * 1. 主动检查更新：页面加载后、从后台切回前台时、应用开着每 30 分钟，
 *    调用 registration.update()（60 秒内不重复检查，离线失败静默忽略）。
 * 2. 新版接管后自动刷新：sw.ts 里 skipWaiting + clientsClaim，新 SW
 *    激活会触发 controllerchange，此时 reload 一次拿到新版页面。
 *    首次安装也会触发 controllerchange（clientsClaim），但页面加载时
 *    没有旧 controller 的情况不刷新，避免新用户一打开就闪一下；
 *    另用 sessionStorage 时间戳防刷新循环（30 秒内只自动刷一次）。
 */
const RELOAD_GUARD_KEY = "cent-sw-reload-at";
const RELOAD_GUARD_MS = 30_000;
const UPDATE_THROTTLE_MS = 60_000;
const UPDATE_INTERVAL_MS = 30 * 60_000;

export const setupPwaAutoUpdate = () => {
    if (!("serviceWorker" in navigator)) return;

    const hadController = Boolean(navigator.serviceWorker.controller);
    let refreshing = false;

    navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (!hadController || refreshing) return;
        const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) ?? 0);
        if (Date.now() - last < RELOAD_GUARD_MS) return;
        refreshing = true;
        sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
        window.location.reload();
    });

    let registration: ServiceWorkerRegistration | undefined;
    let lastCheckAt = 0;

    const checkForUpdate = () => {
        if (!registration) return;
        const now = Date.now();
        if (now - lastCheckAt < UPDATE_THROTTLE_MS) return;
        lastCheckAt = now;
        // 离线或网络异常时静默失败，下次切回前台会再检查
        registration.update().catch(() => {});
    };

    navigator.serviceWorker.ready
        .then((reg) => {
            registration = reg;
            checkForUpdate();
        })
        .catch(() => {});

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") checkForUpdate();
    });
    // iOS 从后台恢复（含 bfcache）时 pageshow 也会触发，作为补充信号
    window.addEventListener("pageshow", checkForUpdate);
    window.setInterval(checkForUpdate, UPDATE_INTERVAL_MS);
};
