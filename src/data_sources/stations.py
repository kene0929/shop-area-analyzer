"""駅の位置と乗降客数（国土数値情報「駅別乗降客数データ」）を扱う

出典：「国土数値情報（駅別乗降客数データ）」（国土交通省）
      https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-S12-2024.html
ライセンス：CC BY 4.0（出典とライセンスを書けば、加工・商用利用できる）

処理の流れ
1. ダウンロードしたZIPの中のGeoJSONを読む（路線ごとに1行）     → read_station_records()
2. 乗り換え駅など、同じ駅の行を1つにまとめる                    → merge_stations()
3. アプリで使いやすい形のCSV（data/processed/）として保存する   → scripts/build_fukuoka_stations.py
4. アプリはその保存済みCSVを読むだけ                         → load_stations()

⚠️ 乗降客数は鉄道会社ごとに独自の方法で数えたもので、会社をまたいだ比較は目安です。
   JR九州は、乗降客数の上位300駅以外を公開していません（「非公開」として扱います）。
"""

import json
import re
import zipfile
from pathlib import Path

import pandas as pd
import streamlit as st

GEOJSON_IN_ZIP = "S12-25_GML/UTF-8/S12-25_NumberOfPassengers.geojson"
LATEST_YEAR = 2024  # このデータに入っている最新の年度

# 年度ごとの列の番号（2011年度が S12_006〜009、以降1年ごとに4つずつ増える）
#   重複コード、データ有無コード、備考、乗降客数 の順
FIRST_YEAR = 2011

# 重複コード：1 = この路線の行に数字がある、2 = 同じ駅の別の路線の行にまとめて書いてある
WRITTEN_HERE = 1
# データ有無コード：1 = データあり、3 = 非公開
DATA_EXISTS = 1
DATA_HIDDEN = 3

# 会社名を短くする（画面で表示するため）
COMPANY_SHORT_NAMES = {
    "福岡市": "地下鉄",
    "九州旅客鉄道": "JR",
    "西日本旅客鉄道": "JR西日本",
    "西日本鉄道": "西鉄",
}


def year_columns(year: int) -> dict[str, str]:
    """指定した年度の「重複コード・データ有無コード・乗降客数」の列名を返す"""
    start = 6 + (year - FIRST_YEAR) * 4
    return {
        "duplicate": f"S12_{start:03d}",
        "data_exists": f"S12_{start + 1:03d}",
        "passengers": f"S12_{start + 3:03d}",
    }


def short_line_name(company: str, route: str) -> str:
    """「福岡市」「1号線(空港線)」→「地下鉄空港線」のように短くする"""
    route = re.sub(r"^\d号線\((.+)\)$", r"\1", route)  # 「1号線(空港線)」→「空港線」
    return COMPANY_SHORT_NAMES.get(company, company) + route


def read_station_records(zip_path: Path, year: int = LATEST_YEAR) -> pd.DataFrame:
    """ZIPの中のGeoJSONを読み、路線ごとの駅の一覧（1路線1行）を返す"""
    with zipfile.ZipFile(zip_path) as z:
        features = json.loads(z.read(GEOJSON_IN_ZIP))["features"]

    columns = year_columns(year)
    rows = []
    for feature in features:
        p = feature["properties"]
        coords = feature["geometry"]["coordinates"]  # 駅はホームの形の線（経度, 緯度 の並び）
        rows.append(
            {
                "group_code": p["S12_001g"],  # 乗り換えなどで同じ駅とみなす行に、共通の番号が付いている
                "name": p["S12_001"],
                "line": short_line_name(p["S12_002"], p["S12_003"]),
                "duplicate": p[columns["duplicate"]],
                "data_exists": p[columns["data_exists"]],
                "passengers": p[columns["passengers"]],
                "lon": sum(c[0] for c in coords) / len(coords),  # 線の点の平均 = 駅のおおよその中心
                "lat": sum(c[1] for c in coords) / len(coords),
            }
        )
    return pd.DataFrame(rows)


def merge_stations(records: pd.DataFrame) -> pd.DataFrame:
    """同じ駅（グループコードが同じ行）を1つにまとめ、乗降客数を合計する

    - 乗降客数は「この路線の行に数字がある」かつ「データあり」の行だけを足す（二重に数えないため）
    - 「非公開」の路線がある駅は、passengers_note に「一部非公開」などと書く
    """
    counted = (records["duplicate"] == WRITTEN_HERE) & (records["data_exists"] == DATA_EXISTS)
    records = records.assign(
        counted_passengers=records["passengers"].where(counted, 0),
        hidden=records["data_exists"] == DATA_HIDDEN,
    )

    def summarize(group: pd.DataFrame) -> pd.Series:
        has_count = group["counted_passengers"].sum() > 0
        if group["hidden"].any():
            note = "一部非公開" if has_count else "非公開"
        else:
            note = ""
        return pd.Series(
            {
                # 乗り換え駅では路線ごとに駅名が違うことがある（例：「西鉄福岡(天神)」と「天神」）
                "name": "・".join(dict.fromkeys(group["name"])),
                "lines": "・".join(dict.fromkeys(group["line"])),
                "passengers": int(group["counted_passengers"].sum()),
                "passengers_note": note,
                "lat": group["lat"].mean(),
                "lon": group["lon"].mean(),
            }
        )

    return records.groupby("group_code").apply(summarize, include_groups=False).reset_index()


@st.cache_data  # 一度読み込んだら覚えておき、画面を操作するたびに読み直さない
def load_stations(path: str) -> pd.DataFrame:
    """前処理済みの駅CSV（data/processed/）を読み込む"""
    return pd.read_csv(path, encoding="utf-8-sig", dtype={"group_code": str}, keep_default_na=False)
