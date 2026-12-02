"""地図の作成（pydeck を使用）

人口を「メッシュ（250m四方のマス）ごとに色を塗った四角形」で表示します。
円がぼんやり広がるヒートマップと違い、拡大してもマスの大きさが実際の距離（250m）のまま変わらないので、
どの場所に人が多いのかを正確に読み取れます。
"""

import pandas as pd
import pydeck as pdk

from src.data_sources.mesh_code import mesh_polygon

# 背景地図（CARTO Voyager：地名や道路が見やすい明るい地図。APIキー不要）
BASEMAP_STYLE = "https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json"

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


def population_mesh_map(df: pd.DataFrame, value_column: str) -> pdk.Deck:
    """メッシュごとに人口で色を塗った地図を作る

    df           : mesh_code, lat, lon, area と人口の列を持つデータ
    value_column : 色の濃さに使う列（例：total, age_65_over）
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
        pickable=True,  # マウスを乗せたときにツールチップを出せるようにする
        auto_highlight=True,
    )

    labels = area_labels(df)
    label_layer = pdk.Layer(
        "TextLayer",
        data=labels,
        get_position=["lon", "lat"],  # pydeck は「経度, 緯度」の順で指定する
        get_text="area",
        get_size=18,
        get_color=[40, 40, 40],
        # pydeck は文字列を「計算式」として扱うため、ただの文字列は pdk.types.String で包む
        # 表示に使う文字の一覧（日本語を表示するには、使う文字を前もって教える必要がある）
        character_set=pdk.types.String("".join(sorted(set("".join(labels["area"]))))),
        font_family=pdk.types.String('"Hiragino Sans", "Meiryo", "Noto Sans JP", sans-serif'),
        font_weight=pdk.types.String("bold"),
        font_settings={"sdf": True},  # 文字のふち取りを有効にする
        outline_width=4,
        outline_color=[255, 255, 255],
    )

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

    # 地図を最初に表示する位置とズーム（人口で重み付けした中心 = 人の多い場所に合わせる）
    weights = df["total"]
    view_state = pdk.ViewState(
        latitude=(df["lat"] * weights).sum() / weights.sum(),
        longitude=(df["lon"] * weights).sum() / weights.sum(),
        zoom=11,
    )

    return pdk.Deck(
        layers=[mesh_layer, label_layer],
        initial_view_state=view_state,
        map_style=BASEMAP_STYLE,
        tooltip=tooltip,
    )


def legend_html(max_value: float, unit: str = "人") -> str:
    """色の凡例（どの色が何人くらいか）をHTMLで作る"""
    gradient = ", ".join(f"rgb{color}" for color in COLOR_STOPS)
    return f"""
<div style="font-size: 0.8rem;">
  <div style="height: 10px; border-radius: 4px; background: linear-gradient(to right, {gradient});"></div>
  <div style="display: flex; justify-content: space-between;">
    <span>0 {unit}</span><span>{max_value / 2:,.0f} {unit}</span><span>{max_value:,.0f} {unit}以上</span>
  </div>
</div>
"""
