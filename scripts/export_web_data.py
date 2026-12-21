"""Webサイト（web/ の Next.js）で使うデータを書き出すスクリプト

data/processed/ の前処理済みCSVを、ブラウザで読みやすい小さなJSONに変換して
web/public/data/ に保存します。データを作り直したあとに実行してください。

実行方法（プロジェクトのフォルダで）:
    python -m scripts.export_web_data

書き出すファイル
- taxonomy.json    … 大分類・中分類・チェーンの順番や色など、分類の定義（Python側を正とする）
- restaurants.json … 飲食店（仮設・移動を除く）
- population.json  … 250mメッシュの人口
- traffic.json     … 国道が通るメッシュの交通量
- traffic_sections.json … 国道の区間ごとの交通量（交通量が多い区間の表に使う）
- stations.json    … 駅の位置と乗降客数
- land_prices.json … 土地の値段（地価公示・都道府県地価調査）の地点
- meta.json        … 出典やデータの時点、書き出した日時

ファイルを小さくするため、どのファイルも {"columns": [...], "rows": [[...], ...]} の形にしています
（列名を1回だけ書き、行は値の並びだけにする）。
メッシュの四角形の座標は送らず、ブラウザでメッシュ・コードから計算します。
"""

import json
import math
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

from src.analysis.cuisine import CHAINS, MAJOR_GROUPS, MOBILE, OTHER_CHAIN, UNKNOWN
from src.analysis.population import AGE_COLUMNS, HOUSEHOLD_COLUMNS
from src.analysis.restaurants import ALL, ALL_RESTAURANTS, EXCLUDED_FROM_ALL, GRAY, PALETTE
from src.analysis.stations import WALK_METERS_PER_MINUTE
from src.data_sources.road_census import CENSUS_YEAR
from src.data_sources.stations import LATEST_YEAR as STATION_YEAR

PROJECT_ROOT = Path(__file__).resolve().parent.parent
PROCESSED = PROJECT_ROOT / "data/processed"
OUTPUT_DIR = PROJECT_ROOT / "web/public/data"

COORD_DIGITS = 5  # 緯度・経度の小数の桁数（5桁 ≒ 1m。地図の表示には十分）


def clean(value):
    """JSONに書けない値（NaN）を null に、numpy の数値を普通の数値にする"""
    if value is None:
        return None
    if isinstance(value, float) and math.isnan(value):
        return None
    if hasattr(value, "item"):  # numpy の int64 / float64 など
        return value.item()
    return value


def table(df: pd.DataFrame, columns: list[str]) -> dict:
    """DataFrame を {"columns": [...], "rows": [[...], ...]} の形にする"""
    rows = [[clean(v) for v in row] for row in df[columns].itertuples(index=False, name=None)]
    return {"columns": columns, "rows": rows}


def write_json(name: str, data: dict) -> None:
    path = OUTPUT_DIR / name
    # 日本語をそのまま書き（ensure_ascii=False）、空白を省いて小さくする
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"  {name:<18} {path.stat().st_size / 1024:>8,.0f} KB")


def export_taxonomy() -> dict:
    return {
        "majorGroups": [{"name": major, "categories": cats} for major, cats in MAJOR_GROUPS.items()],
        "chains": {category: list(chains) for category, chains in CHAINS.items()},
        "otherChain": OTHER_CHAIN,
        "unknown": UNKNOWN,
        "all": ALL,
        "allRestaurants": ALL_RESTAURANTS,
        "excludedFromAll": EXCLUDED_FROM_ALL,
        "palette": PALETTE,
        "gray": GRAY,
        "walkMetersPerMinute": WALK_METERS_PER_MINUTE,
    }


def export_restaurants() -> dict:
    df = pd.read_csv(PROCESSED / "fukuoka_restaurants.csv", encoding="utf-8-sig", dtype={"permit_no": str})
    df = df[df["category"] != MOBILE].copy()  # 店舗を構えていない仮設・移動は地図に出さない
    df[["lat", "lon"]] = df[["lat", "lon"]].round(COORD_DIGITS)
    return table(df, ["name", "major", "category", "chain", "area", "lat", "lon"])


def export_population() -> dict:
    df = pd.read_csv(PROCESSED / "fukuoka_city_mesh.csv", encoding="utf-8-sig", dtype={"mesh_code": str})
    return table(df, ["mesh_code", "area", "total", "age_0_14", "age_15_64", "age_65_over", "households", *HOUSEHOLD_COLUMNS])


def export_traffic() -> dict:
    df = pd.read_csv(PROCESSED / "fukuoka_traffic_mesh.csv", encoding="utf-8-sig", dtype={"mesh_code": str})
    return table(df, ["mesh_code", "area", "total_24h", "roads_label"])


def export_traffic_sections() -> dict:
    df = pd.read_csv(PROCESSED / "fukuoka_traffic_sections.csv", encoding="utf-8-sig", dtype={"section_id": str})
    df = df[df["matched_length_m"] > 0]  # 地図に表示できた区間だけ
    return table(df, ["route_name", "alignment", "start_cross", "end_cross", "up_24h", "down_24h", "total_24h", "status"])


def export_stations() -> dict:
    df = pd.read_csv(
        PROCESSED / "fukuoka_stations.csv", encoding="utf-8-sig", dtype={"group_code": str}, keep_default_na=False
    )
    df[["lat", "lon"]] = df[["lat", "lon"]].round(COORD_DIGITS)
    return table(df, ["name", "lines", "passengers", "passengers_note", "area", "lat", "lon", "border_5", "border_10", "border_15"])


def export_land_prices() -> dict:
    df = pd.read_csv(PROCESSED / "fukuoka_land_prices.csv", encoding="utf-8-sig", dtype={"city_code": str})
    df[["lat", "lon"]] = df[["lat", "lon"]].round(COORD_DIGITS)
    return table(df, ["source", "as_of", "point_id", "area", "use", "price", "change", "address", "station", "station_m", "lat", "lon"])


def export_meta() -> dict:
    return {
        "exportedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "stationYear": STATION_YEAR,
        "censusYear": CENSUS_YEAR,
        "ageGroups": [{"column": column, "label": label} for column, label in AGE_COLUMNS.items()],
        "householdGroups": [{"column": column, "label": label} for column, label in HOUSEHOLD_COLUMNS.items()],
        "sources": [
            "政府統計の総合窓口（e-Stat）「令和2年国勢調査 5次メッシュ（250mメッシュ）人口及び世帯」を加工して作成",
            "「食品衛生申請等システム」（厚生労働省）オープンデータ「食品等営業許可・届出一覧」（福岡市、2026年10月末現在）を加工して作成",
            "「国土数値情報（駅別乗降客数データ）」（国土交通省）をもとに作成（CC BY 4.0）",
            f"「{CENSUS_YEAR} 全国道路・街路交通情勢調査 一般交通量調査 箇所別基本表」（国土交通省）を加工して作成",
            "交通量メッシュの位置：© OpenStreetMap contributors（ODbL）",
            "緯度・経度がない店の一部は、国土地理院の住所検索を使って住所から位置を求めた",
            "「国土数値情報（地価公示データ）」「国土数値情報（都道府県地価調査データ）」（国土交通省）をもとに作成（CC BY 4.0）",
        ],
    }


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    print(f"書き出し先: {OUTPUT_DIR}")
    write_json("taxonomy.json", export_taxonomy())
    write_json("restaurants.json", export_restaurants())
    write_json("population.json", export_population())
    write_json("traffic.json", export_traffic())
    write_json("traffic_sections.json", export_traffic_sections())
    write_json("stations.json", export_stations())
    write_json("land_prices.json", export_land_prices())
    write_json("meta.json", export_meta())


if __name__ == "__main__":
    main()
