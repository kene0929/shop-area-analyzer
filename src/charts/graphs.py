"""グラフの作成（plotly を使用）"""

import pandas as pd
import plotly.express as px
import plotly.graph_objects as go


def age_ratio_chart(summary: pd.DataFrame) -> go.Figure:
    """年齢層ごとの人口割合をドーナツ型のグラフで表示する

    summary : summarize_age_groups() の結果（年齢層・人口・割合の列を持つ）
    """
    fig = px.pie(
        summary,
        names="年齢層",
        values="人口",
        hole=0.5,  # 真ん中を空けてドーナツ型にする
        category_orders={"年齢層": summary["年齢層"].tolist()},
    )
    fig.update_traces(textinfo="label+percent", sort=False)
    fig.update_layout(showlegend=False, margin=dict(t=10, b=10, l=10, r=10))
    return fig


def area_count_chart(
    shops: pd.DataFrame, color_column: str, order: list[str], color_map: dict[str, list[int]]
) -> go.Figure:
    """区ごとの店の数を、分類ごとに色分けした横棒グラフで表示する

    shops        : area 列と color_column の列を持つ飲食店データ
    color_column : 色分けに使う列（major / category / chain）
    order        : 分類名を並べる順番
    color_map    : {分類名: [赤, 緑, 青]}
    """
    counts = shops.groupby(["area", color_column]).size().reset_index(name="店舗数")
    area_order = shops["area"].value_counts().index.tolist()  # 店が多い区から順に並べる
    fig = px.bar(
        counts,
        x="店舗数",
        y="area",
        color=color_column,
        orientation="h",
        category_orders={color_column: order, "area": area_order},
        color_discrete_map={name: f"rgb({r},{g},{b})" for name, (r, g, b) in color_map.items()},
        labels={"area": "区", color_column: "分類"},
    )
    fig.update_layout(showlegend=False, margin=dict(t=10, b=10, l=10, r=10), height=400)
    return fig
