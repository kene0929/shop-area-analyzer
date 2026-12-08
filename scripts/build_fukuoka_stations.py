"""福岡市の駅データ（位置・乗降客数）を作るスクリプト（元データを更新したときに実行する）

事前準備：
  国土交通省「国土数値情報」→ 駅別乗降客数データ（S12）から、最新版のZIPをダウンロードし、
  次の場所に置く（解凍は不要）
      data/raw/station_s12/S12-25_GML.zip

実行方法（プロジェクトのフォルダで）:
    python -m scripts.build_fukuoka_stations

結果：data/processed/fukuoka_stations.csv ができる
"""

from pathlib import Path

import pandas as pd

from src.data_sources.mesh_code import latlon_to_mesh
from src.data_sources.stations import LATEST_YEAR, merge_stations, read_station_records

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RAW_STATIONS = PROJECT_ROOT / "data/raw/station_s12/S12-25_GML.zip"
POPULATION = PROJECT_ROOT / "data/processed/fukuoka_city_mesh.csv"  # 福岡市の範囲を判定するのに使う
OUTPUT = PROJECT_ROOT / "data/processed/fukuoka_stations.csv"

# メッシュ（約1km四方）で判定すると、市の境界のすぐ外にある駅も入ってしまうため、個別に除く
# （地図で所在地を確認したもの）
OUTSIDE_CITY = {
    "春日原": "春日市",
    "春日": "春日市",
    "博多南": "那珂川市",
    "波多江": "糸島市",
    "西鉄新宮": "新宮町",
}


def main() -> None:
    stations = merge_stations(read_station_records(RAW_STATIONS, LATEST_YEAR))

    # 福岡市の範囲にある駅だけ残す
    # 人口データの3次メッシュ（約1km四方、メッシュ・コードの先頭8桁）に入る駅を、福岡市の駅とみなす
    population = pd.read_csv(POPULATION, encoding="utf-8-sig", dtype={"mesh_code": str})
    parent = population["mesh_code"].str[:8]
    mesh_to_area = population.groupby(parent)["area"].agg(lambda a: a.mode().iloc[0]).to_dict()

    station_parent = [latlon_to_mesh(lat, lon)[:8] for lat, lon in zip(stations["lat"], stations["lon"])]
    stations["area"] = [mesh_to_area.get(code) for code in station_parent]
    in_city = stations["area"].notna() & ~stations["name"].isin(OUTSIDE_CITY)
    fukuoka = stations[in_city].sort_values("passengers", ascending=False)

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    # utf-8-sig（BOM付きUTF-8）で保存すると、Excelでダブルクリックしても文字化けしない
    fukuoka.to_csv(OUTPUT, index=False, encoding="utf-8-sig")

    print(f"保存しました: {OUTPUT}")
    print(f"駅の数: {len(fukuoka)}（{LATEST_YEAR}年度の乗降客数）")
    print(fukuoka[["name", "lines", "passengers", "passengers_note", "area"]].to_string(index=False))


if __name__ == "__main__":
    main()
