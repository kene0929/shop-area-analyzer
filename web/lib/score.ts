/**
 * 商圏レポートの「総合スコア」と「市内で上位◯％」の計算
 *
 * 比べる相手：福岡市内のすべての駅（約70駅）の、同じ徒歩圏・同じジャンルの数字。
 * ある数字が「駅のまわり◯か所のうち、何％より大きいか」を 0〜100 の点にする（パーセンタイル）。
 * 総合スコアは、項目ごとの点を下の重みで平均したもの。
 *
 * ⚠️ 公的な統計だけで出した「条件の目安」で、売上や成功を予測するものではない。
 *    家賃・昼間に働きに来る人・実際の人通り・店の評判などは入っていない。
 */
import {
  busiestTraffic,
  nearestLandPrices,
  summarizeArea,
  type AreaSummary,
  type WithCenter,
} from "./area";
import type {
  HouseholdColumn,
  LandPrice,
  PopulationMesh,
  Station,
  TrafficMesh,
} from "./data";
import { distanceM } from "./geo";
import type { ColorColumn, LocatedShop } from "./restaurants";

/** 総合スコアに使う項目と重み（合計100） */
export const SCORE_FACTORS = [
  {
    key: "residents",
    label: "住んでいる人の多さ",
    weight: 25,
    hint: "徒歩圏の人口",
  },
  {
    key: "riders",
    label: "駅を使う人の多さ",
    weight: 25,
    hint: "徒歩圏の駅の乗降客数（いちばん多い駅）",
  },
  {
    key: "competition",
    label: "競合の少なさ",
    weight: 30,
    hint: "同じジャンルの1店あたりの人口",
  },
  {
    key: "cars",
    label: "車の通りの多さ",
    weight: 10,
    hint: "徒歩圏の国道の交通量（いちばん多いところ）",
  },
  {
    key: "landCost",
    label: "土地の値段の安さ",
    weight: 10,
    hint: "いちばん近い商業地の地価",
  },
] as const;

export type FactorKey = (typeof SCORE_FACTORS)[number]["key"];

/** スコアのもとになる数字（地点ごと） */
export type AreaFigures = {
  summary: AreaSummary;
  riders: number; // 徒歩圏の駅のうち、いちばん多い乗降客数（駅がなければ 0）
  cars: number; // 徒歩圏の国道の交通量のいちばん多いところ（なければ 0）
  landPrice: number | null; // いちばん近い商業地の地価（円/㎡）
  competition: number; // 人口 ÷（店の数 + 1）。店が0でも比べられるように1を足す
};

export type ScoreSources = {
  shops: LocatedShop[]; // 選んだジャンルの、位置のある店
  meshes: WithCenter<PopulationMesh>[];
  trafficMeshes: WithCenter<TrafficMesh>[];
  stations: Station[];
  landPrices: LandPrice[];
  radiusM: number;
  colorColumn: ColorColumn;
  groups: string[];
  otherChain: string;
  householdColumns: HouseholdColumn[];
};

/** 地点のまわりの数字をまとめる */
export function figuresAt(
  place: { lat: number; lon: number },
  src: ScoreSources,
): AreaFigures {
  const summary = summarizeArea(
    place,
    src.shops,
    src.meshes,
    src.radiusM,
    src.colorColumn,
    src.groups,
    src.otherChain,
    src.householdColumns,
  );
  let riders = 0;
  for (const s of src.stations) {
    if (distanceM(place.lat, place.lon, s.lat, s.lon) <= src.radiusM)
      riders = Math.max(riders, s.passengers);
  }
  const traffic = busiestTraffic(place, src.trafficMeshes, src.radiusM);
  const land = nearestLandPrices(place, src.landPrices, "商業地", 1)[0];
  return {
    summary,
    riders,
    cars: traffic?.total_24h ?? 0,
    landPrice: land ? land.point.price : null,
    competition: summary.population / (summary.shopCount + 1),
  };
}

/** value が refs の中で何％の位置か（0〜100。同じ値は半分として数える） */
export function percentile(value: number, refs: number[]): number {
  if (refs.length === 0) return 50;
  let below = 0;
  let equal = 0;
  for (const r of refs) {
    if (r < value) below += 1;
    else if (r === value) equal += 1;
  }
  return ((below + equal / 2) / refs.length) * 100;
}

/** 「上位◯％」の表示（パーセンタイルから。いちばん良くても「上位1％」） */
export function topPercent(p: number): number {
  return Math.min(100, Math.max(1, Math.round(100 - p)));
}

export type AreaScore = {
  total: number; // 0〜100
  factors: Record<FactorKey, number>; // 項目ごとの点（0〜100）
  ranks: {
    population: number; // 人口のパーセンタイル
    households: number;
    shopCount: number;
    peoplePerShop: number;
    riders: number;
    landPrice: number | null; // 地価が高いほど大きい
  };
};

/** 比べる相手（駅のまわり）の数字と比べて、点を出す */
export function scoreArea(
  target: AreaFigures,
  references: AreaFigures[],
): AreaScore {
  const pick = (f: (a: AreaFigures) => number) => references.map(f);
  const landRefs = references
    .map((r) => r.landPrice)
    .filter((v): v is number => v !== null);
  const landRank =
    target.landPrice === null ? null : percentile(target.landPrice, landRefs);

  const factors: Record<FactorKey, number> = {
    residents: percentile(
      target.summary.population,
      pick((r) => r.summary.population),
    ),
    riders: percentile(
      target.riders,
      pick((r) => r.riders),
    ),
    competition: percentile(
      target.competition,
      pick((r) => r.competition),
    ),
    cars: percentile(
      target.cars,
      pick((r) => r.cars),
    ),
    landCost: landRank === null ? 50 : 100 - landRank, // 地点がなければ「ふつう」とする
  };
  const total =
    SCORE_FACTORS.reduce((sum, f) => sum + factors[f.key] * f.weight, 0) / 100;

  return {
    total: Math.round(total),
    factors,
    ranks: {
      population: factors.residents,
      households: percentile(
        target.summary.households,
        pick((r) => r.summary.households),
      ),
      shopCount: percentile(
        target.summary.shopCount,
        pick((r) => r.summary.shopCount),
      ),
      peoplePerShop: factors.competition,
      riders: factors.riders,
      landPrice: landRank,
    },
  };
}

/** 点数のひと言（「良い・悪い」と言い切らず、条件の傾向として書く） */
export function scoreLabel(total: number): string {
  if (total >= 75) return "条件のそろった場所";
  if (total >= 55) return "条件はやや良い";
  if (total >= 40) return "ふつう";
  return "条件にくせのある場所";
}

/** 駅ごとの総合スコアを出し、高い順に並べる（references は stations と同じ順番の数字） */
export function rankStations(stations: Station[], references: AreaFigures[]) {
  return stations
    .map((station, i) => ({
      station,
      score: scoreArea(references[i], references),
    }))
    .sort((a, b) => b.score.total - a.score.total);
}
