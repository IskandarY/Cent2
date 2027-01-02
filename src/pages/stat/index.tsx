import dayjs from "dayjs";
import { Switch } from "radix-ui";
import {
    Fragment,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import { useNavigate, useParams } from "react-router";
import { useShallow } from "zustand/shallow";
import { StorageDeferredAPI } from "@/api/storage";
import { isPendingBill } from "@/asset-board";
import {
    BillFilterViewProvider,
    showBillFilterView,
} from "@/components/bill-filter";
import { showBillInfo } from "@/components/bill-info";
import BillItem from "@/components/ledger/item";
import { showSortableList } from "@/components/sortable";
import { useChartPart } from "@/components/stat/chart-part";
import { DateSliced, useDateSliced } from "@/components/stat/date-slice";
import {
    type FocusType,
    FocusTypeSelector,
    FocusTypes,
} from "@/components/stat/focus-type";
import NixShell from "@/components/nix/nix-shell";
import { TagItem } from "@/components/stat/static-item";
import { Button } from "@/components/ui/button";
import { useCurrency } from "@/hooks/use-currency";
import {
    DefaultFilterViewId,
    useCustomFilters,
} from "@/hooks/use-custom-filters";
import { useTag } from "@/hooks/use-tag";
import type {
    BillFilter,
    BillFilterView,
    BillFilterViewModule,
} from "@/ledger/extra-type";
import type { Bill } from "@/ledger/type";
import { useIntl } from "@/locale";
import { useBookStore } from "@/store/book";
import { useLedgerStore } from "@/store/ledger";
import { cn } from "@/utils";

const DefaultModuleOrder: BillFilterViewModule[] = [
    "base-analysis",
    "top-expense",
    "top-income",
];

export default function Page() {
    const t = useIntl();
    const { id } = useParams();

    const { bills } = useLedgerStore();
    const endTime = useMemo(() => Date.now(), []); //bills[0]?.time ?? dayjs();
    const startTime = bills[bills.length - 1]?.time ?? dayjs();

    const customFilters = useLedgerStore(
        useShallow((state) => state.infos?.meta.customFilters),
    );

    const allFilterViews = useMemo(() => {
        if (customFilters?.some((f) => f.id === DefaultFilterViewId)) {
            return customFilters;
        }
        return [
            {
                id: DefaultFilterViewId,
                filter: {},
                name: t("default-filter-name"),
            } as BillFilterView,
            ...(customFilters ?? []),
        ];
    }, [t, customFilters]);

    const [filterViewId, setFilterViewId] = useState(
        id ?? allFilterViews[0].id,
    );

    const selectedFilterView = allFilterViews.find(
        (v) => v.id === filterViewId,
    );
    const selectedFilter = selectedFilterView?.filter;

    const fullRange = [
        selectedFilter?.start ?? startTime,
        selectedFilter?.end ?? endTime,
    ] as [number, number];

    const {
        sliceRange,
        viewType,
        props: dateSlicedProps,
        setSliceId,
    } = useDateSliced({
        range: fullRange,
        selectCustomSliceWhenInitial: Boolean(id),
    });
    const realRange = useMemo(
        () => [
            sliceRange?.[0] ?? selectedFilter?.start ?? startTime,
            sliceRange?.[1] ?? selectedFilter?.end ?? endTime,
        ],
        [
            sliceRange,
            selectedFilter?.start,
            selectedFilter?.end,
            startTime,
            endTime,
        ],
    );

    const navigate = useNavigate();
    const seeDetails = useCallback(
        (append?: Partial<BillFilter>) => {
            navigate("/search", {
                state: {
                    filter: {
                        ...selectedFilter,
                        start: realRange[0],
                        end: realRange[1],
                        ...append,
                    },
                },
            });
        },
        [navigate, selectedFilter, realRange],
    );

    const [filtered, setFiltered] = useState<Bill[]>([]);

    useEffect(() => {
        const book = useBookStore.getState().currentBookId;
        if (!book) {
            return;
        }
        if (!selectedFilter) {
            return;
        }
        StorageDeferredAPI.filter(book, {
            ...selectedFilter,
            start: realRange[0],
            end: realRange[1],
        }).then((result) => {
            // 待整理未计入统计
            setFiltered(result.filter((b) => !isPendingBill(b)));
        });
    }, [selectedFilter, realRange[0], realRange[1]]);

    const [focusType, setFocusType] = useState<FocusType>("expense");
    const [dimension, setDimension] = useState<"category" | "user">("category");

    const { dataSources, Part, setSelectedCategoryId } = useChartPart({
        viewType,
        seeDetails,
        focusType,
        filtered,
        dimension,
        displayCurrency: selectedFilterView?.displayCurrency,
    });

    const totalMoneys = FocusTypes.map((t) => dataSources.total[t]);

    const effectiveModules = useMemo(() => {
        return (selectedFilterView?.modules ?? DefaultModuleOrder).filter(
            (m) =>
                m !== "top-words" &&
                m !== "map" &&
                m !== "analysis" &&
                !m.startsWith("widget-"),
        );
    }, [selectedFilterView?.modules]);

    const { tags } = useTag();
    const tagStructure = useMemo(
        () =>
            Array.from(dataSources.tagStructure.entries())
                .map(([tagId, struct]) => {
                    const tag = tags.find((t) => t.id === tagId);
                    if (!tag) {
                        return undefined;
                    }
                    return {
                        ...tag,
                        ...struct,
                    };
                })
                .filter((v) => v !== undefined),
        [dataSources.tagStructure, tags],
    );
    const { updateFilter, addFilter } = useCustomFilters();
    const toChangeFilter = async () => {
        if (!selectedFilterView) {
            return;
        }
        const id = selectedFilterView.id;
        const action = await showBillFilterView({
            ...selectedFilterView,
            // hideDelete: id === DefaultFilterViewId,
        });
        if (action === "delete") {
            await updateFilter(id);
            setFilterViewId(allFilterViews[0].id);
            return;
        }
        await updateFilter(id, {
            ...action,
            name: action.name ?? selectedFilterView.name,
        });
    };
    const toReOrder = async () => {
        if ((customFilters?.length ?? 0) === 0) {
            return;
        }
        const ordered = await showSortableList(customFilters);
        useLedgerStore.getState().updateGlobalMeta((prev) => {
            prev.customFilters = ordered
                .map((v) => prev.customFilters?.find((c) => c.id === v.id))
                .filter((v) => v !== undefined);
            return prev;
        });
    };
    const toAddFilter = async () => {
        const newFilter = await showBillFilterView({
            name: t("new-filter-name"),
            filter: {},
            hideDelete: true,
        });
        if (newFilter === "delete" || !newFilter.name) {
            return;
        }
        const id = await addFilter(newFilter.name, newFilter);
        if (!id) {
            return;
        }
        setSliceId(undefined);
        setFilterViewId(id);
    };

    const { allCurrencies, baseCurrency } = useCurrency();

    const renderModule = useCallback(
        (module: BillFilterViewModule) => {
            if (module === "base-analysis") {
                return (
                    <Fragment key={module}>
                        {Part}
                        {tagStructure.length > 0 && (
                            <div className="cent-card flex w-full flex-col p-4">
                                <h2 className="my-2 text-center text-lg font-bold tracking-[-0.025em]">
                                    {t("tag-details")}
                                </h2>
                                <div className="table w-full border-collapse">
                                    <div className="table-row-group divide-y">
                                        {tagStructure.map((struct) => {
                                            const index =
                                                FocusTypes.indexOf(focusType);
                                            const money = [
                                                struct.income,
                                                struct.expense,
                                                struct.income - struct.expense,
                                            ][index];
                                            const total = totalMoneys[index];
                                            return (
                                                <TagItem
                                                    key={struct.id}
                                                    name={struct.name}
                                                    money={money}
                                                    total={total}
                                                    type={focusType}
                                                    onClick={() => {
                                                        seeDetails({
                                                            tags: [struct.id],
                                                        });
                                                    }}
                                                ></TagItem>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        )}
                    </Fragment>
                );
            }
            if (module === "top-expense") {
                if (!dataSources.highestExpenseBill) return null;
                return (
                    <div key={module} className="cent-card w-full p-4">
                        {t("highest-expense")}:
                        <BillItem
                            className="w-full"
                            bill={dataSources.highestExpenseBill}
                            showTime
                            onClick={() =>
                                showBillInfo(dataSources.highestExpenseBill!)
                            }
                        />
                    </div>
                );
            }
            if (module === "top-income") {
                if (!dataSources.highestIncomeBill) return null;
                return (
                    <div key={module} className="cent-card w-full p-4">
                        {t("highest-income")}:
                        <BillItem
                            className="w-full"
                            bill={dataSources.highestIncomeBill}
                            showTime
                            onClick={() =>
                                showBillInfo(dataSources.highestIncomeBill!)
                            }
                        />
                    </div>
                );
            }
            return null;
        },
        [
            Part,
            tagStructure,
            focusType,
            totalMoneys,
            seeDetails,
            dataSources.highestExpenseBill,
            dataSources.highestIncomeBill,
            t,
        ],
    );

    const sidePanelRef = useRef<HTMLDivElement>(null);

    const expenseTotal = dataSources.total.expense;
    const [expInt, expDec] = expenseTotal.toFixed(2).split(".");
    return (
        <NixShell
            bellCount={0}
            onBell={() => navigate("/assets")}
            cards={[
                {
                    key: "stat",
                    title: selectedFilterView?.name ?? "统计",
                    sub: "支出结构",
                    amount: `¥${expenseTotal.toLocaleString("zh-CN", { maximumFractionDigits: 0 })}`,
                    detail: "下拉看来源层 · 点下方分类下钻账单",
                },
                {
                    key: "income",
                    title: "收入",
                    sub: "本期",
                    amount: `¥${dataSources.total.income.toLocaleString("zh-CN", { maximumFractionDigits: 0 })}`,
                    detail: `结余 ¥${(dataSources.total.income - expenseTotal).toLocaleString("zh-CN", { maximumFractionDigits: 0 })}`,
                },
            ]}
            header={
                <div className="nix-amount-row">
                    <div className="nix-amount">
                        ¥{Number(expInt).toLocaleString("zh-CN")}
                        <span className="nix-dec">.{expDec}</span>
                    </div>
                    <div className="nix-amount-side">
                        本期支出
                        <br />
                        <b>{filtered.length} 笔</b>
                    </div>
                </div>
            }
            scroll={false}
        >
        <div className="flex h-full w-full overflow-hidden">
            <div className="flex h-full flex-1 flex-col items-center justify-center gap-3 overflow-hidden px-1 pt-1 pb-0 transition-width">
                <div className="cent-hero w-full mx-2 max-w-[600px] flex flex-col gap-2 rounded-[24px] p-4">
                    <div className="w-full flex flex-col gap-2">
                        <div className="w-full flex">
                            <div className="flex-1 flex gap-2 overflow-x-auto scrollbar-hidden">
                                {allFilterViews.map((filter) => {
                                    const displayCurrency =
                                        filter.displayCurrency ===
                                        baseCurrency.id
                                            ? undefined
                                            : allCurrencies.find(
                                                  (v) =>
                                                      v.id ===
                                                      filter.displayCurrency,
                                              );
                                    return (
                                        <Button
                                            key={filter.id}
                                            size={"sm"}
                                            className={cn(
                                                filterViewId !== filter.id
                                                    ? "!text-white/55 hover:!bg-white/10 dark:!text-[#1c2420]/50 dark:hover:!bg-[#1e3a32]/10"
                                                    : "font-bold !text-white hover:!bg-white/10 dark:!text-[#1c2420] dark:hover:!bg-[#1e3a32]/10 relative after:absolute after:bottom-[2px] after:left-3 after:w-[calc(100%-24px)] after:h-[2px] after:rounded-full after:bg-[#c2a15c]",
                                            )}
                                            variant="ghost"
                                            onClick={() => {
                                                setSliceId(undefined);
                                                setFilterViewId(filter.id);
                                            }}
                                        >
                                            {displayCurrency?.symbol}
                                            {filter.name}
                                        </Button>
                                    );
                                })}
                            </div>
                            <div className="flex items-center">
                                <Button
                                    variant="ghost"
                                    className="!text-white/80 hover:!bg-white/10 dark:!text-[#1c2420]/70 dark:hover:!bg-[#1e3a32]/10"
                                    onClick={toAddFilter}
                                    size="sm"
                                >
                                    <i className="icon-[mdi--plus] size-4"></i>
                                </Button>
                                {(customFilters?.length ?? 0) > 0 && (
                                    <Button
                                        variant="ghost"
                                        className="!text-white/80 hover:!bg-white/10 dark:!text-[#1c2420]/70 dark:hover:!bg-[#1e3a32]/10"
                                        onClick={toReOrder}
                                        size="sm"
                                    >
                                        <i className="icon-[mdi--menu] size-4"></i>
                                    </Button>
                                )}
                            </div>
                        </div>
                    </div>
                    <DateSliced
                        {...dateSlicedProps}
                        onClickSettings={toChangeFilter}
                    >
                        <div className="flex items-center pr-2 relative">
                            <Switch.Root
                                checked={dimension === "user"}
                                onCheckedChange={() => {
                                    setDimension((v) => {
                                        return v === "category"
                                            ? "user"
                                            : "category";
                                    });
                                }}
                                className="relative z-[0] h-[29px] w-[54px] cursor-pointer rounded-full border border-white/20 bg-white/15 text-white/80 outline-none group dark:border-[#1e3a32]/20 dark:bg-[#1e3a32]/10 dark:text-[#1c2420]/70"
                            >
                                <div className="absolute top-0 left-0 w-full h-full flex items-center justify-center gap-2 z-[1]">
                                    <i className="icon-[mdi--view-grid-outline]"></i>
                                    <i className="icon-[mdi--account-outline]"></i>
                                </div>
                                <Switch.Thumb className="block size-[22px] translate-x-[4px] rounded-full bg-[#e8e2d2] shadow transition-transform duration-100 will-change-transform data-[state=checked]:translate-x-[28px] dark:bg-[#1e3a32]" />
                            </Switch.Root>
                        </div>
                    </DateSliced>
                </div>
                <FocusTypeSelector
                    value={focusType}
                    onValueChange={(v) => {
                        setFocusType(v);
                        setSelectedCategoryId(undefined);
                    }}
                    money={totalMoneys}
                />
                <div className="w-full px-0.5 flex-1 flex justify-center overflow-y-auto">
                    <div className="w-full max-w-[600px] flex flex-col items-center gap-4 relative">
                        {effectiveModules.map((module) => renderModule(module))}
                        <div>
                            <Button
                                variant="ghost"
                                onClick={() => seeDetails()}
                            >
                                {t("see-all-ledgers")}
                                <i className="icon-[mdi--arrow-up-right]"></i>
                            </Button>
                        </div>
                        <div className="w-full h-[calc(5.6rem+env(safe-area-inset-bottom))] flex-shrink-0"></div>
                    </div>
                </div>
                <BillFilterViewProvider />
            </div>
            <div
                ref={sidePanelRef}
                className="side-panel hidden md:flex w-[400px] empty:w-0 transition-all border-l"
            ></div>
        </div>
        </NixShell>
    );
}
