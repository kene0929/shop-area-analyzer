"""飲食店マップのページ：大分類・中分類を選んで、飲食店の場所を地図に表示する

- サイドバーのプルダウンで「大分類 → 中分類」を選ぶ
- 地図は「選んだ階層の1つ下」で色分けする（中分類まで選ぶと、大手チェーンごとに色分けし、チェーン名を表示）
- 駅を選ぶと、駅から徒歩◯分以内（直線距離）の店だけに絞り込む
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
from src.analysis.stations import count_shops_by_station_and_group, shops_near_station, walk_radius_m
from src.charts.graphs import area_count_chart, station_count_chart
from src.charts.maps import (
    OVERLAY_NONE,
    OVERLAY_POPULATION,
    OVERLAY_TRAFFIC,
    category_legend_html,
    color_scale_max,
    legend_html,
    restaurant_map,
)
from src.data_sources.estat_mesh import load_mesh_population
from src.data_sources.food_permits import load_restaurants
from src.data_sources.road_census import load_traffic_mesh
from src.data_sources.stations import LATEST_YEAR, load_stations

# 前処理済みのデータ（scripts/ のスクリプトで作成）
RESTAURANT_PATH = "data/processed/fukuoka_restaurants.csv"
POPULATION_PATH = "data/processed/fukuoka_city_mesh.csv"
STATION_PATH = "data/processed/fukuoka_stations.csv"
TRAFFIC_PATH = "data/processed/fukuoka_traffic_mesh.csv"

NO_STATION = "指定しない"
WALK_MINUTES = [3, 5, 10, 15]

COLUMN_LABELS = {"major": "大分類", "category": "中分類", "chain": "小分類（チェーン）"}

st.title("🍜 飲食店マップ（福岡市）")
st.caption(
    "出典：「食品衛生申請等システム」（厚生労働省）のオープンデータ「食品等営業許可・届出一覧」"
    "（福岡市、2026年10月末現在）、「国土数値情報（駅別乗降客数データ）」（国土交通省、CC BY 4.0）を加工して作成。"
    "種類は店名から推測しています。"
)

# --- データの読み込み ---
restaurants = load_restaurants(RESTAURANT_PATH)
population = load_mesh_population(POPULATION_PATH)
stations = load_stations(STATION_PATH)  # 乗降客数の多い順に並んでいる
traffic = load_traffic_mesh(TRAFFIC_PATH)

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
overlay = st.sidebar.selectbox(
    "店の下に重ねるメッシュ",
    [OVERLAY_NONE, OVERLAY_POPULATION, OVERLAY_TRAFFIC],
    help="人口：250m四方ごとの人口。交通量：国道が通るマスの1日の交通量（道路交通センサス 令和3年度）",
)

# --- サイドバー：駅からの距離で絞り込む ---
st.sidebar.subheader("駅からの距離")
passengers_by_name = dict(zip(stations["name"], stations["passengers"]))
station_name = st.sidebar.selectbox(
    "駅",
    [NO_STATION, *stations["name"]],
    # 駅名のあとに1日の乗降客数を表示する（例：「博多（504,752人/日）」）
    format_func=lambda name: name if name == NO_STATION else f"{name}（{passengers_by_name[name]:,}人/日）",
)
minutes = st.sidebar.select_slider(
    "徒歩",
    options=WALK_MINUTES,
    value=10,
    format_func=lambda m: f"{m}分以内（{walk_radius_m(m)}m）",
    help="徒歩1分 = 80m（不動産広告のルール）として、駅からの直線距離で計算します。"
    "実際の道は曲がっているので、実際に歩く時間はもう少し長くなります。",
)

# --- 絞り込みと色分け ---
shops, color_column = filter_shops(restaurants, major, category, include_unknown)
order = color_order(color_column, major, category, include_unknown)
color_map = assign_colors(order)
shops = shops.assign(is_chain=shops["chain"] != "その他")
located = shops.dropna(subset=["lat", "lon"])  # 地図に置けるのは、緯度・経度がある店だけ
# 灰色の点（「不明」「その他」）を先に描き、色の付いた点がその上に重なるように並べ替える
is_gray = located[color_column].isin(["不明", "その他"])
located = located.assign(_gray=is_gray).sort_values("_gray", ascending=False).drop(columns="_gray")

# 駅を選んだときは、駅から徒歩◯分以内の店だけにする
station = None
if station_name != NO_STATION:
    station = stations[stations["name"] == station_name].iloc[0]
    located = shops_near_station(located, station, minutes)
    shops = located  # 駅からの距離は、位置がわかる店しか測れない

# --- 数字のまとめ（KPI） ---
col1, col2, col3 = st.columns(3)
if station is None:
    col1.metric("店舗数", f"{len(shops):,} 店")
    col2.metric(
        "地図に表示している店",
        f"{len(located):,} 店",
        help="緯度・経度が登録されていない店は、地図に表示できません",
    )
else:
    note = f"（{station['passengers_note']}）" if station["passengers_note"] else ""
    col1.metric(
        f"{station_name}駅の乗降客数",
        f"{station['passengers']:,} 人/日{note}",
        help=f"{LATEST_YEAR}年度の1日あたりの乗降客数。乗り換え駅は、路線ごとの数を合計しています"
        f"（路線：{station['lines']}）。鉄道会社ごとに数え方が違うため、会社をまたいだ比較は目安です。",
    )
    col2.metric(f"徒歩{minutes}分以内の店", f"{len(located):,} 店", help="駅からの直線距離で数えています")
if color_column == "chain":
    chain_rate = f"{shops['is_chain'].mean():.0%}" if len(shops) else "-"
    col3.metric("大手チェーンの割合", chain_rate, help="福岡市内に5店舗以上あるチェーン")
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
            overlay=overlay,
            traffic=traffic,
            station=station,
            radius_m=walk_radius_m(minutes),
        ),
        height=550,
    )
    counts = located[color_column].value_counts().reindex(order, fill_value=0)
    st.markdown(category_legend_html(counts, color_map), unsafe_allow_html=True)
    # 店の下に重ねたメッシュの色が、どのくらいの量かを示すバー
    if overlay == OVERLAY_TRAFFIC:
        st.markdown(
            legend_html(color_scale_max(traffic, "total_24h"), unit="台/日", title="交通量（国道・24時間 上下合計）"),
            unsafe_allow_html=True,
        )
    elif overlay == OVERLAY_POPULATION:
        st.markdown(
            legend_html(color_scale_max(population, "total"), unit="人", title="人口（250m四方あたり）"),
            unsafe_allow_html=True,
        )
    st.caption(
        f"色は{COLUMN_LABELS[color_column]}を表します。点にマウスを乗せると店名が表示されます。"
        "「その他」には、個人店のほか、市内の店舗が5店未満のチェーンも含まれます。"
    )
with right:
    area_tab, station_tab = st.tabs(["区ごとの店舗数", f"駅ごとの店舗数（徒歩{minutes}分以内）"])
    with area_tab:
        st.plotly_chart(area_count_chart(located, color_column, order, color_map), width="stretch")
        st.caption("地図に表示している店（緯度・経度あり）を数えています。")
    with station_tab:
        st.markdown(f"**対象：{title}**　（{COLUMN_LABELS[color_column]}ごとの内訳つき）")
        # 駅ごとの集計は、駅の絞り込みをする前の店（選んだ分類の店すべて）で数える
        all_located, _ = filter_shops(restaurants, major, category, include_unknown)
        ranking = count_shops_by_station_and_group(
            stations, all_located.dropna(subset=["lat", "lon"]), minutes, color_column, order
        )
        # 1店あたりの乗降客数：大きいほど、駅を使う人の数に比べて店が少ない（競合が少ない）
        ranking["per_shop"] = (ranking["passengers"] / ranking["shop_count"].where(ranking["shop_count"] > 0)).round()
        ranking = ranking.sort_values("shop_count", ascending=False)
        st.plotly_chart(station_count_chart(ranking, order, color_map), width="stretch")
        st.caption("店舗数が多い上位15駅。色は地図と同じです。")
        number = {"format": "localized"}
        st.dataframe(
            # ジャンルごとの列は「合計」のすぐ右に並べ、長い路線名は最後に置く
            ranking[["name", "shop_count", *order, "passengers", "per_shop", "lines"]],
            hide_index=True,
            height=400,
            column_config={
                "name": st.column_config.TextColumn("駅", pinned=True),  # 横にスクロールしても駅名は残す
                "shop_count": st.column_config.NumberColumn("店舗数（合計）", **number),
                **{g: st.column_config.NumberColumn(g, **number) for g in order},
                "passengers": st.column_config.NumberColumn("乗降客数（人/日）", **number),
                "per_shop": st.column_config.NumberColumn(
                    "1店あたりの乗降客数",
                    help="乗降客数 ÷ 店舗数（合計）。大きいほど、駅を使う人に比べて店が少ない",
                    **number,
                ),
                "lines": "路線",
            },
        )
        st.caption(
            "サイドバーの大分類・中分類を変えると、集計するジャンルが切り替わります。"
            f"乗降客数は{LATEST_YEAR}年度の1日あたりの人数。列の名前を押すと並べ替えられます。"
            "1つの店が2つの駅の徒歩圏に入る場合は、両方の駅で数えています。"
        )
