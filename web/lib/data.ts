/**
 * データの型と読み込み
 *
 * データは Python のスクリプト（scripts/export_web_data.py）が public/data/ に書き出したJSONです。
 * ファイルは {"columns": [...], "rows": [[...], ...]} の形なので、読み込んだあとで
 * 「列名: 値」のオブジェクトの配列に直して使います。
 */

/** 書き出したファイルの形（列名と、値の並び） */
type Table = { columns: string[]; rows: unknown[][] };

/** 分類の定義（大分類・中分類・チェーンの順番や色）。Python 側が正で、画面は読むだけ */
export type Taxonomy = {
  majorGroups: { name: string; categories: string[] }[];
  chains: Record<string, string[]>; // 中分類 → チェーン名の一覧
  otherChain: string; // 「その他」
  unknown: string; // 「不明」
  all: string; // 「すべて」
  allRestaurants: string; // 「すべて（飲食店）」
  excludedFromAll: string[]; // 「すべて（飲食店）」に含めない大分類
  palette: [number, number, number][];
  gray: [number, number, number];
  walkMetersPerMinute: number;
};

export type Shop = {
  name: string | null;
  major: string;
  category: string;
  chain: string;
  area: string | null;
  lat: number | null; // 緯度・経度がない店もある（地図には出せない）
  lon: number | null;
};

export type PopulationMesh = {
  mesh_code: string;
  area: string;
  total: number;
  age_0_14: number;
  age_15_64: number;
  age_65_over: number;
  // 世帯（どれも一般世帯の数。割合は households で割って出す）
  households: number; // 一般世帯数
  hh_single: number; // 一人暮らしの世帯
  hh_young_single: number; // 20代の一人暮らし（世帯主が20〜29歳の1人世帯）
  hh_nuclear: number; // 核家族の世帯
  hh_child_under6: number; // 6歳未満の子どもがいる世帯
  hh_with_65_over: number; // 65歳以上の人がいる世帯
  hh_elderly_single: number; // 65歳以上の一人暮らし
};

export type HouseholdColumn =
  | "hh_single"
  | "hh_young_single"
  | "hh_nuclear"
  | "hh_child_under6"
  | "hh_with_65_over"
  | "hh_elderly_single";

export type TrafficMesh = {
  mesh_code: string;
  area: string;
  total_24h: number;
  roads_label: string; // 国道ごとの上り・下りの交通量（改行で区切った文字）
};

/** 国道の区間ごとの交通量（交通量が多い区間の表に使う） */
export type TrafficSection = {
  route_name: string;
  alignment: string; // 1 = 現道、2 = 旧道、3 = バイパスなど
  start_cross: string | null; // 区間の始まりの交差道路
  end_cross: string | null; // 区間の終わりの交差道路
  up_24h: number;
  down_24h: number;
  total_24h: number;
  status: string; // OSMとの照合の方法（交差点で確定、長さから推定など）
};

export type Station = {
  name: string;
  lines: string;
  passengers: number;
  passengers_note: string;
  area: string;
  lat: number;
  lon: number;
  // 徒歩5・10・15分圏が大きくかかる、福岡市以外の市町村（「・」区切り。かからなければ空文字）
  // 市外の店はデータにないので、この駅は徒歩圏の店の数が少なく出る
  border_5: string;
  border_10: string;
  border_15: string;
};

/**
 * 土地の値段の地点（地価公示・都道府県地価調査）
 * 家賃そのものではなく、「このあたりは高め・安め」の目安として使う
 */
export type LandPrice = {
  source: "地価公示" | "地価調査";
  as_of: string; // 価格の時点（例：2026-01-01）
  point_id: string; // 標準地・基準地番号（例：福岡中央5-2）
  area: string;
  use: string; // 商業地 / 住宅地 / 工業地 など
  price: number; // 1㎡あたりの価格（円）
  change: number; // 前の年からの変動率（%）
  address: string;
  station: string; // 最寄り駅
  station_m: number; // 最寄り駅までの道のり（m）
  lat: number;
  lon: number;
};

export type Meta = {
  exportedAt: string;
  stationYear: number;
  censusYear: string;
  ageGroups: { column: "age_0_14" | "age_15_64" | "age_65_over"; label: string }[];
  householdGroups: { column: HouseholdColumn; label: string }[];
  sources: string[];
};

export type AppData = {
  taxonomy: Taxonomy;
  shops: Shop[];
  population: PopulationMesh[];
  traffic: TrafficMesh[];
  trafficSections: TrafficSection[];
  stations: Station[];
  landPrices: LandPrice[];
  meta: Meta;
};

/** 列名と値の並びを、オブジェクトの配列に直す */
function toObjects<T>(table: Table): T[] {
  return table.rows.map((row) => Object.fromEntries(table.columns.map((c, i) => [c, row[i]])) as T);
}

/**
 * JSONを読み込む
 *
 * version を付けると「/data/xxx.json?v=書き出した日時」の形で読む。
 * データ（JSON）はブラウザに1時間保存される設定（public/_headers）なので、URLが同じだと
 * データを更新しても古いものが使われ、新しい画面と古いデータが混ざって表示が壊れることがある。
 * 書き出した日時をURLに入れると、データを更新したときだけURLが変わり、すぐ新しいデータが読まれる。
 */
async function fetchJson<T>(name: string, options: { version?: string; revalidate?: boolean } = {}): Promise<T> {
  const query = options.version ? `?v=${encodeURIComponent(options.version)}` : "";
  // revalidate：保存してあるものを使う前に、サーバーに「変わっていないか」を毎回確認する
  const response = await fetch(`/data/${name}${query}`, options.revalidate ? { cache: "no-cache" } : undefined);
  if (!response.ok) throw new Error(`${name} を読み込めませんでした（${response.status}）`);
  return response.json() as Promise<T>;
}

let cache: Promise<AppData> | null = null;

/** すべてのデータを読み込む（1回だけ読み込み、2回目からは同じ結果を使い回す） */
export function loadAppData(): Promise<AppData> {
  cache ??= (async () => {
    // まず meta.json（小さいファイル）を毎回確認して最新を読み、その「書き出した日時」を目印にして残りを読む
    const meta = await fetchJson<Meta>("meta.json", { revalidate: true });
    const version = meta.exportedAt;
    const [taxonomy, shops, population, traffic, trafficSections, stations, landPrices] = await Promise.all([
      fetchJson<Taxonomy>("taxonomy.json", { version }),
      fetchJson<Table>("restaurants.json", { version }),
      fetchJson<Table>("population.json", { version }),
      fetchJson<Table>("traffic.json", { version }),
      fetchJson<Table>("traffic_sections.json", { version }),
      fetchJson<Table>("stations.json", { version }),
      fetchJson<Table>("land_prices.json", { version }),
    ]);
    return {
      taxonomy,
      shops: toObjects<Shop>(shops),
      population: toObjects<PopulationMesh>(population),
      traffic: toObjects<TrafficMesh>(traffic),
      trafficSections: toObjects<TrafficSection>(trafficSections),
      stations: toObjects<Station>(stations),
      landPrices: toObjects<LandPrice>(landPrices),
      meta,
    };
  })();
  return cache;
}
