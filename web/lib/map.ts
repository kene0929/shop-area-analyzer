/**
 * 地図の共通の設定（飲食店マップと人口・交通量マップで使う）
 *
 * ※地図ライブラリを読み込むので、ブラウザの中だけで使う（地図の部品から import する）
 */
import { setWorkerUrl } from "maplibre-gl";

import type { PopulationMesh } from "./data";

// MapLibre の Worker（地図タイルを描く裏方の処理）のファイルの場所を教える。
// ファイルは scripts/copy-maplibre-worker.mjs が public/maplibre/ にコピーしている
setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

/** 背景地図（OpenFreeMap：商用利用OK・登録不要。出典は地図の右下に自動で表示される） */
export const BASEMAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

/** 福岡市の中心あたり */
export const CITY_VIEW = { latitude: 33.59, longitude: 130.39, zoom: 11, pitch: 0, bearing: 0 };
export type ViewState = typeof CITY_VIEW;

/** TextLayer で日本語を表示するための設定 */
export const JAPANESE_TEXT = {
  characterSet: "auto" as const, // 使う文字を自動で集める
  fontFamily: '"Hiragino Sans", "Meiryo", "Noto Sans JP", sans-serif',
  fontWeight: "bold",
  fontSettings: { sdf: true }, // 文字のふち取りを有効にする
  outlineWidth: 4,
  outlineColor: [255, 255, 255] as [number, number, number],
};

/**
 * 区の名前を表示する位置（人口で重み付けした区の中心）
 * 2つの区にまたがるメッシュ（area に「・」を含む）は使わない
 */
export function areaLabels(population: PopulationMesh[], center: (code: string) => [number, number]) {
  const sums: Record<string, { lon: number; lat: number; total: number }> = {};
  for (const m of population) {
    if (m.area.includes("・") || m.total === 0) continue;
    const [lon, lat] = center(m.mesh_code);
    sums[m.area] ??= { lon: 0, lat: 0, total: 0 };
    sums[m.area].lon += lon * m.total;
    sums[m.area].lat += lat * m.total;
    sums[m.area].total += m.total;
  }
  return Object.entries(sums).map(([area, s]) => ({
    area,
    position: [s.lon / s.total, s.lat / s.total] as [number, number],
  }));
}
