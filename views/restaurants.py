"""飲食店マップのページ：大分類・中分類を選んで、飲食店の場所を地図に表示する

- サイドバーのプルダウンで「大分類 → 中分類」を選ぶ
- 地図は「選んだ階層の1つ下」で色分けする（中分類まで選ぶと、大手チェーンごとに色分けし、チェーン名を表示）
"""

import streamlit as st

from src.analysis.restaurants import (
    ALL,
    ALL_RESTAURANTS,
    assign_colors,
    category_options,
    color_order,
    filter_shops,
    major_options,
)
from src.charts.graphs import area_count_chart
from src.charts.maps import category_legend_html, restaurant_map
from src.data_sources.estat_mesh import load_mesh_population
from src.data_sources.food_permits import load_restaurants

# 前処理済みのデータ（scripts/ のスクリプトで作成）
RESTAURANT_PATH = "data/processed/fukuoka_restaurants.csv"
POPULATION_PATH = "data/processed/fukuoka_city_mesh.csv"

COLUMN_LABELS = {"major": "大分類", "category": "中分類", "chain": "小分類（チェーン）"}

st.title("🍜 飲食店マップ（福岡市）")
st.caption(
    "出典：「食品衛生申請等システム」（厚生労働省）のオープンデータ「食品等営業許可・届出一覧」"
    "（福岡市、2026年10月末現在）を加工して作成。種類は店名から推測しています。"
)

# --- データの読み込み ---
restaurants = load_restaurants(RESTAURANT_PATH)
population = load_mesh_population(POPULATION_PATH)

# --- サイドバー：分類を選ぶ ---
st.sidebar.header("表示設定")
major = st.sidebar.selectbox("大分類", major_options())
category = st.sidebar.selectbox(
    "中分類",
    category_options(major),
    disabled=len(category_options(major)) == 1,  # 選べるものがないときは操作できないようにする
)
include_unknown = st.sidebar.checkbox(
    "種類が不明な店も表示する",
    value=False,
    disabled=major != ALL_RESTAURANTS,  # 大分類を選んでいるときは関係ないので操作できないようにする
    help="店名だけでは種類がわからない店です（約1.2万店）。灰色の点で表示します。"
    "大分類が「すべて（飲食店）」のときだけ使えます。",
)
show_population = st.sidebar.checkbox("人口メッシュを重ねる", value=False)

# --- 絞り込みと色分け ---
shops, color_column = filter_shops(restaurants, major, category, include_unknown)
order = color_order(color_column, major, category, include_unknown)
color_map = assign_colors(order)
shops = shops.assign(is_chain=shops["chain"] != "その他")
located = shops.dropna(subset=["lat", "lon"])  # 地図に置けるのは、緯度・経度がある店だけ
# 灰色の点（「不明」「その他」）を先に描き、色の付いた点がその上に重なるように並べ替える
is_gray = located[color_column].isin(["不明", "その他"])
located = located.assign(_gray=is_gray).sort_values("_gray", ascending=False).drop(columns="_gray")

# --- 数字のまとめ（KPI） ---
col1, col2, col3 = st.columns(3)
col1.metric("店舗数", f"{len(shops):,} 店")
col2.metric(
    "地図に表示している店",
    f"{len(located):,} 店",
    help="緯度・経度が登録されていない店は、地図に表示できません",
)
if color_column == "chain":
    col3.metric("大手チェーンの割合", f"{shops['is_chain'].mean():.0%}", help="福岡市内に5店舗以上あるチェーン")
else:
    col3.metric("分類の数", f"{shops[color_column].nunique()} 種類")

# --- 地図とグラフを横に並べる ---
left, right = st.columns([3, 2])
with left:
    title = major if category == ALL else category
    st.subheader(f"飲食店マップ（{title}）")
    st.pydeck_chart(
        restaurant_map(
            located,
            color_map,
            color_column,
            show_chain_names=color_column == "chain",
            population=population,
            show_population=show_population,
        ),
        height=550,
    )
    counts = located[color_column].value_counts().reindex(order, fill_value=0)
    st.markdown(category_legend_html(counts, color_map), unsafe_allow_html=True)
    st.caption(
        f"色は{COLUMN_LABELS[color_column]}を表します。点にマウスを乗せると店名が表示されます。"
        "「その他」には、個人店のほか、市内の店舗が5店未満のチェーンも含まれます。"
    )
with right:
    st.subheader("区ごとの店舗数")
    st.plotly_chart(area_count_chart(located, color_column, order, color_map), width="stretch")
    st.caption("地図に表示している店（緯度・経度あり）を数えています。")
