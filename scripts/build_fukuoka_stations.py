"""福岡市の駅データ（位置・乗降客数）を作るスクリプト（元データを更新したときに実行する）

事前準備：
  国土交通省「国土数値情報」→ 駅別乗降客数データ（S12）から、最新版のZIPをダウンロードし、
  次の場所に置く（解凍は不要）
      data/raw/station_s12/S12-25_GML.zip

実行方法（プロジェクトのフォルダで）:
    python -m scripts.build_fukuoka_stations

  国勢調査の250mメッシュ人口（data/raw/estat_5030/）と、市区町村別メッシュ・コード一覧（data/raw/mesh_list/40.csv）も使う
  （徒歩圏が隣の市町村にかかる駅を調べるため。build_fukuoka_data と同じファイル）

結果：data/processed/fukuoka_stations.csv ができる
"""

from pathlib import Path

import pandas as pd

from src.analysis.stations import border_towns
from src.data_sources.estat_mesh import read_estat_mesh_csv
from src.data_sources.mesh_code import latlon_to_mesh
from src.data_sources.stations import LATEST_YEAR, merge_stations, read_station_records

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RAW_STATIONS = PROJECT_ROOT / "data/raw/station_s12/S12-25_GML.zip"
POPULATION = PROJECT_ROOT / "data/processed/fukuoka_city_mesh.csv"  # 福岡市の範囲を判定するのに使う
RAW_MESH_POPULATION = PROJECT_ROOT / "data/raw/estat_5030/tblT001142Q5030.txt"  # 市の外も含む人口
MESH_LIST = PROJECT_ROOT / "data/raw/mesh_list/40.csv"  # 3次メッシュ → 市区町村
FUKUOKA_CITY_PREFIX = "4013"  # 福岡市の区の市区町村コード（40131〜40137）
WALK_MINUTES = [5, 10, 15]  # サイトで選べる徒歩◯分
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

    # 徒歩圏が隣の市町村にかかる駅（市外の店はデータにないので、ランキングで店の数が少なく出る）
    # 例：border_10 =「新宮町」… 徒歩10分圏に住む人の15%以上が、新宮町にかかるマスに住んでいる
    meshes = read_estat_mesh_csv(RAW_MESH_POPULATION)
    meshes = meshes[meshes["total"] > 0]
    mesh_list = pd.read_csv(MESH_LIST, encoding="cp932", dtype=str)
    mesh_list.columns = ["city_code", "city_name", "mesh_code"]
    outside = mesh_list[~mesh_list["city_code"].str.startswith(FUKUOKA_CITY_PREFIX)]
    mesh_towns = outside.groupby("mesh_code")["city_name"].agg(set).to_dict()
    for minutes in WALK_MINUTES:
        fukuoka[f"border_{minutes}"] = [
            "・".join(border_towns(station, meshes, mesh_towns, minutes)) for _, station in fukuoka.iterrows()
        ]

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    # utf-8-sig（BOM付きUTF-8）で保存すると、Excelでダブルクリックしても文字化けしない
    fukuoka.to_csv(OUTPUT, index=False, encoding="utf-8-sig")

    print(f"保存しました: {OUTPUT}")
    print(f"駅の数: {len(fukuoka)}（{LATEST_YEAR}年度の乗降客数）")
    print(fukuoka[["name", "lines", "passengers", "passengers_note", "area", "border_10"]].to_string(index=False))


if __name__ == "__main__":
    main()
