/// <reference lib="webworker" />

import { CacheableResponsePlugin } from "workbox-cacheable-response";
import { clientsClaim } from "workbox-core";
import { createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { CacheFirst } from "workbox-strategies";

declare const self: ServiceWorkerGlobalScope & {
    __WB_MANIFEST: Array<any>;
};

clientsClaim();
self.skipWaiting();

// Safari 兼容：重新构造 Response，去除重定向元数据
const rebuildResponse = async (response: Response) => {
    const cloned = response.clone();
    const body = await cloned.arrayBuffer();
    const headers = new Headers(cloned.headers);
    // body 已解码，保留压缩头会让浏览器二次解压失败
    headers.delete("content-encoding");
    headers.delete("content-length");

    return new Response(body, {
        status: cloned.status,
        statusText: cloned.statusText,
        headers,
    });
};

// 导航 network-first：在线时拿最新 index.html，部署新版后冷打开即新版；
// 网络失败或超时回退预缓存，离线也能开。SW 自身的 fetch 不会被自己拦截。
const NAVIGATION_NETWORK_TIMEOUT_MS = 3000;

const fetchFreshIndex = async () => {
    const controller = new AbortController();
    const timer = setTimeout(
        () => controller.abort(),
        NAVIGATION_NETWORK_TIMEOUT_MS,
    );
    try {
        const response = await fetch("/index.html", {
            cache: "no-cache",
            credentials: "same-origin",
            signal: controller.signal,
        });
        if (!response.ok) {
            throw new Error(`index.html ${response.status}`);
        }
        return response;
    } finally {
        clearTimeout(timer);
    }
};

const navigationHandler = async (params: any) => {
    try {
        return await rebuildResponse(await fetchFreshIndex());
    } catch {
        const handler = createHandlerBoundToURL("/index.html");
        return rebuildResponse(await handler(params));
    }
};

// 不处理 .well-known、_headers 等站点元数据路径，直接走网络
registerRoute(
    new NavigationRoute(navigationHandler, {
        denylist: [
            /\/\.well-known(\/|$)/,
            /\/_headers(\/|$)/,
            /\/__headers(\/|$)/,
        ],
    }),
);

// 预缓存由 VitePWA 注入的所有静态资源。
// 必须在导航路由之后注册：Workbox 按注册顺序匹配，预缓存路由会把
// "/" 当作 index.html 命中，先注册就会盖掉上面的 network-first 导航。
precacheAndRoute(self.__WB_MANIFEST);

// 缓存第三方cdn逻辑
registerRoute(
    ({ url }) => url.href.startsWith("https://cdn.jsdelivr.net/npm/jieba-wasm"),

    // 缓存策略
    new CacheFirst({
        cacheName: "cdn-jieba-wasm-cache",
        plugins: [
            // 可缓存响应插件 (确保缓存跨域的 Opaque Response)
            new CacheableResponsePlugin({
                statuses: [0, 200],
            }),
        ],
    }),
);
