/**
 * 住所から緯度・経度を調べる（国土地理院の住所検索。無料・登録不要）
 *
 * Python 側の src/data_sources/geocode.py と同じサービスです。
 * ブラウザから直接呼び出すので、入力した住所は国土地理院に送られます（このサイトには保存しません）。
 * 入力のたびに呼ぶのではなく、「検索」を押したときだけ1回呼びます。
 */
import type { Place } from "./area";

const GSI_URL = "https://msearch.gsi.go.jp/address-search/AddressSearch";

/** このツールが扱う範囲（データがあるのは福岡市だけ） */
const CITY_PREFIX = "福岡県福岡市";

type GsiFeature = { geometry: { coordinates: [number, number] }; properties: { title: string } };

export type GeocodeResult =
  | { ok: true; title: string; lat: number; lon: number }
  | { ok: false; message: string };

async function search(query: string): Promise<GsiFeature[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(`${GSI_URL}?q=${encodeURIComponent(query)}`, { signal: controller.signal });
    if (!response.ok) throw new Error(String(response.status));
    return (await response.json()) as GsiFeature[];
  } finally {
    clearTimeout(timer);
  }
}

/** 都道府県名や市の名前が入っている入力（「東京都…」「北九州市…」など）。この場合は福岡市を付けて検索し直さない */
const HAS_REGION = /[都道府県]|市/;

/** 区までしか分からない結果（例：福岡県福岡市東区）。場所が広すぎるので使わない */
const WARD_ONLY = /^福岡県福岡市[^市]+区$/;

/** 福岡市内の結果だけ */
const inCity = (features: GsiFeature[]) => features.filter((f) => f.properties.title.includes(CITY_PREFIX));

/**
 * 住所を検索する
 * 「天神1-1」のように市の名前を省いた入力でも見つかるよう、福岡市内で見つからなければ
 * 「福岡県福岡市」を前に付けてもう一度検索する
 */
export async function geocodeAddress(input: string): Promise<GeocodeResult> {
  const query = input.trim();
  if (!query) return { ok: false, message: "住所を入力してください。" };
  if (query.length > 100) return { ok: false, message: "住所が長すぎます（100文字まで）。" };

  try {
    let found = inCity(await search(query));
    if (found.length === 0 && !HAS_REGION.test(query)) found = inCity(await search(`${CITY_PREFIX}${query}`));
    if (found.length === 0) {
      return {
        ok: false,
        message: "福岡市内で、その住所が見つかりませんでした。ビル名や店名ではなく、住所（例：中央区天神1-1）で入力してください。",
      };
    }
    if (WARD_ONLY.test(found[0].properties.title)) {
      return { ok: false, message: "場所が広すぎます。町名や番地まで入力してください（例：中央区天神1-1）。" };
    }
    const [lon, lat] = found[0].geometry.coordinates;
    return { ok: true, title: found[0].properties.title, lat, lon };
  } catch {
    return { ok: false, message: "住所の検索に失敗しました。時間をおいてもう一度お試しください。" };
  }
}

/** 住所を検索して、地図と商圏レポートで使う形（Place）にして返す。表示名から「福岡県」は省く */
export async function searchPlace(input: string): Promise<{ ok: true; place: Place } | { ok: false; message: string }> {
  const result = await geocodeAddress(input);
  if (!result.ok) return result;
  return { ok: true, place: { label: result.title.replace(/^福岡県/, ""), lat: result.lat, lon: result.lon } };
}
