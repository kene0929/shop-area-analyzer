/**
 * 地図の計算（メッシュ・コード、距離、色）
 *
 * Python 側（src/data_sources/mesh_code.py、src/analysis/stations.py、src/charts/maps.py）と同じ計算です。
 */

// ---------------------------------------------------------------------------
// 地域メッシュ（8〜10桁のコード → 四角形）
// ---------------------------------------------------------------------------
const LAT_SIZE_SECONDS: Record<number, number> = { 8: 30, 9: 15, 10: 7.5 };
const LON_SIZE_SECONDS: Record<number, number> = { 8: 45, 9: 22.5, 10: 11.25 };

/** メッシュ・コードから、マスの中心の [経度, 緯度] を返す */
export function meshCenter(code: string): [number, number] {
  let lat = Number(code.slice(0, 2)) / 1.5;
  let lon = Number(code.slice(2, 4)) + 100;
  lat += (Number(code[4]) * 5) / 60;
  lon += (Number(code[5]) * 7.5) / 60;
  lat += (Number(code[6]) * 30) / 3600;
  lon += (Number(code[7]) * 45) / 3600;
  // 4次・5次メッシュ：1つ上のマスを縦横2等分（1=南西, 2=南東, 3=北西, 4=北東）
  for (const position of [8, 9]) {
    if (code.length > position) {
      const quarter = Number(code[position]) - 1;
      const level = position + 1;
      lat += (Math.floor(quarter / 2) * LAT_SIZE_SECONDS[level]) / 3600;
      lon += ((quarter % 2) * LON_SIZE_SECONDS[level]) / 3600;
    }
  }
  // ここまでで南西の角なので、半マス分ずらして中心にする
  lat += LAT_SIZE_SECONDS[code.length] / 2 / 3600;
  lon += LON_SIZE_SECONDS[code.length] / 2 / 3600;
  return [lon, lat];
}

/**
 * 緯度・経度から、その場所を含む3次メッシュ（約1km四方、8桁）のコードを返す
 * meshCenter の逆の計算（1次：緯度40分×経度1度 → 2次：8等分 → 3次：さらに10等分）
 */
export function meshCode1km(lat: number, lon: number): string {
  const y = lat * 1.5;
  const x = lon - 100;
  const p = Math.floor(y);
  const u = Math.floor(x);
  const q = Math.floor((y - p) * 8);
  const v = Math.floor((x - u) * 8);
  const r = Math.floor(((y - p) * 8 - q) * 10);
  const w = Math.floor(((x - u) * 8 - v) * 10);
  return `${p}${u}${q}${v}${r}${w}`;
}

/** メッシュの四角形の4つの角（[経度, 緯度] の配列） */
export function meshPolygon(code: string): [number, number][] {
  const [lon, lat] = meshCenter(code);
  const halfLat = LAT_SIZE_SECONDS[code.length] / 2 / 3600;
  const halfLon = LON_SIZE_SECONDS[code.length] / 2 / 3600;
  return [
    [lon - halfLon, lat - halfLat],
    [lon + halfLon, lat - halfLat],
    [lon + halfLon, lat + halfLat],
    [lon - halfLon, lat + halfLat],
  ];
}

// ---------------------------------------------------------------------------
// 距離（駅からの徒歩圏）
// ---------------------------------------------------------------------------
const EARTH_RADIUS_M = 6_371_000;

/** 2点間の直線距離（メートル）。市内くらいの範囲なら、地球を平らとみなした計算で十分正確 */
export function distanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180;
  const dy = (lat2 - lat1) * toRad;
  const dx = (lon2 - lon1) * toRad * Math.cos(lat1 * toRad);
  return EARTH_RADIUS_M * Math.hypot(dx, dy);
}

// ---------------------------------------------------------------------------
// 量を色に直す（人口・交通量のメッシュ）
// ---------------------------------------------------------------------------
/** 少ない → 多い（黄色 → オレンジ → 赤） */
export const COLOR_STOPS: [number, number, number][] = [
  [255, 255, 204],
  [255, 237, 160],
  [254, 178, 76],
  [253, 141, 60],
  [240, 59, 32],
  [189, 0, 38],
];
export const FILL_ALPHA = 150;

/** 値の大きさに応じて、COLOR_STOPS の間の色を返す */
export function valueToColor(value: number, maxValue: number): [number, number, number, number] {
  const ratio = maxValue > 0 ? Math.min(value / maxValue, 1) : 0;
  const position = ratio * (COLOR_STOPS.length - 1);
  const lower = Math.floor(position);
  const upper = Math.min(lower + 1, COLOR_STOPS.length - 1);
  const t = position - lower;
  const [r, g, b] = COLOR_STOPS[lower].map((a, i) => Math.round(a + (COLOR_STOPS[upper][i] - a) * t));
  return [r, g, b, FILL_ALPHA];
}

/** 色を一番濃くする基準の値（上位5%の値）。一番大きい値に合わせると、ほとんどのマスが薄くなるため */
export function colorScaleMax(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const position = (sorted.length - 1) * 0.95;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}
