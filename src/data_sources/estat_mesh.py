"""e-Stat（国勢調査 2020）の250mメッシュ人口データを扱う

出典：政府統計の総合窓口（e-Stat）
      「令和2年国勢調査 5次メッシュ（250mメッシュ）人口及び世帯」
      総務省統計局「市区町村別メッシュ・コード一覧」

処理の流れ
1. e-Stat からダウンロードした元データ（data/raw/）を読む       → read_estat_mesh_csv()
2. 福岡市など、指定した市区町村のメッシュだけに絞り込む          → read_city_mesh_codes()
3. アプリで使いやすい形のCSV（data/processed/）として保存する   → scripts/build_fukuoka_data.py
4. アプリはその保存済みCSVを読むだけ                         → load_mesh_population()
"""

from pathlib import Path

import pandas as pd
import streamlit as st

from src.data_sources.mesh_code import mesh_to_center

# e-Stat の列コード → このアプリで使う列名
ESTAT_COLUMNS = {
    "T001142001": "total",        # 人口（総数）
    "T001142004": "age_0_14",     # 0〜14歳人口 総数
    "T001142010": "age_15_64",    # 15〜64歳人口 総数
    "T001142019": "age_65_over",  # 65歳以上人口 総数
}

# 秘匿処理の区分（HTKSYORI 列）
#   人数が少ないメッシュは、個人が特定されないように
#   年齢別などの数字を隣のメッシュにまとめて（合算して）公表している
#   2 = 他のメッシュに合算された（このメッシュの年齢別の数字は「*」になっている）
HIDDEN_AND_MERGED = 2


def read_estat_mesh_csv(path: Path) -> pd.DataFrame:
    """e-Stat の250mメッシュ人口ファイルを読み込み、使う列だけにして返す"""
    df = pd.read_csv(
        path,
        encoding="cp932",       # 日本の役所のデータに多い文字コード（Shift_JIS）
        skiprows=[1],           # 2行目は日本語の列名なので読み飛ばす
        dtype={"KEY_CODE": str},
        na_values=["*", "-"],   # 「*」（秘匿）や「-」は「値なし」として扱う
    )

    df = df.rename(columns={"KEY_CODE": "mesh_code", **ESTAT_COLUMNS})
    df = df[["mesh_code", "HTKSYORI", *ESTAT_COLUMNS.values()]]

    # 合算された側のメッシュは、年齢別の人数が合算先のメッシュに含まれているので 0 にする
    # （こうしないと、エリア全体で合計したときに二重に数えてしまう）
    age_columns = ["age_0_14", "age_15_64", "age_65_over"]
    merged = df["HTKSYORI"] == HIDDEN_AND_MERGED
    df.loc[merged, age_columns] = 0

    df[list(ESTAT_COLUMNS.values())] = df[list(ESTAT_COLUMNS.values())].fillna(0).astype(int)

    # メッシュ・コードから、地図に置くための緯度・経度を計算する
    centers = df["mesh_code"].map(mesh_to_center)
    df["lat"] = centers.str[0]
    df["lon"] = centers.str[1]

    return df.drop(columns=["HTKSYORI"])


def read_city_mesh_codes(path: Path, city_codes: list[str]) -> set[str]:
    """市区町村別メッシュ・コード一覧から、指定した市区町村の3次メッシュ（8桁）を返す"""
    mesh_list = pd.read_csv(path, encoding="cp932", dtype=str)
    mesh_list.columns = ["city_code", "city_name", "mesh_code"]
    target = mesh_list[mesh_list["city_code"].isin(city_codes)]
    return set(target["mesh_code"])


def filter_by_city(df: pd.DataFrame, city_mesh_codes: set[str]) -> pd.DataFrame:
    """250mメッシュ（10桁）のうち、指定した3次メッシュ（先頭8桁）に入るものだけを残す

    ⚠️ 3次メッシュ（約1km四方）単位で絞り込むため、市の境界にかかるメッシュは
       隣の市町村の人口も一部含みます（そのため公式の市人口より少し多くなります）"""
    in_city = df["mesh_code"].str[:8].isin(city_mesh_codes)
    return df[in_city].reset_index(drop=True)


@st.cache_data  # 一度読み込んだら覚えておき、画面を操作するたびに読み直さない
def load_mesh_population(path: str) -> pd.DataFrame:
    """前処理済みのメッシュ人口CSV（data/processed/）を読み込む"""
    return pd.read_csv(path, dtype={"mesh_code": str})
