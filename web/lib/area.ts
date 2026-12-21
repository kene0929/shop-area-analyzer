/**
 * 地点のまわり（徒歩◯分以内）の集計（飲食店マップの「商圏レポート」と「2駅比較」で使う）
 *
 * 地点は駅でも、住所で検索した場所でもかまいません。
 * 店の数・ジャンルの内訳・人口・世帯・近くの駅・国道の交通量をまとめます。
 * 人口・世帯・交通量は 250m四方のマスごとのデータなので、「マスの中心が徒歩圏に入っているマス」を使います。
 * マスの一部だけが徒歩圏にかかる場合は丸ごと入るか入らないかになるため、だいたいの数字です。
 */
import type { HouseholdColumn, LandPrice, PopulationMesh, Station, TrafficMesh } from "./data";
import { distanceM, meshCenter } from "./geo";
import type { ColorColumn, LocatedShop } from "./restaurants";

/** 集計の中心にする地点（駅、または住所で検索した場所） */
export type Place = { label: string; lat: number; lon: number };

export type AreaSummary = {
  shopCount: number; // 徒歩圏の店の数（選んだジャンルだけ）
  counts: Record<string, number>; // 分類ごとの店の数
  chainShare: number | null; // 大手チェーンの割合（%）。店がなければ null
  population: number; // 徒歩圏の人口
  households: number; // 徒歩圏の一般世帯数
  householdCounts: Record<HouseholdColumn, number>; // 世帯の種類ごとの数
  peoplePerShop: number | null; // 1店あたりの人口（多いほど、住んでいる人に比べて店が少ない）
};

/** マスの中心を、1回だけ計算しておく（地点を切り替えるたびに計算し直さないため） */
export type WithCenter<T> = T & { lat: number; lon: number };
export function withCenters<T extends { mesh_code: string }>(meshes: T[]): WithCenter<T>[] {
  return meshes.map((m) => {
    const [lon, lat] = meshCenter(m.mesh_code);
    return { ...m, lat, lon };
  });
}

/** 地点の徒歩圏をまとめる */
export function summarizeArea(
  place: { lat: number; lon: number },
  shops: LocatedShop[],
  meshes: WithCenter<PopulationMesh>[],
  radiusM: number,
  colorColumn: ColorColumn,
  groups: string[],
  otherChain: string,
  householdColumns: HouseholdColumn[],
): AreaSummary {
  const near = (lat: number, lon: number) => distanceM(place.lat, place.lon, lat, lon) <= radiusM;

  const counts: Record<string, number> = Object.fromEntries(groups.map((g) => [g, 0]));
  let shopCount = 0;
  let chainCount = 0;
  for (const s of shops) {
    if (!near(s.lat, s.lon)) continue;
    shopCount += 1;
    counts[s[colorColumn]] = (counts[s[colorColumn]] ?? 0) + 1;
    if (s.chain !== otherChain) chainCount += 1;
  }

  let population = 0;
  let households = 0;
  const householdCounts = Object.fromEntries(householdColumns.map((c) => [c, 0])) as Record<HouseholdColumn, number>;
  for (const m of meshes) {
    if (!near(m.lat, m.lon)) continue;
    population += m.total;
    households += m.households;
    for (const c of householdColumns) householdCounts[c] += m[c];
  }

  return {
    shopCount,
    counts,
    chainShare: shopCount > 0 ? (chainCount / shopCount) * 100 : null,
    population,
    households,
    householdCounts,
    peoplePerShop: shopCount > 0 ? Math.round(population / shopCount) : null,
  };
}

/** 地点から近い順に、駅を count 個返す（距離はメートル） */
export function nearestStations(place: { lat: number; lon: number }, stations: Station[], count: number) {
  return stations
    .map((s) => ({ station: s, distance: distanceM(place.lat, place.lon, s.lat, s.lon) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, count);
}

/** 徒歩圏で一番交通量が多い国道のマス（なければ null） */
export function busiestTraffic(
  place: { lat: number; lon: number },
  traffic: WithCenter<TrafficMesh>[],
  radiusM: number,
): TrafficMesh | null {
  let best: TrafficMesh | null = null;
  for (const m of traffic) {
    if (distanceM(place.lat, place.lon, m.lat, m.lon) > radiusM) continue;
    if (!best || m.total_24h > best.total_24h) best = m;
  }
  return best;
}

/** 地点から近い順に、指定した用途（例：商業地）の地価の地点を count 個返す（距離はメートル） */
export function nearestLandPrices(place: { lat: number; lon: number }, points: LandPrice[], use: string, count: number) {
  return points
    .filter((p) => p.use === use)
    .map((p) => ({ point: p, distance: distanceM(place.lat, place.lon, p.lat, p.lon) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, count);
}

/** 1㎡あたりの価格を「◯万円」で表す（1万円未満は「◯円」） */
export function formatLandPrice(yen: number): string {
  if (yen < 10000) return `${yen.toLocaleString()}円`;
  const man = yen / 10000;
  return `${man >= 100 ? Math.round(man).toLocaleString() : man.toFixed(1).replace(/\.0$/, "")}万円`;
}

/** 前年比を「+1.2%」「-0.5%」「±0%」の形にする */
export function formatChange(change: number): string {
  if (change === 0) return "±0%";
  return `${change > 0 ? "+" : ""}${change.toFixed(1)}%`;
}
