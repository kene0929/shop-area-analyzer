"""食品衛生法の営業許可データ（厚生労働省「食品衛生申請等システム」）を扱う

出典：「食品衛生申請等システム」（厚生労働省）オープンデータ（https://i2fas.mhlw.go.jp/）
ライセンス：公共データ利用規約（PDL1.0）。出典を書けば加工・公開できる

処理の流れ
1. ダウンロードした元データ（data/raw/food_permit_mhlw/）を読む → read_permit_csv()
2. 有効な「飲食店営業」の許可だけを取り出す                    → filter_restaurants()
3. アプリで使う列だけに絞る（電話番号・法人情報・住所・許可日は残さない）→ to_app_columns()
4. アプリは前処理済みのCSV（data/processed/）を読むだけ        → load_restaurants()
"""

from pathlib import Path

import pandas as pd
import streamlit as st

# 元データの列名 → このアプリで使う列名
# ※電話番号、法人名・法人住所、許可日などは、分析に使わないので取り込まない
#   （必要な情報だけを持つ「データの最小化」の考え方）
PERMIT_COLUMNS = {
    "許可番号": "permit_no",
    "営業施設名称、屋号又は商号": "name",
    "業態": "style",
    "営業施設所在地": "address",  # 区を取り出すためだけに使い、保存する前に削除する
    "緯度": "lat",
    "経度": "lon",
}

# 福岡市の区の名前（住所から区を取り出すのに使う）
WARD_PATTERN = r"(東区|博多区|中央区|南区|西区|城南区|早良区)"


def read_permit_csv(path: Path) -> pd.DataFrame:
    """食品衛生申請等システムのオープンデータCSVを読み込む"""
    return pd.read_csv(path, encoding="utf-8-sig", dtype=str)


def filter_restaurants(df: pd.DataFrame) -> pd.DataFrame:
    """有効な「飲食店営業」の許可だけを残す

    - 申請区分が「許可」のもの（「届出」や「許可(廃業)」は除く）
    - 営業の種類に「飲食店営業」を含むもの
    """
    is_permit = df["申請区分"] == "許可"
    is_restaurant = df["営業の種類"].fillna("").str.contains("飲食店営業")
    return df[is_permit & is_restaurant].copy()


def to_app_columns(df: pd.DataFrame) -> pd.DataFrame:
    """アプリで使う列だけにして、型を整える

    住所は区（area）を取り出したあとに削除します。
    自宅で営業している個人店もあるため、住所の一覧は公開データに含めません。
    """
    out = df[list(PERMIT_COLUMNS)].rename(columns=PERMIT_COLUMNS)
    if "geocoded" in df.columns:  # 住所から位置を求めた店（scripts/build_fukuoka_restaurants.py で付ける）
        out["geocoded"] = df["geocoded"].astype(bool)
    out["lat"] = pd.to_numeric(out["lat"], errors="coerce")
    out["lon"] = pd.to_numeric(out["lon"], errors="coerce")
    out["area"] = out["address"].str.extract(WARD_PATTERN, expand=False)
    out = out.drop(columns=["address"])
    return out.drop_duplicates(subset="permit_no").reset_index(drop=True)


@st.cache_data  # 一度読み込んだら覚えておき、画面を操作するたびに読み直さない
def load_restaurants(path: str) -> pd.DataFrame:
    """前処理済みの飲食店CSV（data/processed/）を読み込む"""
    return pd.read_csv(path, encoding="utf-8-sig", dtype={"permit_no": str, "mesh_code": str})
