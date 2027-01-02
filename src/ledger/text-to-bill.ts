import { DefaultCurrencyId } from "@/api/currency/currencies";
import { getAllCurrencies } from "@/hooks/use-currency";
import { numberToAmount } from "@/ledger/bill";
import { BillCategories } from "@/ledger/category";
import type { BillType } from "@/ledger/type";
import { intlCategory } from "@/ledger/utils";
import { t } from "@/locale";
import { useCurrencyStore } from "@/store/currency";
import { useLedgerStore } from "@/store/ledger";

const getCategories = () => {
    const savedCategories = useLedgerStore.getState().infos?.meta.categories;

    const categories = (savedCategories ?? BillCategories).map((v) => {
        const cate = intlCategory(v, t);
        return cate;
    });
    return categories;
};

/**
 * 账单记录类型
 */
export interface ParsedBill {
    type: BillType;
    category: string;
    amount: number;
    note?: string;
    tags?: string[];
    currency?: string;
    time?: Date;
}

/**
 * 解析 AI 返回的文本为账单数组
 * @param result AI 返回的原始 XML 格式字符串
 * @returns 解析后的账单数组
 */
export function parseBillsFromResponse(result: string): ParsedBill[] {
    const bills: ParsedBill[] = [];

    // 使用正则表达式提取所有的 <Bill> 标签
    const billRegex = /<Bill>([\s\S]*?)(?:<\/Bill>|$)/gi;
    let match: RegExpExecArray | null;

    // biome-ignore lint/suspicious/noAssignInExpressions: <explanation>
    while ((match = billRegex.exec(result)) !== null) {
        const billContent = match[1].trim();

        // 解析 Bill 标签内的 key=value 格式
        const lines = billContent
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);

        const billData: Partial<ParsedBill> = {};

        for (const line of lines) {
            const parts = line.split("=");
            if (parts.length < 2) continue;

            const key = parts[0].trim();
            const value = parts
                .slice(1)
                .join("=")
                .trim()
                .replace(/^["']|["']$/g, ""); // 移除可能的引号

            switch (key) {
                case "type":
                    if (value === "支出" || value === "expense") {
                        billData.type = "expense";
                    } else if (value === "收入" || value === "income") {
                        billData.type = "income";
                    }
                    break;
                case "category":
                    billData.category = value;
                    break;
                case "amount": {
                    // 解析金额为数字
                    const parsedAmount = Number.parseFloat(value);
                    if (!Number.isNaN(parsedAmount)) {
                        billData.amount = parsedAmount;
                    }
                    break;
                }
                case "note":
                    billData.note = value;
                    break;
                case "tag":
                    billData.tags = [...(billData.tags ?? []), value];
                    break;
                case "currency":
                    billData.currency = value;
                    break;
                case "time":
                    billData.time = new Date(value);
                    break;
            }
        }

        // 验证必填字段是否存在
        if (
            billData.type &&
            billData.category &&
            billData.amount !== undefined
        ) {
            bills.push(billData as ParsedBill);
        }
    }

    return bills;
}

export async function xmlTextToBills(result: string) {
    const categories = getCategories();
    const allTags = useLedgerStore.getState().infos?.meta.tags;
    const allCurrencies = getAllCurrencies();
    // 通过xml格式解析result，参考chat.ts中的parseStandardResponse，注意可能会有多个账单，需要返回一个数组
    const rawBills = parseBillsFromResponse(result);
    console.log("parsed bills:", rawBills);
    const bills = rawBills
        .map((raw) => {
            const type = raw.type;
            const categoryId = categories.find(
                (v) => v.name === raw.category && v.type === type,
            )?.id;
            if (!categoryId) {
                return undefined;
            }
            const amount = numberToAmount(raw.amount);
            const comment = raw.note;
            const time = raw.time?.getTime() ?? Date.now();
            const tagIds = raw.tags
                ?.map((v) => allTags?.find((t) => t.name === v)?.id)
                .filter((v) => v !== undefined);
            const currency = allCurrencies.find(
                (c) => c.label === raw.currency,
            );
            const baseCurrencyId =
                useLedgerStore.getState().infos?.meta.baseCurrency ??
                DefaultCurrencyId;
            if (!currency || currency.id === baseCurrencyId) {
                return {
                    type,
                    categoryId,
                    amount,
                    comment,
                    time,
                    tagIds,
                };
            }
            const { predict } = useCurrencyStore
                .getState()
                .convert(amount, currency.id, baseCurrencyId);
            return {
                type,
                categoryId,
                amount: predict,
                comment,
                time,
                tagIds,
                currency: {
                    base: baseCurrencyId,
                    target: currency.id,
                    amount: amount,
                },
            };
        })
        .filter((v) => v !== undefined);
    return bills;
}
