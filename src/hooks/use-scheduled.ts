import dayjs from "dayjs";
import { useCallback } from "react";
import { v4 } from "uuid";
import { useShallow } from "zustand/shallow";
import type { Scheduled } from "@/components/scheduled/type";
import type { Bill } from "@/ledger/type";
import { useBookStore } from "@/store/book";
import { type EditBill, useLedgerStore } from "@/store/ledger";
import { useUserStore } from "@/store/user";

export function useScheduled() {
    const [scheduleds = []] = useLedgerStore(
        useShallow((state) => {
            const userId = useUserStore.getState().id;
            const scheduleds = state.infos?.meta.personal?.[userId]?.scheduleds;
            return [scheduleds];
        }),
    );

    const add = useCallback(
        async (s: Omit<Scheduled, "id"> & { id?: string }) => {
            const book = useBookStore.getState().currentBookId;
            if (!book) return;
            await useLedgerStore.getState().updatePersonalMeta((prev) => {
                if (prev.scheduleds === undefined) {
                    prev.scheduleds = [];
                }
                prev.scheduleds.push({ ...s, id: s.id ?? v4() });
                return prev;
            });
            return s.id;
        },
        [],
    );

    const update = useCallback(
        async (id: string, value?: Omit<Scheduled, "id">) => {
            const book = useBookStore.getState().currentBookId;
            if (!book) return;
            await useLedgerStore.getState().updatePersonalMeta((prev) => {
                if (prev.scheduleds === undefined) return prev;
                if (value === undefined) {
                    prev.scheduleds = prev.scheduleds.filter(
                        (v) => v.id !== id,
                    );
                    return prev;
                }
                const index = prev.scheduleds.findIndex((v) => v.id === id);
                if (index === -1) return prev;
                prev.scheduleds[index] = {
                    id,
                    ...value,
                };
                return prev;
            });
        },
        [],
    );

    const applyScheduled = useCallback(() => {
        const valids = scheduleds.filter((v) => v.enabled);
        return valids.map(async (scheduled) => {
            const needBills = await fillScheduledBills(scheduled);
            if (needBills.length > 0) {
                update(scheduled.id, {
                    ...scheduled,
                    latest: Date.now() + 1,
                });
                useLedgerStore.getState().updateBills(needBills);
            }
        });
    }, [scheduleds, update]);

    return { scheduleds, add, update, applyScheduled };
}

type RepeatUnit = "week" | "day" | "month" | "year";

/**
 * 计算在指定时间范围内，基于基准日期的重复发生次数及具体时间点
 * 每一期都从基准日期直接推算，避免 1月31日 → 2月28日 → 3月28日 这类逐期漂移
 * @param repeatValue 重复频率数值
 * @param repeatUnit 重复单位 (周/日/月/年)
 * @param start 基准日期的时间戳（决定了具体的重复点，如每月的“3号”）
 * @param to 统计结束范围
 */
export function calcDates(
    repeatValue: number,
    repeatUnit: RepeatUnit,
    start: number,
    to = Date.now(),
) {
    const results: { time: number; legacyTime: number }[] = [];
    if (!(repeatValue > 0)) return results;

    const startDate = dayjs(start);
    const toDate = dayjs(to);
    let current = startDate;
    // 旧版逐期累加得到的日期，用于识别已经记过的账单，避免重复生成
    let legacy = startDate;

    for (let n = 1; !current.isAfter(toDate); n += 1) {
        results.push({ time: current.valueOf(), legacyTime: legacy.valueOf() });
        current = startDate.add(repeatValue * n, repeatUnit);
        legacy = legacy.add(repeatValue, repeatUnit);
    }

    return results;
}

export async function fillScheduledBills(scheduled: Scheduled) {
    const allBills = await useLedgerStore.getState().refreshBillList();
    const existed: Bill[] = [];
    // 过滤出已经自动记录过的周期账单
    for (let index = 0; index < allBills.length; index += 1) {
        const bill = allBills[index];
        if (scheduled.end && bill.time > scheduled.end) {
            continue;
        }
        if (bill.time < scheduled.start) {
            break;
        }
        if (bill.extra?.scheduledId === scheduled.id) {
            existed.push(bill);
        }
    }

    const allDates = calcDates(
        scheduled.repeat.value,
        scheduled.repeat.unit,
        scheduled.start,
        Math.min(scheduled.end ?? Date.now(), Date.now()),
    );

    const recordedDays = new Set(
        existed.map((bill) => dayjs(bill.time).format("YYYY-MM-DD")),
    );
    const isRecorded = (time: number) =>
        recordedDays.has(dayjs(time).format("YYYY-MM-DD"));
    const diff = allDates
        .filter((d) => !isRecorded(d.time) && !isRecorded(d.legacyTime))
        .map((d) => d.time);

    return diff.map((time) => {
        const { type, categoryId, amount, comment, currency, tagIds, extra } =
            scheduled.template;
        return {
            id: `${scheduled.id}-${time}`,
            entry: {
                type,
                categoryId,
                amount,
                comment,
                currency,
                tagIds,
                time,
                extra: {
                    ...extra,
                    scheduledId: scheduled.id,
                },
            } as EditBill,
        };
    });
}

/**
 * 计算给定时间 time 之后的下一个重复日期
 * @param repeatValue 重复频率数值
 * @param repeatUnit 重复单位
 * @param time 当前参考时间（以此时间为基数找“下一个”）
 * @param from 基准日期时间戳（决定了重复的具体规则，如“每月5号”）
 * @param to 截止时间，如果超过此时间则返回 undefined
 */
export function calcNextDate(
    repeatValue: number,
    repeatUnit: "week" | "day" | "month" | "year",
    time: number,
    from: number,
    to?: number,
): number | undefined {
    const referenceStart = dayjs(from);
    const currentTime = dayjs(time);
    if (!(repeatValue > 0)) return undefined;

    let nextOccurrence = referenceStart;
    for (let n = 1; !nextOccurrence.isAfter(currentTime); n += 1) {
        nextOccurrence = referenceStart.add(repeatValue * n, repeatUnit);
    }

    // 检查是否超过了截止时间
    if (to && nextOccurrence.isAfter(dayjs(to))) {
        return undefined;
    }

    return nextOccurrence.valueOf();
}
