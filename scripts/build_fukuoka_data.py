"""福岡市の250mメッシュ人口データを作るスクリプト（最初に1回だけ実行する）

事前準備：次の2つを data/raw/ に置いておく
  - e-Stat「令和2年国勢調査 5次メッシュ（250m）人口及び世帯」第1次地域区画 5030
      → 解凍して data/raw/estat_5030/tblT001142Q5030.txt
  - 総務省統計局「市区町村別メッシュ・コード一覧」40 福岡県
      → data/raw/mesh_list/40.csv

実行方法（プロジェクトのフォルダで）:
    python -m scripts.build_fukuoka_data

結果：data/processed/fukuoka_city_mesh.csv ができる
"""

from pathlib import Path

from src.data_sources.estat_mesh import (
    filter_by_city,
    read_city_mesh_areas,
    read_estat_mesh_csv,
)

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RAW_MESH_DATA = PROJECT_ROOT / "data/raw/estat_5030/tblT001142Q5030.txt"
RAW_MESH_LIST = PROJECT_ROOT / "data/raw/mesh_list/40.csv"
OUTPUT = PROJECT_ROOT / "data/processed/fukuoka_city_mesh.csv"

# 福岡市の7つの区の市区町村コード
FUKUOKA_CITY_WARDS = {
    "40131": "東区",
    "40132": "博多区",
    "40133": "中央区",
    "40134": "南区",
    "40135": "西区",
    "40136": "城南区",
    "40137": "早良区",
}


def main() -> None:
    df = read_estat_mesh_csv(RAW_MESH_DATA)
    mesh_areas = read_city_mesh_areas(RAW_MESH_LIST, list(FUKUOKA_CITY_WARDS), prefix="福岡市")
    fukuoka = filter_by_city(df, mesh_areas)

    # 人が住んでいないメッシュ（山林や海など）は除く
    fukuoka = fukuoka[fukuoka["total"] > 0]

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    # utf-8-sig（BOM付きUTF-8）で保存すると、Excelでダブルクリックしても文字化けしない
    fukuoka.to_csv(OUTPUT, index=False, encoding="utf-8-sig")

    print(f"保存しました: {OUTPUT}")
    print(f"メッシュ数: {len(fukuoka)}")
    print(f"総人口: {fukuoka['total'].sum():,} 人")


if __name__ == "__main__":
    main()
