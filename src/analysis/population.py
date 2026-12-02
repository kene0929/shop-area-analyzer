"""人口データの集計"""

import pandas as pd

# データの列名と、画面に表示する名前の対応表
AGE_COLUMNS = {
    "age_0_14": "0〜14歳",
    "age_15_64": "15〜64歳",
    "age_65_over": "65歳以上",
}


def summarize_age_groups(df: pd.DataFrame) -> pd.DataFrame:
    """エリア全体の年齢層ごとの人口と割合を計算する

    戻り値の例:
        年齢層     人口    割合
        0〜14歳    5000   0.11
        15〜64歳  30000   0.66
        65歳以上  10000   0.23
    """
    totals = df[list(AGE_COLUMNS)].sum()  # 年齢層ごとに、全メッシュの人口を合計する
    summary = pd.DataFrame(
        {
            "年齢層": [AGE_COLUMNS[col] for col in totals.index],
            "人口": totals.to_numpy(),
        }
    )
    summary["割合"] = summary["人口"] / summary["人口"].sum()
    return summary
