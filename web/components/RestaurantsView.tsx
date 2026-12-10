"use client";

/**
 * 飲食店マップのページの中身
 *
 * 操作（プルダウン・チェックボックス）を変えると、ブラウザの中だけで絞り込み・集計をやり直します。
 * Streamlit のようにサーバーでプログラム全体を実行し直さないので、すぐに切り替わります。
 */
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";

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

import type { AppData, HouseholdColumn } from "@/lib/data";
import { loadAppData } from "@/lib/data";
import { COLOR_STOPS, colorScaleMax } from "@/lib/geo";
import { householdMeshes, householdShare } from "@/lib/households";
import {
  assignColors,
  categoryOptions,
  colorOrder,
  countByStation,
  filterShops,
  locatedOnly,
  majorOptions,
  shopsNearStation,
  type RGB,
} from "@/lib/restaurants";
import FilterPanel from "./FilterPanel";
import type { Overlay } from "./RestaurantMap";

// 地図はブラウザの中だけで読み込む（読み込むときに window を使うライブラリのため）
const RestaurantMap = dynamic(() => import("./RestaurantMap"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-sm text-neutral-500">地図を準備しています…</div>,
});

const WALK_MINUTES = [3, 5, 10, 15];
const COLUMN_LABELS = { major: "大分類", category: "中分類", chain: "小分類（チェーン）" } as const;
const rgb = (c: RGB) => `rgb(${c.join(",")})`;

export default function RestaurantsView() {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);

  // --- 操作の状態 ---
  const [major, setMajor] = useState("");
  const [category, setCategory] = useState("");
  const [includeUnknown, setIncludeUnknown] = useState(false);
  const [overlay, setOverlay] = useState<Overlay>("none");
  const [householdColumn, setHouseholdColumn] = useState<HouseholdColumn>("hh_nuclear");
  const [stationName, setStationName] = useState("");
  const [minutes, setMinutes] = useState(10);
  const [tab, setTab] = useState<"area" | "station">("area");

  useEffect(() => {
    loadAppData()
      .then((d) => {
        setData(d);
        setMajor(d.taxonomy.allRestaurants);
        setCategory(d.taxonomy.all);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  // --- 絞り込みと集計（操作が変わったときだけ計算し直す） ---
  const view = useMemo(() => {
    if (!data || !major) return null;
    const t = data.taxonomy;
    const filtered = filterShops(t, data.shops, major, category, includeUnknown);
    const order = colorOrder(t, filtered.colorColumn, major, category, includeUnknown);
    const colorMap = assignColors(t, order);
    const allLocated = locatedOnly(filtered.shops);
    const station = data.stations.find((s) => s.name === stationName) ?? null;
    const radiusM = minutes * t.walkMetersPerMinute;
    const located = station ? shopsNearStation(allLocated, station, radiusM) : allLocated;
    const counts = Object.fromEntries(order.map((g) => [g, 0]));
    for (const s of located) counts[s[filtered.colorColumn]] = (counts[s[filtered.colorColumn]] ?? 0) + 1;
    return { t, ...filtered, order, colorMap, allLocated, located, station, radiusM, counts };
  }, [data, major, category, includeUnknown, stationName, minutes]);

  const areaChart = useMemo(() => {
    if (!view) return [];
    const byArea: Record<string, Record<string, number>> = {};
    for (const s of view.located) {
      const area = s.area ?? "不明";
      byArea[area] ??= {};
      byArea[area][s[view.colorColumn]] = (byArea[area][s[view.colorColumn]] ?? 0) + 1;
    }
    return Object.entries(byArea)
      .map(([area, c]) => ({ area, ...c, total: Object.values(c).reduce((a, b) => a + b, 0) }))
      .sort((a, b) => b.total - a.total);
  }, [view]);

  const stationRanking = useMemo(() => {
    if (!data || !view) return [];
    return countByStation(data.stations, view.allLocated, view.radiusM, view.colorColumn, view.order)
      .map((s) => ({ ...s, perShop: s.shopCount > 0 ? Math.round(s.passengers / s.shopCount) : null }))
      .sort((a, b) => b.shopCount - a.shopCount);
  }, [data, view]);

  if (error) return <p className="p-6 text-red-600">データを読み込めませんでした：{error}</p>;
  if (!data || !view) return <p className="p-6 text-neutral-500">データを読み込んでいます…</p>;

  const { t } = view;
  const householdLabel = data.meta.householdGroups.find((g) => g.column === householdColumn)?.label ?? "";
  const overlayLegend =
    overlay === "households"
      ? {
          title: `世帯：一般世帯のうち「${householdLabel}」の割合（250m四方ごと）`,
          unit: "%",
          max: colorScaleMax(householdMeshes(data.population).map((m) => householdShare(m, householdColumn))),
        }
      : overlay === "traffic"
      ? { title: "交通量（国道・24時間 上下合計）", unit: "台/日", max: colorScaleMax(data.traffic.map((m) => m.total_24h)) }
      : overlay === "population"
        ? { title: "人口（250m四方あたり）", unit: "人", max: colorScaleMax(data.population.map((m) => m.total)) }
        : null;
  const title = category === t.all ? major : category;

  return (
    <div className="flex flex-col gap-4 lg:flex-row">
      {/* --- 操作パネル --- */}
      <FilterPanel
        summary={[title, view.station ? `${view.station.name}駅 徒歩${minutes}分` : ""].filter(Boolean).join(" ／ ")}
      >
        <Field label="大分類">
          <select
            className="select"
            value={major}
            onChange={(e) => {
              setMajor(e.target.value);
              setCategory(t.all); // 大分類を変えたら、中分類は「すべて」に戻す
            }}
          >
            {majorOptions(t).map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </Field>
        <Field label="中分類">
          <select
            className="select"
            value={category}
            disabled={categoryOptions(t, major).length === 1}
            onChange={(e) => setCategory(e.target.value)}
          >
            {categoryOptions(t, major).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <label className={`flex items-center gap-2 text-sm ${major !== t.allRestaurants ? "opacity-50" : ""}`}>
          <input
            type="checkbox"
            checked={includeUnknown}
            disabled={major !== t.allRestaurants}
            onChange={(e) => setIncludeUnknown(e.target.checked)}
          />
          種類が不明な店も表示する
        </label>
        <Field label="店の下に重ねるメッシュ">
          <select className="select" value={overlay} onChange={(e) => setOverlay(e.target.value as Overlay)}>
            <option value="none">なし</option>
            <option value="population">人口</option>
            <option value="households">世帯</option>
            <option value="traffic">交通量（国道）</option>
          </select>
        </Field>
        {overlay === "households" && (
          <Field label="世帯の種類">
            <select
              className="select"
              value={householdColumn}
              onChange={(e) => setHouseholdColumn(e.target.value as HouseholdColumn)}
            >
              {data.meta.householdGroups.map((g) => (
                <option key={g.column} value={g.column}>
                  {g.label}
                </option>
              ))}
            </select>
          </Field>
        )}
        <h3 className="mt-2 font-bold">駅からの距離</h3>
        <Field label="駅">
          <select className="select" value={stationName} onChange={(e) => setStationName(e.target.value)}>
            <option value="">指定しない</option>
            {data.stations.map((s) => (
              <option key={s.name} value={s.name}>
                {s.name}（{s.passengers.toLocaleString()}人/日）
              </option>
            ))}
          </select>
        </Field>
        <Field label={`徒歩 ${minutes}分以内（${minutes * t.walkMetersPerMinute}m）`}>
          <input
            type="range"
            min={0}
            max={WALK_MINUTES.length - 1}
            value={WALK_MINUTES.indexOf(minutes)}
            onChange={(e) => setMinutes(WALK_MINUTES[Number(e.target.value)])}
          />
        </Field>
        <p className="text-xs text-neutral-500">
          徒歩1分＝80m（不動産広告のルール）として、駅からの直線距離で計算しています。
        </p>
      </FilterPanel>

      {/* --- 地図とグラフ --- */}
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div className="grid grid-cols-3 gap-3">
          {view.station ? (
            <>
              <Metric label={`${view.station.name}駅の乗降客数`} value={`${view.station.passengers.toLocaleString()} 人/日`} />
              <Metric label={`徒歩${minutes}分以内の店`} value={`${view.located.length.toLocaleString()} 店`} />
            </>
          ) : (
            <>
              <Metric label="店舗数" value={`${view.shops.length.toLocaleString()} 店`} />
              <Metric label="地図に表示している店" value={`${view.located.length.toLocaleString()} 店`} />
            </>
          )}
          {view.colorColumn === "chain" ? (
            <Metric
              label="大手チェーンの割合"
              value={
                view.located.length
                  ? `${Math.round((view.located.filter((s) => s.chain !== t.otherChain).length / view.located.length) * 100)}%`
                  : "-"
              }
            />
          ) : (
            <Metric label="分類の数" value={`${view.order.length} 種類`} />
          )}
        </div>

        <div className="flex flex-col gap-4 xl:flex-row">
          <section className="flex min-w-0 flex-[3] flex-col gap-2">
            <h2 className="text-lg font-bold">飲食店マップ（{title}）</h2>
            <div className="relative h-[420px] overflow-hidden rounded-lg border border-neutral-200 lg:h-[520px]">
              <RestaurantMap
                shops={view.located}
                colorColumn={view.colorColumn}
                colorMap={view.colorMap}
                showChainNames={view.colorColumn === "chain"}
                overlay={overlay}
                population={data.population}
                householdColumn={householdColumn}
                traffic={data.traffic}
                station={view.station}
                radiusM={view.radiusM}
              />
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              {view.order.map((name) => (
                <span key={name} className="inline-flex items-center gap-1">
                  <span className="inline-block h-3 w-3 rounded-full" style={{ background: rgb(view.colorMap[name]) }} />
                  {name}（{(view.counts[name] ?? 0).toLocaleString()}）
                </span>
              ))}
            </div>
            {overlayLegend && <GradientLegend {...overlayLegend} />}
            <p className="text-xs text-neutral-500">
              色は{COLUMN_LABELS[view.colorColumn]}を表します。点にマウスを乗せると店名が表示されます。
              「その他」には、個人店のほか、市内の店舗が5店未満のチェーンも含まれます。
            </p>
          </section>

          <section className="flex min-w-0 flex-[2] flex-col gap-2">
            <div className="flex gap-2 border-b border-neutral-200 text-sm">
              <TabButton active={tab === "area"} onClick={() => setTab("area")}>
                区ごとの店舗数
              </TabButton>
              <TabButton active={tab === "station"} onClick={() => setTab("station")}>
                駅ごとの店舗数（徒歩{minutes}分以内）
              </TabButton>
            </div>
            {tab === "area" ? (
              <StackedBars data={areaChart} categoryKey="area" order={view.order} colorMap={view.colorMap} height={320} />
            ) : (
              <>
                <p className="text-sm font-bold">対象：{title}（{COLUMN_LABELS[view.colorColumn]}ごとの内訳）</p>
                <StackedBars
                  data={stationRanking.slice(0, 15).map((s) => ({ name: s.name, ...s.counts, total: s.shopCount }))}
                  categoryKey="name"
                  order={view.order}
                  colorMap={view.colorMap}
                  height={420}
                />
                <div className="max-h-80 overflow-auto rounded border border-neutral-200">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-neutral-100 dark:bg-neutral-800">
                      <tr>
                        <th className="p-1 text-left">駅</th>
                        <th className="p-1 text-right">店舗数</th>
                        <th className="p-1 text-right">乗降客数</th>
                        <th className="p-1 text-right">1店あたり</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stationRanking.map((s) => (
                        <tr key={s.name} className="border-t border-neutral-100 dark:border-neutral-800">
                          <td className="p-1">{s.name}</td>
                          <td className="p-1 text-right">{s.shopCount.toLocaleString()}</td>
                          <td className="p-1 text-right">{s.passengers.toLocaleString()}</td>
                          <td className="p-1 text-right">{s.perShop?.toLocaleString() ?? "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-neutral-500">
                  乗降客数は{data.meta.stationYear}年度の1日あたりの人数。「1店あたり」は乗降客数÷店舗数で、
                  大きいほど駅を使う人に比べて店が少ないことを表します。
                </p>
              </>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 小さな部品
// ---------------------------------------------------------------------------
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-neutral-600 dark:text-neutral-300">{label}</span>
      {children}
    </label>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-neutral-500">{label}</div>
      <div className="text-lg font-semibold sm:text-2xl">{value}</div>
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`-mb-px border-b-2 px-2 py-1 ${active ? "border-red-500 text-red-600" : "border-transparent text-neutral-500"}`}
    >
      {children}
    </button>
  );
}

function GradientLegend({ title, unit, max }: { title: string; unit: string; max: number }) {
  const gradient = COLOR_STOPS.map((c) => `rgb(${c.join(",")})`).join(", ");
  return (
    <div className="text-xs">
      <div>{title}</div>
      <div className="h-2.5 rounded" style={{ background: `linear-gradient(to right, ${gradient})` }} />
      <div className="flex justify-between">
        <span>0 {unit}</span>
        <span>{Math.round(max / 2).toLocaleString()} {unit}</span>
        <span>{Math.round(max).toLocaleString()} {unit}以上</span>
      </div>
    </div>
  );
}

// グラフの余白と、横軸（目盛り）の高さ。吹き出しの位置を計算するのに使う
const CHART_MARGIN = { top: 5, right: 48, bottom: 5, left: 8 };
const X_AXIS_HEIGHT = 30;
const Y_AXIS_WIDTH = 110;

/** 分類ごとに色分けした横向きの積み上げ棒グラフ（棒の右に合計を表示） */
function StackedBars({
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
