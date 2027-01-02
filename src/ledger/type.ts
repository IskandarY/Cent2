// @annotation: Full 在这里并无实际作用，只是用于拓展一些额外内容，无需考虑，Full<T> 可视为等价于 T
import type { Full } from "@/database/stash";
// @annotation: 其他工具type，无需考虑
import type {
    BillFilter,
    BillFilterView,
    BillTagGroup,
    Budget,
    CustomCurrency,
    PersonalMeta,
    Scheduled,
} from "./extra-type";

export type {
    CustomCurrency,
    PersonalMeta,
    BillFilter,
    Budget,
    BillTagGroup,
    Scheduled,
};

/** 账单类型，代表收入或者支出 */
export type BillType = "income" | "expense";

/** 整数金额，10000:1 */
export type Amount = number;

/** 地理位置类型 */
export type GeoLocation = {
    latitude: number;
    longitude: number;
    accuracy: number;
};

export type Bill = {
    /** 每笔账单的唯一标识 */
    id: string;
    /** 账单类型，代表收入或者支出 */
    type: BillType;
    /** 账单的类别，每笔账单只能有一个分类，可以是父类，也可以是子类 */
    categoryId: string;
    /** 创建者的id */
    creatorId: number | string;
    /** 备注，导入时不确定的信息也可以保存在这里 */
    comment?: string;
    /** 整数金额，10000:1 */
    amount: Amount;
    /** 账单发生的时间*/
    time: number;
    /** 账单的图片附件*/
    images?: (File | string)[];
    /** 账单的地址*/
    location?: GeoLocation;
    /** 账单的tag，可以为多个*/
    tagIds?: string[];
    /** 多币种 */
    currency?: {
        // 记账当时设置的本位币
        base: string;
        // 记账当时选择的币种
        target: string;
        // 记账当时填写的金额
        amount: number;
    };
    /** 其他额外信息 */
    extra?: {
        scheduledId?: string;
    };
};

/** 每笔账单仅可以设置一个BillCategory，用于标记这些支出或者收入项属于某些分类
 * 分类也分为父类和子类，分别表示更加详细的类别
 * 一般来说，大部分账单分类都可以在默认的分类中找到，如果实在没有对应的分类，应该将新增的分类添加到GlobalMeta.categories中，新增分类只需要@required 标记的字段即可，并且新增的分类customName字段必须为true，其余字段可以根据需要设置为空字符串或者undefined
 * 默认的分类为：{{AllBillCategories}}
 */

export type BillCategory = {
    // @required 分类的消费类型，指定是支出还是收入
    type: BillType;
    // @required 分类的名称
    name: string;
    // @required 分类的id
    id: string;
    // 分类的图标
    icon: string;
    // 分类的颜色
    color: string;
    // 内部使用，分类的自定义名称，当用户修改了默认分类的名称后启用，非默认分类和新增的分类customName字段必须为true
    customName?: boolean;
    // 父类的id，如果为空，则该分类视为父类
    parent?: string;
    // 默认选中，仅对子类生效，如果为true，则该子类的父类在首次选中时，首先会选中该子类，再次点击父类可以选中父类
    defaultSelect?: boolean;
};

/** 每笔账单可以设置多个BillTag，一般用于标记这些支出或者收入项与某些事件相关联
 * @example 一次旅行中的所有消费事件都可以使用一个tag记录，例如xxx旅行
 */
export type BillTag = {
    // tag的唯一标识符
    id: string;
    // tag的名称
    name: string;
    /** 在编辑账单页选中该标签时，将自动切换金额为对应的币种 */
    preferCurrency?: string;
};

/** 资产大类：钱实际投在哪（与 kind 的产品形式区分开） */
export type AssetClass =
    | "liquid" // 活钱
    | "short_term" // 短期理财
    | "bond" // 债券基金
    | "equity" // 股票类
    | "gold" // 黄金
    | "high_risk"; // 高风险账户

/** 资产看板：持仓（存在 meta.json 的 assets 字段，随账本同步到私有数据仓库） */
export type AssetHolding = {
    id: string;
    /** 来源 key：yunshanfu/zhangle/hongyuan/funde/ibkr/ctrader/ocbc/okx/wise 或自定义 */
    source: string;
    kind:
        | "bank_balance"
        | "cash"
        | "stock"
        | "etf"
        | "fund"
        | "futures_equity"
        | "other_asset";
    code?: string;
    name: string;
    quantity?: number | null;
    costPrice?: number | null;
    /** 手动市值/余额（原币），优先于 quantity*price */
    manualValue?: number | null;
    /** 手动价格/净值（原币），配合 quantity 估值 */
    price?: number | null;
    priceAsOf?: string;
    currency: string;
    channel?: string;
    market?: string;
    /** 是否计入总资产，默认 true；期货合约备忘等设 false */
    counted?: boolean;
    /**
     * 资产大类（活钱/短期理财/债券基金/股票类/黄金/高风险账户）。
     * 不填时按名称/代码/来源自动识别，填了以显式值为准。
     */
    assetClass?: AssetClass;
    /** 到期日 YYYY-MM-DD（逆回购、定期等），到期后改记为现金 */
    expiryDate?: string;
    /**
     * 展示归档：true 时不在大类/来源/币种列表里显示，只在「更多-已归档」里可见可恢复。
     * 仅是展示归档，金额仍计入总资产，避免钱凭空消失；
     * 折人民币为 0 的持仓自动按归档处理，金额变回非 0 自动重新显示。
     */
    archived?: boolean;
    availableCash?: number | null;
    note?: string;
    updatedAt?: string;
};

export type AssetSnapshot = {
    date: string; // YYYY-MM-DD
    totalCny: number;
    byCurrency?: Record<string, { native: number; cny: number }>;
    bySource?: Record<string, number>;
    /** 当日已知现金流分量（人民币），供资产变化拆因；旧快照无此字段 */
    flows?: {
        expenseCny: number;
        incomeCny: number;
    };
};

/** 到期/续费雷达事项，随 meta.json 的 assets 同步 */
export type AssetReminder = {
    id: string;
    title: string;
    /** 下一次日期 YYYY-MM-DD */
    date: string;
    amount?: number | null;
    currency?: string;
    kind:
        | "subscription"
        | "expiry"
        | "arrival"
        | "invest"
        | "document"
        | "other";
    repeat?: "monthly" | "yearly";
    note?: string;
};

export type AssetData = {
    holdings: AssetHolding[];
    /** 汇率：1 单位外币 = rateToCny 人民币 */
    fxRates?: Record<string, { rateToCny: number; asOf?: string }>;
    snapshots?: AssetSnapshot[];
    /** 到期/续费雷达事项列表 */
    reminders?: AssetReminder[];
    /** 用户自定的配置目标（占总资产百分比），不设则不显示 */
    targets?: { equity?: number; gold?: number; fixed?: number };
    updatedAt?: string;
};

/** AI 写回账本的报告：内容由 AI 自由发挥，Cent 只负责展示最新一份 */
export type AiReport = {
    id: string;
    /** 显示在哪一页 */
    page: "ledger" | "assets";
    title: string;
    /** 正文，支持换行与 **加粗** */
    body: string;
    author?: string;
    createdAt: string;
};

// 全局文件配置
export type GlobalMeta = {
    // 资产看板数据（持仓/汇率/快照），随 meta.json 同步
    assets?: AssetData;
    // AI 报告（记账页/资产页各显示最新一份），随 meta.json 同步
    aiReports?: AiReport[];
    // 自定义过滤器，可以略过
    customFilters?: BillFilterView[];
    // 自定义预算，可以略过
    budgets?: Budget[];
    // 用户自定义配置，可以略过
    personal?: Record<string, PersonalMeta>;
    // 自定义分类，所有新增的分类都应该放在这里
    categories?: BillCategory[];
    // 自定义Tag，所有tag都应该放在这里
    tags: BillTag[];
    // 本位货币
    baseCurrency?: string;
    customCurrencies?: CustomCurrency[];
    quickCurrencies?: string[];
    map?: {
        amapKey?: string;
        amapSecurityCode?: string;
    };
    // 旧版 Widget 数据：功能已移除，保留字段以免丢失账本内容
    widgets?: unknown[];
};

// 这是最终导出的核心JSON数据结构，使用这个数据结构可以直接被解析成可以识别的数据
export type ExportedJSON = {
    // 所有的交易记录
    items: Full<Bill>[];
    // 额外的配置数据
    meta: GlobalMeta;
};
