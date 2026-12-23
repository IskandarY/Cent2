import dayjs from "dayjs";
import { orderBy } from "lodash-es";

/**
 * 边界配置：'(' 表示开，'[' 表示闭
 * 例如: '[]' 为全闭区间, '[)' 为左闭右开
 */
type IntervalType = "[]" | "()" | "[)" | "(]";

interface FilterOptions<T> {
    range: [number | dayjs.Dayjs | undefined, number | dayjs.Dayjs | undefined];
    interval?: IntervalType; // 默认 '[)'
    desc?: boolean; // 传入的列表是否为降序，默认 true
    customFilter?: (item: T) => boolean; // 额外的过滤条件
}
export const filterOrderedBillListByTimeRangeAnd = <T extends { time: number }>(
    orderedList: T[],
    options: FilterOptions<T>,
): T[] => {
    const { range, interval = "[)", desc = true, customFilter } = options;

    // 1. 处理边界：统一转成毫秒时间戳，逐条比较时不再创建 dayjs 对象
    const [r1, r2] = range.map((v) => (v ? dayjs(v).valueOf() : null));
    const includeStart = interval.startsWith("[");
    const includeEnd = interval.endsWith("]");

    // 双边都有值时，允许传入顺序颠倒
    const reversed = r1 !== null && r2 !== null && r2 <= r1;
    const lower = reversed ? r2 : r1;
    const upper = reversed ? r1 : r2;

    const result: T[] = [];

    for (const item of orderedList) {
        const { time } = item;

        // 2. 时间过滤
        const isInTimeRange =
            (lower === null || (includeStart ? time >= lower : time > lower)) &&
            (upper === null || (includeEnd ? time <= upper : time < upper));

        // 3. 组合过滤
        if (isInTimeRange && (!customFilter || customFilter(item))) {
            result.push(item);
        }

        // 4. 提前中断优化
        if (desc && lower !== null && r1 !== null && time < lower) break;
        if (!desc && upper !== null && r2 !== null && time > upper) break;
    }

    return result;
};

// 如果传入的列表有序，则可以使用此函数减少遍历次数，默认最新的在第一位
export const filterOrderedBillListByTimeRange = <T extends { time: number }>(
    orderedList: T[],
    range: [number | dayjs.Dayjs, number | dayjs.Dayjs],
    desc = true,
    customFilter?: (item: T) => boolean,
) => {
    return filterOrderedBillListByTimeRangeAnd(orderedList, {
        range,
        desc,
        customFilter,
    });
};
