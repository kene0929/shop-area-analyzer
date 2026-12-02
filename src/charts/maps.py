"""地図の作成（pydeck を使用）"""

import pandas as pd
import pydeck as pdk


def population_heatmap(df: pd.DataFrame, value_column: str) -> pdk.Deck:
    """人口の多い場所ほど濃い色で表示するヒートマップを作る

    df           : lat, lon と人口の列を持つデータ
    value_column : 色の濃さに使う列（例：total, age_65_over）
    """
    layer = pdk.Layer(
        "HeatmapLayer",
        data=df,
        get_position=["lon", "lat"],  # pydeck は「経度, 緯度」の順で指定する
        get_weight=value_column,      # この列の値が大きいほど色が濃くなる
        radius_pixels=30,             # 1つの点が広がる大きさ（大きいほどなめらかにつながる）
        opacity=0.6,
    )

    # 地図を最初に表示する位置とズーム（人口で重み付けした中心 = 人の多い場所に合わせる）
    weights = df["total"]
    view_state = pdk.ViewState(
        latitude=(df["lat"] * weights).sum() / weights.sum(),
        longitude=(df["lon"] * weights).sum() / weights.sum(),
        zoom=11,
    )

    return pdk.Deck(layers=[layer], initial_view_state=view_state)
