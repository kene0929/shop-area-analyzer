"""福岡市の飲食店データを作るスクリプト（元データを更新したときに実行する）

事前準備：
  厚生労働省「食品衛生申請等システム」→ オープンデータ → 食品等営業許可・届出一覧 で
  「福岡市」のアイコンからCSVをダウンロードし、次の場所に置く
      data/raw/food_permit_mhlw/40130_food_business_all.csv

実行方法（プロジェクトのフォルダで）:
    python -m scripts.build_fukuoka_restaurants

結果：data/processed/fukuoka_restaurants.csv ができる

緯度・経度がなく、住所が番地まで載っている店は、国土地理院の住所検索で位置を求める
（src/data_sources/geocode.py。結果は data/raw/geocode_cache.csv に保存し、次からは問い合わせない）

※2021年5月以前に許可を取った施設（約3千件）は、福岡市のオープンデータ（BODIK）にあり、
  このスクリプトには含まれていません（緯度・経度がないため、今後の課題）。
"""

from pathlib import Path

from src.analysis.cuisine import UNKNOWN, add_cuisine_column, add_hierarchy_columns
from src.data_sources.food_permits import filter_restaurants, read_permit_csv, to_app_columns
from src.data_sources.geocode import geocode_addresses, is_geocodable
from src.data_sources.mesh_code import latlon_to_mesh

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RAW_PERMITS = PROJECT_ROOT / "data/raw/food_permit_mhlw/40130_food_business_all.csv"
OUTPUT = PROJECT_ROOT / "data/processed/fukuoka_restaurants.csv"
GEOCODE_CACHE = PROJECT_ROOT / "data/raw/geocode_cache.csv"  # 住所の一覧になるのでGitHubには上げない

# 福岡市のおおよその範囲（これを外れる緯度・経度は入力ミスとみなす）
LAT_RANGE = (33.40, 33.90)
LON_RANGE = (130.00, 130.55)


def fill_missing_coordinates(permits):
    """緯度・経度がない許可に、住所から求めた位置を入れる（geocoded 列に、入れたかどうかを記録する）"""
    permits = permits.copy()
    permits["geocoded"] = False
    missing = permits["緯度"].isna() | permits["経度"].isna()
    targets = permits[missing & permits["営業施設所在地"].map(is_geocodable)]
    if targets.empty:
        return permits

    results = geocode_addresses(targets["営業施設所在地"].tolist(), GEOCODE_CACHE)
    usable = results[results["status"] == "番地まで一致"].set_index("address")
    for index, address in targets["営業施設所在地"].items():
        if address in usable.index:
            permits.loc[index, "緯度"] = str(usable.loc[address, "lat"])
            permits.loc[index, "経度"] = str(usable.loc[address, "lon"])
            permits.loc[index, "geocoded"] = True

    print(f"住所から位置を求めた店: {int(permits['geocoded'].sum()):,} 件（対象 {len(targets):,} 件）")
    print("  結果の内訳:", results["status"].value_counts().to_dict())
    return permits


def main() -> None:
    permits = read_permit_csv(RAW_PERMITS)
    permits = fill_missing_coordinates(filter_restaurants(permits))
    restaurants = to_app_columns(permits)
    restaurants = add_cuisine_column(restaurants)  # 中分類（category）
    restaurants = add_hierarchy_columns(restaurants)  # 大分類（major）と小分類（chain）

    # 緯度・経度が福岡市の範囲内にある店だけ、250mメッシュのコードを付ける
    in_range = restaurants["lat"].between(*LAT_RANGE) & restaurants["lon"].between(*LON_RANGE)
    restaurants.loc[~in_range, ["lat", "lon"]] = None
    restaurants["mesh_code"] = None
    restaurants.loc[in_range, "mesh_code"] = [
        latlon_to_mesh(lat, lon)
        for lat, lon in zip(restaurants.loc[in_range, "lat"], restaurants.loc[in_range, "lon"])
    ]

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    # utf-8-sig（BOM付きUTF-8）で保存すると、Excelでダブルクリックしても文字化けしない
    restaurants.to_csv(OUTPUT, index=False, encoding="utf-8-sig")

    # --- 結果の確認 ---
    total = len(restaurants)
    located = int(in_range.sum())
    unknown = int((restaurants["category"] == UNKNOWN).sum())
    print(f"保存しました: {OUTPUT}")
    print(f"飲食店営業の許可: {total:,} 件")
    print(f"位置（緯度・経度）あり: {located:,} 件（{located / total:.0%}）")
    print(f"種類が「不明」: {unknown:,} 件（{unknown / total:.0%}）")
    print("\n種類ごとの件数:")
    print(restaurants["category"].value_counts().to_string())


if __name__ == "__main__":
    main()
