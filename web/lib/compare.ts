/**
 * 2駅比較の計算（飲食店マップの「2駅比較」タブで使う）
 *
 * 駅から徒歩◯分（直線距離）以内について、店の数・ジャンルの内訳・人口・世帯をまとめます。
 * 人口と世帯は 250m四方のマスごとのデータなので、「マスの中心が徒歩圏に入っているマス」を合計します。
 * マスの一部だけが徒歩圏にかかる場合は丸ごと入るか入らないかになるため、だいたいの数字です。
 */
import type { HouseholdColumn, PopulationMesh, Station } from "./data";
import { distanceM, meshCenter } from "./geo";
import type { ColorColumn, LocatedShop } from "./restaurants";

export type StationSummary = {
  station: Station;
  shopCount: number; // 徒歩圏の店の数（選んだジャンルだけ）
  counts: Record<string, number>; // 分類ごとの店の数
  chainShare: number | null; // 大手チェーンの割合（%）。店がなければ null
  population: number; // 徒歩圏の人口
  households: number; // 徒歩圏の一般世帯数
  householdCounts: Record<HouseholdColumn, number>; // 世帯の種類ごとの数
  peoplePerShop: number | null; // 1店あたりの人口（多いほど、住んでいる人に比べて店が少ない）
};

/** 人口のマスの中心を、1回だけ計算しておく（駅を切り替えるたびに計算し直さないため） */
export type MeshPoint = PopulationMesh & { lat: number; lon: number };
export function meshPoints(population: PopulationMesh[]): MeshPoint[] {
  return population.map((m) => {
    const [lon, lat] = meshCenter(m.mesh_code);
    return { ...m, lat, lon };
  });
}

/** 1つの駅の徒歩圏をまとめる */
export function summarizeStation(
  station: Station,
  shops: LocatedShop[],
  meshes: MeshPoint[],
  radiusM: number,
  colorColumn: ColorColumn,
  groups: string[],
  otherChain: string,
  householdColumns: HouseholdColumn[],
): StationSummary {
  const near = (lat: number, lon: number) => distanceM(station.lat, station.lon, lat, lon) <= radiusM;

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
    station,
    shopCount,
    counts,
    chainShare: shopCount > 0 ? (chainCount / shopCount) * 100 : null,
    population,
    households,
    householdCounts,
    peoplePerShop: shopCount > 0 ? Math.round(population / shopCount) : null,
  };
}
