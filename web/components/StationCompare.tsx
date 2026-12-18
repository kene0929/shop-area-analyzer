"use client";

/**
 * 2駅比較（飲食店マップのタブの1つ）
 *
 * 駅を2つ選ぶと、徒歩◯分以内の店の数・ジャンルの内訳・人口・世帯を左右に並べて表示します。
 * ジャンル（大分類・中分類）と「徒歩◯分」は、左の操作パネルで選んだものを両方の駅に使います。
 */
import { useMemo, useState } from "react";

import { summarizeArea, withCenters, type AreaSummary } from "@/lib/area";
import type { AppData, Station } from "@/lib/data";
import { percent } from "@/lib/households";
import { borderTowns } from "@/lib/rankings";
import type { ColorColumn, LocatedShop, RGB } from "@/lib/restaurants";
import StackedBars from "./StackedBars";

type Props = {
  data: AppData;
  shops: LocatedShop[]; // 選んだジャンルの、位置のある店
  colorColumn: ColorColumn;
  order: string[];
  colorMap: Record<string, RGB>;
  radiusM: number;
  minutes: number;
  title: string; // 選んだジャンルの名前
  initialStation: string; // 操作パネルで選んでいる駅（あれば1つ目の駅にする）
};

type StationSummary = AreaSummary & { station: Station };

export default function StationCompare(props: Props) {
  const { data, shops, colorColumn, order, colorMap, radiusM, minutes, title } = props;
  const t = data.taxonomy;

  // 最初に選んでおく駅：操作パネルの駅（なければ乗降客数が一番多い駅）と、その次に多い駅
  const byPassengers = useMemo(
    () => [...data.stations].sort((a, b) => b.passengers - a.passengers).map((s) => s.name),
    [data.stations],
  );
  const [nameA, setNameA] = useState(() => props.initialStation || byPassengers[0]);
  const [nameB, setNameB] = useState(() => byPassengers.find((n) => n !== (props.initialStation || byPassengers[0])) ?? "");

  const meshes = useMemo(() => withCenters(data.population), [data.population]);
  const householdColumns = useMemo(() => data.meta.householdGroups.map((g) => g.column), [data.meta]);

  const summaries = useMemo(() => {
    return [nameA, nameB].map((name) => {
      const station = data.stations.find((s) => s.name === name);
      return station
        ? {
            station,
            ...summarizeArea(station, shops, meshes, radiusM, colorColumn, order, t.otherChain, householdColumns),
          }
        : null;
    });
  }, [nameA, nameB, data.stations, householdColumns, shops, meshes, radiusM, colorColumn, order, t.otherChain]);

  const [a, b] = summaries;
  const passengersPerShop = (s: StationSummary) =>
    s.shopCount > 0 ? Math.round(s.station.passengers / s.shopCount) : null;

  // 表の行：[見出し, 値を取り出す関数, 単位]
  const rows: [string, (s: StationSummary) => number | null, string][] = [
    ["乗降客数", (s) => s.station.passengers, "人/日"],
    [`徒歩${minutes}分以内の店`, (s) => s.shopCount, "店"],
    ["大手チェーンの割合", (s) => (s.chainShare === null ? null : Math.round(s.chainShare)), "%"],
    ["徒歩圏の人口", (s) => s.population, "人"],
    ["徒歩圏の一般世帯", (s) => s.households, "世帯"],
    ["1店あたりの人口", (s) => s.peoplePerShop, "人"],
    ["1店あたりの乗降客数", passengersPerShop, "人"],
    ...data.meta.householdGroups.map(
      (g): [string, (s: StationSummary) => number | null, string] => [
        `世帯のうち「${g.label}」`,
        (s) => (s.households > 0 ? Math.round(percent(s.householdCounts[g.column], s.households)) : null),
        "%",
      ],
    ),
  ];

  const borderNotes = [a, b]
    .filter((s): s is StationSummary => s !== null)
    .map((s) => ({ name: s.station.name, towns: borderTowns(s.station, minutes) }))
    .filter((x) => x.towns.length > 0);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <StationSelect label="駅A" value={nameA} onChange={setNameA} data={data} />
        <StationSelect label="駅B" value={nameB} onChange={setNameB} data={data} />
      </div>
      <p className="text-sm font-bold">
        対象：{title}／徒歩{minutes}分以内（{radiusM}m）
      </p>

      {a && b && (
        <>
          <div className="overflow-auto rounded border border-neutral-200">
            <table className="w-full text-xs">
              <thead className="bg-neutral-100 dark:bg-neutral-800">
                <tr>
                  <th className="p-1 text-left">項目</th>
                  <th className="p-1 text-right">{a.station.name}</th>
                  <th className="p-1 text-right">{b.station.name}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([label, value, unit]) => {
                  const va = value(a);
                  const vb = value(b);
                  return (
                    <tr key={label} className="border-t border-neutral-100 dark:border-neutral-800">
                      <td className="p-1">{label}</td>
                      <ValueCell value={va} unit={unit} larger={va !== null && vb !== null && va > vb} />
                      <ValueCell value={vb} unit={unit} larger={va !== null && vb !== null && vb > va} />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <StackedBars
            data={[a, b].map((s) => ({ name: s.station.name, ...s.counts, total: s.shopCount }))}
            categoryKey="name"
            order={order}
            colorMap={colorMap}
            height={150}
          />
        </>
      )}

      <div className="flex flex-col gap-1 text-xs text-neutral-500">
        <p>数字が大きいほうを赤字にしています（大きいほど良いという意味ではありません）。</p>
        <p>
          人口と世帯は令和2年国勢調査の250m四方のマスを使い、マスの中心が徒歩圏に入っているものを合計しています。
          マスの一部だけが徒歩圏にかかる場合も丸ごと入るか入らないかになるので、だいたいの数字です。
        </p>
        <p>
          「1店あたりの人口」「1店あたりの乗降客数」は、大きいほど人に比べて店が少ないことを表します。
          乗降客数は{data.meta.stationYear}年度の1日あたりの人数です。
        </p>
        {borderNotes.map((x) => (
          <p key={x.name} className="text-amber-700 dark:text-amber-400">
            {x.name}駅の徒歩圏は{x.towns.join("・")}にもかかります。福岡市の外の店と人口はデータにないため、少なく出ます。
          </p>
        ))}
      </div>
    </div>
  );
}

function StationSelect({
  label,
  value,
  onChange,
  data,
}: {
  label: string;
  value: string;
  onChange: (name: string) => void;
  data: AppData;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-neutral-600 dark:text-neutral-300">{label}</span>
      <select className="select" value={value} onChange={(e) => onChange(e.target.value)}>
        {data.stations.map((s) => (
          <option key={s.name} value={s.name}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function ValueCell({ value, unit, larger }: { value: number | null; unit: string; larger: boolean }) {
  return (
    <td className={`whitespace-nowrap p-1 text-right ${larger ? "font-bold text-red-600" : ""}`}>
      {value === null ? "-" : `${value.toLocaleString()} ${unit}`}
    </td>
  );
}
