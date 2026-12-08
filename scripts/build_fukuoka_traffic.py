"""福岡市の交通量メッシュ（250m）を作るスクリプト（元データを更新したときに実行する）

事前準備：次の2つを data/raw/ に置いておく
  - 国土交通省「令和3年度 道路交通センサス 箇所別基本表」福岡県のCSV
      → data/raw/road_census/kasyo40.csv
  - OpenStreetMap の福岡市周辺の主な道路（Overpass API で取得したJSON）
      → data/raw/osm_roads/fukuoka_major_roads.json

実行方法（プロジェクトのフォルダで）:
    python -m scripts.build_fukuoka_traffic

結果：
  - data/processed/fukuoka_traffic_mesh.csv     … メッシュごとの交通量（地図で使う）
  - data/processed/fukuoka_traffic_sections.csv … 区間ごとの照合の結果（照合の正しさの確認用）

対象の道路種別を増やすときは、TARGET_ROAD_TYPES を変える（例：県道・市道を足す）。
"""

import json
from pathlib import Path

import pandas as pd

from src.analysis.road_matching import match_sections, sample_points
from src.data_sources.mesh_code import latlon_to_mesh, mesh_to_center
from src.data_sources.road_census import read_census_csv, select_sections

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RAW_CENSUS = PROJECT_ROOT / "data/raw/road_census/kasyo40.csv"
RAW_OSM = PROJECT_ROOT / "data/raw/osm_roads/fukuoka_major_roads.json"
POPULATION = PROJECT_ROOT / "data/processed/fukuoka_city_mesh.csv"  # 福岡市の範囲と区の名前に使う
OUTPUT_MESH = PROJECT_ROOT / "data/processed/fukuoka_traffic_mesh.csv"
OUTPUT_SECTIONS = PROJECT_ROOT / "data/processed/fukuoka_traffic_sections.csv"

FUKUOKA_CITY_PREFIX = "4013"  # 福岡市の7区の市区町村コードは 40131〜40137
# 交通量メッシュに含める道路種別（3 = 一般国道。県道は "4", "6"、市道は "7" を足す）
TARGET_ROAD_TYPES = ["3"]
SAMPLE_STEP_M = 20  # 線の上に点を取る間隔（250mのメッシュより十分細かく）

# 「上り・下り」が、どちらの方面かを表示するための対応表
# センサスの「上り」は、その道路の起点の方向（国道3号なら起点の北九州市の方向）
DIRECTION_LABELS = {
    "3": ("北九州方面", "鹿児島方面"),
    "201": ("福岡市中心部方面", "飯塚・北九州方面"),
    "202": ("福岡市中心部方面", "唐津・長崎方面"),
    "263": ("福岡市中心部方面", "佐賀方面"),
    "385": ("福岡市中心部方面", "那珂川・佐賀方面"),
}


def road_label(row: pd.Series) -> str:
    """ツールチップに出す1本の道路の説明（改行で区切った文字）

    ※地図（pydeck）は、データの中のHTMLを安全のためにそのまま文字として表示するので、HTMLは使わない
    """
    name = row["route_name"].replace("一般国道", "国道")
    if row["alignment"] == "3":
        name += "（バイパス）"
    elif row["alignment"] == "2":
        name += "（旧道）"
    up_name, down_name = DIRECTION_LABELS.get(row["route_no"], ("起点側", "終点側"))
    return (
        f"■ {name}\n"
        f"　上り（{up_name}）：{row['up_24h']:,.0f} 台/日\n"
        f"　下り（{down_name}）：{row['down_24h']:,.0f} 台/日\n"
        f"　合計：{row['total_24h']:,.0f} 台/日（昼間12時間 {row['total_12h']:,.0f} 台）"
    )


def build_mesh(matched: pd.DataFrame, mesh_to_area: dict[str, str]) -> pd.DataFrame:
    """照合した区間の線が通るメッシュごとに、交通量をまとめる

    - メッシュの値は、そのメッシュを通る道路の「上下合計の24時間交通量」の最大値
      （合計にすると、交差点のメッシュで2本分を足してしまうため）
    - ツールチップには、通っている道路をすべて並べる
    """
    rows = []
    for _, section in matched.iterrows():
        if not section["geometry"] or pd.isna(section["total_24h"]):
            continue
        meshes = {latlon_to_mesh(lat, lon) for lon, lat in sample_points(section["geometry"], SAMPLE_STEP_M)}
        for mesh in meshes:
            if mesh[:8] in mesh_to_area:  # 福岡市の範囲のメッシュだけ
                rows.append({"mesh_code": mesh, **section.drop("geometry").to_dict()})
    passing = pd.DataFrame(rows)

    # 同じ道路（路線・現道/バイパス）が1つのメッシュに何区間か入る場合は、交通量が多い区間を代表にする
    passing = passing.sort_values("total_24h", ascending=False)
    passing = passing.drop_duplicates(subset=["mesh_code", "route_no", "alignment"])

    mesh = passing.groupby("mesh_code").agg(
        total_24h=("total_24h", "max"),
        road_count=("route_no", "size"),
    )
    mesh["roads_label"] = passing.groupby("mesh_code").apply(
        lambda g: "\n".join(road_label(r) for _, r in g.iterrows()), include_groups=False
    )
    mesh = mesh.reset_index()
    centers = mesh["mesh_code"].map(mesh_to_center)
    mesh["lat"] = centers.str[0]
    mesh["lon"] = centers.str[1]
    mesh["area"] = mesh["mesh_code"].str[:8].map(mesh_to_area)
    mesh["total_24h"] = mesh["total_24h"].astype(int)
    return mesh


def main() -> None:
    sections = select_sections(read_census_csv(RAW_CENSUS), FUKUOKA_CITY_PREFIX, TARGET_ROAD_TYPES)
    osm_ways = json.loads(RAW_OSM.read_text(encoding="utf-8"))["elements"]
    matched = match_sections(sections, osm_ways)

    population = pd.read_csv(POPULATION, encoding="utf-8-sig", dtype={"mesh_code": str})
    parent = population["mesh_code"].str[:8]
    mesh_to_area = population.groupby(parent)["area"].agg(lambda a: a.mode().iloc[0]).to_dict()
    mesh = build_mesh(matched, mesh_to_area)

    OUTPUT_MESH.parent.mkdir(parents=True, exist_ok=True)
    # utf-8-sig（BOM付きUTF-8）で保存すると、Excelでダブルクリックしても文字化けしない
    mesh.to_csv(OUTPUT_MESH, index=False, encoding="utf-8-sig")
    section_columns = ["section_id", "route_name", "alignment", "start_cross", "end_cross", "length_km",
                       "up_24h", "down_24h", "total_24h", "total_12h", "heavy_rate", "congestion",
                       "status", "length_ratio", "matched_length_m"]
    matched[section_columns].to_csv(OUTPUT_SECTIONS, index=False, encoding="utf-8-sig")

    # --- 結果の確認 ---
    print(f"保存しました: {OUTPUT_MESH}")
    print(f"対象の区間: {len(sections)}（道路種別 {TARGET_ROAD_TYPES}、自動車専用道路を除く）")
    print("照合の結果:")
    print(matched["status"].value_counts().to_string())
    ratios = matched["length_ratio"].dropna()
    print(f"交差点の間の道のり÷センサスの長さ：平均 {ratios.mean():.2f}、"
          f"0.8〜1.2に収まる区間 {ratios.between(0.8, 1.2).sum()} / {len(ratios)}")
    print(f"交通量のあるメッシュ: {len(mesh)}")


if __name__ == "__main__":
    main()
