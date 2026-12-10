/**
 * ランキングページの計算
 *
 * 1. コンビニ3社の陣取りマップ：1km四方のマスごとに3社の店舗数を数え、一番多い会社を調べる
 * 2. ランチ難民駅ランキング：駅の乗降客数を、徒歩圏の飲食店の数で割る（1店あたりの乗降客数）
 *
 * どちらも大手チェーンの名前と乗降客数だけで計算できるので、ジャンル不明の店の影響をほとんど受けない。
 */
import type { PopulationMesh, Shop, Station, Taxonomy } from "./data";
import { distanceM, meshCode1km } from "./geo";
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

/** 1位の会社が2社以上並んだマス */
export const TIE = "同数";
/** コンビニ3社が1店もないマス */
export const NONE = "なし";

export type TerritoryCell = {
  mesh_code: string; // 3次メッシュ（約1km四方）
  area: string;
  population: number;
  counts: Record<string, number>; // 会社名 → このマスの店舗数
  total: number; // 3社の合計
  winner: string; // 一番店舗数が多い会社（TIE・NONE のこともある）
};

/** コンビニ3社の店だけ（位置がある店） */
export function convenienceStores(shops: Shop[]): LocatedShop[] {
  const names = CONVENIENCE_CHAINS.map((c) => c.name);
  return locatedOnly(shops).filter((s) => names.includes(s.chain));
}

/**
 * 1km四方のマスごとに、3社の店舗数を数えて、一番多い会社を決める
 *
 * マスは、人が住んでいる250mメッシュを1kmにまとめたものと、コンビニがあるマスを合わせたもの。
 * 区の名前は、そのマスの中で一番人口が多い250mメッシュの区を使う。
 */
export function territoryCells(population: PopulationMesh[], stores: LocatedShop[]): TerritoryCell[] {
  const cells = new Map<string, TerritoryCell>();
  const areaPopulation = new Map<string, number>(); // 区の名前を決めた250mメッシュの人口
  const cellOf = (code: string, area: string) => {
    let cell = cells.get(code);
    if (!cell) {
      const counts = Object.fromEntries(CONVENIENCE_CHAINS.map((c) => [c.name, 0]));
      cell = { mesh_code: code, area, population: 0, counts, total: 0, winner: NONE };
      cells.set(code, cell);
    }
    return cell;
  };

  for (const m of population) {
    const code = m.mesh_code.slice(0, 8);
    const cell = cellOf(code, m.area);
    cell.population += m.total;
    if (m.total > (areaPopulation.get(code) ?? -1)) {
      cell.area = m.area;
      areaPopulation.set(code, m.total);
    }
  }
  for (const s of stores) {
    const cell = cellOf(meshCode1km(s.lat, s.lon), s.area ?? "");
    cell.counts[s.chain] += 1;
    cell.total += 1;
  }

  return [...cells.values()].map((cell) => {
    const best = Math.max(...Object.values(cell.counts));
    const leaders = CONVENIENCE_CHAINS.filter((c) => cell.counts[c.name] === best);
    const winner = best === 0 ? NONE : leaders.length > 1 ? TIE : leaders[0].name;
    return { ...cell, winner };
  });
}

/** 会社ごとの集計（店の数と、1位になったマスの数） */
export function territorySummary(cells: TerritoryCell[], stores: LocatedShop[]) {
  const withStores = cells.filter((c) => c.total > 0).length;
  return CONVENIENCE_CHAINS.map((chain) => {
    const won = cells.filter((c) => c.winner === chain.name).length;
    return {
      ...chain,
      stores: stores.filter((s) => s.chain === chain.name).length,
      cells: won,
      share: withStores > 0 ? won / withStores : 0, // コンビニがあるマスのうち、1位になったマスの割合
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

/**
 * 路線名から鉄道会社を判定する（路線名は「JR鹿児島線」「地下鉄空港線」「西鉄貝塚線」のように会社名で始まる）
 * JR西日本（山陽新幹線・博多南線）とJR九州は別の会社として数える
 */
function operatorOf(line: string): string {
  if (line.startsWith("JR西日本")) return "JR西日本";
  if (line.startsWith("JR")) return "JR九州";
  if (line.startsWith("地下鉄")) return "福岡市地下鉄";
  if (line.startsWith("西鉄")) return "西鉄";
  return line;
}

/** 駅の路線の一覧と、乗降客数を合計した鉄道会社の一覧 */
export function stationLines(station: Station): { lines: string[]; operators: string[] } {
  const lines = station.lines.split("・");
  return { lines, operators: [...new Set(lines.map(operatorOf))] };
}

/**
 * 「市境の駅」と判定する割合（Python 側 src/analysis/stations.py の BORDER_SHARE と同じ値。説明文に使う）
 * 判定そのものは Python 側で済ませ、結果を stations.json の border_5 / border_10 / border_15 に入れている
 */
export const BORDER_SHARE = 0.15;

/** 駅の徒歩◯分圏が大きくかかる、福岡市以外の市町村（なければ空の配列） */
export function borderTowns(station: Station, minutes: number): string[] {
  const value = minutes <= 5 ? station.border_5 : minutes <= 10 ? station.border_10 : station.border_15;
  return value ? value.split("・") : [];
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
