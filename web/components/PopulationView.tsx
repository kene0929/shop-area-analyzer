"use client";

/**
 * 人口・交通量のページの中身
 *
 * - 人口：250mメッシュの人口（総人口・年齢層を切り替え）と、年齢別の人口割合のグラフ
 * - 交通量：国道が通るメッシュの1日の交通量と、交通量が多い区間の表
 */
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

import type { AppData, Meta } from "@/lib/data";
import { loadAppData } from "@/lib/data";
import { COLOR_STOPS, colorScaleMax } from "@/lib/geo";
import FilterPanel from "./FilterPanel";
import type { MeshCell } from "./MeshMap";

// 地図はブラウザの中だけで読み込む（読み込むときに window を使うライブラリのため）
const MeshMap = dynamic(() => import("./MeshMap"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-sm text-neutral-500">地図を準備しています…</div>,
});

type DataType = "population" | "traffic";
type AgeColumn = "total" | Meta["ageGroups"][number]["column"];

/** 年齢別グラフの色（若い → 高齢） */
const AGE_COLORS = ["#7dc4e8", "#2f6fb3", "#f2a0a0"];

export default function PopulationView() {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dataType, setDataType] = useState<DataType>("population");
  const [ageColumn, setAgeColumn] = useState<AgeColumn>("total");

  useEffect(() => {
    loadAppData()
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);

  // --- 地図に描くメッシュ（切り替えたときだけ作り直す） ---
  const cells = useMemo<MeshCell[]>(() => {
    if (!data) return [];
    if (dataType === "traffic") {
      return data.traffic.map((m) => ({
        mesh_code: m.mesh_code,
        value: m.total_24h,
        tooltip: `${m.area}\n${m.roads_label}`,
      }));
    }
    return data.population.map((m) => ({
      mesh_code: m.mesh_code,
      value: m[ageColumn],
      tooltip: [
        m.area,
        `総人口：${m.total.toLocaleString()} 人`,
        ...data.meta.ageGroups.map((g) => `${g.label}：${m[g.column].toLocaleString()} 人`),
      ].join("\n"),
    }));
  }, [data, dataType, ageColumn]);

  // --- 年齢層ごとの人口と割合 ---
  const ageSummary = useMemo(() => {
    if (!data) return [];
    const rows = data.meta.ageGroups.map((g) => ({
      name: g.label,
      value: data.population.reduce((sum, m) => sum + m[g.column], 0),
    }));
    // 割合は、年齢がわかっている人の合計で割る（年齢不詳の人を除く）
    const known = rows.reduce((sum, r) => sum + r.value, 0);
    return rows.map((r) => ({ ...r, ratio: r.value / known }));
  }, [data]);

  if (error) return <p className="p-6 text-red-600">データを読み込めませんでした：{error}</p>;
  if (!data) return <p className="p-6 text-neutral-500">データを読み込んでいます…</p>;

  const ageLabel = ageColumn === "total" ? "総人口" : data.meta.ageGroups.find((g) => g.column === ageColumn)!.label;

  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      {/* --- 操作パネル --- */}
      <FilterPanel summary={dataType === "population" ? `人口（${ageLabel}）` : "交通量（国道）"}>
        <fieldset className="flex flex-col gap-1 text-sm">
          <legend className="mb-1 text-neutral-600 dark:text-neutral-300">地図に表示するデータ</legend>
          <Radio name="type" checked={dataType === "population"} onChange={() => setDataType("population")}>
            人口
          </Radio>
          <Radio name="type" checked={dataType === "traffic"} onChange={() => setDataType("traffic")}>
            交通量（国道）
          </Radio>
        </fieldset>
        {dataType === "population" && (
          <fieldset className="flex flex-col gap-1 text-sm">
            <legend className="mb-1 text-neutral-600 dark:text-neutral-300">地図に表示する人口</legend>
            <Radio name="age" checked={ageColumn === "total"} onChange={() => setAgeColumn("total")}>
              総人口
            </Radio>
            {data.meta.ageGroups.map((g) => (
              <Radio key={g.column} name="age" checked={ageColumn === g.column} onChange={() => setAgeColumn(g.column)}>
                {g.label}
              </Radio>
            ))}
          </fieldset>
        )}
      </FilterPanel>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        {dataType === "population" ? (
          <div className="grid grid-cols-3 gap-3">
            <Metric label="総人口" value={`${data.population.reduce((s, m) => s + m.total, 0).toLocaleString()} 人`} />
            <Metric
              label="高齢化率（65歳以上）"
              value={`${((ageSummary.at(-1)?.ratio ?? 0) * 100).toFixed(1)}%`}
              note="年齢不詳の人を除いて計算"
            />
            <Metric label="メッシュ数（250m四方）" value={`${data.population.length.toLocaleString()} 区画`} />
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            <Metric
              label="地図に表示している国道の区間"
              value={`${data.trafficSections.length} 区間`}
              note="自動車専用道路は除く"
            />
            <Metric label="国道が通るメッシュ" value={`${data.traffic.length.toLocaleString()} 区画`} />
            <Metric
              label="1日の交通量が最も多い区間"
              value={`${Math.max(...data.trafficSections.map((s) => s.total_24h)).toLocaleString()} 台/日`}
            />
          </div>
        )}

        <div className="flex flex-col gap-4 xl:flex-row">
          <section className="flex min-w-0 flex-[3] flex-col gap-2">
            <h2 className="text-lg font-bold">
              {dataType === "population" ? `人口マップ（${ageLabel}）` : "交通量マップ（国道・24時間 上下合計）"}
            </h2>
            <div className="relative h-[420px] overflow-hidden rounded-lg border border-neutral-200 lg:h-[520px]">
              <MeshMap cells={cells} population={data.population} />
            </div>
            <GradientLegend
              max={colorScaleMax(cells.map((c) => c.value))}
              unit={dataType === "population" ? "人" : "台/日"}
            />
            <p className="text-xs text-neutral-500">
              {dataType === "population"
                ? "1マス＝約250m四方。マスにマウスを乗せると、区の名前と年齢別の人口が表示されます。"
                : "国道が通る250m四方のマスを、その国道の1日の交通量で色分けしています（2本以上通るマスは多い方）。" +
                  "マスにマウスを乗せると、国道ごとの上り・下りの交通量が表示されます。県道・市道はまだ入っていません。"}
            </p>
          </section>

          <section className="flex min-w-0 flex-[2] flex-col gap-2">
            {dataType === "population" ? (
              <>
                <h2 className="text-lg font-bold">年齢別の人口割合</h2>
                <ResponsiveContainer width="100%" height={320}>
                  <PieChart>
                    <Pie
                      data={ageSummary}
                      dataKey="value"
                      nameKey="name"
                      innerRadius="50%"
                      outerRadius="85%"
                      isAnimationActive={false}
                    >
                      {ageSummary.map((row, i) => (
                        <Cell key={row.name} fill={AGE_COLORS[i]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => `${Number(v).toLocaleString()} 人`} />
                  </PieChart>
                </ResponsiveContainer>
                {/* 年齢層ごとの割合（グラフの横幅が狭いので、ラベルは円の外ではなく下にまとめて表示する） */}
                <ul className="flex flex-col gap-1 text-sm">
                  {ageSummary.map((row, i) => (
                    <li key={row.name} className="flex items-center gap-2">
                      <span className="inline-block h-3 w-3 rounded-sm" style={{ background: AGE_COLORS[i] }} />
                      <span className="w-20">{row.name}</span>
                      <span className="w-16 text-right font-semibold">{(row.ratio * 100).toFixed(1)}%</span>
                      <span className="text-neutral-500">{row.value.toLocaleString()} 人</span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-neutral-500">割合は、年齢不詳の人を除いて計算しています。</p>
              </>
            ) : (
              <>
                <h2 className="text-lg font-bold">交通量が多い国道の区間</h2>
                <TopSections data={data} />
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/** 交通量が多い国道の区間（上位10） */
function TopSections({ data }: { data: AppData }) {
  const rows = useMemo(() => {
    const seen = new Set<string>();
    return [...data.trafficSections]
      .sort((a, b) => b.total_24h - a.total_24h)
      .filter((s) => {
        // 同じ観測地点の数字を使う区間（同じ国道で同じ交通量）は1つにまとめる
        const key = `${s.route_name}-${s.total_24h}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 10);
  }, [data]);

  return (
    <>
      <div className="overflow-auto rounded border border-neutral-200">
        <table className="w-full text-xs">
          <thead className="bg-neutral-100 dark:bg-neutral-800">
            <tr>
              <th className="p-1 text-left">国道</th>
              <th className="p-1 text-left">区間（交差道路）</th>
              <th className="p-1 text-right">合計（台/日）</th>
              <th className="p-1 text-right">上り</th>
              <th className="p-1 text-right">下り</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s, i) => (
              <tr key={i} className="border-t border-neutral-100 dark:border-neutral-800">
                <td className="p-1 whitespace-nowrap">{s.route_name.replace("一般国道", "国道")}</td>
                <td className="p-1">
                  {s.start_cross ?? ""} 〜 {s.end_cross ?? ""}
                </td>
                <td className="p-1 text-right">{s.total_24h.toLocaleString()}</td>
                <td className="p-1 text-right">{s.up_24h.toLocaleString()}</td>
                <td className="p-1 text-right">{s.down_24h.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-neutral-500">
        交通量は{data.meta.censusYear}の調査結果です。区間の位置は、交差点の位置と区間の長さから OpenStreetMap
        の道路に当てはめたものです。
      </p>
    </>
  );
}

// ---------------------------------------------------------------------------
// 小さな部品
// ---------------------------------------------------------------------------
function Radio({
  name,
  checked,
  onChange,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex items-center gap-2">
      <input type="radio" name={name} checked={checked} onChange={onChange} />
      {children}
    </label>
  );
}

function Metric({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div title={note}>
      <div className="text-xs text-neutral-500">
        {label}
        {note && <span className="ml-1 cursor-help">ⓘ</span>}
      </div>
      <div className="text-lg font-semibold sm:text-2xl">{value}</div>
    </div>
  );
}

function GradientLegend({ max, unit }: { max: number; unit: string }) {
  const gradient = COLOR_STOPS.map((c) => `rgb(${c.join(",")})`).join(", ");
  return (
    <div className="text-xs">
      <div className="h-2.5 rounded" style={{ background: `linear-gradient(to right, ${gradient})` }} />
      <div className="flex justify-between">
        <span>0 {unit}</span>
        <span>{Math.round(max / 2).toLocaleString()} {unit}</span>
        <span>{Math.round(max).toLocaleString()} {unit}以上</span>
      </div>
    </div>
  );
}
