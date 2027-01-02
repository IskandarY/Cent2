/** 账单与资产的业务操作，字段含义与网页端保持一致 */
import { v4 } from "uuid";
import { fetchCurrency } from "../../src/api/currency";
import {
    assetClassName,
    holdingCny,
    isDisplayArchived,
    PENDING_TAG_ID,
    PENDING_TAG_NAME,
    resolveAssetClass,
    sourceName,
    summarizeAssets,
    upcomingReminders,
    withTodaySnapshot,
} from "../../src/asset-board";
import {
    applyImport,
    type ImportMode,
    parseImportText,
} from "../../src/asset-board/import";
import { amountToNumber, numberToAmount } from "../../src/ledger/bill";
import { BillCategories } from "../../src/ledger/category";
import type {
    AiReport,
    AssetReminder,
    Bill,
    BillCategory,
    GlobalMeta,
} from "../../src/ledger/type";
import zh from "../../src/locale/lang/zh.json";
import {
    type Action,
    CHUNK_SIZE,
    ConflictError,
    ENTRY,
    type FileWrite,
    type Repo,
    type Snapshot,
} from "./repo";

const round = (n: number) => Math.round(n * 100) / 100;

const pad = (n: number) => String(n).padStart(2, "0");
const formatTime = (t: number) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** "2027-01-02" 或 "2027-01-02 13:30"（按运行机器的时区）→ 时间戳 */
const parseTime = (text: string, endOfDay = false) => {
    const m = text.match(
        /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/,
    );
    if (!m)
        throw new Error(`时间格式应为 YYYY-MM-DD 或 YYYY-MM-DD HH:mm：${text}`);
    const [, y, mo, d, h, mi] = m;
    const date = new Date(
        Number(y),
        Number(mo) - 1,
        Number(d),
        h ? Number(h) : endOfDay ? 23 : 12,
        mi ? Number(mi) : endOfDay ? 59 : 0,
        !h && endOfDay ? 59 : 0,
    );
    if (date.getMonth() !== Number(mo) - 1)
        throw new Error(`日期不存在：${text}`);
    return date.getTime();
};

const categoryName = (c: BillCategory) =>
    c.customName ? c.name : ((zh as Record<string, string>)[c.name] ?? c.name);

const categoriesOf = (meta: GlobalMeta) => meta.categories ?? BillCategories;

const findCategory = (meta: GlobalMeta, type: string, key?: string) => {
    const list = categoriesOf(meta).filter((c) => c.type === type);
    const fallback = type === "income" ? "other-income" : "other-expenses";
    if (!key) return list.find((c) => c.id === fallback) ?? list[0];
    const hit = list.find(
        (c) =>
            c.id === key || categoryName(c).toLowerCase() === key.toLowerCase(),
    );
    if (!hit) {
        throw new Error(
            `没有这个${type === "income" ? "收入" : "支出"}分类：${key}。可选：${list.map(categoryName).join("、")}`,
        );
    }
    return hit;
};

const readMeta = async (
    repo: Repo,
    book: string,
    snapshot: Snapshot,
): Promise<GlobalMeta> =>
    snapshot.meta.sha
        ? await repo.read(book, snapshot.meta)
        : ({} as GlobalMeta);

const readBills = async (
    repo: Repo,
    book: string,
    snapshot: Snapshot,
): Promise<Bill[]> => {
    const chunks: Action[][] = [];
    // 分批读取，避免一次并发过多触发限流
    for (let i = 0; i < snapshot.chunks.length; i += 5) {
        chunks.push(
            ...(await Promise.all(
                snapshot.chunks.slice(i, i + 5).map((c) => repo.read(book, c)),
            )),
        );
    }
    const latest = new Map<string, Bill | null>();
    for (const action of chunks.flat()) {
        if (action.type === "update") latest.set(action.value.id, action.value);
        else if (action.type === "delete") latest.set(action.value, null);
    }
    return [...latest.values()]
        .filter((b): b is Bill => b !== null)
        .sort((a, b) => b.time - a.time);
};

type Plan<T> = {
    actions?: Omit<Action, "id" | "timestamp">[];
    meta?: GlobalMeta;
    result: T;
};

/** 读 → 算 → 写；写入冲突时基于最新数据整体重做 */
const transaction = async <T>(
    repo: Repo,
    book: string,
    message: string,
    plan: (snapshot: Snapshot, meta: GlobalMeta) => Promise<Plan<T>>,
): Promise<T> => {
    for (let attempt = 1; ; attempt += 1) {
        const snapshot = await repo.snapshot(book);
        const meta = await readMeta(repo, book, snapshot);
        const { actions, meta: nextMeta, result } = await plan(snapshot, meta);
        const files: FileWrite[] = [];
        if (actions?.length) {
            const last = snapshot.chunks.at(-1);
            const existing: Action[] = last ? await repo.read(book, last) : [];
            const timestamp = Date.now();
            const all = [
                ...existing,
                ...actions.map((a) => ({ ...a, id: v4(), timestamp })),
            ];
            const start = last?.startIndex ?? 0;
            for (let i = 0; i < all.length; i += CHUNK_SIZE) {
                files.push({
                    path: `${ENTRY}-${start + i}.json`,
                    content: all.slice(i, i + CHUNK_SIZE),
                    sha: i === 0 ? last?.sha : undefined,
                });
            }
        }
        if (nextMeta) {
            files.push({
                path: "meta.json",
                content: { ...nextMeta, __updated_at: Date.now() },
                sha: snapshot.meta.sha || undefined,
            });
        }
        if (!files.length) return result;
        try {
            await repo.commit(book, snapshot, files, message);
            return result;
        } catch (e) {
            if (!(e instanceof ConflictError) || attempt >= 3) throw e;
        }
    }
};

const describeBill = (meta: GlobalMeta, b: Bill) => {
    const category = categoriesOf(meta).find((c) => c.id === b.categoryId);
    return {
        id: b.id,
        time: formatTime(b.time),
        type: b.type,
        amount: amountToNumber(b.amount),
        category: category ? categoryName(category) : b.categoryId,
        comment: b.comment || undefined,
        tags: b.tagIds?.length
            ? b.tagIds.map(
                  (id) => meta.tags?.find((t) => t.id === id)?.name ?? id,
              )
            : undefined,
        original: b.currency
            ? `${b.currency.target} ${amountToNumber(b.currency.amount)}`
            : undefined,
    };
};

export const describeBook = async (repo: Repo, book: string) => {
    const meta = await readMeta(repo, book, await repo.snapshot(book));
    const categories = categoriesOf(meta);
    const list = (type: string) =>
        categories
            .filter((c) => c.type === type)
            .map((c) => ({
                id: c.id,
                name: categoryName(c),
                parent: c.parent,
            }));
    return {
        book,
        baseCurrency: meta.baseCurrency ?? "CNY",
        expenseCategories: list("expense"),
        incomeCategories: list("income"),
        tags: (meta.tags ?? []).map((t) => t.name),
    };
};

export type BillQuery = {
    from?: string;
    to?: string;
    type?: "income" | "expense";
    category?: string;
    keyword?: string;
    limit?: number;
};

export const queryBills = async (
    repo: Repo,
    book: string,
    query: BillQuery,
) => {
    const snapshot = await repo.snapshot(book);
    const meta = await readMeta(repo, book, snapshot);
    const from = query.from ? parseTime(query.from.slice(0, 10)) - 43200000 : 0;
    const to = query.to ? parseTime(query.to.slice(0, 10), true) : Infinity;
    const matched = (await readBills(repo, book, snapshot)).filter((b) => {
        if (b.time < from || b.time > to) return false;
        if (query.type && b.type !== query.type) return false;
        const d = describeBill(meta, b);
        if (query.category) {
            const category = categoriesOf(meta).find(
                (c) => c.id === b.categoryId,
            );
            const parent = categoriesOf(meta).find(
                (c) => c.id === category?.parent,
            );
            const names = [category, parent].flatMap((c) =>
                c ? [c.id, categoryName(c)] : [],
            );
            if (!names.includes(query.category)) return false;
        }
        if (query.keyword) {
            const text = `${d.comment ?? ""} ${d.category} ${d.tags?.join(" ") ?? ""}`;
            if (!text.toLowerCase().includes(query.keyword.toLowerCase())) {
                return false;
            }
        }
        return true;
    });
    // 统计口径与网页一致：「待整理」的账单不计入收支
    const counted = matched.filter((b) => !b.tagIds?.includes(PENDING_TAG_ID));
    const total = (type: string) =>
        round(
            counted
                .filter((b) => b.type === type)
                .reduce((sum, b) => sum + amountToNumber(b.amount), 0),
        );
    const byCategory: Record<string, number> = {};
    const byMonth: Record<string, { expense: number; income: number }> = {};
    for (const b of counted) {
        const d = describeBill(meta, b);
        const key = `${b.type === "income" ? "收入" : "支出"}/${d.category}`;
        byCategory[key] = round((byCategory[key] ?? 0) + d.amount);
        const month = d.time.slice(0, 7);
        byMonth[month] ??= { expense: 0, income: 0 };
        byMonth[month][b.type] = round(byMonth[month][b.type] + d.amount);
    }
    const limit = query.limit ?? 50;
    return {
        baseCurrency: meta.baseCurrency ?? "CNY",
        count: matched.length,
        totalExpense: total("expense"),
        totalIncome: total("income"),
        byCategory,
        byMonth,
        bills: matched.slice(0, limit).map((b) => describeBill(meta, b)),
        truncated: matched.length > limit,
    };
};

export type NewBill = {
    amount: number;
    type?: "income" | "expense";
    category?: string;
    comment?: string;
    time?: string;
    tags?: string[];
    currency?: string;
    pending?: boolean;
};

const toAmounts = async (
    meta: GlobalMeta,
    amount: number,
    currency: string | undefined,
    time: number,
) => {
    const base = meta.baseCurrency ?? "CNY";
    const value = numberToAmount(Math.abs(amount));
    const target = currency?.toUpperCase();
    if (!target || target === base) return { amount: value };
    const custom = meta.customCurrencies?.find(
        (c) => c.id.toUpperCase() === target || c.name === currency,
    );
    // rate：1 单位本位币 = rate 单位外币
    const rate = custom
        ? 1 / custom.rateToBase
        : (await fetchCurrency(base, time))[target];
    if (!rate) throw new Error(`查不到 ${target} 对 ${base} 的汇率`);
    return {
        amount: Math.round(value / rate),
        currency: { base, target: custom?.id ?? target, amount: value },
    };
};

export const addBills = async (repo: Repo, book: string, items: NewBill[]) => {
    const creatorId = await repo.userId();
    const ids = items.map(() => v4());
    return transaction(
        repo,
        book,
        `[cent-agent] add ${items.length} bills`,
        async (_snapshot, meta) => {
            const tags = [...(meta.tags ?? [])];
            let tagsChanged = false;
            const tagId = (name: string, id: string = v4()) => {
                const hit = tags.find((t) => t.name === name || t.id === name);
                if (hit) return hit.id;
                tags.push({ id, name });
                tagsChanged = true;
                return id;
            };
            const bills: Bill[] = [];
            for (const [i, item] of items.entries()) {
                if (!(Math.abs(item.amount) > 0)) {
                    throw new Error(`第 ${i + 1} 笔金额必须大于 0`);
                }
                const type = item.type ?? "expense";
                const time = item.time ? parseTime(item.time) : Date.now();
                const tagIds = (item.tags ?? []).map((name) => tagId(name));
                if (item.pending) {
                    tagIds.push(tagId(PENDING_TAG_NAME, PENDING_TAG_ID));
                }
                bills.push({
                    id: ids[i],
                    type,
                    categoryId: findCategory(meta, type, item.category).id,
                    creatorId,
                    comment: item.comment,
                    time,
                    ...(tagIds.length ? { tagIds } : {}),
                    ...(await toAmounts(
                        meta,
                        item.amount,
                        item.currency,
                        time,
                    )),
                });
            }
            const nextMeta = tagsChanged ? { ...meta, tags } : undefined;
            return {
                actions: bills.map((value) => ({ type: "update", value })),
                meta: nextMeta,
                result: {
                    added: bills.map((b) => describeBill(nextMeta ?? meta, b)),
                },
            };
        },
    );
};

export const updateBill = async (
    repo: Repo,
    book: string,
    id: string,
    patch: Partial<NewBill>,
) =>
    transaction(
        repo,
        book,
        "[cent-agent] update bill",
        async (snapshot, meta) => {
            const bill = (await readBills(repo, book, snapshot)).find(
                (b) => b.id === id,
            );
            if (!bill) throw new Error(`找不到账单：${id}`);
            const type = patch.type ?? bill.type;
            const time = patch.time ? parseTime(patch.time) : bill.time;
            let next: Bill = { ...bill, type, time };
            if (patch.comment !== undefined) next.comment = patch.comment;
            if (patch.category || type !== bill.type) {
                next.categoryId = findCategory(meta, type, patch.category).id;
            }
            if (patch.amount !== undefined || patch.currency) {
                const { currency: _old, ...rest } = next;
                next = {
                    ...rest,
                    ...(await toAmounts(
                        meta,
                        patch.amount ??
                            amountToNumber(
                                bill.currency?.amount ?? bill.amount,
                            ),
                        patch.currency ?? bill.currency?.target,
                        time,
                    )),
                };
            }
            return {
                actions: [{ type: "update", value: next }],
                result: { updated: describeBill(meta, next) },
            };
        },
    );

export const deleteBills = async (repo: Repo, book: string, ids: string[]) =>
    transaction(
        repo,
        book,
        `[cent-agent] delete ${ids.length} bills`,
        async (snapshot, meta) => {
            const bills = await readBills(repo, book, snapshot);
            const targets = ids.map((id) => {
                const bill = bills.find((b) => b.id === id);
                if (!bill) throw new Error(`找不到账单：${id}`);
                return bill;
            });
            return {
                actions: ids.map((value) => ({ type: "delete", value })),
                result: {
                    deleted: targets.map((b) => describeBill(meta, b)),
                },
            };
        },
    );

export const getAssets = async (repo: Repo, book: string) => {
    const meta = await readMeta(repo, book, await repo.snapshot(book));
    const data = meta.assets ?? { holdings: [] };
    const summary = summarizeAssets(data);
    return {
        totalCny: round(summary.totalCny),
        byClass: summary.byClass.map((c) => ({
            name: c.name,
            cny: round(c.cny),
            pct: round(c.pct),
        })),
        bySource: summary.bySource.map((s) => ({
            source: sourceName(s.source),
            cny: round(s.cny),
        })),
        missingFxRates: summary.missingFx,
        targets: data.targets,
        holdings: data.holdings.map((h) => ({
            ...h,
            source: sourceName(h.source),
            assetClass: assetClassName(resolveAssetClass(h)),
            valueCny: round(holdingCny(h, data.fxRates).cny),
            hidden: isDisplayArchived(h, data.fxRates) || undefined,
        })),
        upcomingReminders: upcomingReminders(data.reminders, 30),
    };
};

export const importAssets = async (
    repo: Repo,
    book: string,
    content: string,
    mode: ImportMode = "merge",
) => {
    const parsed = parseImportText(content);
    if (parsed.errors.length) {
        throw new Error(
            `有内容无法识别，未写入：\n${parsed.errors.join("\n")}`,
        );
    }
    if (!parsed.holdings.length && !parsed.reminders?.length) {
        throw new Error("没有识别到任何持仓或事项");
    }
    return transaction(
        repo,
        book,
        "[cent-agent] import assets",
        async (_snapshot, meta) => {
            const result = applyImport(
                meta.assets ?? { holdings: [] },
                parsed,
                parsed.holdings.length ? mode : "merge",
            );
            // 补齐缺失的外币汇率，否则这些持仓不会折算进总资产
            const missing = summarizeAssets(result.data).missingFx;
            const warnings: string[] = [];
            if (missing.length) {
                try {
                    const rates = await fetchCurrency("CNY");
                    const asOf = formatTime(Date.now()).slice(0, 10);
                    for (const cur of missing) {
                        if (rates[cur] > 0) {
                            result.data.fxRates![cur] = {
                                rateToCny: Number(
                                    (1 / rates[cur]).toPrecision(6),
                                ),
                                asOf,
                            };
                        }
                    }
                } catch {
                    warnings.push("汇率获取失败");
                }
                const still = summarizeAssets(result.data).missingFx;
                if (still.length) {
                    warnings.push(
                        `缺汇率未折算：${still.join("、")}（可在资产页手动填写）`,
                    );
                }
            }
            const assets = withTodaySnapshot(result.data);
            return {
                meta: {
                    ...meta,
                    assets: { ...assets, updatedAt: new Date().toISOString() },
                },
                result: {
                    added: result.added,
                    updated: result.updated,
                    totalCny: round(summarizeAssets(assets).totalCny),
                    warnings,
                },
            };
        },
    );
};

/** 待整理账单：用户随手记、还没定分类的 */
export const listPendingBills = async (repo: Repo, book: string) => {
    const snapshot = await repo.snapshot(book);
    const meta = await readMeta(repo, book, snapshot);
    const pending = (await readBills(repo, book, snapshot)).filter((b) =>
        b.tagIds?.includes(PENDING_TAG_ID),
    );
    return {
        count: pending.length,
        bills: pending.map((b) => describeBill(meta, b)),
    };
};

export type OrganizeItem = {
    id: string;
    category?: string;
    comment?: string;
    type?: "income" | "expense";
    amount?: number;
    time?: string;
    tags?: string[];
};

/** 批量整理待整理账单：定分类/备注/标签，并去掉待整理标记 */
export const organizeBills = async (
    repo: Repo,
    book: string,
    items: OrganizeItem[],
) =>
    transaction(
        repo,
        book,
        `[cent-agent] organize ${items.length} bills`,
        async (snapshot, meta) => {
            const bills = await readBills(repo, book, snapshot);
            const tags = [...(meta.tags ?? [])];
            let tagsChanged = false;
            const tagId = (name: string) => {
                const hit = tags.find((t) => t.name === name || t.id === name);
                if (hit) return hit.id;
                const id = v4();
                tags.push({ id, name });
                tagsChanged = true;
                return id;
            };
            const nextBills: Bill[] = [];
            for (const item of items) {
                const bill = bills.find((b) => b.id === item.id);
                if (!bill) throw new Error(`找不到账单：${item.id}`);
                const type = item.type ?? bill.type;
                const time = item.time ? parseTime(item.time) : bill.time;
                let next: Bill = { ...bill, type, time };
                if (item.comment !== undefined) next.comment = item.comment;
                if (item.category || type !== bill.type) {
                    next.categoryId = findCategory(meta, type, item.category).id;
                }
                if (item.amount !== undefined) {
                    const { currency: _old, ...rest } = next;
                    next = {
                        ...rest,
                        ...(await toAmounts(
                            meta,
                            item.amount,
                            bill.currency?.target,
                            time,
                        )),
                    };
                }
                const kept = (bill.tagIds ?? []).filter(
                    (id) => id !== PENDING_TAG_ID,
                );
                const added = (item.tags ?? []).map(tagId);
                const tagIds = [...new Set([...kept, ...added])];
                if (tagIds.length) next.tagIds = tagIds;
                else delete next.tagIds;
                nextBills.push(next);
            }
            const nextMeta = tagsChanged ? { ...meta, tags } : undefined;
            return {
                actions: nextBills.map((value) => ({
                    type: "update" as const,
                    value,
                })),
                meta: nextMeta,
                result: {
                    organized: nextBills.map((b) =>
                        describeBill(nextMeta ?? meta, b),
                    ),
                },
            };
        },
    );

/** 资产每日快照历史：总资产与来源分布随时间变化 */
export const getAssetHistory = async (
    repo: Repo,
    book: string,
    query: { from?: string; to?: string; limit?: number },
) => {
    const meta = await readMeta(repo, book, await repo.snapshot(book));
    const snapshots = [...(meta.assets?.snapshots ?? [])].sort((a, b) =>
        a.date.localeCompare(b.date),
    );
    const filtered = snapshots.filter(
        (s) =>
            (!query.from || s.date >= query.from) &&
            (!query.to || s.date <= query.to),
    );
    const limit = query.limit ?? 90;
    const picked = filtered.slice(-limit);
    const first = picked[0];
    const last = picked.at(-1);
    return {
        count: picked.length,
        changeCny:
            first && last ? round(last.totalCny - first.totalCny) : undefined,
        snapshots: picked.map((s) => ({
            date: s.date,
            totalCny: round(s.totalCny),
            bySource: s.bySource
                ? Object.fromEntries(
                      Object.entries(s.bySource).map(([k, v]) => [
                          sourceName(k),
                          round(v),
                      ]),
                  )
                : undefined,
            flows: s.flows,
        })),
    };
};

const saveAssets = (
    meta: GlobalMeta,
    assets: NonNullable<GlobalMeta["assets"]>,
) => ({
    ...meta,
    assets: { ...assets, updatedAt: new Date().toISOString() },
});

export const listReminders = async (repo: Repo, book: string) => {
    const meta = await readMeta(repo, book, await repo.snapshot(book));
    return { reminders: meta.assets?.reminders ?? [] };
};

export type ReminderInput = Omit<AssetReminder, "id"> & { id?: string };

/** 新增或修改到期/续费事项（带 id 为修改） */
export const upsertReminder = async (
    repo: Repo,
    book: string,
    input: ReminderInput,
) =>
    transaction(
        repo,
        book,
        "[cent-agent] upsert reminder",
        async (_snapshot, meta) => {
            const data = meta.assets ?? { holdings: [] };
            const reminders = [...(data.reminders ?? [])];
            const reminder: AssetReminder = {
                ...input,
                id: input.id ?? v4(),
            };
            const idx = reminders.findIndex((r) => r.id === reminder.id);
            if (idx >= 0) reminders[idx] = reminder;
            else reminders.push(reminder);
            return {
                meta: saveAssets(meta, { ...data, reminders }),
                result: { reminder },
            };
        },
    );

export const deleteReminder = async (repo: Repo, book: string, id: string) =>
    transaction(
        repo,
        book,
        "[cent-agent] delete reminder",
        async (_snapshot, meta) => {
            const data = meta.assets ?? { holdings: [] };
            const reminders = (data.reminders ?? []).filter(
                (r) => r.id !== id,
            );
            if (reminders.length === (data.reminders ?? []).length) {
                throw new Error(`找不到事项：${id}`);
            }
            return {
                meta: saveAssets(meta, { ...data, reminders }),
                result: { deleted: id },
            };
        },
    );

/** 设置配置目标（占总资产百分比），传 null 清除某项 */
export const setTargets = async (
    repo: Repo,
    book: string,
    targets: {
        equity?: number | null;
        gold?: number | null;
        fixed?: number | null;
    },
) =>
    transaction(
        repo,
        book,
        "[cent-agent] set allocation targets",
        async (_snapshot, meta) => {
            const data = meta.assets ?? { holdings: [] };
            const next = { ...data.targets };
            for (const key of ["equity", "gold", "fixed"] as const) {
                const v = targets[key];
                if (v === null) delete next[key];
                else if (v !== undefined) {
                    if (!(v > 0 && v <= 100)) {
                        throw new Error(`目标百分比应在 0-100 之间：${key}`);
                    }
                    next[key] = v;
                }
            }
            return {
                meta: saveAssets(meta, { ...data, targets: next }),
                result: { targets: next },
            };
        },
    );

/**
 * 把 AI 报告写回账本，Cent 记账页/资产页直接展示最新一份。
 * 内容由 AI 根据数据自由发挥，Cent 不规定结构。
 */
export const postReport = async (
    repo: Repo,
    book: string,
    input: {
        page: AiReport["page"];
        title: string;
        body: string;
        author?: string;
    },
) =>
    transaction(
        repo,
        book,
        "[cent-agent] post AI report",
        async (_snapshot, meta) => {
            const report: AiReport = {
                id: v4(),
                page: input.page,
                title: input.title,
                body: input.body,
                author: input.author,
                createdAt: new Date().toISOString(),
            };
            const aiReports = [report, ...(meta.aiReports ?? [])].slice(
                0,
                30,
            );
            return {
                meta: { ...meta, aiReports },
                result: { report },
            };
        },
    );

export const getReports = async (
    repo: Repo,
    book: string,
    page?: AiReport["page"],
    limit = 5,
) => {
    const meta = await readMeta(repo, book, await repo.snapshot(book));
    const reports = (meta.aiReports ?? [])
        .filter((r) => !page || r.page === page)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit);
    return { reports };
};

export type HoldingInput = {
    id?: string;
    source: string;
    name: string;
    kind?: string;
    code?: string;
    quantity?: number | null;
    costPrice?: number | null;
    manualValue?: number | null;
    price?: number | null;
    priceAsOf?: string;
    currency?: string;
    channel?: string;
    market?: string;
    counted?: boolean;
    assetClass?: string;
    expiryDate?: string;
    archived?: boolean;
    availableCash?: number | null;
    note?: string;
};

/** 新增或修改单条持仓（带 id 或同来源同名同代码为修改），改后刷新当日快照 */
export const upsertHolding = async (
    repo: Repo,
    book: string,
    input: HoldingInput,
) =>
    transaction(
        repo,
        book,
        "[cent-agent] upsert holding",
        async (_snapshot, meta) => {
            const data = meta.assets ?? { holdings: [] };
            const holdings = [...data.holdings];
            const idx = holdings.findIndex(
                (h) =>
                    (input.id && h.id === input.id) ||
                    (!input.id &&
                        h.source === input.source &&
                        h.name === input.name &&
                        (h.code ?? "") === (input.code ?? "")),
            );
            const prev = idx >= 0 ? holdings[idx] : undefined;
            const holding = {
                ...prev,
                ...input,
                id: prev?.id ?? input.id ?? v4(),
                kind: (input.kind ?? prev?.kind ?? "cash") as never,
                currency: input.currency ?? prev?.currency ?? "CNY",
                assetClass: (input.assetClass ??
                    prev?.assetClass) as never,
                updatedAt: new Date().toISOString(),
            };
            if (idx >= 0) holdings[idx] = holding;
            else holdings.push(holding);
            const assets = withTodaySnapshot({ ...data, holdings });
            return {
                meta: saveAssets(meta, assets),
                result: {
                    holding,
                    totalCny: round(summarizeAssets(assets).totalCny),
                },
            };
        },
    );

/** 删除持仓（按 id 列表）。执行前应向用户确认 */
export const deleteHoldings = async (
    repo: Repo,
    book: string,
    ids: string[],
) =>
    transaction(
        repo,
        book,
        `[cent-agent] delete ${ids.length} holdings`,
        async (_snapshot, meta) => {
            const data = meta.assets ?? { holdings: [] };
            const targets = ids.map((id) => {
                const hit = data.holdings.find((h) => h.id === id);
                if (!hit) throw new Error(`找不到持仓：${id}`);
                return hit;
            });
            const holdings = data.holdings.filter(
                (h) => !ids.includes(h.id),
            );
            const assets = withTodaySnapshot({ ...data, holdings });
            return {
                meta: saveAssets(meta, assets),
                result: {
                    deleted: targets.map((h) => ({
                        id: h.id,
                        source: sourceName(h.source),
                        name: h.name,
                    })),
                    totalCny: round(summarizeAssets(assets).totalCny),
                },
            };
        },
    );

/** 设置或删除外币汇率（1 单位外币 = rateToCny 人民币），rateToCny 传 null 删除 */
export const setFxRate = async (
    repo: Repo,
    book: string,
    currency: string,
    rateToCny: number | null,
    asOf?: string,
) =>
    transaction(
        repo,
        book,
        "[cent-agent] set fx rate",
        async (_snapshot, meta) => {
            const data = meta.assets ?? { holdings: [] };
            const fxRates = { ...data.fxRates };
            const cur = currency.toUpperCase();
            if (rateToCny === null) delete fxRates[cur];
            else {
                if (!(rateToCny > 0)) throw new Error("汇率必须大于 0");
                fxRates[cur] = {
                    rateToCny,
                    asOf: asOf ?? formatTime(Date.now()).slice(0, 10),
                };
            }
            const assets = withTodaySnapshot({ ...data, fxRates });
            return {
                meta: saveAssets(meta, assets),
                result: {
                    fxRates,
                    totalCny: round(summarizeAssets(assets).totalCny),
                },
            };
        },
    );

/** 新增/修改/删除资产快照（totalCny 传 null 为删除该日快照） */
export const upsertSnapshot = async (
    repo: Repo,
    book: string,
    date: string,
    totalCny: number | null,
) =>
    transaction(
        repo,
        book,
        "[cent-agent] upsert snapshot",
        async (_snapshot, meta) => {
            const data = meta.assets ?? { holdings: [] };
            let snapshots = [...(data.snapshots ?? [])];
            if (totalCny === null) {
                const before = snapshots.length;
                snapshots = snapshots.filter((s) => s.date !== date);
                if (snapshots.length === before) {
                    throw new Error(`没有 ${date} 的快照`);
                }
            } else {
                const idx = snapshots.findIndex((s) => s.date === date);
                if (idx >= 0)
                    snapshots[idx] = { ...snapshots[idx], totalCny };
                else snapshots.push({ date, totalCny });
                snapshots.sort((a, b) => a.date.localeCompare(b.date));
            }
            return {
                meta: saveAssets(meta, { ...data, snapshots }),
                result: { date, totalCny, count: snapshots.length },
            };
        },
    );

export type CategoryInput = {
    id?: string;
    type: "expense" | "income";
    name: string;
    parent?: string;
    color?: string;
    icon?: string;
};

/** 新增或修改分类（带 id 为修改，改名走 customName 机制与网页一致） */
export const upsertCategory = async (
    repo: Repo,
    book: string,
    input: CategoryInput,
) =>
    transaction(
        repo,
        book,
        "[cent-agent] upsert category",
        async (_snapshot, meta) => {
            const categories = [...categoriesOf(meta)];
            const idx = input.id
                ? categories.findIndex((c) => c.id === input.id)
                : -1;
            if (input.id && idx < 0) {
                throw new Error(`找不到分类：${input.id}`);
            }
            const prev = idx >= 0 ? categories[idx] : undefined;
            const category: BillCategory = {
                ...prev,
                id: prev?.id ?? v4(),
                type: input.type,
                name: input.name,
                customName: true,
                parent: input.parent ?? prev?.parent,
                color: input.color ?? prev?.color ?? "#5470c6",
                icon: input.icon ?? prev?.icon ?? "icon-[mdi--tag]",
            };
            if (idx >= 0) categories[idx] = category;
            else categories.push(category);
            return {
                meta: { ...meta, categories },
                result: { category },
            };
        },
    );

/** 删除分类：该分类下的账单改到 reassignTo（默认同类型「其他」） */
export const deleteCategory = async (
    repo: Repo,
    book: string,
    id: string,
    reassignTo?: string,
) =>
    transaction(
        repo,
        book,
        "[cent-agent] delete category",
        async (snapshot, meta) => {
            const categories = categoriesOf(meta);
            const target = categories.find((c) => c.id === id);
            if (!target) throw new Error(`找不到分类：${id}`);
            if (categories.some((c) => c.parent === id)) {
                throw new Error("该分类下还有子分类，先处理子分类");
            }
            const fallback = findCategory(meta, target.type, reassignTo);
            if (fallback.id === id) {
                throw new Error("不能把账单改到要删除的分类本身");
            }
            const bills = await readBills(repo, book, snapshot);
            const affected = bills.filter((b) => b.categoryId === id);
            return {
                actions: affected.map((b) => ({
                    type: "update" as const,
                    value: { ...b, categoryId: fallback.id },
                })),
                meta: {
                    ...meta,
                    categories: categories.filter((c) => c.id !== id),
                },
                result: {
                    deleted: categoryName(target),
                    reassignedBills: affected.length,
                    reassignTo: categoryName(fallback),
                },
            };
        },
    );

/** 新增或修改标签（带 id 或同名为修改/复用） */
export const upsertTag = async (
    repo: Repo,
    book: string,
    input: { id?: string; name: string; preferCurrency?: string },
) =>
    transaction(
        repo,
        book,
        "[cent-agent] upsert tag",
        async (_snapshot, meta) => {
            const tags = [...(meta.tags ?? [])];
            const idx = tags.findIndex(
                (t) =>
                    (input.id && t.id === input.id) ||
                    (!input.id && t.name === input.name),
            );
            const tag = {
                ...(idx >= 0 ? tags[idx] : {}),
                id: idx >= 0 ? tags[idx].id : (input.id ?? v4()),
                name: input.name,
                preferCurrency: input.preferCurrency,
            };
            if (idx >= 0) tags[idx] = tag;
            else tags.push(tag);
            return { meta: { ...meta, tags }, result: { tag } };
        },
    );

/** 删除标签，并从所有账单上摘掉 */
export const deleteTag = async (repo: Repo, book: string, id: string) =>
    transaction(
        repo,
        book,
        "[cent-agent] delete tag",
        async (snapshot, meta) => {
            const tags = meta.tags ?? [];
            const target = tags.find((t) => t.id === id || t.name === id);
            if (!target) throw new Error(`找不到标签：${id}`);
            const bills = await readBills(repo, book, snapshot);
            const affected = bills.filter((b) =>
                b.tagIds?.includes(target.id),
            );
            return {
                actions: affected.map((b) => {
                    const tagIds = (b.tagIds ?? []).filter(
                        (t) => t !== target.id,
                    );
                    const { tagIds: _old, ...rest } = b;
                    return {
                        type: "update" as const,
                        value: tagIds.length ? { ...rest, tagIds } : rest,
                    };
                }),
                meta: {
                    ...meta,
                    tags: tags.filter((t) => t.id !== target.id),
                },
                result: {
                    deleted: target.name,
                    cleanedBills: affected.length,
                },
            };
        },
    );

/** 删除一份 AI 报告 */
export const deleteReport = async (repo: Repo, book: string, id: string) =>
    transaction(
        repo,
        book,
        "[cent-agent] delete AI report",
        async (_snapshot, meta) => {
            const reports = meta.aiReports ?? [];
            if (!reports.some((r) => r.id === id)) {
                throw new Error(`找不到报告：${id}`);
            }
            return {
                meta: {
                    ...meta,
                    aiReports: reports.filter((r) => r.id !== id),
                },
                result: { deleted: id },
            };
        },
    );

const SECRET_KEY = /key|token|secret|password|credential/i;
const redact = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(redact);
    if (value && typeof value === "object") {
        return Object.fromEntries(
            Object.entries(value).map(([k, v]) => [
                k,
                SECRET_KEY.test(k) && typeof v === "string"
                    ? "[redacted]"
                    : redact(v),
            ]),
        );
    }
    return value;
};

/** 导出账本全部数据（账单+配置+资产，密钥类字段已脱敏） */
export const exportBook = async (repo: Repo, book: string) => {
    const snapshot = await repo.snapshot(book);
    const meta = await readMeta(repo, book, snapshot);
    const bills = await readBills(repo, book, snapshot);
    return {
        book,
        exportedAt: new Date().toISOString(),
        billCount: bills.length,
        bills: bills.map((b) => describeBill(meta, b)),
        meta: redact(meta),
    };
};

/** 新建账本（私有仓库） */
export const createBook = async (repo: Repo, name: string) => {
    if (!/^[\w.-]+$/.test(name)) {
        throw new Error("账本名只能用字母、数字、-、_、.");
    }
    const book = await repo.createBook(name);
    return { book };
};

const SETTING_KEYS = [
    "baseCurrency",
    "customCurrencies",
    "quickCurrencies",
    "customFilters",
    "budgets",
    "personal",
] as const;

export const getBookSettings = async (repo: Repo, book: string) => {
    const meta = await readMeta(repo, book, await repo.snapshot(book));
    return Object.fromEntries(
        SETTING_KEYS.map((k) => [k, redact(meta[k])]),
    );
};

/** 修改账本设置：本位币、自定义币种、快捷币种、自定义过滤器、预算、个人配置。传 null 清除该项 */
export const updateBookSettings = async (
    repo: Repo,
    book: string,
    patch: Record<string, unknown>,
) =>
    transaction(
        repo,
        book,
        "[cent-agent] update book settings",
        async (_snapshot, meta) => {
            const next: Record<string, unknown> = { ...meta };
            for (const key of SETTING_KEYS) {
                if (!(key in patch)) continue;
                if (patch[key] === null) delete next[key];
                else next[key] = patch[key];
            }
            return {
                meta: next as GlobalMeta,
                result: {
                    settings: Object.fromEntries(
                        SETTING_KEYS.map((k) => [k, redact(next[k])]),
                    ),
                },
            };
        },
    );

/**
 * 整本导入/恢复：用导出数据替换全部账单与配置。
 * 密钥类字段若导入数据里是脱敏值，保留账本现有值。执行前必须向用户确认。
 */
export const importBook = async (
    repo: Repo,
    book: string,
    data: { bills?: unknown[]; items?: unknown[]; meta?: GlobalMeta },
) =>
    transaction(
        repo,
        book,
        "[cent-agent] import whole book",
        async (snapshot, meta) => {
            const raw = (data.items ?? data.bills ?? []) as Record<
                string,
                unknown
            >[];
            if (!data.meta || !Array.isArray(raw)) {
                throw new Error("导入数据需要 {meta, bills} 或 {meta, items}");
            }
            const creatorId = await repo.userId();
            const bills: Bill[] = raw.map((b, i) => {
                // 兼容 export_book 的可读格式与网页导出的原始格式
                if (typeof b.amount === "number" && b.category) {
                    const type = (b.type as string) ?? "expense";
                    return {
                        id: (b.id as string) ?? v4(),
                        type,
                        categoryId: findCategory(
                            data.meta!,
                            type,
                            b.category as string,
                        ).id,
                        creatorId,
                        comment: b.comment as string | undefined,
                        time: b.time
                            ? parseTime(String(b.time))
                            : Date.now(),
                        amount: numberToAmount(Math.abs(b.amount)),
                    } as Bill;
                }
                if (!b.id || !b.categoryId || typeof b.amount !== "number") {
                    throw new Error(`第 ${i + 1} 笔账单格式不对`);
                }
                return b as unknown as Bill;
            });
            const existing = await readBills(repo, book, snapshot);
            const importedIds = new Set(bills.map((b) => b.id));
            const nextMeta: GlobalMeta = {
                ...data.meta,
                // 脱敏/缺失的密钥字段保留现有值，避免恢复时把钥匙弄丢
                map: data.meta.map?.amapKey?.includes("redacted")
                    ? meta.map
                    : (data.meta.map ?? meta.map),
            };
            return {
                actions: [
                    ...existing
                        .filter((b) => !importedIds.has(b.id))
                        .map((b) => ({
                            type: "delete" as const,
                            value: b.id,
                        })),
                    ...bills.map((value) => ({
                        type: "update" as const,
                        value,
                    })),
                ],
                meta: nextMeta,
                result: {
                    importedBills: bills.length,
                    removedBills: existing.filter(
                        (b) => !importedIds.has(b.id),
                    ).length,
                },
            };
        },
    );
