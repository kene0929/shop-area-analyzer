"use client";

/**
 * 分類ごとに色分けした横向きの積み上げ棒グラフ（飲食店マップの「区ごと」「駅ごと」「2駅比較」で使う）
 */
import { useState } from "react";
import {
  Bar,
  BarChart,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type MouseHandlerDataParam,
  type TooltipContentProps,
} from "recharts";

import type { RGB } from "@/lib/restaurants";

const rgb = (c: RGB) => `rgb(${c.join(",")})`;

// グラフの余白と、横軸（目盛り）の高さ。吹き出しの位置を計算するのに使う
const CHART_MARGIN = { top: 5, right: 48, bottom: 5, left: 8 };
const X_AXIS_HEIGHT = 30;
const Y_AXIS_WIDTH = 110;

/** 分類ごとに色分けした横向きの積み上げ棒グラフ（棒の右に合計を表示） */
export default function StackedBars({
  data,
  categoryKey,
  order,
  colorMap,
  height,
}: {
  data: Record<string, string | number>[];
  categoryKey: string;
  order: string[];
  colorMap: Record<string, RGB>;
  height: number;
}) {
  // マウスを乗せている棒の、すぐ下の位置（グラフの上端からのピクセル）
  const [tooltipY, setTooltipY] = useState<number | undefined>(undefined);

  /** 何番目の棒にマウスがあるかから、その棒の下端の位置を計算する */
  const handleMouseMove = (state: MouseHandlerDataParam) => {
    const index = Number(state.activeTooltipIndex);
    if (!state.isTooltipActive || Number.isNaN(index) || data.length === 0) return;
    const plotHeight = height - CHART_MARGIN.top - CHART_MARGIN.bottom - X_AXIS_HEIGHT;
    const band = plotHeight / data.length; // 棒1本あたりの高さ（すき間を含む）
    setTooltipY(CHART_MARGIN.top + band * (index + 1));
  };

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart
        data={data}
        layout="vertical"
        margin={CHART_MARGIN}
        onMouseMove={handleMouseMove}
        onClick={handleMouseMove} // スマホでタップしたときも、吹き出しを棒のすぐ下に出す
        onTouchMove={handleMouseMove}
      >
        <XAxis type="number" tick={{ fontSize: 11 }} height={X_AXIS_HEIGHT} />
        <YAxis type="category" dataKey={categoryKey} width={Y_AXIS_WIDTH} tick={{ fontSize: 11 }} interval={0} />
        <Tooltip
          // 棒の左端・すぐ下に表示する（マウスの位置に表示すると、グラフが隠れて見えなくなるため）
          position={{ x: CHART_MARGIN.left + Y_AXIS_WIDTH, y: tooltipY }}
          offset={0}
          isAnimationActive={false}
          content={CompactTooltip}
        />
        {order.map((name, i) => (
          <Bar key={name} dataKey={name} stackId="a" fill={rgb(colorMap[name])} isAnimationActive={false}>
            {/* 一番右の棒の右側に、合計の店舗数を表示する */}
            {i === order.length - 1 && <LabelList dataKey="total" position="right" fontSize={11} />}
          </Bar>
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

/** 小さくまとめた吹き出し（件数が0の分類は省き、分類を横に並べる） */
function CompactTooltip({ active, payload, label }: TooltipContentProps) {
  if (!active || !payload?.length) return null;
  const items = payload.filter((p) => Number(p.value) > 0);
  const total = items.reduce((sum, p) => sum + Number(p.value), 0);
  return (
    <div className="max-w-[340px] rounded border border-neutral-300 bg-white/95 px-2 py-1 text-xs text-neutral-800 shadow">
      <div className="font-bold">
        {label}：{total.toLocaleString()} 店
      </div>
      <div className="flex flex-wrap gap-x-2">
        {items.map((p) => (
          <span key={String(p.dataKey)} className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-sm" style={{ background: p.color }} />
            {p.name} {Number(p.value).toLocaleString()}
          </span>
        ))}
      </div>
    </div>
  );
}
