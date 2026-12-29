import type {
    // 系列类型的定义后缀都为 SeriesOption
    BarSeriesOption,
    LineSeriesOption,
} from "echarts/charts";
import { BarChart, LineChart, PieChart } from "echarts/charts";
import type {
    DatasetComponentOption,
    GridComponentOption,
    // 组件类型的定义后缀都为 ComponentOption
    TitleComponentOption,
    TooltipComponentOption,
} from "echarts/components";
import {
    // 数据集组件
    DatasetComponent,
    GridComponent,
    LegendComponent,
    TitleComponent,
    TooltipComponent,
    // 内置数据转换器组件 (filter, sort)
    TransformComponent,
} from "echarts/components";
import type { ComposeOption } from "echarts/core";
import * as echarts from "echarts/core";
import { LabelLayout, UniversalTransition } from "echarts/features";
import { CanvasRenderer } from "echarts/renderers";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import useResize from "@/hooks/use-resize";
import { cn } from "@/utils";

// 通过 ComposeOption 来组合出一个只有必须组件和图表的 Option 类型
export type ECOption = ComposeOption<
    | BarSeriesOption
    | LineSeriesOption
    | TitleComponentOption
    | TooltipComponentOption
    | GridComponentOption
    | DatasetComponentOption
>;

// 注册必须的组件
echarts.use([
    TitleComponent,
    TooltipComponent,
    GridComponent,
    DatasetComponent,
    TransformComponent,
    BarChart,
    LineChart,
    LabelLayout,
    UniversalTransition,
    CanvasRenderer,
    LegendComponent,
    PieChart,
]);

type ChartProps = {
    className?: string;
    option: ECOption;
    onClick?: (e: echarts.ECElementEvent) => boolean | void;
};

export type ChartInstance = echarts.ECharts;

const Chart = forwardRef<ChartInstance | undefined, ChartProps>(function _Chart(
    { className, option, onClick }: ChartProps,
    ref,
) {
    const rootRef = useRef<HTMLDivElement>(null);
    const chartRef = useRef<ChartInstance>(undefined);
    useImperativeHandle(ref, () => chartRef.current);
    useEffect(() => {
        const el = rootRef.current;
        if (!el) {
            return;
        }
        const chart = echarts.init(el);
        chartRef.current = chart;
        const handleClick = (params: any) => {
            if (params?.seriesType === "pie") {
                chart.dispatchAction({ type: "downplay", seriesIndex: params.seriesIndex });
                chart.dispatchAction({ type: "highlight", seriesIndex: params.seriesIndex, dataIndex: params.dataIndex });
            }
            return onClick?.(params);
        };
        chart.on("click", handleClick as any);
        return () => {
            chart.off("click", handleClick as any);
            chart.dispose();
        };
    }, [onClick]);

    useResize(rootRef.current, (sizer) => {
        chartRef?.current?.resize(sizer());
    });

    useEffect(() => {
        if (!chartRef.current) {
            return;
        }
        const styles = getComputedStyle(document.documentElement);
        const fg = styles.getPropertyValue("--foreground").trim() || "#1d2a3a";
        const muted =
            styles.getPropertyValue("--muted-foreground").trim() || fg;
        const opt = option as Record<string, any>;
        chartRef.current.setOption({
            ...opt,
            textStyle: { color: muted, ...opt.textStyle },
            title: {
                ...opt.title,
                textStyle: {
                    color: fg,
                    fontWeight: 600,
                    ...opt.title?.textStyle,
                },
            },
            legend: {
                ...opt.legend,
                textStyle: { color: muted, ...opt.legend?.textStyle },
            },
        } as ECOption);
    }, [option]);
    return <div ref={rootRef} className={cn(className)}></div>;
});

export default Chart;
