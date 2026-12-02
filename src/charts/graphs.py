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
