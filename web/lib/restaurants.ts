/**
 * 飲食店の絞り込みと色分け（Python 側の src/analysis/restaurants.py と同じ考え方）
 *
 * 地図は「選んだ階層の1つ下」で色分けします。
 * - 大分類を選ばない → 大分類で色分け
 * - 大分類だけ選ぶ   → 中分類で色分け
 * - 中分類まで選ぶ   → 小分類（チェーン）で色分け
 */
import type { Shop, Station, Taxonomy } from "./data";
import { distanceM } from "./geo";

export type ColorColumn = "major" | "category" | "chain";
export type RGB = [number, number, number];

/** 大分類のプルダウンの選択肢 */
export function majorOptions(t: Taxonomy): string[] {
  return [t.allRestaurants, ...t.majorGroups.map((g) => g.name)];
}

function categoriesOf(t: Taxonomy, major: string): string[] {
  return t.majorGroups.find((g) => g.name === major)?.categories ?? [];
}

/** 中分類のプルダウンの選択肢（大分類によって変わる） */
export function categoryOptions(t: Taxonomy, major: string): string[] {
  return major === t.allRestaurants ? [t.all] : [t.all, ...categoriesOf(t, major)];
}

/** 中分類が1つしかない大分類（例：カフェ）は、中分類まで選んだのと同じに扱う */
function effectiveCategory(t: Taxonomy, major: string, category: string): string {
  const categories = categoriesOf(t, major);
  return category === t.all && categories.length === 1 ? categories[0] : category;
}

/** 選んだ分類の店だけに絞り込み、色分けに使う列を返す */
export function filterShops(
  t: Taxonomy,
  shops: Shop[],
  major: string,
  category: string,
  includeUnknown: boolean,
): { shops: Shop[]; colorColumn: ColorColumn } {
  if (major === t.allRestaurants) {
    const excluded = t.excludedFromAll.filter((m) => !(includeUnknown && m === t.unknown));
    return { shops: shops.filter((s) => !excluded.includes(s.major)), colorColumn: "major" };
  }
  const inMajor = shops.filter((s) => s.major === major);
  const cat = effectiveCategory(t, major, category);
  if (cat === t.all) return { shops: inMajor, colorColumn: "category" };
  return { shops: inMajor.filter((s) => s.category === cat), colorColumn: "chain" };
}

/** 色分けする分類名を、凡例に並べる順番で返す */
export function colorOrder(
  t: Taxonomy,
  colorColumn: ColorColumn,
  major: string,
  category: string,
  includeUnknown: boolean,
): string[] {
  if (colorColumn === "major") {
    const names = t.majorGroups.map((g) => g.name).filter((m) => !t.excludedFromAll.includes(m));
    return includeUnknown ? [...names, t.unknown] : names; // 「不明」は灰色なので最後に置く
  }
  if (colorColumn === "category") return categoriesOf(t, major);
  const cat = effectiveCategory(t, major, category);
  return [...(t.chains[cat] ?? []), t.otherChain];
}

/** 分類名ごとに色を割り当てる（「その他」「不明」は灰色） */
export function assignColors(t: Taxonomy, names: string[]): Record<string, RGB> {
  const colors: Record<string, RGB> = {};
  let next = 0;
  for (const name of names) {
    colors[name] = name === t.otherChain || name === t.unknown ? t.gray : (t.palette[next++] ?? t.gray);
  }
  return colors;
}

/** 位置のある店だけ（地図に置けるのは、緯度・経度がある店だけ） */
export type LocatedShop = Shop & { lat: number; lon: number };
export function locatedOnly(shops: Shop[]): LocatedShop[] {
  return shops.filter((s): s is LocatedShop => s.lat !== null && s.lon !== null);
}

/** 駅（または地点）から徒歩◯分以内（直線距離）の店だけ */
export function shopsNearStation(shops: LocatedShop[], station: { lat: number; lon: number }, radiusM: number): LocatedShop[] {
  return shops.filter((s) => distanceM(station.lat, station.lon, s.lat, s.lon) <= radiusM);
}

/** 駅ごと・分類ごとに、徒歩圏の店の数を数える */
export function countByStation(
  stations: Station[],
  shops: LocatedShop[],
  radiusM: number,
  colorColumn: ColorColumn,
  groups: string[],
): (Station & { shopCount: number; counts: Record<string, number> })[] {
  return stations.map((station) => {
    const counts: Record<string, number> = Object.fromEntries(groups.map((g) => [g, 0]));
    let shopCount = 0;
    for (const s of shops) {
      if (distanceM(station.lat, station.lon, s.lat, s.lon) <= radiusM) {
        shopCount += 1;
        counts[s[colorColumn]] = (counts[s[colorColumn]] ?? 0) + 1;
      }
    }
    return { ...station, shopCount, counts };
  });
}
