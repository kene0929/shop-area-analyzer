"""人口・交通量のページ：人口マップ（250mメッシュ）と年齢別グラフ、国道の交通量マップを切り替えて表示する

このファイルは「画面に何をどう並べるか」だけを担当します。
- データを取ってくる処理 → src/data_sources/
- 計算する処理         → src/analysis/
- 地図やグラフを作る処理 → src/charts/
に分けているので、データの取得先を変えても、この画面はほぼ直さずに済みます。
"""

import streamlit as st

from src.analysis.population import AGE_COLUMNS, summarize_age_groups
from src.charts.graphs import age_ratio_chart
from src.charts.maps import color_scale_max, legend_html, population_mesh_map, traffic_mesh_map
from src.data_sources.estat_mesh import load_mesh_population
from src.data_sources.road_census import CENSUS_YEAR, load_traffic_mesh, load_traffic_sections

# 前処理済みのデータ（scripts/ のスクリプトで作成）
DATA_PATH = "data/processed/fukuoka_city_mesh.csv"
TRAFFIC_PATH = "data/processed/fukuoka_traffic_mesh.csv"
SECTIONS_PATH = "data/processed/fukuoka_traffic_sections.csv"

POPULATION = "人口"
TRAFFIC = "交通量（国道）"

st.title("👥 人口・交通量（福岡市）")

# --- データの読み込み ---
df = load_mesh_population(DATA_PATH)
traffic = load_traffic_mesh(TRAFFIC_PATH)
sections = load_traffic_sections(SECTIONS_PATH)

# --- サイドバー：表示するデータを選ぶ ---
st.sidebar.header("表示設定")
data_type = st.sidebar.radio("地図に表示するデータ", [POPULATION, TRAFFIC], horizontal=True)

if data_type == POPULATION:
    st.caption(
        "出典：政府統計の総合窓口（e-Stat）「令和2年国勢調査 250mメッシュ 人口及び世帯」を加工して作成。"
        "市の境界にかかるメッシュは隣接市町村の人口も一部含むため、公式の市人口より多くなります。"
    )
    target_label = st.sidebar.radio("地図に表示する人口", options=["総人口", *AGE_COLUMNS.values()])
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

else:
    st.caption(
        f"出典：「{CENSUS_YEAR} 全国道路・街路交通情勢調査 一般交通量調査 箇所別基本表」（国土交通省）を加工して作成。"
        "区間の位置は OpenStreetMap（© OpenStreetMap contributors）の道路と照合して決めています。"
    )
    located = sections[sections["matched_length_m"] > 0]

    # --- 数字のまとめ（KPI） ---
    col1, col2, col3 = st.columns(3)
    col1.metric(
        "地図に表示している国道の区間",
        f"{len(located)} / {len(sections)} 区間",
        help="自動車専用道路（西九州自動車道）は、沿道の店に関係しないので除いています",
    )
    col2.metric("国道が通るメッシュ", f"{len(traffic):,} 区画")
    col3.metric("1日の交通量が最も多い区間", f"{sections['total_24h'].max():,.0f} 台/日")

    left, right = st.columns([3, 2])
    with left:
        st.subheader("交通量マップ（国道・24時間交通量 上下合計）")
        st.pydeck_chart(traffic_mesh_map(traffic, df), height=550)
        st.markdown(legend_html(color_scale_max(traffic, "total_24h"), unit="台/日"), unsafe_allow_html=True)
        st.caption(
            "国道が通る250m四方のマスを、その国道の1日の交通量で色分けしています（2本以上通るマスは多い方）。"
            "マスにマウスを乗せると、国道ごとの上り・下りの交通量が表示されます。県道・市道はまだ入っていません。"
        )
    with right:
        st.subheader("交通量が多い国道の区間")
        top = located.sort_values("total_24h", ascending=False).drop_duplicates(
            subset=["route_name", "total_24h"]  # 同じ観測地点の数字を使う区間は1つにまとめる
        ).head(10)
        top = top.assign(
            route=top["route_name"].str.replace("一般国道", "国道"),
            section=top["start_cross"].fillna("") + " 〜 " + top["end_cross"].fillna(""),
        )
        st.dataframe(
            top[["route", "section", "total_24h", "up_24h", "down_24h"]],
            hide_index=True,
            column_config={
                "route": "国道",
                "section": "区間（交差道路）",
                "total_24h": st.column_config.NumberColumn("合計（台/日）", format="localized"),
                "up_24h": st.column_config.NumberColumn("上り", format="localized"),
                "down_24h": st.column_config.NumberColumn("下り", format="localized"),
            },
        )
        st.caption(
            f"交通量は{CENSUS_YEAR}の調査結果です。"
            f"区間の位置は、交差点の位置と区間の長さからOSMの道路に当てはめたもので、"
            f"{(located['status'] != '長さから推定').sum()} 区間は交差点の位置を手がかりにしています。"
        )
