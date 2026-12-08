"""地図の作成（pydeck を使用）

- 人口マップ：population_mesh_map()
- 交通量マップ：traffic_mesh_map()
- 飲食店マップ：restaurant_map()

人口を「メッシュ（250m四方のマス）ごとに色を塗った四角形」で表示します。
円がぼんやり広がるヒートマップと違い、拡大してもマスの大きさが実際の距離（250m）のまま変わらないので、
どの場所に人が多いのかを正確に読み取れます。
"""

import pandas as pd
import pydeck as pdk

from src.data_sources.mesh_code import mesh_polygon

# 背景地図（OpenFreeMap の Liberty スタイル：地名や道路が見やすい明るい地図）
# - 商用利用OK、登録・APIキー不要、利用回数の上限なし（https://openfreemap.org/）
# - 出典（© OpenMapTiles、© OpenStreetMap contributors）は地図の右下に自動で表示される
# - 別の地図に変えたいときは、この1行を変えるだけでよい
BASEMAP_STYLE = "https://tiles.openfreemap.org/styles/liberty"

# 色の段階（人口が少ない → 多い）。黄色 → オレンジ → 赤
COLOR_STOPS = [
    (255, 255, 204),
    (255, 237, 160),
    (254, 178, 76),
    (253, 141, 60),
    (240, 59, 32),
    (189, 0, 38),
]
FILL_ALPHA = 150  # 塗りの透明度（0〜255。小さいほど透けて、下の地名が読みやすい）

# 飲食店マップで、店の下に重ねるメッシュの種類
OVERLAY_NONE = "なし"
OVERLAY_POPULATION = "人口"
OVERLAY_TRAFFIC = "交通量（国道）"


def value_to_color(value: float, max_value: float) -> list[int]:
    """値の大きさに応じて、COLOR_STOPS の間の色を計算して返す（[赤, 緑, 青, 透明度]）"""
    ratio = min(value / max_value, 1.0) if max_value > 0 else 0.0
    position = ratio * (len(COLOR_STOPS) - 1)  # 何番目と何番目の色の間か
    lower = int(position)
    upper = min(lower + 1, len(COLOR_STOPS) - 1)
    t = position - lower  # 2つの色のどのあたりか（0〜1）
    rgb = [round(a + (b - a) * t) for a, b in zip(COLOR_STOPS[lower], COLOR_STOPS[upper])]
    return [*rgb, FILL_ALPHA]


def color_scale_max(df: pd.DataFrame, value_column: str) -> float:
    """色を一番濃くする基準の値（上位5%の値）

    一番人口の多いメッシュに合わせると、ほかのメッシュがほとんど薄い色になってしまうため、
    上位5%以上はすべて最も濃い色にしています。
    """
    return float(df[value_column].quantile(0.95))


def area_labels(df: pd.DataFrame) -> pd.DataFrame:
    """区の名前を地図に表示する位置（人口で重み付けした区の中心）を計算する"""
    single = df[~df["area"].str.contains("・")]  # 2つの区にまたがるメッシュは除く
    weighted = single.assign(w_lat=single["lat"] * single["total"], w_lon=single["lon"] * single["total"])
    sums = weighted.groupby("area")[["w_lat", "w_lon", "total"]].sum()
    return pd.DataFrame(
        {
            "area": sums.index,
            "lat": sums["w_lat"] / sums["total"],
            "lon": sums["w_lon"] / sums["total"],
        }
    )


def japanese_text_options(texts) -> dict:
    """TextLayer で日本語を表示するための設定

    pydeck は文字列を「計算式」として扱うため、ただの文字列は pdk.types.String で包む。
    また、日本語を表示するには、使う文字の一覧（character_set）を前もって教える必要がある。
    """
    return {
        "character_set": pdk.types.String("".join(sorted(set("".join(texts))))),
        "font_family": pdk.types.String('"Hiragino Sans", "Meiryo", "Noto Sans JP", sans-serif'),
        "font_weight": pdk.types.String("bold"),
        "font_settings": {"sdf": True},  # 文字のふち取りを有効にする
        "outline_width": 4,
        "outline_color": [255, 255, 255],
    }


def population_layers(df: pd.DataFrame, value_column: str, pickable: bool = True) -> list[pdk.Layer]:
    """人口メッシュ（色を塗った四角形）と区の名前のレイヤーを作る

    df           : mesh_code, lat, lon, area と人口の列を持つデータ
    value_column : 色の濃さに使う列（例：total, age_65_over）
    pickable     : マウスを乗せたときにツールチップを出すか（飲食店マップに重ねるときは出さない）
    """
    max_value = color_scale_max(df, value_column)

    # 地図に渡すデータを準備する（四角形の角の座標、色、ツールチップ用の文字）
    data = df.copy()
    data["polygon"] = [mesh_polygon(code) for code in data["mesh_code"]]
    data["color"] = [value_to_color(v, max_value) for v in data[value_column]]
    for column in ["total", "age_0_14", "age_15_64", "age_65_over"]:
        data[f"{column}_label"] = data[column].map("{:,}".format)  # 3桁区切りの文字にする

    mesh_layer = pdk.Layer(
        "PolygonLayer",
        data=data,
        get_polygon="polygon",
        get_fill_color="color",
        get_line_color=[255, 255, 255, 60],  # マスの境目に薄い白線
        line_width_min_pixels=0.5,
        pickable=pickable,  # マウスを乗せたときにツールチップを出せるようにする
        auto_highlight=pickable,
    )

    labels = area_labels(df)
    label_layer = pdk.Layer(
        "TextLayer",
        data=labels,
        get_position=["lon", "lat"],  # pydeck は「経度, 緯度」の順で指定する
        get_text="area",
        get_size=18,
        get_color=[40, 40, 40],
        **japanese_text_options(labels["area"]),
    )
    return [mesh_layer, label_layer]


def traffic_layers(traffic: pd.DataFrame, population: pd.DataFrame, pickable: bool = True) -> list[pdk.Layer]:
    """交通量メッシュ（国道が通るマスを、24時間交通量で色分けした四角形）と区の名前のレイヤーを作る

    traffic    : mesh_code, total_24h, roads_label, area の列を持つデータ
    population : 区の名前を置く位置の計算に使う
    """
    max_value = color_scale_max(traffic, "total_24h")
    data = traffic.copy()
    data["polygon"] = [mesh_polygon(code) for code in data["mesh_code"]]
    data["color"] = [value_to_color(v, max_value) for v in data["total_24h"]]
    mesh_layer = pdk.Layer(
        "PolygonLayer",
        data=data,
        get_polygon="polygon",
        get_fill_color="color",
        get_line_color=[255, 255, 255, 60],
        line_width_min_pixels=0.5,
        pickable=pickable,
        auto_highlight=pickable,
    )
    # 区の名前は、人口メッシュと同じ位置に表示する
    return [mesh_layer, population_layers(population, "total")[1]]


def traffic_mesh_map(traffic: pd.DataFrame, population: pd.DataFrame) -> pdk.Deck:
    """メッシュごとに国道の交通量で色を塗った地図を作る（人口分析ページで切り替えて表示）"""
    tooltip = {
        # roads_label には、そのマスを通る国道ごとの上り・下り・合計の交通量が、改行で区切って入っている
        "text": "{area}\n{roads_label}",
        "style": {"fontSize": "13px", "whiteSpace": "pre-line"},  # 改行をそのまま表示する
    }
    return pdk.Deck(
        layers=traffic_layers(traffic, population),
        initial_view_state=city_view_state(population),
        map_style=BASEMAP_STYLE,
        tooltip=tooltip,
    )


def city_view_state(df: pd.DataFrame) -> pdk.ViewState:
    """地図を最初に表示する位置とズーム（人口で重み付けした中心 = 人の多い場所に合わせる）"""
    weights = df["total"]
    return pdk.ViewState(
        latitude=(df["lat"] * weights).sum() / weights.sum(),
        longitude=(df["lon"] * weights).sum() / weights.sum(),
        zoom=11,
    )


def population_mesh_map(df: pd.DataFrame, value_column: str) -> pdk.Deck:
    """メッシュごとに人口で色を塗った地図を作る（人口分析ページ用）"""
    tooltip = {
        "html": (
            "<b>{area}</b><br/>"
            "総人口：{total_label} 人<br/>"
            "0〜14歳：{age_0_14_label} 人<br/>"
            "15〜64歳：{age_15_64_label} 人<br/>"
            "65歳以上：{age_65_over_label} 人"
        ),
        "style": {"fontSize": "13px"},
    }

    return pdk.Deck(
        layers=population_layers(df, value_column),
        initial_view_state=city_view_state(df),
        map_style=BASEMAP_STYLE,
        tooltip=tooltip,
    )


def restaurant_map(
    shops: pd.DataFrame,
    color_map: dict[str, list[int]],
    color_column: str,
    show_chain_names: bool,
    population: pd.DataFrame,
    overlay: str = OVERLAY_NONE,
    traffic: pd.DataFrame | None = None,
    station: pd.Series | None = None,
    radius_m: int = 0,
) -> pdk.Deck:
    """飲食店を色分けした点で表示する地図を作る

    shops            : lat, lon, name, major, category, chain の列を持つ飲食店データ（位置のある店だけ）
    color_map        : {分類名: [赤, 緑, 青]}。color_column の値ごとの色
    color_column     : 色分けに使う列（major / category / chain）
    show_chain_names : True なら、チェーン店の上にチェーン名を文字で表示する
    population       : 人口メッシュのデータ（地図の中心の計算と、重ねて表示するのに使う）
    overlay          : 店の下に重ねるメッシュ（OVERLAY_NONE / OVERLAY_POPULATION / OVERLAY_TRAFFIC）
    traffic          : 交通量メッシュのデータ（overlay が OVERLAY_TRAFFIC のときに使う）
    station          : 駅（name, lat, lon を持つ1行）。指定すると、駅を中心に徒歩圏の円を描く
    radius_m         : 徒歩圏の円の半径（メートル）
    """
    # 地図に渡す列だけにする（空欄は、地図に渡せない NaN になっているので空の文字にする）
    columns = ["lat", "lon", "name", "major", "category", "chain", "area", "is_chain"]
    data = shops[columns].fillna({"name": "", "area": ""})
    data["color"] = data[color_column].map(color_map)

    layers = []
    if overlay == OVERLAY_POPULATION:
        layers += population_layers(population, "total", pickable=False)
    elif overlay == OVERLAY_TRAFFIC and traffic is not None:
        layers += traffic_layers(traffic, population, pickable=False)

    if station is not None:
        # 徒歩圏の円（店の点より下に描く）。円の大きさは実際の距離（メートル）で指定する
        layers.append(
            pdk.Layer(
                "ScatterplotLayer",
                data=[{"lat": station["lat"], "lon": station["lon"]}],
                get_position=["lon", "lat"],
                get_radius=radius_m,
                get_fill_color=[30, 30, 30, 25],
                get_line_color=[30, 30, 30, 200],
                stroked=True,
                line_width_min_pixels=2,
            )
        )

    layers.append(
        pdk.Layer(
            "ScatterplotLayer",
            data=data,
            get_position=["lon", "lat"],
            get_fill_color="color",
            get_line_color=[255, 255, 255],
            get_radius=25,  # 半径（メートル）。拡大すると点も大きくなる
            radius_min_pixels=3,  # 縮小しても、点が小さくなりすぎないようにする
            radius_max_pixels=12,
            stroked=True,
            line_width_min_pixels=1,
            pickable=True,
            auto_highlight=True,
        )
    )

    if show_chain_names:
        chains = data[data["is_chain"]]
        if not chains.empty:
            layers.append(
                pdk.Layer(
                    "TextLayer",
                    data=chains,
                    get_position=["lon", "lat"],
                    get_text="chain",
                    get_size=12,
                    get_color="color",
                    get_pixel_offset=[0, -14],  # 点と重ならないように、少し上にずらす
                    **japanese_text_options(chains["chain"]),
                )
            )

    if station is not None:
        # 駅の位置（黒い点）と駅名
        station_data = [{"lat": station["lat"], "lon": station["lon"], "name": f"{station['name']}駅"}]
        layers.append(
            pdk.Layer(
                "ScatterplotLayer",
                data=station_data,
                get_position=["lon", "lat"],
                get_fill_color=[20, 20, 20],
                get_line_color=[255, 255, 255],
                get_radius=40,
                radius_min_pixels=6,
                stroked=True,
                line_width_min_pixels=2,
            )
        )
        layers.append(
            pdk.Layer(
                "TextLayer",
                data=station_data,
                get_position=["lon", "lat"],
                get_text="name",
                get_size=16,
                get_color=[20, 20, 20],
                get_pixel_offset=[0, -18],
                **japanese_text_options([station_data[0]["name"]]),
            )
        )
        # 駅を中心に、徒歩圏の円がちょうど入るくらいまで拡大する（円が大きいほど引いて表示）
        if radius_m <= 400:
            zoom = 15
        elif radius_m <= 800:
            zoom = 14
        else:
            zoom = 13.5
        view_state = pdk.ViewState(latitude=station["lat"], longitude=station["lon"], zoom=zoom)
    else:
        view_state = city_view_state(population)

    tooltip = {
        "html": "<b>{name}</b><br/>{major} ＞ {category} ＞ {chain}<br/>{area}",
        "style": {"fontSize": "13px"},
    }
    return pdk.Deck(
        layers=layers,
        initial_view_state=view_state,
        map_style=BASEMAP_STYLE,
        tooltip=tooltip,
    )


def category_legend_html(counts: pd.Series, color_map: dict[str, list[int]]) -> str:
    """分類ごとの色と件数の凡例をHTMLで作る（counts は {分類名: 件数}）"""
    items = "".join(
        f'<span style="display:inline-flex;align-items:center;margin:0 12px 4px 0;">'
        f'<span style="width:12px;height:12px;border-radius:50%;margin-right:4px;'
        f'background:rgb({",".join(map(str, color_map[name]))});"></span>{name}（{count:,}）</span>'
        for name, count in counts.items()
    )
    return f'<div style="font-size:0.8rem;display:flex;flex-wrap:wrap;">{items}</div>'


def legend_html(max_value: float, unit: str = "人", title: str = "") -> str:
    """色の凡例（どの色がどのくらいの量か）をHTMLで作る

    title : バーの上に表示する見出し（例：「交通量（国道・24時間）」）。空なら表示しない
    """
    gradient = ", ".join(f"rgb{color}" for color in COLOR_STOPS)
    heading = f'<div style="margin-bottom: 2px;">{title}</div>' if title else ""
    return f"""
<div style="font-size: 0.8rem;">
  {heading}
  <div style="height: 10px; border-radius: 4px; background: linear-gradient(to right, {gradient});"></div>
  <div style="display: flex; justify-content: space-between;">
    <span>0 {unit}</span><span>{max_value / 2:,.0f} {unit}</span><span>{max_value:,.0f} {unit}以上</span>
  </div>
</div>
"""
