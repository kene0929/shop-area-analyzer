/**
 * ランキングページの計算
 *
 * 1. コンビニ3社の陣取りマップ：250mのマスごとに、一番近いコンビニがどの会社かを調べる
 * 2. ランチ難民駅ランキング：駅の乗降客数を、徒歩圏の飲食店の数で割る（1店あたりの乗降客数）
 *
 * どちらも大手チェーンの名前と乗降客数だけで計算できるので、ジャンル不明の店の影響をほとんど受けない。
 */
import type { PopulationMesh, Shop, Station, Taxonomy } from "./data";
import { distanceM, meshCenter } from "./geo";
import { locatedOnly, type LocatedShop, type RGB } from "./restaurants";

// ---------------------------------------------------------------------------
// 1. コンビニ3社の陣取りマップ
// ---------------------------------------------------------------------------

/** 比べるコンビニ3社と、地図の色（各社のイメージカラーに近い色） */
export const CONVENIENCE_CHAINS: { name: string; short: string; color: RGB }[] = [
  { name: "セブン-イレブン", short: "セブン", color: [238, 112, 35] },
  { name: "ファミリーマート", short: "ファミマ", color: [0, 150, 90] },
  { name: "ローソン", short: "ローソン", color: [0, 104, 183] },
];

/** これより遠いマスは「コンビニ砂漠」として薄く表示する（徒歩10分 = 800m） */
export const DESERT_M = 800;

export type TerritoryCell = {
  mesh_code: string;
  area: string;
  population: number;
  chain: string; // 一番近いコンビニの会社
  distanceM: number; // そのコンビニまでの直線距離
  storeName: string | null;
};

/** コンビニ3社の店だけ（位置がある店） */
export function convenienceStores(shops: Shop[]): LocatedShop[] {
  const names = CONVENIENCE_CHAINS.map((c) => c.name);
  return locatedOnly(shops).filter((s) => names.includes(s.chain));
}

/** マスごとに、一番近いコンビニ（3社のどれか）を探す */
export function territoryCells(population: PopulationMesh[], stores: LocatedShop[]): TerritoryCell[] {
  return population.map((m) => {
    const [lon, lat] = meshCenter(m.mesh_code);
    let nearest: LocatedShop | null = null;
    let best = Infinity;
    for (const s of stores) {
      const d = distanceM(lat, lon, s.lat, s.lon);
      if (d < best) {
        best = d;
        nearest = s;
      }
    }
    return {
      mesh_code: m.mesh_code,
      area: m.area,
      population: m.total,
      chain: nearest?.chain ?? "",
      distanceM: best,
      storeName: nearest?.name ?? null,
    };
  });
}

/** 会社ごとの集計（店の数、陣地のマスの数、陣地に住む人口とその割合） */
export function territorySummary(cells: TerritoryCell[], stores: LocatedShop[]) {
  const totalPopulation = cells.reduce((sum, c) => sum + c.population, 0);
  return CONVENIENCE_CHAINS.map((chain) => {
    const mine = cells.filter((c) => c.chain === chain.name);
    const population = mine.reduce((sum, c) => sum + c.population, 0);
    return {
      ...chain,
      stores: stores.filter((s) => s.chain === chain.name).length,
      cells: mine.length,
      population,
      share: totalPopulation > 0 ? population / totalPopulation : 0,
    };
  });
}

// ---------------------------------------------------------------------------
// 2. ランチ難民駅ランキング
// ---------------------------------------------------------------------------

/**
 * ランキングで数える飲食店
 * - 「小売・施設」（コンビニ・スーパー・ホテル・給食など）は飲食店ではないので数えない
 * - キッチンカーや催し物の仮設の店（大分類がない）も、いつもある店ではないので数えない
 * - 「不明」は店名からジャンルが分からないだけで、ほとんどが飲食店なので数える
 */
export function restaurantsForRanking(t: Taxonomy, shops: Shop[]): LocatedShop[] {
  const majors = t.majorGroups.map((g) => g.name).filter((m) => m !== "小売・施設");
  return locatedOnly(shops).filter((s) => majors.includes(s.major));
}

export type LunchRow = Station & {
  restaurants: number; // 徒歩圏の飲食店の数
  perShop: number; // 1店あたりの乗降客数（多いほど、お昼に店が混みやすい＝ランチ難民になりやすい）
};

/** 駅ごとに、徒歩圏の飲食店の数と、1店あたりの乗降客数を計算する */
export function lunchRanking(stations: Station[], restaurants: LocatedShop[], radiusM: number): LunchRow[] {
  return stations.map((station) => {
    const count = restaurants.filter((s) => distanceM(station.lat, station.lon, s.lat, s.lon) <= radiusM).length;
    // 店が0軒の駅は割り算できないので、1軒として計算する（その駅が上位に来るのは変わらない）
    return { ...station, restaurants: count, perShop: station.passengers / Math.max(count, 1) };
  });
}
