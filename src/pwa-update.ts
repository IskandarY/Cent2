/**
 * PWA 手动刷新到最新版（设置页「刷新到最新版」按钮调用）。
 *
 * 平时打开应用走 Service Worker 预缓存，速度快但可能停在旧版；
 * 用户在设置里点按时才主动检查更新：
 *
 * - 离线：直接返回 offline，不刷新、不动缓存。
 * - 在线且有新版：等新 Service Worker 激活后刷新页面，返回 updated。
 * - 在线且已是最新：返回 latest，不刷新。
 * - 没有 Service Worker（如普通浏览器未注册）：直接刷新页面，返回 reloading。
 * - 检查出错：返回 error，不清缓存、不注销，避免把用户弄到
 *   没缓存又加载不出的状态。
 */
export type ManualRefreshResult =
    | "updated"
    | "reloading"
    | "latest"
    | "offline"
    | "error";

const ACTIVATE_TIMEOUT_MS = 15_000;
// update() 返回后 installing worker 可能还没挂上，短暂等一等再下结论
const INSTALLING_GRACE_MS = 800;
// 给 toast 留一点展示时间再刷新
const RELOAD_DELAY_MS = 800;

const scheduleReload = () => {
    window.setTimeout(() => window.location.reload(), RELOAD_DELAY_MS);
};

/** Safari 上 SW 的 update()/getRegistration() 偶尔永不返回，必须有超时兜底 */
const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
    Promise.race([
        promise,
        new Promise<T>((_, reject) =>
            window.setTimeout(() => reject(new Error("timeout")), ms),
        ),
    ]);

const waitForActivation = (worker: ServiceWorker): Promise<boolean> =>
    new Promise((resolve) => {
        if (worker.state === "activated") {
            resolve(true);
            return;
        }
        if (worker.state === "redundant") {
            resolve(false);
            return;
        }
        const timer = window.setTimeout(() => {
            // 超时也刷新：新 SW 大概率已经接管，只是事件没等到
            cleanup();
            resolve(true);
        }, ACTIVATE_TIMEOUT_MS);
        const onStateChange = () => {
            if (worker.state === "activated") {
                cleanup();
                resolve(true);
            } else if (worker.state === "redundant") {
                cleanup();
                resolve(false);
            }
        };
        const cleanup = () => {
            window.clearTimeout(timer);
            worker.removeEventListener("statechange", onStateChange);
        };
        worker.addEventListener("statechange", onStateChange);
    });

export const refreshToLatestVersion =
    async (): Promise<ManualRefreshResult> => {
        if (!navigator.onLine) return "offline";

        if (!("serviceWorker" in navigator)) {
            scheduleReload();
            return "reloading";
        }

        let registration: ServiceWorkerRegistration | undefined;
        try {
            registration = await withTimeout(
                navigator.serviceWorker.getRegistration(),
                5_000,
            );
        } catch {
            scheduleReload();
            return "reloading";
        }
        if (!registration) {
            scheduleReload();
            return "reloading";
        }

        const controllerBefore = navigator.serviceWorker.controller;
        let foundWorker: ServiceWorker | null =
            registration.installing ?? registration.waiting;
        const onUpdateFound = () => {
            foundWorker =
                registration.installing ?? registration.waiting ?? foundWorker;
        };
        registration.addEventListener("updatefound", onUpdateFound);

        try {
            // 新版预缓存约 3MB，慢网下 update() 可能挂很久；超时就直接刷新，
            // 刷新后浏览器会继续在后台装新 SW，下次打开即新版
            await withTimeout(registration.update(), 12_000);
        } catch {
            registration.removeEventListener("updatefound", onUpdateFound);
            const pending = registration.installing ?? registration.waiting;
            if (!pending) {
                scheduleReload();
                return "reloading";
            }
            foundWorker = pending;
        }

        // updatefound / installing 挂载有竞态，短暂轮询确认
        const deadline = Date.now() + INSTALLING_GRACE_MS;
        while (!foundWorker && Date.now() < deadline) {
            foundWorker = registration.installing ?? registration.waiting;
            if (!foundWorker) {
                await new Promise((res) => window.setTimeout(res, 100));
            }
        }
        registration.removeEventListener("updatefound", onUpdateFound);

        if (!foundWorker) {
            // 新 SW 可能已快速激活接管（skipWaiting），controller 换了就是有新版
            const controllerNow = navigator.serviceWorker.controller;
            if (controllerBefore && controllerNow !== controllerBefore) {
                scheduleReload();
                return "updated";
            }
            return "latest";
        }

        const activated = await waitForActivation(foundWorker);
        if (!activated) return "error";
        scheduleReload();
        return "updated";
    };
