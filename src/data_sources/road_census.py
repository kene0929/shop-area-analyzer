"""道路交通センサス（全国道路・街路交通情勢調査 一般交通量調査）を扱う

出典：「令和3年度 全国道路・街路交通情勢調査 一般交通量調査 箇所別基本表」（国土交通省）
      https://www.mlit.go.jp/road/census/r3/index.html
ライセンス：公共データ利用規約（PDL1.0）。出典を書けば加工・商用利用できる

センサスの区間には緯度・経度がなく、「どの道路とどの道路の交差点から交差点まで」という形で
場所が書かれています。そのため、OpenStreetMap の道路と照合して位置を決めます
（src/analysis/road_matching.py）。
"""

import io
import unicodedata
from pathlib import Path

import pandas as pd
import streamlit as st

CENSUS_YEAR = "令和3年度"

# 道路種別のコード
ROAD_TYPE_NAMES = {
    "1": "高速自動車国道",
    "2": "都市高速道路",
    "3": "一般国道",
    "4": "主要地方道",
    "6": "一般県道",
    "7": "指定市の一般市道",
}

# 元データの列名 → このアプリで使う列名
CENSUS_COLUMNS = {
    "交通調査基本区間番号": "section_id",
    "道路種別": "road_type",
    "路線番号": "route_no",
    "路線名": "route_name",
    "起点側／路線名等": "start_cross",
    "起点側／備考": "start_note",
    "終点側／路線名等": "end_cross",
    "終点側／備考": "end_note",
    "現道旧道区分": "alignment",  # 1 = 現道、2 = 旧道、3 = 新道（バイパスなど）
    "市区町村コード": "city_code",
    "自動車専用道路の別": "motorway_only",  # 1 = 自動車専用道路（沿道から入れない）
    "区間延長（ｋｍ）": "length_km",
    "上り／２４時間自動車類交通量／合計（台）": "up_24h",
    "下り／２４時間自動車類交通量／合計（台）": "down_24h",
    "２４時間自動車類交通量（上下合計）／合計（台）": "total_24h",
    "昼間１２時間自動車類交通量（上下合計）／合計（台）": "total_12h",
    "昼間１２時間大型車混入率（％）": "heavy_rate",
    "混雑度": "congestion",
}
NUMBER_COLUMNS = ["length_km", "up_24h", "down_24h", "total_24h", "total_12h", "heavy_rate", "congestion"]


def read_census_csv(path: Path) -> pd.DataFrame:
    """箇所別基本表のCSV（Shift_JIS）を読み込み、使う列だけにして返す

    ※同じ名前の列が表の最後にもう一度出てくるため、最初に出てくる列を使う
    """
    text = Path(path).read_bytes().decode("cp932")
    df = pd.read_csv(io.StringIO(text), dtype=str)
    df = df.loc[:, ~df.columns.duplicated()]
    df = df[list(CENSUS_COLUMNS)].rename(columns=CENSUS_COLUMNS)
    df[NUMBER_COLUMNS] = df[NUMBER_COLUMNS].apply(pd.to_numeric, errors="coerce")
    # 全角の数字を半角にそろえる（例：「一般国道２０２号」→「一般国道202号」）
    for column in ["route_name", "start_cross", "end_cross", "start_note", "end_note"]:
        df[column] = df[column].fillna("").map(lambda s: unicodedata.normalize("NFKC", s))
    return df


def select_sections(df: pd.DataFrame, city_prefix: str, road_types: list[str]) -> pd.DataFrame:
    """市区町村と道路種別で区間を絞り込む（自動車専用道路は、沿道の店に関係しないので除く）"""
    target = (
        df["city_code"].str.startswith(city_prefix)
        & df["road_type"].isin(road_types)
        & (df["motorway_only"] != "1")
    )
    return df[target].sort_values("section_id").reset_index(drop=True)


@st.cache_data  # 一度読み込んだら覚えておき、画面を操作するたびに読み直さない
def load_traffic_mesh(path: str) -> pd.DataFrame:
    """前処理済みの交通量メッシュCSV（data/processed/）を読み込む"""
    return pd.read_csv(path, encoding="utf-8-sig", dtype={"mesh_code": str})


@st.cache_data
def load_traffic_sections(path: str) -> pd.DataFrame:
    """前処理済みの区間ごとの照合結果CSV（data/processed/）を読み込む"""
    return pd.read_csv(path, encoding="utf-8-sig", dtype={"section_id": str, "alignment": str})
