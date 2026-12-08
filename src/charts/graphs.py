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


def station_count_chart(
    ranking: pd.DataFrame, order: list[str], color_map: dict[str, list[int]], top_n: int = 15
) -> go.Figure:
    """店舗数が多い駅の上位を、ジャンルごとに色分けした横棒グラフで表示する

    ranking   : count_shops_by_station_and_group() の結果（name, shop_count と、ジャンルごとの列を持つ）
    order     : ジャンルの名前（この順番で積み上げる）
    color_map : {ジャンル名: [赤, 緑, 青]}
    top_n     : 表示する駅の数（多すぎると読めないので上位だけ）
    """
    top = ranking.nlargest(top_n, "shop_count")
    # 横長の表（駅 × ジャンル）を、グラフで使いやすい縦長の表（駅, ジャンル, 店舗数）に変える
    long = top.melt(id_vars="name", value_vars=order, var_name="ジャンル", value_name="店舗数")
    fig = px.bar(
        long,
        x="店舗数",
        y="name",
        color="ジャンル",
        orientation="h",
        category_orders={"ジャンル": order, "name": top["name"].tolist()},  # 店舗数が多い駅を上に
        color_discrete_map={name: f"rgb({r},{g},{b})" for name, (r, g, b) in color_map.items()},
        labels={"name": "駅"},
    )
    # 棒の右端に、合計の店舗数を文字で表示する
    fig.add_trace(
        go.Scatter(
            x=top["shop_count"],
            y=top["name"],
            mode="text",
            text=top["shop_count"].map("{:,}".format),
            textposition="middle right",
            hoverinfo="skip",  # マウスを乗せても、合計の文字には吹き出しを出さない
            showlegend=False,
        )
    )
    # 合計の文字が右端で切れないように、横軸を少し長めにする
    fig.update_xaxes(range=[0, top["shop_count"].max() * 1.18])
    fig.update_layout(showlegend=False, margin=dict(t=10, b=10, l=10, r=10), height=420)
    return fig
