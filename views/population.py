"""人口分析ページ：人口マップ（250mメッシュ）と年齢別グラフを表示する

このファイルは「画面に何をどう並べるか」だけを担当します。
- データを取ってくる処理 → src/data_sources/
- 計算する処理         → src/analysis/
- 地図やグラフを作る処理 → src/charts/
に分けているので、データの取得先を変えても、この画面はほぼ直さずに済みます。
"""

import streamlit as st

from src.analysis.population import AGE_COLUMNS, summarize_age_groups
from src.charts.graphs import age_ratio_chart
from src.charts.maps import color_scale_max, legend_html, population_mesh_map
from src.data_sources.estat_mesh import load_mesh_population

# 前処理済みのデータ（scripts/build_fukuoka_data.py で作成）
DATA_PATH = "data/processed/fukuoka_city_mesh.csv"

st.title("👥 人口分析（福岡市）")
st.caption(
    "出典：政府統計の総合窓口（e-Stat）「令和2年国勢調査 250mメッシュ 人口及び世帯」を加工して作成。"
    "市の境界にかかるメッシュは隣接市町村の人口も一部含むため、公式の市人口より多くなります。"
)

# --- データの読み込み ---
df = load_mesh_population(DATA_PATH)

# --- サイドバー：地図に表示する年齢層を選ぶ ---
st.sidebar.header("表示設定")
target_label = st.sidebar.radio(
    "地図に表示する人口",
    options=["総人口", *AGE_COLUMNS.values()],
)
# 画面の表示名（例：「65歳以上」）から、データの列名（例：「age_65_over」）を探す
label_to_column = {"総人口": "total", **{v: k for k, v in AGE_COLUMNS.items()}}
target_column = label_to_column[target_label]

# --- 集計 ---
summary = summarize_age_groups(df)
# 総人口は「人口（総数）」の列で数える（年齢別の合計だと、年齢不詳の人が含まれないため）
total = df["total"].sum()
elderly_rate = summary.loc[summary["年齢層"] == "65歳以上", "割合"].iloc[0]

# --- 数字のまとめ（KPI） ---
col1, col2, col3 = st.columns(3)
col1.metric("総人口", f"{total:,} 人")
col2.metric("高齢化率（65歳以上）", f"{elderly_rate:.1%}", help="年齢不詳の人を除いて計算しています")
col3.metric("メッシュ数（250m四方）", f"{len(df):,} 区画")

# --- 地図とグラフを横に並べる ---
left, right = st.columns([3, 2])
with left:
    st.subheader(f"人口マップ（{target_label}）")
    st.pydeck_chart(population_mesh_map(df, target_column), height=550)
    st.markdown(legend_html(color_scale_max(df, target_column)), unsafe_allow_html=True)
    st.caption("1マス = 約250m四方。マスにマウスを乗せると、区の名前と年齢別の人口が表示されます。")
with right:
    st.subheader("年齢別の人口割合")
    st.plotly_chart(age_ratio_chart(summary), width="stretch")
