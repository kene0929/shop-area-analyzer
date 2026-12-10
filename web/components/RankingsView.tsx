"use client";

/**
 * ランキングページの中身
 *
 * 1. コンビニ3社の陣取りマップ
 * 2. ランチ難民駅ランキング（と、その逆の飲食店激戦区ランキング）
 */
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";

import type { AppData } from "@/lib/data";
import { loadAppData } from "@/lib/data";
import {
  CONVENIENCE_CHAINS,
  DESERT_M,
  convenienceStores,
  lunchRanking,
  restaurantsForRanking,
  territoryCells,
  territorySummary,
} from "@/lib/rankings";
import type { RGB } from "@/lib/restaurants";

// 地図はブラウザの中だけで読み込む（読み込むときに window を使うライブラリのため）
const TerritoryMap = dynamic(() => import("./TerritoryMap"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-sm text-neutral-500">地図を準備しています…</div>,
});

const rgb = (c: RGB) => `rgb(${c.join(",")})`;
const WALK_MINUTES = [5, 10, 15];
const TOP_N = 10;

export default function RankingsView() {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadAppData()
      .then(setData)
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="p-6 text-red-600">データを読み込めませんでした：{error}</p>;
  if (!data) return <p className="p-6 text-neutral-500">データを読み込んでいます…</p>;

  return (
    <div className="flex flex-col gap-10">
      <ConvenienceTerritory data={data} />
      <LunchRanking data={data} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// 1. コンビニ3社の陣取りマップ
// ---------------------------------------------------------------------------
function ConvenienceTerritory({ data }: { data: AppData }) {
  const [showStores, setShowStores] = useState(false);

  const stores = useMemo(() => convenienceStores(data.shops), [data]);
  const cells = useMemo(() => territoryCells(data.population, stores), [data, stores]);
  const summary = useMemo(() => territorySummary(cells, stores), [cells, stores]);
  const desert = useMemo(() => {
    const far = cells.filter((c) => c.distanceM > DESERT_M);
    return { cells: far.length, population: far.reduce((sum, c) => sum + c.population, 0) };
  }, [cells]);
  const winner = [...summary].sort((a, b) => b.share - a.share)[0];

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">🏪 コンビニ3社の陣取りマップ</h2>
      <p className="text-sm">
        福岡市を250m四方のマスに分け、<strong>一番近いコンビニ</strong>の会社の色で塗りました。
        住んでいる人の数で見ると、一番広い陣地を持つのは<strong style={{ color: rgb(winner.color) }}>{winner.name}</strong>
        （市民の{(winner.share * 100).toFixed(1)}%）です。
      </p>

      {/* 会社ごとの成績 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {summary.map((c) => (
          <div key={c.name} className="rounded-lg border-2 p-3" style={{ borderColor: rgb(c.color) }}>
            <div className="font-bold" style={{ color: rgb(c.color) }}>
              {c.name}
            </div>
            <div className="text-2xl font-semibold">{(c.share * 100).toFixed(1)}%</div>
            <div className="text-xs text-neutral-500">陣地に住む人の割合</div>
            <div className="mt-2 h-2 rounded bg-neutral-200">
              <div className="h-2 rounded" style={{ width: `${c.share * 100}%`, background: rgb(c.color) }} />
            </div>
            <div className="mt-2 text-sm">
              店舗数 <strong>{c.stores.toLocaleString()}</strong> 店 ／ 陣地 {c.cells.toLocaleString()} マス
            </div>
          </div>
        ))}
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={showStores} onChange={(e) => setShowStores(e.target.checked)} />
        店の場所を点で表示する
      </label>
      <div className="relative h-[420px] overflow-hidden rounded-lg border border-neutral-200 lg:h-[560px]">
        <TerritoryMap cells={cells} stores={stores} showStores={showStores} />
      </div>

      {/* 凡例 */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {CONVENIENCE_CHAINS.map((c) => (
          <span key={c.name} className="flex items-center gap-1">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ background: rgb(c.color) }} />
            {c.name}
          </span>
        ))}
        <span className="flex items-center gap-1">
          <span className="inline-block h-3 w-3 rounded-sm bg-neutral-400" />
          徒歩10分以内にない（コンビニ砂漠）
        </span>
        <span className="text-neutral-500">色が濃いほどコンビニに近い</span>
      </div>
      <p className="text-xs text-neutral-500">
        コンビニ砂漠（一番近いコンビニまで直線で{DESERT_M}m超）のマスは {desert.cells.toLocaleString()} マス、
        住んでいる人は約{desert.population.toLocaleString()}人です。
        距離はマスの中心からの直線距離で、実際の道のりはもう少し長くなります。
        ミニストップなど3社以外のコンビニは含めていません。マスにマウスを乗せる（スマホはタップ）と、一番近い店と距離が表示されます。
      </p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 2. ランチ難民駅ランキング
// ---------------------------------------------------------------------------
type Order = "refugee" | "crowded";

function LunchRanking({ data }: { data: AppData }) {
  const [minutes, setMinutes] = useState(10);
  const [order, setOrder] = useState<Order>("refugee");
  const [showAll, setShowAll] = useState(false);

  const restaurants = useMemo(() => restaurantsForRanking(data.taxonomy, data.shops), [data]);
  const rows = useMemo(() => {
    const all = lunchRanking(data.stations, restaurants, minutes * data.taxonomy.walkMetersPerMinute);
    return all.sort((a, b) => (order === "refugee" ? b.perShop - a.perShop : a.perShop - b.perShop));
  }, [data, restaurants, minutes, order]);

  const shown = showAll ? rows : rows.slice(0, TOP_N);
  const maxPerShop = Math.max(...rows.map((r) => r.perShop));
  const top = rows[0];

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-bold">🍱 {order === "refugee" ? "ランチ難民駅ランキング" : "飲食店激戦区ランキング"}</h2>
      <p className="text-sm">
        {order === "refugee" ? (
          <>
            駅の乗降客数を、徒歩{minutes}分以内の飲食店の数で割りました。<strong>1店あたりの乗降客数が多い駅</strong>
            ほど、お昼にお店を探すのが大変な「ランチ難民駅」です。出店する側から見ると、お客さんに対して店が少ない
            <strong>狙い目の駅</strong>でもあります。
          </>
        ) : (
          <>
            1店あたりの乗降客数が<strong>少ない駅</strong>
            の順です。駅を使う人の数に対して飲食店がとても多く、お客さんの取り合いになりやすい「激戦区」です。
          </>
        )}
      </p>

      {/* 操作 */}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <div className="flex overflow-hidden rounded border border-neutral-300">
          <ToggleButton active={order === "refugee"} onClick={() => setOrder("refugee")}>
            ランチ難民駅
          </ToggleButton>
          <ToggleButton active={order === "crowded"} onClick={() => setOrder("crowded")}>
            飲食店激戦区
          </ToggleButton>
        </div>
        <label className="flex items-center gap-2">
          駅から
          <select className="select" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {WALK_MINUTES.map((m) => (
              <option key={m} value={m}>
                徒歩{m}分（{m * data.taxonomy.walkMetersPerMinute}m）
              </option>
            ))}
          </select>
          以内の店を数える
        </label>
      </div>

      <p className="text-sm">
        第1位は<strong>{top.name}駅</strong>：1日{top.passengers.toLocaleString()}人が乗り降りする
        {order === "refugee" ? "のに" : "駅に対して"}、徒歩{minutes}分以内の飲食店は{top.restaurants.toLocaleString()}店。
        1店あたり{order === "refugee" ? "" : "わずか"}
        <strong>{Math.round(top.perShop).toLocaleString()}人</strong>です。
      </p>

      {/* ランキング表 */}
      <div className="overflow-x-auto rounded border border-neutral-200">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-neutral-100 text-xs dark:bg-neutral-800">
            <tr>
              <th className="p-2 text-right">順位</th>
              <th className="p-2 text-left">駅</th>
              <th className="p-2 text-right">乗降客数（人/日）</th>
              <th className="p-2 text-right">徒歩{minutes}分以内の飲食店</th>
              <th className="p-2 text-left">1店あたりの乗降客数</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={r.name} className="border-t border-neutral-100 dark:border-neutral-800">
                <td className="p-2 text-right font-semibold">{i + 1}</td>
                <td className="p-2">
                  <div className="font-semibold">{r.name}</div>
                  <div className="text-xs text-neutral-500">{r.area}</div>
                </td>
                <td className="p-2 text-right">{r.passengers.toLocaleString()}</td>
                <td className="p-2 text-right">{r.restaurants.toLocaleString()} 店</td>
                <td className="p-2">
                  <div className="flex items-center gap-2">
                    <div className="h-3 flex-1 rounded bg-neutral-100 dark:bg-neutral-800">
                      <div
                        className={`h-3 rounded ${order === "refugee" ? "bg-orange-500" : "bg-sky-600"}`}
                        style={{ width: `${Math.max((r.perShop / maxPerShop) * 100, 1)}%` }}
                      />
                    </div>
                    <span className="w-16 text-right">{Math.round(r.perShop).toLocaleString()} 人</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="self-start text-sm text-blue-600 underline dark:text-blue-400" onClick={() => setShowAll((s) => !s)}>
        {showAll ? `上位${TOP_N}駅だけ表示する` : `全${rows.length}駅を表示する`}
      </button>
      <p className="text-xs text-neutral-500">
        乗降客数は{data.meta.stationYear}年度の数字で、同じ場所にある駅（JRと地下鉄など）はまとめています。
        飲食店は営業許可のある店のうち、コンビニ・スーパー・ホテル・給食施設などと、キッチンカーなどの仮設の店を除いて数えています。
        距離は駅からの直線距離です。
      </p>
    </section>
  );
}

function ToggleButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      className={`px-3 py-1.5 ${active ? "bg-neutral-800 text-white dark:bg-neutral-200 dark:text-neutral-900" : ""}`}
      aria-pressed={active}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
