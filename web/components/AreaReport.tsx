"use client";

/**
 * 商圏レポート（飲食店マップのタブの1つ）
 *
 * 選んだ駅、または住所で検索した場所から、徒歩◯分以内について
 * 店の数・ジャンルの内訳・人口・世帯・近くの駅・国道の交通量をまとめて表示します。
 */
import { useMemo } from "react";

import {
  busiestTraffic,
  formatChange,
  formatLandPrice,
  nearestLandPrices,
  nearestStations,
  summarizeArea,
  withCenters,
  type Place,
} from "@/lib/area";
import type { AreaSummary } from "@/lib/area";
import type { AppData, HouseholdColumn, LandPrice, Station } from "@/lib/data";
import { percent } from "@/lib/households";
import type { ColorColumn, LocatedShop, RGB } from "@/lib/restaurants";
import StackedBars from "./StackedBars";

type Props = {
  data: AppData;
  place: Place | null;
  shops: LocatedShop[]; // 選んだジャンルの、位置のある店
  colorColumn: ColorColumn;
  order: string[];
  colorMap: Record<string, RGB>;
  radiusM: number;
  minutes: number;
  title: string; // 選んだジャンルの名前
};

export default function AreaReport(props: Props) {
  const {
    data,
    place,
    shops,
    colorColumn,
    order,
    colorMap,
    radiusM,
    minutes,
    title,
  } = props;
  const t = data.taxonomy;

  const meshes = useMemo(() => withCenters(data.population), [data.population]);
  const trafficMeshes = useMemo(
    () => withCenters(data.traffic),
    [data.traffic],
  );
  const householdColumns = useMemo(
    () => data.meta.householdGroups.map((g) => g.column),
    [data.meta],
  );

  const report = useMemo(() => {
    if (!place) return null;
    return {
      summary: summarizeArea(
        place,
        shops,
        meshes,
        radiusM,
        colorColumn,
        order,
        t.otherChain,
        householdColumns,
      ),
      stations: nearestStations(place, data.stations, 3),
      traffic: busiestTraffic(place, trafficMeshes, radiusM),
      landPrices: nearestLandPrices(place, data.landPrices, "商業地", 3),
    };
  }, [
    place,
    shops,
    meshes,
    radiusM,
    colorColumn,
    order,
    t.otherChain,
    householdColumns,
    data.stations,
    trafficMeshes,
    data.landPrices,
  ]);

  if (!place || !report) {
    return (
      <p className="text-sm text-neutral-500">
        左の操作パネルで駅を選ぶか、住所で検索すると、その場所のまわりの様子をまとめて表示します。
      </p>
    );
  }

  const { summary, stations, traffic, landPrices } = report;
  const walkMeters = t.walkMetersPerMinute;

  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className="font-bold">
        {place.label}から徒歩{minutes}分（{radiusM}m）以内／対象：{title}
      </p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Metric
          label="店の数"
          value={`${summary.shopCount.toLocaleString()} 店`}
        />
        <Metric
          label="大手チェーンの割合"
          value={
            summary.chainShare === null
              ? "-"
              : `${Math.round(summary.chainShare)} %`
          }
        />
        <Metric
          label="人口"
          value={`${summary.population.toLocaleString()} 人`}
        />
        <Metric
          label="一般世帯"
          value={`${summary.households.toLocaleString()} 世帯`}
        />
        <Metric
          label="1店あたりの人口"
          value={
            summary.peoplePerShop === null
              ? "-"
              : `${summary.peoplePerShop.toLocaleString()} 人`
          }
        />
      </div>

      <section>
        <h3 className="font-bold">ジャンルの内訳</h3>
        <StackedBars
          data={[
            { name: "徒歩圏", ...summary.counts, total: summary.shopCount },
          ]}
          categoryKey="name"
          order={order}
          colorMap={colorMap}
          height={90}
        />
      </section>

      <section>
        <h3 className="font-bold">世帯の内訳（一般世帯に占める割合）</h3>
        <HouseholdBars groups={data.meta.householdGroups} summary={summary} />
      </section>

      <section>
        <h3 className="font-bold">近くの駅</h3>
        <StationTable stations={stations} walkMeters={walkMeters} />
      </section>

      <section>
        <h3 className="font-bold">国道の交通量（徒歩圏で一番多いところ）</h3>
        {traffic ? (
          <p className="whitespace-pre-line text-xs">{traffic.roads_label}</p>
        ) : (
          <p className="text-xs text-neutral-500">
            徒歩圏に、交通量を調査した国道はありません。
          </p>
        )}
      </section>

      <section>
        <h3 className="font-bold">土地の値段の目安（近くの商業地）</h3>
        <LandPriceTable landPrices={landPrices} />
      </section>

      <div className="flex flex-col gap-1 text-xs text-neutral-500">
        <p>
          人口と世帯は令和2年国勢調査、交通量は{data.meta.censusYear}
          の道路交通センサスの、250m四方のマスを使っています。
          マスの中心が徒歩圏に入っているものを合計しているので、だいたいの数字です。
        </p>
        <p>
          距離はすべて直線距離で、徒歩1分＝{walkMeters}
          mとして計算しています。乗降客数は{data.meta.stationYear}
          年度の1日あたりの人数です。
        </p>
        <p>
          福岡市の外の店と人口はデータにないため、市の境に近い場所では少なく出ます。
        </p>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-neutral-500">{label}</div>
      <div className="text-lg font-semibold">{value}</div>
    </div>
  );
}

/** 世帯の種類ごとの割合の棒 */
export function HouseholdBars({
  groups,
  summary,
}: {
  groups: { column: HouseholdColumn; label: string }[];
  summary: AreaSummary;
}) {
  return (
    <ul className="flex flex-col gap-1">
      {groups.map((g) => {
        const share = percent(
          summary.householdCounts[g.column],
          summary.households,
        );
        return (
          <li
            key={g.column}
            className="grid grid-cols-[10rem_1fr_3rem] items-center gap-2 text-xs"
          >
            <span>{g.label}</span>
            <span className="h-2 rounded bg-neutral-200 dark:bg-neutral-700">
              <span
                className="block h-2 rounded bg-red-500"
                style={{ width: `${Math.min(share, 100)}%` }}
              />
            </span>
            <span className="text-right">{Math.round(share)} %</span>
          </li>
        );
      })}
    </ul>
  );
}

/** 近くの駅の表 */
export function StationTable({
  stations,
  walkMeters,
}: {
  stations: { station: Station; distance: number }[];
  walkMeters: number;
}) {
  return (
    <table className="w-full text-xs">
      <thead className="bg-neutral-100 dark:bg-neutral-800">
        <tr>
          <th className="p-1 text-left">駅</th>
          <th className="p-1 text-right">距離</th>
          <th className="p-1 text-right">乗降客数</th>
        </tr>
      </thead>
      <tbody>
        {stations.map(({ station, distance }) => (
          <tr
            key={station.name}
            className="border-t border-neutral-100 dark:border-neutral-800"
          >
            <td className="p-1">{station.name}</td>
            <td className="whitespace-nowrap p-1 text-right">
              {Math.round(distance).toLocaleString()} m（徒歩
              {Math.max(1, Math.ceil(distance / walkMeters))}分）
            </td>
            <td className="whitespace-nowrap p-1 text-right">
              {station.passengers.toLocaleString()} 人/日
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 近くの商業地の地価の表と、家賃との違いの説明 */
export function LandPriceTable({
  landPrices,
}: {
  landPrices: { point: LandPrice; distance: number }[];
}) {
  return (
    <>
      <table className="w-full text-xs">
        <thead className="bg-neutral-100 dark:bg-neutral-800">
          <tr>
            <th className="p-1 text-left">地点</th>
            <th className="p-1 text-right">距離</th>
            <th className="p-1 text-right">1㎡あたり</th>
            <th className="p-1 text-right">前年比</th>
          </tr>
        </thead>
        <tbody>
          {landPrices.map(({ point, distance }) => (
            <tr
              key={point.point_id}
              className="border-t border-neutral-100 dark:border-neutral-800"
            >
              <td className="p-1">
                {point.address}
                <span className="block text-[10px] text-neutral-500">
                  {point.source}（{point.as_of.slice(0, 4)}年
                  {Number(point.as_of.slice(5, 7))}月1日時点）
                </span>
              </td>
              <td className="whitespace-nowrap p-1 text-right">
                {Math.round(distance).toLocaleString()} m
              </td>
              <td className="whitespace-nowrap p-1 text-right font-semibold">
                {formatLandPrice(point.price)}
              </td>
              <td
                className={`whitespace-nowrap p-1 text-right ${point.change > 0 ? "text-red-600 dark:text-red-400" : point.change < 0 ? "text-blue-600 dark:text-blue-400" : ""}`}
              >
                {formatChange(point.change)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-neutral-500">
        国や県が毎年調べている土地の値段です。家賃（テナントの賃料）そのものではありませんが、地価が高い場所ほど家賃も高い傾向があるので、「このあたりは高め・安め」の目安になります。実際の家賃は物件ごとに大きく違います。
      </p>
    </>
  );
}
