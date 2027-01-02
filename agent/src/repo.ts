/**
 * 账本仓库读写（GitHub / Gitee），格式与网页端 Tidal 同步引擎一致：
 * - meta.json：分类、标签、资产看板等
 * - ledger-<起始序号>.json：账单操作日志，每片最多 1000 条
 */
import { treeDateToStructure } from "../../src/tidal/shared";

export const ENTRY = "ledger";
export const REPO_PREFIX = "cent-journal";
export const CHUNK_SIZE = 1000;

export type Action = {
    type: "update" | "delete" | "meta";
    id: string;
    timestamp: number;
    value?: any;
};

export type Snapshot = {
    chunks: { path: string; sha: string; startIndex: number }[];
    meta: { path: string; sha: string };
    /** 读取时的版本，提交时用于发现并发修改 */
    head?: { commit: string; tree: string; branch: string };
};

/** content 为 null 表示删除（本工具不会删文件） */
export type FileWrite = { path: string; content: unknown; sha?: string };

export class ConflictError extends Error {}

export interface Repo {
    userId(): Promise<number>;
    listBooks(): Promise<string[]>;
    /** 新建私有账本仓库并初始化 meta.json，返回 owner/repo */
    createBook(name: string): Promise<string>;
    snapshot(book: string): Promise<Snapshot>;
    read(book: string, file: { sha: string; path: string }): Promise<any>;
    commit(
        book: string,
        base: Snapshot,
        files: FileWrite[],
        message: string,
    ): Promise<void>;
}

const decode = (base64: string) =>
    JSON.parse(Buffer.from(base64, "base64").toString("utf-8"));
const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value, null, 2), "utf-8").toString("base64");

const request = async (
    url: string,
    init: RequestInit & { headers: Record<string, string> },
) => {
    const res = await fetch(url, init);
    if (res.ok) return res.json() as Promise<any>;
    const text = (await res.text()).slice(0, 300);
    const hint =
        res.status === 401
            ? "（token 无效或已过期）"
            : res.status === 404
              ? "（账本不存在，或 token 没有这个仓库的权限）"
              : "";
    const error = `${init.method ?? "GET"} ${new URL(url).pathname} → ${res.status}${hint} ${text}`;
    if (res.status === 409 || res.status === 422) {
        throw new ConflictError(error);
    }
    throw new Error(error);
};

export const githubRepo = (
    token: string,
    base = "https://api.github.com",
): Repo => {
    const api = (path: string, method = "GET", body?: unknown) =>
        request(`${base}${path}`, {
            method,
            headers: {
                Authorization: `Bearer ${token}`,
                Accept: "application/vnd.github+json",
                "User-Agent": "cent-agent",
            },
            body: body ? JSON.stringify(body) : undefined,
        });

    return {
        userId: async () => (await api("/user")).id,
        createBook: async (name) => {
            const repoName = name.startsWith(REPO_PREFIX)
                ? name
                : `${REPO_PREFIX}-${name}`;
            const created = await api("/user/repos", "POST", {
                name: repoName,
                private: true,
                auto_init: true,
                description: "Cent ledger book",
            });
            const book = created.full_name as string;
            const branch = created.default_branch ?? "main";
            await api(`/repos/${book}/contents/meta.json`, "PUT", {
                message: "Initial commit by Cent agent",
                content: encode({ tags: [] }),
                branch,
            });
            return book;
        },
        listBooks: async () => {
            const names: string[] = [];
            for (let page = 1; ; page += 1) {
                const list = await api(`/user/repos?per_page=100&page=${page}`);
                names.push(
                    ...list
                        .filter((r: any) => r.name.startsWith(REPO_PREFIX))
                        .map((r: any) => r.full_name),
                );
                if (list.length < 100) return names;
            }
        },
        snapshot: async (book) => {
            const branch = (await api(`/repos/${book}`)).default_branch;
            const commit = (await api(`/repos/${book}/git/ref/heads/${branch}`))
                .object.sha;
            const tree = (await api(`/repos/${book}/git/commits/${commit}`))
                .tree.sha;
            const data = await api(
                `/repos/${book}/git/trees/${tree}?recursive=true`,
            );
            const structure = treeDateToStructure(data.tree, ENTRY);
            return { ...structure, head: { commit, tree, branch } };
        },
        read: async (book, file) =>
            decode((await api(`/repos/${book}/git/blobs/${file.sha}`)).content),
        commit: async (book, snapshot, files, message) => {
            const head = snapshot.head!;
            const tree = await api(`/repos/${book}/git/trees`, "POST", {
                base_tree: head.tree,
                tree: files.map((f) => ({
                    path: f.path,
                    mode: "100644",
                    type: "blob",
                    content: JSON.stringify(f.content, null, 2),
                })),
            });
            const commit = await api(`/repos/${book}/git/commits`, "POST", {
                message,
                tree: tree.sha,
                parents: [head.commit],
            });
            // 不带 force：期间别人提交过就会失败，由上层重读后重试
            await api(`/repos/${book}/git/refs/heads/${head.branch}`, "PATCH", {
                sha: commit.sha,
            });
        },
    };
};

export const giteeRepo = (
    token: string,
    base = "https://gitee.com/api/v5",
): Repo => {
    const api = (path: string, method = "GET", body?: unknown) =>
        request(`${base}${path}`, {
            method,
            headers: {
                Authorization: `token ${token}`,
                "Content-Type": "application/json",
            },
            body: body ? JSON.stringify(body) : undefined,
        });

    return {
        userId: async () => (await api("/user")).id,
        createBook: async (name) => {
            const repoName = name.startsWith(REPO_PREFIX)
                ? name
                : `${REPO_PREFIX}-${name}`;
            const me = await api("/user");
            await api("/user/repos", "POST", {
                name: repoName,
                private: true,
                auto_init: true,
                description: "Cent ledger book",
            });
            const book = `${me.login}/${repoName}`;
            await api(`/repos/${book}/contents/meta.json`, "POST", {
                message: "Initial commit by Cent agent",
                content: encode({ tags: [] }),
                branch: "master",
            });
            return book;
        },
        listBooks: async () => {
            const names: string[] = [];
            for (let page = 1; ; page += 1) {
                const list = await api(`/user/repos?per_page=100&page=${page}`);
                names.push(
                    ...list
                        .filter((r: any) =>
                            String(r.path ?? r.name).startsWith(REPO_PREFIX),
                        )
                        .map((r: any) => r.full_name),
                );
                if (list.length < 100) return names;
            }
        },
        snapshot: async (book) => {
            const list = await api(`/repos/${book}/contents`);
            return treeDateToStructure(list, ENTRY);
        },
        read: async (book, file) =>
            decode(
                (
                    await api(
                        `/repos/${book}/contents/${encodeURIComponent(file.path)}`,
                    )
                ).content,
            ),
        // Gitee 只能逐文件写；带旧 sha 写入，文件被别人改过会被拒绝
        commit: async (book, _snapshot, files, message) => {
            for (const f of files) {
                try {
                    await api(
                        `/repos/${book}/contents/${encodeURIComponent(f.path)}`,
                        f.sha ? "PUT" : "POST",
                        { message, content: encode(f.content), sha: f.sha },
                    );
                } catch (e) {
                    // Gitee 用 400 表示 sha 不匹配
                    if (/→ 400/.test((e as Error).message)) {
                        throw new ConflictError((e as Error).message);
                    }
                    throw e;
                }
            }
        },
    };
};
